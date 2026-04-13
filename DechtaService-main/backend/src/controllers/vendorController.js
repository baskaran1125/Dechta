// src/controllers/vendorController.js
'use strict';

const { sendOtp, verifyOtp } = require('../services/otpService');
const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');

let vendorSchemaReadyPromise = null;

// ── Cashfree Helper ────────────────────────────────────────────
function getCashfreeBaseUrl() {
  const env = String(process.env.CASHFREE_ENVIRONMENT || 'SANDBOX').toUpperCase();
  return env === 'PRODUCTION' ? 'https://api.cashfree.com' : 'https://sandbox.cashfree.com';
}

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

function mapVendorStatusInput(status) {
  const raw = String(status || '').trim();
  const key = raw.toLowerCase();
  const map = {
    pending: 'Pending',
    placed: 'Pending',
    confirmed: 'Confirmed',
    processing: 'Confirmed',
    packed: 'Packed',
    shipped: 'Out for Delivery',
    dispatched: 'Out for Delivery',
    in_transit: 'Out for Delivery',
    'out for delivery': 'Out for Delivery',
    delivered: 'Delivered',
    completed: 'Delivered',
    cancelled: 'Cancelled',
    canceled: 'Cancelled',
    returned: 'Cancelled',
    missed: 'Cancelled',
    assigned: 'Assigned',
    accepted: 'Assigned',
  };
  return map[key] || raw;
}

