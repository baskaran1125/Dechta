// src/controllers/leaderboardController.js
const db = require('../config/database');

// ──────────────────────────────────────────────────────────────
// GET /api/leaderboard
// Returns weekly leaderboard; highlights current driver's rank
// ──────────────────────────────────────────────────────────────
async function getLeaderboard(request, reply) {
  const driverId = request.driver.id;

  try {
    // Get start of current week (Monday)
    const now = new Date();
    const dayOfWeek = now.getDay();
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - dayOfWeek + 1);
    weekStart.setHours(0, 0, 0, 0);

    // Try cache first
    const weekStartDate = weekStart.toISOString().split('T')[0];

    const cached = await db.selectMany(
      'driver_leaderboard_cache',
      { week_start: weekStartDate },
      { orderBy: 'rank_position ASC', limit: 20 }
    );

    if (cached && cached.length > 0) {
      const myRank = cached.find((r) => r.driver_id === driverId);
      return reply.send({ success: true, data: cached, myRank: myRank || null });
    }

    // Build live leaderboard from driver_stats
    const stats = await db.selectMany(
      'driver_stats',
      {},
      { orderBy: 'weekly_earnings DESC', limit: 20 }
    );

    const leaderboard = (stats || []).map((s, index) => ({
      rank: index + 1,
      driverId: s.driver_id,
      fullName: s.driver_name || 'Unknown Driver',
      avatarUrl: s.avatar_url || null,
      weeklyEarnings: parseFloat(s.weekly_earnings || 0),
      weeklyTrips: s.weekly_orders_completed || 0,
      isMe: s.driver_id === driverId,
    }));

    const myRank = leaderboard.find((r) => r.driverId === driverId) || null;

    return reply.send({ success: true, data: leaderboard, myRank });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to fetch leaderboard' });
  }
}

// ──────────────────────────────────────────────────────────────
// GET /api/promos
// Returns active promo slides for home screen
// ──────────────────────────────────────────────────────────────
async function getPromoSlides(request, reply) {
  try {
    const data = await db.selectMany(
      'driver_ads',
      { is_active: true },
      { orderBy: 'display_order ASC' }
    );

    return reply.send({ success: true, data: data || [] });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to fetch promos' });
  }
}

// ──────────────────────────────────────────────────────────────
// GET /api/trips/:tripId/chat
// ──────────────────────────────────────────────────────────────
async function getChatMessages(request, reply) {
  const { tripId } = request.params;

  try {
    const data = await db.selectMany(
      'driver_chat_messages',
      { trip_id: tripId },
      { orderBy: 'created_at ASC' }
    );

    return reply.send({ success: true, data: data || [] });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to fetch messages' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/trips/:tripId/chat
// Body: { message: "..." }
// ──────────────────────────────────────────────────────────────
async function sendChatMessage(request, reply) {
  const driverId = request.driver.id;
  const { tripId } = request.params;
  const { message } = request.body;

  if (!message || !message.trim()) {
    return reply.code(400).send({ success: false, message: 'Message cannot be empty' });
  }

  try {
    const data = await db.insert('driver_chat_messages', {
      trip_id: tripId,
      sender_type: 'driver',
      sender_id: driverId,
      message: message.trim(),
      is_read: false,
    });

    // Broadcast via Socket.io
    const { getIo } = require('../services/socketService');
    const io = getIo();
    if (io) {
      io.to(`trip:${tripId}`).emit('trip:chat_message', data);
    }

    return reply.send({ success: true, data });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to send message' });
  }
}

// ──────────────────────────────────────────────────────────────
// GET /api/driver/achievements
// Returns driver rank info and progression
// ──────────────────────────────────────────────────────────────
async function getAchievements(request, reply) {
  const driverId = request.driver.id;

  try {
    const stats = await db.selectOne('driver_stats', { driver_id: driverId });

    const weeklyOrders = stats?.weekly_orders_completed || 0;

    const ranks = [
      { id: 1, name: 'Trainee', threshold: 0 },
      { id: 2, name: 'Second Officer', threshold: 16 },
      { id: 3, name: 'Junior First Officer', threshold: 18 },
      { id: 4, name: 'First Officer', threshold: 20 },
      { id: 5, name: 'Captain', threshold: 22 },
      { id: 6, name: 'Flight Captain', threshold: 24 },
      { id: 7, name: 'Senior Flight Captain', threshold: 26 },
      { id: 8, name: 'Commercial Captain', threshold: 30 },
    ];

    let currentRankIndex = ranks.findIndex((r) => weeklyOrders < r.threshold) - 1;
    if (currentRankIndex < 0) currentRankIndex = ranks.length - 1;

    const currentRank = ranks[currentRankIndex];
    const nextRank = ranks[currentRankIndex + 1] || null;
    const loginHours       = (stats?.weekly_login_minutes || 0) / 60;
    const completionScore  = parseFloat(stats?.weekly_completion_score || 0);

    // Pilot Partner = 2 targets only: 38 hrs login + score >= 65
    const isPilot = loginHours >= 38 && completionScore >= 65;

    return reply.send({
      success: true,
      data: {
        weeklyOrders,
        totalOrders: stats?.total_orders_completed || 0,
        rating: parseFloat(stats?.rating || 5.0),
        currentRank,
        nextRank,
        isPilot,
        pilotProgress: Math.min(100, Math.round(
          ((loginHours >= 38 ? 50 : (loginHours / 38) * 50) +
           (completionScore >= 65 ? 50 : (completionScore / 65) * 50))
        )),
        ordersToNextRank: nextRank ? Math.max(0, nextRank.threshold - weeklyOrders) : 0,
        allRanks: ranks,
      },
    });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to fetch achievements' });
  }
}

module.exports = {
  getLeaderboard,
  getPromoSlides,
  getChatMessages,
  sendChatMessage,
  getAchievements,
};
