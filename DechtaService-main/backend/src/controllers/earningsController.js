// src/controllers/earningsController.js
const db = require('../config/database');

// ──────────────────────────────────────────────────────────────
// GET /api/earnings
// Returns trips with gross, commission, and net breakdown
// ──────────────────────────────────────────────────────────────
async function getEarnings(request, reply) {
  const driverId = request.driver.id;
  const { timeframe = 'daily', date, startDate, endDate } = request.query;

  let rangeStart, rangeEnd;
  const now = new Date();

  const parseLocalDate = (s) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  };

  if (timeframe === 'daily') {
    const d = date ? parseLocalDate(date) : now;
    rangeStart = new Date(d); rangeStart.setHours(0,0,0,0);
    rangeEnd   = new Date(d); rangeEnd.setHours(23,59,59,999);
  } else if (timeframe === 'weekly') {
    const d = date ? parseLocalDate(date) : now;
    const dow = d.getDay();
    rangeStart = new Date(d);
    rangeStart.setDate(d.getDate() - dow + (dow === 0 ? -6 : 1));
    rangeStart.setHours(0,0,0,0);
    rangeEnd = new Date(rangeStart);
    rangeEnd.setDate(rangeStart.getDate() + 6);
    rangeEnd.setHours(23,59,59,999);
  } else if (timeframe === 'monthly') {
    const d = date ? parseLocalDate(date) : now;
    rangeStart = new Date(d.getFullYear(), d.getMonth(), 1);
    rangeEnd   = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    rangeEnd.setHours(23,59,59,999);
  } else if (timeframe === 'yearly') {
    const d = date ? parseLocalDate(date) : now;
    rangeStart = new Date(d.getFullYear(), 0, 1);
    rangeEnd   = new Date(d.getFullYear(), 11, 31);
    rangeEnd.setHours(23,59,59,999);
  } else if (timeframe === 'custom') {
    if (!startDate || !endDate) {
      return reply.code(400).send({ success: false, message: 'startDate and endDate required' });
    }
    rangeStart = parseLocalDate(startDate); rangeStart.setHours(0,0,0,0);
    rangeEnd   = parseLocalDate(endDate);   rangeEnd.setHours(23,59,59,999);
  } else {
    return reply.code(400).send({ success: false, message: 'Invalid timeframe' });
  }

  try {
    const result = await db.query(
      `SELECT
          dt.id,
          dt.payout_amount       AS gross_amount,
          0                      AS commission_amount,
          dt.payout_amount       AS net_amount,
          dt.completed_at,
          0                      AS active_minutes,
          o.id                   AS order_id,
          o.product_name,
          o.customer_name        AS client_name,
          COALESCE(dp.commission_rate, 0.10) * 100 AS commission_rate_pct
       FROM delivery_trips   dt
       LEFT JOIN orders        o  ON o.id  = dt.order_id
       LEFT JOIN driver_profiles dp ON dp.id = dt.driver_id
       WHERE dt.driver_id     = $1
         AND dt.status        = 'delivered'
         AND dt.completed_at >= $2
         AND dt.completed_at <= $3
       ORDER BY dt.completed_at DESC`,
      [driverId, rangeStart.toISOString(), rangeEnd.toISOString()]
    );

    const trips = result.rows || [];

    // Aggregate totals
    const totalGross      = trips.reduce((s, t) => s + parseFloat(t.gross_amount      || 0), 0);
    const totalCommission = trips.reduce((s, t) => s + parseFloat(t.commission_amount || 0), 0);
    const totalNet        = trips.reduce((s, t) => s + parseFloat(t.net_amount        || 0), 0);
    const tripCount       = trips.length;

    return reply.send({
      success: true,
      data: {
        timeframe,
        rangeStart:      rangeStart.toISOString(),
        rangeEnd:        rangeEnd.toISOString(),
        // Summary figures
        totalGross,
        totalCommission,
        totalNet,
        totalAmount:     totalNet,           // backward compat alias
        tripCount,
        avgGrossPerTrip: tripCount > 0 ? Math.round(totalGross / tripCount) : 0,
        avgNetPerTrip:   tripCount > 0 ? Math.round(totalNet   / tripCount) : 0,
        commissionRatePct: trips[0]?.commission_rate_pct || 10,

        trips: trips.map((t) => ({
          id:              t.id,
          type:            t.product_name || 'Delivery',
          customerName:    t.client_name  || '',
          orderId:         t.order_id,
          date:            formatDisplayDate(t.completed_at),
          // Earnings breakdown
          gross:           parseFloat(t.gross_amount      || 0),
          commission:      parseFloat(t.commission_amount || 0),
          net:             parseFloat(t.net_amount        || 0),
          amount:          parseFloat(t.net_amount        || 0), // backward compat
          commissionPct:   parseFloat(t.commission_rate_pct || 10),
        })),
      },
    });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to fetch earnings' });
  }
}