async function ensureVendorCompatibilitySchema() {
  if (!vendorSchemaReadyPromise) {
    vendorSchemaReadyPromise = (async () => {
      await db.query(`
        CREATE TABLE IF NOT EXISTS vendors (
          id BIGSERIAL PRIMARY KEY,
          phone VARCHAR(20) UNIQUE NOT NULL,
          shop_name VARCHAR(255) NOT NULL,
          owner_name VARCHAR(100) NOT NULL,
          shop_address TEXT,
          shop_latitude NUMERIC(10,8),
          shop_longitude NUMERIC(11,8),
          location_label TEXT,
          location_updated_at TIMESTAMPTZ,
          gst_number VARCHAR(20),
          email VARCHAR(255),
          is_active BOOLEAN DEFAULT TRUE,
          status VARCHAR(50) DEFAULT 'active',
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS vendor_wallets (
          id BIGSERIAL PRIMARY KEY,
          vendor_id BIGINT NOT NULL,
          balance NUMERIC(15,2) DEFAULT 0,
          last_updated TIMESTAMPTZ DEFAULT NOW(),
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);

      await db.query(`CREATE INDEX IF NOT EXISTS idx_vendor_wallets_vendor ON vendor_wallets(vendor_id);`);

      await db.query(`
        CREATE TABLE IF NOT EXISTS vendor_payment_orders (
          id BIGSERIAL PRIMARY KEY,
          vendor_id BIGINT NOT NULL,
          cashfree_order_id VARCHAR(120) NOT NULL UNIQUE,
          amount NUMERIC(12,2) NOT NULL,
          status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
          created_at TIMESTAMPTZ DEFAULT NOW(),
          completed_at TIMESTAMPTZ
        );
      `);

      await db.query(`CREATE INDEX IF NOT EXISTS idx_vendor_payment_orders_vendor ON vendor_payment_orders(vendor_id);`);
      await db.query(`CREATE INDEX IF NOT EXISTS idx_vendor_payment_orders_cf ON vendor_payment_orders(cashfree_order_id);`);

      await db.query(`
        CREATE TABLE IF NOT EXISTS vendor_withdrawals (
          id BIGSERIAL PRIMARY KEY,
          vendor_id BIGINT NOT NULL,
          amount NUMERIC(12,2) NOT NULL,
          method VARCHAR(20) NOT NULL,
          upi_id VARCHAR(100),
          account_number VARCHAR(50),
          ifsc_code VARCHAR(20),
          account_name VARCHAR(100),
          status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
          reference_id VARCHAR(100) UNIQUE,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);

      await db.query(`CREATE INDEX IF NOT EXISTS idx_vendor_withdrawals_vendor ON vendor_withdrawals(vendor_id);`);
      await db.query(`CREATE INDEX IF NOT EXISTS idx_vendor_withdrawals_status ON vendor_withdrawals(status);`);

      await db.query(`
        CREATE TABLE IF NOT EXISTS vendor_queries (
          id BIGSERIAL PRIMARY KEY,
          vendor_id BIGINT NOT NULL,
          subject VARCHAR(255) NOT NULL,
          message TEXT NOT NULL,
          status VARCHAR(20) DEFAULT 'open',
          response TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);
      await db.query(`CREATE INDEX IF NOT EXISTS idx_vendor_queries_vendor ON vendor_queries(vendor_id);`);

      await db.query(`
        CREATE TABLE IF NOT EXISTS invoices (
          id BIGSERIAL PRIMARY KEY,
          vendor_id BIGINT NOT NULL,
          order_id BIGINT,
          invoice_number VARCHAR(50) UNIQUE NOT NULL,
          items JSONB DEFAULT '[]'::jsonb,
          subtotal NUMERIC(12,2) DEFAULT 0,
          tax_amount NUMERIC(12,2) DEFAULT 0,
          total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
          tax_rate NUMERIC(5,2) DEFAULT 18,
          customer_name VARCHAR(100),
          customer_phone VARCHAR(20),
          customer_gst VARCHAR(20),
          customer_address TEXT,
          status VARCHAR(20) DEFAULT 'Generated',
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);
      await db.query(`CREATE INDEX IF NOT EXISTS idx_invoices_vendor ON invoices(vendor_id);`);

      await db.query(`
        CREATE TABLE IF NOT EXISTS settlements (
          id BIGSERIAL PRIMARY KEY,
          vendor_id BIGINT NOT NULL,
          amount NUMERIC(12,2) NOT NULL,
          status VARCHAR(20) DEFAULT 'pending',
          transaction_id VARCHAR(120) UNIQUE,
          settled_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);
      await db.query(`CREATE INDEX IF NOT EXISTS idx_settlements_vendor ON settlements(vendor_id);`);
      await db.query(`CREATE INDEX IF NOT EXISTS idx_settlements_transaction ON settlements(transaction_id);`);

      await db.query(`
        CREATE TABLE IF NOT EXISTS tickets (
          id BIGSERIAL PRIMARY KEY,
          vendor_id BIGINT NOT NULL,
          subject VARCHAR(255) NOT NULL,
          message TEXT NOT NULL,
          status VARCHAR(20) DEFAULT 'Open',
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);
      await db.query(`CREATE INDEX IF NOT EXISTS idx_tickets_vendor ON tickets(vendor_id);`);

      await db.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS name VARCHAR(255);`);
      await db.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS detailed_description TEXT;`);
      await db.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS selling_price NUMERIC(12,2);`);
      await db.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS stock_quantity INTEGER DEFAULT 0;`);
      await db.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS unit VARCHAR(20) DEFAULT 'pcs';`);
      await db.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS weight_kg NUMERIC(10,2);`);
      await db.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS images JSONB DEFAULT '[]'::jsonb;`);
      await db.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS brand VARCHAR(100);`);
      await db.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS warranty TEXT;`);
      await db.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS total_price NUMERIC(12,2);`);
      await db.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'pending';`);
      await db.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS is_boosted BOOLEAN DEFAULT FALSE;`);

      await db.query(`ALTER TABLE vendor_profiles ALTER COLUMN user_id DROP NOT NULL;`).catch(() => {});

      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS driver_id BIGINT;`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS driver_name VARCHAR(100);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS driver_number VARCHAR(20);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS product_name VARCHAR(255);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_name VARCHAR(100);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_phone VARCHAR(20);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS pickup_address TEXT;`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_address TEXT;`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS pickup_latitude NUMERIC(10,8);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS pickup_longitude NUMERIC(11,8);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_latitude NUMERIC(10,8);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_longitude NUMERIC(11,8);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS vendor_shop_name VARCHAR(255);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC(12,2);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS total_amount NUMERIC(12,2);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS items JSONB DEFAULT '[]'::jsonb;`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS vehicle_type VARCHAR(50);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS model_id_requested VARCHAR(100);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS weight_capacity_requested NUMERIC(10,2);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS body_type_requested VARCHAR(100);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS dimensions_requested VARCHAR(100);`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS order_date TIMESTAMPTZ DEFAULT NOW();`);
      await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_otp VARCHAR(6);`);

      await db.query(`ALTER TABLE vendors ADD COLUMN IF NOT EXISTS shop_latitude NUMERIC(10,8);`);
      await db.query(`ALTER TABLE vendors ADD COLUMN IF NOT EXISTS shop_longitude NUMERIC(11,8);`);
      await db.query(`ALTER TABLE vendors ADD COLUMN IF NOT EXISTS location_label TEXT;`);
      await db.query(`ALTER TABLE vendors ADD COLUMN IF NOT EXISTS location_updated_at TIMESTAMPTZ;`);
    })().catch((error) => {
      vendorSchemaReadyPromise = null;
      throw error;
    });
  }

  return vendorSchemaReadyPromise;
}

// ──────────────────────────────────────────────────────────────
// POST /api/vendors/auth/send-otp
// Body: { mobile } (also accepts { phone } for vendor-dashboard)
// ──────────────────────────────────────────────────────────────
async function vendorSendOtp(request, reply) {
  const mobile = (request.body.mobile || request.body.phone || '').trim();

  if (!mobile || !/^[6-9]\d{9}$/.test(mobile)) {
    return reply.code(400).send({ success: false, message: 'Invalid 10-digit Indian mobile number' });
  }

  try {
    const result = await sendOtp(mobile);
    return reply.send({
      success: true,
      message: 'OTP sent successfully',
      provider: result.provider,
      ...(result.provider === 'mock' && { dev_otp: result.otp_for_testing }),
    });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/vendors/auth/verify-otp  (login)
// Body: { mobile/phone, otp }
// ──────────────────────────────────────────────────────────────
async function vendorVerifyOtp(request, reply) {
  const mobile = (request.body.mobile || request.body.phone || '').trim();
  const otp    = String(request.body.otp || '').trim();

  if (!mobile || !otp) {
    return reply.code(400).send({ success: false, message: 'Mobile and OTP are required' });
  }

  try {
    const vendor = await db.query(
      'SELECT * FROM vendors WHERE phone = $1 LIMIT 1',
      [mobile]
    );

    if (!vendor.rows[0]) {
      return reply.send({
        success: false,
        message: 'No vendor account found. Please register first.',
        isNewVendor: true,
      });
    }

    const otpResult = await verifyOtp(mobile, otp);
    if (!otpResult.success) {
      return reply.code(400).send({ success: false, message: otpResult.message });
    }

    const v = vendor.rows[0];
    const token = await reply.jwtSign(
      { vendorId: v.id, mobile: v.phone, role: 'vendor' },
      { expiresIn: '30d' }
    );

    return reply.send({
      success: true,
      token,
      vendor: formatVendor(v),
    });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: 'Server error during verification' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/vendors/auth/register
// Body: { mobile/phone, otp, shopName, ownerName }
// ──────────────────────────────────────────────────────────────
async function vendorRegister(request, reply) {
  const mobile    = (request.body.mobile || request.body.phone || '').trim();
  const otp       = String(request.body.otp || '').trim();
  const shopName  = (request.body.shopName || '').trim();
  const ownerName = (request.body.ownerName || '').trim();

  if (!mobile || !otp || !shopName || !ownerName) {
    return reply.code(400).send({ success: false, message: 'mobile, otp, shopName, ownerName are required' });
  }

  try {
    const otpResult = await verifyOtp(mobile, otp);
    if (!otpResult.success) {
      return reply.code(400).send({ success: false, message: otpResult.message });
    }

    // Check if already exists
    const existing = await db.query(
      'SELECT id FROM vendors WHERE phone = $1 LIMIT 1',
      [mobile]
    );
    if (existing.rows[0]) {
      return reply.code(409).send({ success: false, message: 'Vendor already registered. Please login.' });
    }

    const result = await db.query(
      `INSERT INTO vendors
         (id, phone, shop_name, owner_name, is_active, created_at)
       VALUES (DEFAULT, $1, $2, $3, true, NOW())
       RETURNING *`,
      [mobile, shopName, ownerName]
    );

    const v = result.rows[0];

    // Keep unified-schema FK path compatible: products.vendor_id -> vendor_profiles.id
    await db.query(
      `INSERT INTO vendor_profiles (id, user_id, business_name, owner_name, created_at, updated_at)
       VALUES ($1, NULL, $2, $3, NOW(), NOW())
       ON CONFLICT (id) DO NOTHING`,
      [v.id, shopName, ownerName]
    ).catch(() => {});

    const token = await reply.jwtSign(
      { vendorId: v.id, mobile: v.phone, role: 'vendor' },
      { expiresIn: '30d' }
    );

    return reply.code(201).send({
      success: true,
      token,
      vendor: formatVendor(v),
    });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

// ──────────────────────────────────────────────────────────────
// GET /api/vendors/me
// ──────────────────────────────────────────────────────────────
async function getVendorProfile(request, reply) {
  try {
    const result = await db.query(
      'SELECT * FROM vendors WHERE id = $1 LIMIT 1',
      [request.vendor.id]
    );
    if (!result.rows[0]) return reply.code(404).send({ success: false, message: 'Vendor not found' });
    return reply.send({ success: true, vendor: formatVendor(result.rows[0]) });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

// ──────────────────────────────────────────────────────────────
// PUT /api/vendors/me
// ──────────────────────────────────────────────────────────────
async function updateVendorProfile(request, reply) {
  const { shopName, ownerName, address, gstNumber, email, latitude, longitude, locationLabel } = request.body;
  const updates = {};
  if (shopName  !== undefined) updates.shop_name  = shopName;
  if (ownerName !== undefined) updates.owner_name = ownerName;
  if (address   !== undefined) updates.shop_address = address;
  if (gstNumber !== undefined) updates.gst_number = gstNumber;
  if (email     !== undefined) updates.email      = email;
  if (latitude  !== undefined) updates.shop_latitude = latitude;
  if (longitude !== undefined) updates.shop_longitude = longitude;
  if (locationLabel !== undefined) updates.location_label = locationLabel;

  if (latitude !== undefined || longitude !== undefined || locationLabel !== undefined) {
    updates.location_updated_at = new Date();
  }

  if (!Object.keys(updates).length) {
    return reply.code(400).send({ success: false, message: 'Nothing to update' });
  }
  updates.updated_at = new Date();

  try {
    const cols = Object.keys(updates);
    const vals = Object.values(updates);
    const sets = cols.map((c, i) => `${c} = $${i + 1}`).join(', ');
    const result = await db.query(
      `UPDATE vendors SET ${sets} WHERE id = $${cols.length + 1} RETURNING *`,
      [...vals, request.vendor.id]
    );
    return reply.send({ success: true, vendor: formatVendor(result.rows[0]) });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

// ──────────────────────────────────────────────────────────────
// GET /api/vendors/dashboard?period=1week
// ──────────────────────────────────────────────────────────────
async function getVendorDashboard(request, reply) {
  const period = request.query.period || '1month';
  const vendorId = request.vendor.id;

  const periodMap = {
    today:   'NOW() - INTERVAL \'1 day\'',
    '1week': 'NOW() - INTERVAL \'7 days\'',
    '1month':'NOW() - INTERVAL \'1 month\'',
    '3months':'NOW() - INTERVAL \'3 months\'',
    '6months':'NOW() - INTERVAL \'6 months\'',
    '1year': 'NOW() - INTERVAL \'1 year\'',
  };
  const since = periodMap[period] || periodMap['1month'];

  try {
    const [ordersRes, inventoryRes, bestRes, recentRes] = await Promise.all([
      db.query(
        `SELECT COUNT(*) as total, COALESCE(SUM(total_amount),0) as revenue
         FROM orders WHERE vendor_id = $1 AND created_at >= ${since}`,
        [vendorId]
      ),
      db.query(
        `SELECT COUNT(*) as count FROM products WHERE vendor_id = $1 AND is_active = true`,
        [vendorId]
      ),
      db.query(
        `SELECT product_name, COUNT(*) as order_count
         FROM orders WHERE vendor_id = $1 AND created_at >= ${since}
         GROUP BY product_name ORDER BY order_count DESC LIMIT 1`,
        [vendorId]
      ),
      db.query(
        `SELECT * FROM orders WHERE vendor_id = $1
         ORDER BY created_at DESC LIMIT 5`,
        [vendorId]
      ),
    ]);

    return reply.send({
      success: true,
      periodOrders:   parseInt(ordersRes.rows[0]?.total || 0),
      periodRevenue:  parseFloat(ordersRes.rows[0]?.revenue || 0),
      totalInventory: parseInt(inventoryRes.rows[0]?.count || 0),
      bestProduct:    bestRes.rows[0] || null,
      recentOrders:   recentRes.rows,
    });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/vendors/query  &  GET /api/vendors/query
// ──────────────────────────────────────────────────────────────
async function submitVendorQuery(request, reply) {
  const { subject, message } = request.body;
  if (!subject || !message) {
    return reply.code(400).send({ success: false, message: 'subject and message are required' });
  }
  try {
    const result = await db.query(
      `INSERT INTO vendor_queries (id, vendor_id, subject, message, status, created_at)
       VALUES ($1, $2, $3, $4, 'open', NOW()) RETURNING *`,
      [uuidv4(), request.vendor.id, subject, message]
    );
    return reply.code(201).send({ success: true, query: result.rows[0] });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

async function getVendorQueries(request, reply) {
  try {
    const result = await db.query(
      `SELECT * FROM vendor_queries WHERE vendor_id = $1 ORDER BY created_at DESC`,
      [request.vendor.id]
    );
    return reply.send({ success: true, queries: result.rows });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

// ──────────────────────────────────────────────────────────────
// GET /api/vendors/wallet-stats?period=1month
// ──────────────────────────────────────────────────────────────
async function getVendorWalletStats(request, reply) {
  const period = request.query.period || '1month';
  const vendorId = request.vendor.id;

  const periodMap = {
    today:   'NOW() - INTERVAL \'1 day\'',
    '1week': 'NOW() - INTERVAL \'7 days\'',
    '1month':'NOW() - INTERVAL \'1 month\'',
    '3months':'NOW() - INTERVAL \'3 months\'',
    '6months':'NOW() - INTERVAL \'6 months\'',
    '1year': 'NOW() - INTERVAL \'1 year\'',
  };
  const since = periodMap[period] || periodMap['1month'];

  try {
    let revenueRes;
    try {
      revenueRes = await db.query(
        `SELECT COALESCE(SUM(total_amount), 0) as total FROM orders
         WHERE vendor_id = $1
           AND created_at >= ${since}
           AND LOWER(COALESCE(status::text, '')) IN ('completed', 'delivered')`,
        [vendorId]
      );
    } catch (amountErr) {
      if (!String(amountErr?.message || '').toLowerCase().includes('total_amount')) {
        throw amountErr;
      }

      // Legacy/unified fallback where total_amount may not exist.
      revenueRes = await db.query(
        `SELECT COALESCE(SUM(final_amount), 0) as total FROM orders
         WHERE vendor_id = $1
           AND created_at >= ${since}
           AND LOWER(COALESCE(status::text, '')) IN ('completed', 'delivered')`,
        [vendorId]
      );
    }

    const totalRevenue = parseFloat(revenueRes.rows[0]?.total || 0);
    const commissionRate = 0.05; // Platform fee
    const due = totalRevenue * commissionRate;
    const profit = totalRevenue - due;

    let settled = 0;
    try {
      const settledRes = await db.query(
        `SELECT COALESCE(SUM(amount), 0) as settled FROM settlements
         WHERE vendor_id = $1
           AND created_at >= ${since}
           AND LOWER(COALESCE(status::text, '')) = 'completed'`,
        [vendorId]
      );
      settled = parseFloat(settledRes.rows[0]?.settled || 0);
    } catch (settledErr) {
      const errMsg = String(settledErr?.message || '').toLowerCase();
      if (!errMsg.includes('relation "settlements" does not exist')) {
        throw settledErr;
      }
    }

    return reply.send({
      success: true,
      totalRevenue,
      profit,
      commissionRate,
      due: due - settled > 0 ? due - settled : 0,
      settled
    });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

// ──────────────────────────────────────────────────────────────
// GET /api/vendors/orders
// ──────────────────────────────────────────────────────────────
async function getVendorOrders(request, reply) {
  try {
    const result = await db.query(
      `SELECT * FROM orders WHERE vendor_id = $1 ORDER BY created_at DESC`,
      [request.vendor.id]
    );
    const mapped = (result.rows || []).map((order) => ({
      ...order,
      normalized_status: normalizeOrderStatus(order.status),
    }));
    return reply.send({ success: true, data: mapped });
  } catch (err) {
    if (err.message.includes('uuid')) {
      request.log.warn('UUID mismatch in getVendorOrders, falling back to empty array');
      return reply.send({ success: true, data: [] });
    }
    request.log.error(err);
    return reply.code(500).send({ success: false, message: err.message, data: [] });
  }
}

// ──────────────────────────────────────────────────────────────
// PATCH /api/vendors/orders/:orderId/status
// ──────────────────────────────────────────────────────────────
async function updateVendorOrderStatus(request, reply) {
  const { orderId } = request.params;
  const { status } = request.body;
  if (!status) {
    return reply.code(400).send({ success: false, message: 'status required' });
  }

  const resolvedStatus = mapVendorStatusInput(status);

  try {
    const result = await db.query(
      `UPDATE orders SET status = $1, updated_at = NOW() 
       WHERE id = $2 AND vendor_id = $3 RETURNING *`,
      [resolvedStatus, orderId, request.vendor.id]
    );
    if (!result.rows[0]) {
      return reply.code(404).send({ success: false, message: 'Order not found' });
    }
    return reply.send({
      success: true,
      data: {
        ...result.rows[0],
        normalized_status: normalizeOrderStatus(result.rows[0].status),
      }
    });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/vendors/wallet/create-cashfree-session
// Creates a Cashfree payment session for adding money to wallet
// ──────────────────────────────────────────────────────────────
async function createCashfreeSession(request, reply) {
  try {
    const vendorId = request.vendor.id;
    const { amount, email, phone } = request.body;

    if (!amount || amount <= 0) {
      return reply.code(400).send({ success: false, message: 'Invalid amount' });
    }

    const CF_API_URL = process.env.CASHFREE_ENVIRONMENT === 'PRODUCTION'
      ? 'https://api.cashfree.com'
      : 'https://sandbox.cashfree.com';

    const orderId = `VENDOR_ADD_${vendorId.substring(0, 8)}_${Date.now()}`;

    const response = await fetch(`${CF_API_URL}/pg/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-version': '2023-08-01',
        'x-client-id': process.env.CASHFREE_APP_ID,
        'x-client-secret': process.env.CASHFREE_SECRET_KEY,
      },
      body: JSON.stringify({
        order_id: orderId,
        order_amount: amount,
        order_currency: 'INR',
        customer_details: {
          customer_id: `VENDOR_${vendorId}`,
          customer_email: email || request.vendor.email,
          customer_phone: phone || request.vendor.phone,
          customer_name: request.vendor.shop_name,
        },
        order_meta: {
          notify_url: `${process.env.PUBLIC_API_URL || 'http://localhost:5000'}/api/vendors/wallet/cashfree-webhook`,
        },
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      request.log.error('Cashfree API error:', { status: response.status, data });
      throw new Error(data.message || 'Failed to create Cashfree session');
    }

    request.log.debug('Cashfree order creation response:', {
      status: response.status,
      orderStatus: data.order_status,
      hasPaymentLink: !!data.payment_link,
      hasSessionId: !!data.payment_session_id,
      hasPaymentMethods: !!data.order_meta?.payment_methods,
      keys: Object.keys(data),
    });

    // Store order in database for tracking
    await db.insert('vendor_payment_orders', {
      vendor_id: vendorId,
      cashfree_order_id: orderId,
      amount,
      status: 'PENDING',
    }).catch(() => {}); // Silent fail if table doesn't exist yet

    // Try to get payment link from different sources
    let paymentLink = data.payment_link;

    // Use our backend checkout page endpoint
    if (!paymentLink) {
      paymentLink = `${process.env.PUBLIC_API_URL || 'http://localhost:5000'}/api/vendors/wallet/cashfree-checkout/${orderId}`;
      request.log.info(`Using backend checkout page: ${paymentLink}`);
    }

    return reply.send({
      success: true,
      sessionId: data.payment_session_id,
      paymentLink: paymentLink,
      orderId: orderId,
    });
  } catch (error) {
    request.log.error('Cashfree session creation error:', error);
    return reply.code(500).send({ success: false, message: error.message || 'Failed to create payment session' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/vendors/wallet/verify-cashfree-payment
// Verifies Cashfree payment completion
// ──────────────────────────────────────────────────────────────
async function verifyCashfreePayment(request, reply) {
  try {
    const vendorId = request.vendor.id;
    const { paymentSessionId, paymentId } = request.body;

    if (!paymentSessionId || !paymentId) {
      return reply.code(400).send({ success: false, message: 'Missing payment details' });
    }

    const CF_API_URL = process.env.CASHFREE_ENVIRONMENT === 'PRODUCTION'
      ? 'https://api.cashfree.com'
      : 'https://sandbox.cashfree.com';

    const response = await fetch(`${CF_API_URL}/pg/orders/${paymentSessionId}`, {
      method: 'GET',
      headers: {
        'x-api-version': '2023-08-01',
        'x-client-id': process.env.CASHFREE_APP_ID,
        'x-client-secret': process.env.CASHFREE_SECRET_KEY,
      },
    });

    const data = await response.json();

    if (data.order_status === 'PAID') {
      // Add money to vendor wallet
      const wallet = await db.selectOne('vendor_wallets', { vendor_id: vendorId });

      if (wallet) {
        await db.query(
          `UPDATE vendor_wallets SET balance = balance + $1, last_updated = NOW() WHERE vendor_id = $2`,
          [data.order_amount, vendorId]
        );
      } else {
        await db.insert('vendor_wallets', {
          vendor_id: vendorId,
          balance: data.order_amount,
        });
      }

      return reply.send({
        success: true,
        message: `₹${data.order_amount} added to wallet successfully`,
        amount: data.order_amount,
      });
    }

    return reply.code(400).send({
      success: false,
      message: 'Payment not completed. Status: ' + data.order_status,
    });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Payment verification failed' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/vendors/wallet/create-order (Razorpay)
// ──────────────────────────────────────────────────────────────
async function createRazorpayOrder(request, reply) {
  try {
    const { amount } = request.body;

    if (!amount || amount <= 0) {
      return reply.code(400).send({ success: false, message: 'Invalid amount' });
    }

    // Create order ID
    const orderId = `VRZ_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    return reply.send({
      success: true,
      orderId: orderId,
      currency: 'INR',
      amount: amount,
    });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to create order' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/vendors/wallet/verify-payment (Razorpay)
// ──────────────────────────────────────────────────────────────
async function verifyRazorpayPayment(request, reply) {
  try {
    const vendorId = request.vendor.id;
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = request.body;

    // TODO: Verify signature with Razorpay secret key
    // For now, assume verification passed

    const amount = parseInt(request.body.amount) || 0;

    if (amount <= 0) {
      return reply.code(400).send({ success: false, message: 'Invalid amount' });
    }

    // Add money to vendor wallet
    const wallet = await db.selectOne('vendor_wallets', { vendor_id: vendorId });

    if (wallet) {
      await db.query(
        `UPDATE vendor_wallets SET balance = balance + $1, last_updated = NOW() WHERE vendor_id = $2`,
        [amount, vendorId]
      );
    } else {
      await db.insert('vendor_wallets', {
        vendor_id: vendorId,
        balance: amount,
      });
    }

    return reply.send({
      success: true,
      message: `₹${amount} added to wallet successfully`,
      amount: amount,
    });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Payment verification failed' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/vendors/wallet/withdraw
// ──────────────────────────────────────────────────────────────
async function withdrawMoney(request, reply) {
  try {
    const vendorId = request.vendor.id;
    const { amount, upiId, accountNumber, ifscCode, accountName } = request.body;

    if (!amount || amount <= 0) {
      return reply.code(400).send({ success: false, message: 'Invalid withdrawal amount' });
    }

    if (!upiId && !accountNumber) {
      return reply.code(400).send({ success: false, message: 'UPI ID or bank account required' });
    }

    // Get wallet
    const wallet = await db.selectOne('vendor_wallets', { vendor_id: vendorId });

    if (!wallet || wallet.balance < amount) {
      return reply.code(400).send({ success: false, message: 'Insufficient balance' });
    }

    // Deduct from wallet
    await db.query(
      `UPDATE vendor_wallets SET balance = balance - $1, last_updated = NOW() WHERE vendor_id = $2`,
      [amount, vendorId]
    );

    // Record withdrawal request
    const withdrawalId = `WD_${Date.now()}`;
    await db.insert('vendor_withdrawals', {
      vendor_id: vendorId,
      amount,
      method: upiId ? 'upi' : 'bank',
      upi_id: upiId || null,
      account_number: accountNumber || null,
      ifsc_code: ifscCode || null,
      account_name: accountName || null,
      status: 'PENDING',
      reference_id: withdrawalId,
    }).catch(() => {}); // Ignore if table doesn't exist

    return reply.send({
      success: true,
      message: `Withdrawal of ₹${amount} initiated successfully`,
      newBalance: wallet.balance - amount,
      referenceId: withdrawalId,
    });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Withdrawal failed' });
  }
}

// ── Helper ────────────────────────────────────────────────────
function formatVendor(v) {
  return {
    id:         v.id,
    shopName:   v.shop_name,
    ownerName:  v.owner_name,
    mobile:     v.phone,
    email:      v.email,
    address:    v.shop_address,
    latitude:   v.shop_latitude,
    longitude:  v.shop_longitude,
    locationLabel: v.location_label,
    locationUpdatedAt: v.location_updated_at,
    gstNumber:  v.gst_number,
    isActive:   v.is_active,
    status:     v.status,
    createdAt:  v.created_at,
  };
}

module.exports = {
  ensureVendorCompatibilitySchema,
  vendorSendOtp, vendorVerifyOtp, vendorRegister,
  getVendorProfile, updateVendorProfile,
  getVendorDashboard,
  submitVendorQuery, getVendorQueries,
  getVendorWalletStats, getVendorOrders, updateVendorOrderStatus,
  createCashfreeSession, verifyCashfreePayment,
  createRazorpayOrder, verifyRazorpayPayment,
  withdrawMoney,
};
