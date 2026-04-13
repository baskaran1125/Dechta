// src/controllers/ordersController.js
const db = require('../config/database');
const { generateDeliveryOtp } = require('../services/otpService');
const { uploadFile } = require('../services/uploadService');
const { notifyOrderUpdate, broadcastNewOrderToOnlineDrivers } = require('../services/socketService');

function normalizeOrderStatus(status) {
  const key = String(status || '').trim().toLowerCase();
  if (!key) return 'pending';

  if (['pending', 'placed'].includes(key)) return 'pending';
  if (['confirmed', 'processing', 'packed'].includes(key)) return 'confirmed';
  if (['assigned', 'accepted'].includes(key)) return 'assigned';
  if (['picked_up', 'arrived_pickup', 'out for delivery', 'arrived_dropoff', 'shipped', 'dispatched'].includes(key)) return 'in_transit';
  if (['delivered', 'completed'].includes(key)) return 'delivered';
  if (['cancelled', 'canceled', 'missed', 'returned'].includes(key)) return 'cancelled';
  return key;
}

async function tableExists(tableName) {
  const result = await db.query('SELECT to_regclass($1) AS table_name', [`public.${tableName}`]);
  return !!result.rows[0]?.table_name;
}

function isSchemaDriftError(error) {
  const msg = String(error?.message || '').toLowerCase();
  return msg.includes('relation') && msg.includes('does not exist')
    || msg.includes('column') && msg.includes('does not exist');
}

// ──────────────────────────────────────────────────────────────
// GET /api/orders/available
// ──────────────────────────────────────────────────────────────
async function getAvailableOrders(request, reply) {
  const driverId = request.driver.id;

  try {
    if (!request.driver.is_online) {
      return reply.send({ success: true, data: [], isOnline: false });
    }

    if (!(await tableExists('orders'))) {
      return reply.send({ success: true, data: [], isOnline: true });
    }

    if (!(await tableExists('driver_vehicles'))) {
      return reply.send({ success: true, data: [], isOnline: true });
    }

    const vehicle = await db.selectOne('driver_vehicles', { driver_id: driverId });
    if (!vehicle) {
      return reply.send({ success: true, data: [], isOnline: true });
    }

    const result = await db.query(
      `SELECT o.*
       FROM orders o
       WHERE o.status    = 'Pending'
         AND o.driver_id IS NULL
         AND (o.vehicle_type IS NULL OR o.vehicle_type = $1)
         AND (o.model_id_requested IS NULL OR o.model_id_requested = '' OR o.model_id_requested = $2)
         AND (o.weight_capacity_requested IS NULL OR o.weight_capacity_requested <= $3)
         AND (o.body_type_requested IS NULL OR o.body_type_requested = '' OR o.body_type_requested = $4)
       ORDER BY o.created_at DESC
       LIMIT 20`,
      [
        vehicle.vehicle_type,
        vehicle.model_id       || '',
        vehicle.weight_capacity || 0,
        vehicle.body_type      || '',
      ]
    );

    const mapped = (result.rows || []).map((o) => ({
      ...o,
      normalized_status: normalizeOrderStatus(o.status),
    }));

    return reply.send({ success: true, data: mapped, isOnline: true });
  } catch (error) {
    request.log.error(error);
    if (isSchemaDriftError(error)) {
      return reply.send({ success: true, data: [], isOnline: !!request.driver.is_online });
    }
    return reply.code(500).send({ success: false, message: 'Failed to fetch orders' });
  }
}

