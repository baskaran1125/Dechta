// src/controllers/vendorController.js
'use strict';

const { sendOtp, verifyOtp } = require('../services/otpService');
const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');

// ── Cashfree Helper ────────────────────────────────────────────
function getCashfreeBaseUrl() {
  const env = String(process.env.CASHFREE_ENVIRONMENT || 'SANDBOX').toUpperCase();
  return env === 'PRODUCTION' ? 'https://api.cashfree.com' : 'https://sandbox.cashfree.com';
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
    const otpResult = await verifyOtp(mobile, otp);
    if (!otpResult.success) {
      return reply.code(400).send({ success: false, message: otpResult.message });
    }

    const vendor = await db.query(
      'SELECT * FROM vendors WHERE phone = $1 LIMIT 1',
      [mobile]
    );

    if (!vendor.rows[0]) {
      return reply.code(404).send({
        success: false,
        message: 'No vendor account found. Please register first.',
        isNewVendor: true,
      });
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

    const vendorId = `VND${Date.now().toString(36).toUpperCase()}`;
    const result = await db.query(
      `INSERT INTO vendors
         (id, phone, shop_name, owner_name, is_active, created_at)
       VALUES ($1, $2, $3, $4, true, NOW())
       RETURNING *`,
      [uuidv4(), mobile, shopName, ownerName]
    );

    const v = result.rows[0];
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
  const { shopName, ownerName, address, gstNumber, email } = request.body;
  const updates = {};
  if (shopName  !== undefined) updates.shop_name  = shopName;
  if (ownerName !== undefined) updates.owner_name = ownerName;
  if (address   !== undefined) updates.address    = address;
  if (gstNumber !== undefined) updates.gst_number = gstNumber;
  if (email     !== undefined) updates.email      = email;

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
    const revenueRes = await db.query(
      `SELECT COALESCE(SUM(total_amount), 0) as total FROM orders 
       WHERE vendor_id = $1 AND created_at >= ${since} AND status = 'Completed'`,
      [vendorId]
    );

    const totalRevenue = parseFloat(revenueRes.rows[0]?.total || 0);
    const commissionRate = 0.05; // Platform fee
    const due = totalRevenue * commissionRate;
    const profit = totalRevenue - due;

    const settledRes = await db.query(
      `SELECT COALESCE(SUM(amount), 0) as settled FROM settlements 
       WHERE vendor_id = $1 AND created_at >= ${since} AND status = 'completed'`,
      [vendorId]
    );
    const settled = parseFloat(settledRes.rows[0]?.settled || 0);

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
    return reply.send({ success: true, data: result.rows });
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

  try {
    const result = await db.query(
      `UPDATE orders SET status = $1, updated_at = NOW() 
       WHERE id = $2 AND vendor_id = $3 RETURNING *`,
      [status, orderId, request.vendor.id]
    );
    if (!result.rows[0]) {
      return reply.code(404).send({ success: false, message: 'Order not found' });
    }
    return reply.send({ success: true, data: result.rows[0] });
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
    gstNumber:  v.gst_number,
    isActive:   v.is_active,
    status:     v.status,
    createdAt:  v.created_at,
  };
}

module.exports = {
  vendorSendOtp, vendorVerifyOtp, vendorRegister,
  getVendorProfile, updateVendorProfile,
  getVendorDashboard,
  submitVendorQuery, getVendorQueries,
  getVendorWalletStats, getVendorOrders, updateVendorOrderStatus,
  createCashfreeSession, verifyCashfreePayment,
  createRazorpayOrder, verifyRazorpayPayment,
  withdrawMoney,
};
