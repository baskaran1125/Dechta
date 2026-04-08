// src/controllers/productsController.js
'use strict';

const db  = require('../config/database');
const { v4: uuidv4 } = require('uuid');

const GST_RATES = {
  'Electronics':       18,
  'Clothing':           5,
  'Food & Beverages':   5,
  'Hardware':          12,
  'Construction':      18,
  'Furniture':         12,
  'Pharmaceuticals':    5,
  'Automobiles':       28,
  'Books & Stationery': 0,
  'Other':             18,
};

// ──────────────────────────────────────────────────────────────
// GET /api/products
// ──────────────────────────────────────────────────────────────
async function getProducts(request, reply) {
  try {
    const result = await db.query(
      `SELECT * FROM products WHERE vendor_id = $1 ORDER BY created_at DESC`,
      [request.vendor.id]
    );
    return reply.send({ success: true, products: result.rows });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/products
// ──────────────────────────────────────────────────────────────
async function createProduct(request, reply) {
  const {
    name, description, category, selling_price, mrp, stock_quantity, unit,
    weight_kg, images, gst_percent, brand, detailed_description, warranty,
  } = request.body;

  if (!name || !category || selling_price === undefined) {
    return reply.code(400).send({ success: false, message: 'name, category, selling_price are required' });
  }

  try {
    const total_price = parseFloat(selling_price) + (parseFloat(selling_price) * parseFloat(gst_percent || 18) / 100);
    const result = await db.query(
      `INSERT INTO products
         (vendor_id, name, description, detailed_description, category, brand, warranty,
          selling_price, mrp, total_price, stock_quantity, unit,
          weight_kg, images, gst_percent, is_active, status, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,true,'pending',NOW())
       RETURNING *`,
      [
        request.vendor.id, name, description || null, detailed_description || null, category, brand || null, warranty || null,
        parseFloat(selling_price), mrp ? parseFloat(mrp) : parseFloat(selling_price),
        total_price, parseInt(stock_quantity || 0), unit || 'pcs',
        weight_kg ? parseFloat(weight_kg) : null,
        images ? JSON.stringify(images) : null,
        gst_percent !== undefined ? parseFloat(gst_percent) : 18,
      ]
    );
    return reply.code(201).send({ success: true, product: result.rows[0] });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

// ──────────────────────────────────────────────────────────────
// PUT /api/products/:id
// ──────────────────────────────────────────────────────────────
async function updateProduct(request, reply) {
  const { id } = request.params;
  const updates = {};
  const body = request.body;

  if (body.name             !== undefined) updates.name              = body.name;
  if (body.description      !== undefined) updates.description       = body.description;
  if (body.category         !== undefined) updates.category          = body.category;
  if (body.selling_price    !== undefined) updates.selling_price     = parseFloat(body.selling_price);
  if (body.mrp              !== undefined) updates.mrp               = parseFloat(body.mrp);
  if (body.stock_quantity   !== undefined) updates.stock_quantity    = parseInt(body.stock_quantity);
  if (body.unit             !== undefined) updates.unit              = body.unit;
  if (body.weight_kg        !== undefined) updates.weight_kg         = parseFloat(body.weight_kg);
  if (body.images           !== undefined) updates.images            = JSON.stringify(body.images);
  if (body.gst_percent      !== undefined) updates.gst_percent       = parseFloat(body.gst_percent);
  if (body.brand            !== undefined) updates.brand             = body.brand;

  // Recalculate total_price if selling_price or gst_percent changed
  if (body.selling_price !== undefined || body.gst_percent !== undefined) {
    const sp = body.selling_price !== undefined ? parseFloat(body.selling_price) : null;
    const gst = body.gst_percent !== undefined ? parseFloat(body.gst_percent) : 18;
    if (sp) updates.total_price = sp + (sp * gst / 100);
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
      `UPDATE products SET ${sets}
       WHERE id = $${cols.length + 1} AND vendor_id = $${cols.length + 2}
       RETURNING *`,
      [...vals, id, request.vendor.id]
    );

    if (!result.rows[0]) return reply.code(404).send({ success: false, message: 'Product not found' });
    return reply.send({ success: true, product: result.rows[0] });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

// ──────────────────────────────────────────────────────────────
// PATCH /api/products/:id/toggle
// ──────────────────────────────────────────────────────────────
async function toggleProductActive(request, reply) {
  const { id } = request.params;
  try {
    const result = await db.query(
      `UPDATE products SET is_active = NOT is_active, updated_at = NOW()
       WHERE id = $1 AND vendor_id = $2 RETURNING *`,
      [id, request.vendor.id]
    );
    if (!result.rows[0]) return reply.code(404).send({ success: false, message: 'Product not found' });
    return reply.send({ success: true, product: result.rows[0] });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

// ──────────────────────────────────────────────────────────────
// PATCH /api/products/:id/boost
// ──────────────────────────────────────────────────────────────
async function boostProduct(request, reply) {
  const { id } = request.params;
  try {
    const result = await db.query(
      `UPDATE products SET is_boosted = true, updated_at = NOW()
       WHERE id = $1 AND vendor_id = $2 RETURNING *`,
      [id, request.vendor.id]
    );
    if (!result.rows[0]) return reply.code(404).send({ success: false, message: 'Product not found' });
    return reply.send({ success: true, product: result.rows[0] });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

// ──────────────────────────────────────────────────────────────
// GET /api/products/gst/by-category?category=Electronics
// ──────────────────────────────────────────────────────────────
async function getGstByCategory(request, reply) {
  const { category } = request.query;
  const rate = GST_RATES[category] ?? GST_RATES['Other'];
  return reply.send({ success: true, category, gst_rate: rate });
}

module.exports = {
  getProducts, createProduct, updateProduct,
  toggleProductActive, boostProduct, getGstByCategory,
};
