
const SecurityLog = require('../models/SecurityLog');

const getSecurityLogs = async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = 20;
    const skip = (page - 1) * limit;

    const { event, outcome, range, search } = req.query;

    // Build database filters
    const filter = {};

    const allowedEvents = [
      'LOGIN_SUCCESS',
      'LOGIN_FAILED',
      'PASSWORD_CHANGE_SUCCESS',
      'PASSWORD_CHANGE_FAILED'
    ];

    const allowedOutcomes = ['SUCCESS', 'FAILURE'];

    if (event && event !== 'ALL') {
      if (!allowedEvents.includes(event)) {
        return res.status(400).json({ message: 'Invalid event filter.' });
      }
      filter.event = event;
    }

    if (outcome && outcome !== 'ALL') {
      if (!allowedOutcomes.includes(outcome)) {
        return res.status(400).json({ message: 'Invalid outcome filter.' });
      }
      filter.outcome = outcome;
    }

    const now = new Date();

    if (range && range !== 'ALL') {
      const startDate = new Date(now);

      if (range === 'TODAY') {
        startDate.setHours(0, 0, 0, 0);
      } else if (range === 'LAST_7_DAYS') {
        startDate.setDate(startDate.getDate() - 7);
      } else if (range === 'LAST_30_DAYS') {
        startDate.setDate(startDate.getDate() - 30);
      } else {
        return res.status(400).json({
          message: 'Invalid date range.'
        });
      }

      filter.createdAt = { $gte: startDate };
    }


    // Account name/email search
    const trimmedSearch = typeof search === 'string'
      ? search.trim().slice(0, 100)
      : '';

    if (trimmedSearch) {
      const escapedSearch = trimmedSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

      const matchingUsers = await require('../models/User').find({
        $or: [
          { name: { $regex: escapedSearch, $options: 'i' } },
          { email: { $regex: escapedSearch, $options: 'i' } }
        ]
      }).select('_id').lean();

      filter.userId = {
        $in: matchingUsers.map(user => user._id)
      };
    }

    const [
      logs,
      total,
      loginSuccess,
      loginFailed,
      passwordSuccess,
      passwordFailed
    ] = await Promise.all([

      SecurityLog.find(filter)
        .select('userId event outcome ipAddress userAgent details createdAt')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('userId', 'name email')
        .lean(),

      SecurityLog.countDocuments(filter),

      SecurityLog.countDocuments({ event: 'LOGIN_SUCCESS' }),

      SecurityLog.countDocuments({ event: 'LOGIN_FAILED' }),

      SecurityLog.countDocuments({ event: 'PASSWORD_CHANGE_SUCCESS' }),

      SecurityLog.countDocuments({ event: 'PASSWORD_CHANGE_FAILED' })

    ]);

    return res.status(200).json({
      logs,
      statistics: {
        total,
        loginSuccess,
        loginFailed,
        passwordSuccess,
        passwordFailed
      },
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      }
    });

  } catch (error) {
    next(error);
  }
};

module.exports = { getSecurityLogs };