// ──────────────────────────────────────────────────────────────
// GET /api/earnings/summary
// Full breakdown: today, weekly, total — all with commission
// ──────────────────────────────────────────────────────────────
async function getEarningsSummary(request, reply) {
  const driverId = request.driver.id;

  try {
    // Fetch driver stats and wallet in single query (optimize with correct GROUP BY)
    const result = await db.query(
      `SELECT
          COALESCE(w.today_earnings, 0)         AS today_net,
          (COALESCE(ds.weekly_gross_earnings, 0) - COALESCE(ds.weekly_commission_paid, 0)) AS weekly_net,
          COALESCE(ds.weekly_gross_earnings, 0) AS weekly_gross,
          COALESCE(ds.weekly_commission_paid, 0) AS weekly_commission,
          COALESCE(ds.weekly_orders_completed, 0) AS weekly_orders_completed,
          COALESCE(ds.weekly_active_minutes, 0) AS weekly_login_minutes,
          COALESCE(ds.weekly_completion_score, 0) AS weekly_completion_score,
          COALESCE(ds.rating, 5.0)              AS rating,
          (COALESCE(ds.total_gross_earnings, 0) - COALESCE(ds.total_commission_paid, 0)) AS total_net,
          COALESCE(ds.total_gross_earnings, 0)  AS total_gross,
          COALESCE(ds.total_commission_paid, 0) AS total_commission,
          COALESCE(ds.total_orders_completed, 0) AS total_orders_completed,
          COALESCE(dp.commission_rate, 0.10) * 100 AS commission_rate_pct,
          COALESCE(dp.is_pilot_this_week, FALSE) AS is_pilot_this_week
       FROM driver_profiles dp
       LEFT JOIN driver_stats    ds ON ds.driver_id = dp.id
       LEFT JOIN driver_wallets   w ON w.driver_id  = dp.id
       WHERE dp.id = $1
       LIMIT 1`,
      [driverId]
    );

    // Calculate today's stats from delivery trips separately
    const todayResult = await db.query(
      `SELECT
          COUNT(*) FILTER (WHERE dt.completed_at AT TIME ZONE 'Asia/Kolkata' >= CURRENT_DATE) AS today_orders,
          COALESCE(SUM(CASE
            WHEN dt.completed_at AT TIME ZONE 'Asia/Kolkata' >= CURRENT_DATE
            THEN dt.payout_amount ELSE 0 END), 0) AS today_gross
       FROM delivery_trips dt
       WHERE dt.driver_id = $1 AND dt.status = 'delivered'`,
      [driverId]
    );

    const r = result.rows[0] || {};
    const todayData = todayResult.rows[0] || {};
    const commPct = parseFloat(r.commission_rate_pct || 10);

    return reply.send({
      success: true,
      data: {
        commissionRatePct: commPct,

        today: {
          gross:          parseFloat(todayData.today_gross      || 0),
          commission:     0,
          net:            parseFloat(r.today_net        || 0),
          orders:         parseInt(todayData.today_orders       || 0, 10),
          active_minutes: 0,
        },

        weekly: {
          gross:            parseFloat(r.weekly_gross       || 0),
          commission:       parseFloat(r.weekly_commission  || 0),
          net:              parseFloat(r.weekly_net         || 0),
          earnings:         parseFloat(r.weekly_net         || 0), // alias
          orders:           parseInt(r.weekly_orders_completed || 0, 10),
          accepted:         0,
          completed:        parseInt(r.weekly_orders_completed || 0, 10),
          login_minutes:    parseInt(r.weekly_login_minutes    || 0, 10),
          login_hours:      parseFloat(((r.weekly_login_minutes || 0) / 60).toFixed(2)),
          completion_score: parseFloat(r.weekly_completion_score || 0),
        },

        total: {
          gross:      parseFloat(r.total_gross      || 0),
          commission: parseFloat(r.total_commission || 0),
          net:        parseFloat(r.total_net        || 0),
          earnings:   parseFloat(r.total_net        || 0), // alias
          orders:     parseInt(r.total_orders_completed || 0, 10),
        },

        is_pilot_this_week: r.is_pilot_this_week || false,
        rating:             parseFloat(r.rating || 5.0),
      },
    });
  } catch (error) {
    request.log.error('getEarningsSummary error:', error);
    return reply.code(500).send({ success: false, message: 'Failed to fetch summary: ' + error.message });
  }
}

function formatDisplayDate(isoString) {
  if (!isoString) return '';
  const d     = new Date(isoString);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) {
    return `Today, ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`;
  }
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

module.exports = { getEarnings, getEarningsSummary };
