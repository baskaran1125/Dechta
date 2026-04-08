// src/middleware/auth.js
const db = require('../config/database');

// ──────────────────────────────────────────────────────────────
// Fastify preHandler — verifies JWT and attaches driver to request
// ──────────────────────────────────────────────────────────────
async function authenticate(request, reply) {
  try {
    await request.jwtVerify();

    const driverId = request.user.driverId;

    // Fetch driver profile from DB
    const driver = await db.selectOne('driver_profiles', { id: driverId });

    if (!driver) {
      return reply.code(401).send({ success: false, message: 'Driver not found' });
    }

    // Attach driver to request for downstream use
    request.driver = driver;
  } catch (err) {
    reply.code(401).send({ success: false, message: 'Unauthorized. Invalid or expired token.' });
  }
}

// ──────────────────────────────────────────────────────────────
// Check if driver is approved before allowing sensitive actions
// Returns pendingApproval: true so the frontend can show a
// clear "pending approval" message instead of a generic error.
// ──────────────────────────────────────────────────────────────
async function requireApproved(request, reply) {
  if (!request.driver) {
    return reply.code(401).send({ success: false, message: 'Not authenticated' });
  }
  if (!request.driver.is_approved) {
    return reply.code(403).send({
      success: false,
      pendingApproval: true,
      message: 'Your account is pending admin approval. You will be notified once approved.',
    });
  }
}

module.exports = { authenticate, requireApproved };