// ──────────────────────────────────────────────────────────────
// GET /api/orders/active
// FIX: alias all order columns explicitly so client receives a
//      flat row with no ambiguous column names.
// ──────────────────────────────────────────────────────────────
async function getActiveTrip(request, reply) {
  const driverId = request.driver.id;

  try {
    if (!(await tableExists('delivery_trips'))) {
      return reply.send({ success: true, data: null });
    }

    const result = await db.query(
      `SELECT
        dt.*,
        o.id              AS order_id,
        o.product_name,
        o.customer_name   AS client_name,
        o.customer_phone  AS client_phone,
        o.pickup_address,
        o.delivery_address,
        o.pickup_latitude,
        o.pickup_longitude,
        o.delivery_latitude,
        o.delivery_longitude,
        o.vendor_shop_name,
        o.delivery_fee,
        o.total_amount    AS final_total,
        o.delivery_otp,
        o.items,
        o.vehicle_type
       FROM delivery_trips dt
       LEFT JOIN orders o ON dt.order_id = o.id
       WHERE dt.driver_id = $1
         AND dt.status NOT IN ('delivered', 'cancelled', 'missed')
       ORDER BY dt.started_at DESC
       LIMIT 1`,
      [driverId]
    );

    const row = result.rows[0] || null;
    const mapped = row
      ? {
          ...row,
          normalized_status: normalizeOrderStatus(row.status),
          normalized_order_status: normalizeOrderStatus(row.order_status || row.status),
        }
      : null;

    return reply.send({ success: true, data: mapped });
  } catch (error) {
    request.log.error(error);
    if (isSchemaDriftError(error)) {
      return reply.send({ success: true, data: null });
    }
    return reply.code(500).send({ success: false, message: 'Failed to fetch active trip' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/orders/:orderId/accept
// FIX: atomic UPDATE prevents two drivers accepting the same order
// ──────────────────────────────────────────────────────────────
async function acceptOrder(request, reply) {
  const driverId = request.driver.id;
  const orderId  = parseInt(request.params.orderId, 10);

  if (isNaN(orderId) || orderId <= 0) {
    return reply.code(400).send({ success: false, message: 'Invalid order ID' });
  }

  // Check driver doesn't already have an active trip
  const activeTripCheck = await db.query(
    `SELECT id FROM delivery_trips
     WHERE driver_id = $1
       AND status NOT IN ('delivered', 'cancelled', 'missed')
     LIMIT 1`,
    [driverId]
  );

  if (activeTripCheck.rows.length > 0) {
    return reply.code(409).send({
      success: false,
      message: 'You already have an active trip. Complete it before accepting another.',
    });
  }

  const client = await db.beginTransaction();
  try {
    const profile = await db.selectOne('driver_profiles', { id: driverId });
    const deliveryOtp = await generateDeliveryOtp(orderId);

    // ATOMIC: only succeeds if order is still Pending with no driver assigned
    const claimed = await client.query(
      `UPDATE orders
       SET driver_id     = $1,
           driver_name   = $2,
           driver_number = $3,
           status        = 'Assigned',
           delivery_otp  = $4
       WHERE id = $5
         AND status = 'Pending'
         AND driver_id IS NULL
       RETURNING *`,
      [
        driverId,
        profile?.full_name    || '',
        profile?.mobile_number || '',
        deliveryOtp,
        orderId,
      ]
    );

    if (claimed.rows.length === 0) {
      await client.query('ROLLBACK');
      client.release();
      return reply.code(409).send({ success: false, message: 'Order no longer available. It may have been taken.' });
    }

    const order = claimed.rows[0];

    const trip = await client.query(
      `INSERT INTO delivery_trips (order_id, driver_id, status, payout_amount, started_at)
       VALUES ($1, $2, 'accepted', $3, NOW())
       RETURNING *`,
      [orderId, driverId, order.delivery_fee || order.total_amount || 0]
    );

    await client.query('COMMIT');
    client.release();

    notifyOrderUpdate(driverId, trip.rows[0].id, 'accepted', { orderId });

    return reply.send({
      success: true,
      message: 'Order accepted successfully',
      trip: {
        ...trip.rows[0],
        normalized_status: normalizeOrderStatus(trip.rows[0]?.status),
        order: {
          ...order,
          normalized_status: normalizeOrderStatus(order.status),
        }
      },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
    request.log.error(err);
    return reply.code(500).send({ success: false, message: 'Failed to accept order' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/orders/:orderId/ignore
// ──────────────────────────────────────────────────────────────
async function ignoreOrder(request, reply) {
  const driverId = request.driver.id;
  const { orderId } = request.params;

  try {
    await db.insert('driver_order_ignores', {
      driver_id:  driverId,
      order_id:   parseInt(orderId, 10) || null,
      ignored_at: new Date().toISOString(),
    });
  } catch (_) {
    // Non-fatal — ignore insert errors silently
  }

  return reply.send({ success: true, message: 'Order ignored', orderId });
}

// ──────────────────────────────────────────────────────────────
// POST /api/orders/trips/:tripId/arrived-pickup
// ──────────────────────────────────────────────────────────────
async function arrivedAtPickup(request, reply) {
  const driverId = request.driver.id;
  const { tripId } = request.params;

  try {
    const trip = await db.selectOne('delivery_trips', { id: tripId, driver_id: driverId });

    if (!trip) {
      return reply.code(404).send({ success: false, message: 'Trip not found' });
    }

    if (trip.status !== 'accepted') {
      return reply.code(400).send({
        success: false,
        message: `Cannot mark arrival. Current status: ${trip.status}`,
      });
    }

    await db.update(
      'delivery_trips',
      { status: 'arrived_pickup', arrived_pickup_at: new Date().toISOString() },
      { id: tripId, driver_id: driverId }
    );

    notifyOrderUpdate(driverId, tripId, 'arrived_pickup');

    return reply.send({
      success: true,
      message: 'Arrived at pickup. Please take a package photo to confirm.',
      requiresPhoto: true,
    });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to update trip status' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/orders/trips/:tripId/confirm-pickup
// ──────────────────────────────────────────────────────────────
async function confirmPickup(request, reply) {
  const driverId = request.driver.id;
  const { tripId } = request.params;

  try {
    let photoPath = null;
    try {
      const data = await request.file();
      if (data) {
        const buffer = await data.toBuffer();
        const result = await uploadFile({
          bucket:   process.env.STORAGE_BUCKET_PACKAGE_PHOTOS || 'package-photos',
          folder:   `${tripId}/pickup`,
          filename: data.filename,
          buffer,
          mimetype: data.mimetype,
        });
        photoPath = result.path;
        await db.insert('driver_package_photos', {
          trip_id:   tripId,
          driver_id: driverId,
          photo_url: photoPath,
          step:      0,
        });
      }
    } catch (_) {
      // Photo is optional — web clients may not send one
    }

    await db.update(
      'delivery_trips',
      {
        status:      'picked_up',
        picked_up_at: new Date().toISOString(),
        ...(photoPath ? { pickup_photo_url: photoPath } : {}),
      },
      { id: tripId, driver_id: driverId }
    );

    const trip = await db.selectOne('delivery_trips', { id: tripId });
    if (trip?.order_id) {
      await db.update('orders', { status: 'Out for Delivery' }, { id: trip.order_id });
    }

    notifyOrderUpdate(driverId, tripId, 'picked_up');
    return reply.send({ success: true, message: 'Pickup confirmed. Navigate to delivery location.' });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: 'Failed to confirm pickup' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/orders/trips/:tripId/arrived-dropoff
// ──────────────────────────────────────────────────────────────
async function arrivedAtDropoff(request, reply) {
  const driverId = request.driver.id;
  const { tripId } = request.params;

  try {
    const result = await db.query(
      `SELECT dt.*, o.customer_phone, o.delivery_otp
       FROM delivery_trips dt
       LEFT JOIN orders o ON dt.order_id = o.id
       WHERE dt.id = $1 AND dt.driver_id = $2`,
      [tripId, driverId]
    );

    const trip = result.rows[0];
    if (!trip) {
      return reply.code(404).send({ success: false, message: 'Trip not found' });
    }

    await db.update(
      'delivery_trips',
      { status: 'arrived_dropoff', arrived_dropoff_at: new Date().toISOString() },
      { id: tripId, driver_id: driverId }
    );

    return reply.send({
      success: true,
      message: 'OTP sent to customer. Ask customer for the 4-digit PIN.',
      ...(process.env.OTP_PROVIDER === 'mock' && { otp_for_testing: trip.delivery_otp }),
    });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to update dropoff status' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/orders/trips/:tripId/complete
// FIX: allow 'arrived_pickup' status in addition to 'picked_up'
//      and 'arrived_dropoff' — driver may complete from any
//      post-pickup step.
// ──────────────────────────────────────────────────────────────
async function completeDelivery(request, reply) {
  const driverId = request.driver.id;
  const { tripId } = request.params;
  const { otp } = request.body;

  if (!otp || otp.length !== 4) {
    return reply.code(400).send({ success: false, message: '4-digit OTP required' });
  }

  try {
    const tripResult = await db.query(
      `SELECT dt.*, o.id as order_id, o.delivery_otp, o.delivery_fee, o.customer_name
       FROM delivery_trips dt
       LEFT JOIN orders o ON dt.order_id = o.id
       WHERE dt.id = $1 AND dt.driver_id = $2`,
      [tripId, driverId]
    );

    const trip = tripResult.rows[0];
    if (!trip) {
      return reply.code(404).send({ success: false, message: 'Trip not found' });
    }

    // FIX: 'arrived_pickup' added — driver could skip to OTP step from there
    if (!['picked_up', 'arrived_pickup', 'arrived_dropoff'].includes(trip.status)) {
      return reply.code(400).send({
        success: false,
        message: `Cannot complete trip. Current status: ${trip.status}`,
      });
    }

    if (String(trip.delivery_otp).trim() !== String(otp).trim()) {
      return reply.code(400).send({ success: false, message: 'Incorrect OTP. Please try again.' });
    }

    // Single update — DB trigger handles everything else
    await db.update(
      'delivery_trips',
      {
        status:       'delivered',
        completed_at: new Date().toISOString(),
        otp_verified: true,
      },
      { id: tripId }
    );

    const payoutAmount = trip.payout_amount || trip.delivery_fee || 0;

    if ((await tableExists('driver_wallets')) && (await tableExists('driver_transactions'))) {
      try {
        const walletUpsert = await db.query(
          `INSERT INTO driver_wallets (driver_id, balance, today_earnings, total_trips, last_updated)
           VALUES ($1, $2, $2, 1, NOW())
           ON CONFLICT (driver_id)
           DO UPDATE SET
             balance = driver_wallets.balance + EXCLUDED.balance,
             today_earnings = driver_wallets.today_earnings + EXCLUDED.today_earnings,
             total_trips = driver_wallets.total_trips + 1,
             last_updated = NOW()
           RETURNING id, balance`,
          [driverId, payoutAmount]
        );

        const wallet = walletUpsert.rows[0];
        if (wallet?.id) {
          await db.query(
            `INSERT INTO driver_transactions (wallet_id, trip_id, type, amount, description, balance_after)
             VALUES ($1, $2, 'credit', $3, $4, $5)`,
            [
              wallet.id,
              tripId,
              payoutAmount,
              `Trip payout for order #${trip.order_id}`,
              wallet.balance,
            ]
          );
        }
      } catch (walletErr) {
        request.log.warn({ err: walletErr }, 'Delivery completed but wallet sync failed');
      }
    }

    notifyOrderUpdate(driverId, tripId, 'delivered', { payout: payoutAmount });

    return reply.send({
      success: true,
      message: 'Delivery completed successfully!',
      payout:  payoutAmount,
      tripId,
    });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: 'Failed to complete delivery' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/orders/trips/:tripId/cancel
// ──────────────────────────────────────────────────────────────
async function cancelTrip(request, reply) {
  const driverId = request.driver.id;
  const { tripId } = request.params;
  const { reason } = request.body;

  if (!reason) {
    return reply.code(400).send({ success: false, message: 'Cancellation reason is required' });
  }

  try {
    const trip = await db.selectOne('delivery_trips', { id: tripId, driver_id: driverId });

    if (!trip) {
      return reply.code(404).send({ success: false, message: 'Trip not found' });
    }

    if (['delivered', 'cancelled'].includes(trip.status)) {
      return reply.code(400).send({ success: false, message: `Trip already ${trip.status}` });
    }

    await db.update(
      'delivery_trips',
      {
        status:        'cancelled',
        cancelled_at:  new Date().toISOString(),
        cancel_reason: reason,
      },
      { id: tripId }
    );

    notifyOrderUpdate(driverId, tripId, 'cancelled', { reason });
    return reply.send({ success: true, message: 'Trip cancelled', reason });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to cancel trip' });
  }
}

// ──────────────────────────────────────────────────────────────
// GET /api/orders/history
// ──────────────────────────────────────────────────────────────
async function getOrderHistory(request, reply) {
  const driverId = request.driver.id;
  const { status = 'Completed', page = 1, limit = 20 } = request.query;
  const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);

  const statusMap = { Completed: 'delivered', Cancelled: 'cancelled', Missed: 'missed' };
  const dbStatus = statusMap[status] || 'delivered';

  try {
    if (!(await tableExists('delivery_trips'))) {
      return reply.send({
        success: true,
        data: [],
        pagination: {
          page: parseInt(page, 10),
          limit: parseInt(limit, 10),
          total: 0,
          totalPages: 0,
        },
      });
    }

    const countResult = await db.query(
      `SELECT COUNT(*) as count FROM delivery_trips WHERE driver_id = $1 AND status = $2`,
      [driverId, dbStatus]
    );
    const count = parseInt(countResult.rows[0]?.count || 0, 10);

    const trips = await db.query(
      `SELECT
        dt.id, dt.status, dt.payout_amount, dt.distance_text, dt.started_at, dt.completed_at,
        dt.cancel_reason,
        o.id as order_id, o.product_name, o.customer_name as client_name, o.pickup_address,
        o.delivery_address, o.total_amount as final_total, o.order_date
       FROM delivery_trips dt
       LEFT JOIN orders o ON dt.order_id = o.id
       WHERE dt.driver_id = $1 AND dt.status = $2
       ORDER BY dt.completed_at DESC NULLS LAST, dt.started_at DESC
       LIMIT $3 OFFSET $4`,
      [driverId, dbStatus, parseInt(limit, 10), offset]
    );

    const historyRows = (trips.rows || []).map((row) => ({
      ...row,
      normalized_status: normalizeOrderStatus(row.status),
    }));

    return reply.send({
      success: true,
      data: historyRows,
      pagination: {
        page:       parseInt(page, 10),
        limit:      parseInt(limit, 10),
        total:      count,
        totalPages: Math.ceil(count / parseInt(limit, 10)),
      },
    });
  } catch (error) {
    request.log.error('getOrderHistory error:', error);
    if (isSchemaDriftError(error)) {
      return reply.send({
        success: true,
        data: [],
        pagination: {
          page: parseInt(page, 10),
          limit: parseInt(limit, 10),
          total: 0,
          totalPages: 0,
        },
      });
    }
    return reply.code(500).send({ success: false, message: 'Failed to fetch history' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/orders
// FIX: route schema uses customer_name/customer_phone but controller
//      was inserting client_name/client_phone — now aligned.
// ──────────────────────────────────────────────────────────────
async function createOrder(request, reply) {
  const {
    vendor_id, vendor_shop_name, product_name,
    // FIX: accept both customer_name (route schema) and client_name (legacy)
    customer_name, customer_phone,
    client_name, client_phone,
    pickup_address, pickup_latitude, pickup_longitude,
    delivery_address, delivery_latitude, delivery_longitude,
    delivery_fee, items_total, final_total, items,
    vehicle_type, model_id_requested, weight_capacity_requested,
    body_type_requested, dimensions_requested,
  } = request.body;

  // Normalise: prefer customer_name (new), fall back to client_name (legacy)
  const resolvedClientName  = customer_name  || client_name;
  const resolvedClientPhone = customer_phone || client_phone;
  const resolvedVendorId = request.vendor?.id || vendor_id || null;
  const resolvedVendorShopName = request.vendor?.shop_name || vendor_shop_name || null;
  const resolvedPickupAddress = pickup_address || request.vendor?.shop_address || null;
  const resolvedPickupLatitude =
    pickup_latitude ??
    request.vendor?.shop_latitude ??
    null;
  const resolvedPickupLongitude =
    pickup_longitude ??
    request.vendor?.shop_longitude ??
    null;

  if (!resolvedVendorShopName || !product_name || !resolvedPickupAddress || !delivery_address) {
    return reply.code(400).send({ success: false, message: 'Missing required order fields' });
  }

  if (!resolvedClientName || !resolvedClientPhone) {
    return reply.code(400).send({ success: false, message: 'Customer name and phone are required' });
  }

  try {
    const newOrder = await db.insert('orders', {
      vendor_id:                 resolvedVendorId,
      vendor_shop_name:          resolvedVendorShopName,
      product_name,
      customer_name:             resolvedClientName,
      customer_phone:            resolvedClientPhone,
      pickup_address:            resolvedPickupAddress,
      pickup_latitude:           resolvedPickupLatitude,
      pickup_longitude:          resolvedPickupLongitude,
      delivery_address,
      delivery_latitude:         delivery_latitude  || null,
      delivery_longitude:        delivery_longitude || null,
      status:                    'Pending',
      delivery_fee:              parseFloat(delivery_fee) || 0,
      total_amount:              parseFloat(final_total)  || parseFloat(delivery_fee) || 0,
      items:                     items ? JSON.stringify(items) : null,
      vehicle_type:              vehicle_type              || null,
      model_id_requested:        model_id_requested        || null,
      weight_capacity_requested: weight_capacity_requested || null,
      body_type_requested:       body_type_requested       || null,
      order_date:                new Date().toISOString(),
    });

    await broadcastNewOrderToOnlineDrivers(newOrder, db);

    return reply.code(201).send({
      success: true,
      message: 'Order created and broadcasted to online drivers',
      data:    newOrder,
    });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to create order' });
  }
}

module.exports = {
  getAvailableOrders,
  getActiveTrip,
  acceptOrder,
  ignoreOrder,
  arrivedAtPickup,
  confirmPickup,
  arrivedAtDropoff,
  completeDelivery,
  cancelTrip,
  getOrderHistory,
  createOrder,
};
