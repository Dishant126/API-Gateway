import { RequestLog } from '../models/RequestLog.js';
import { ApiKey } from '../models/ApiKey.js';
import { asyncHandler } from '../middleware/errorHandler.js';

function resolveTimeRange(range) {
  const now = Date.now();
  switch (range) {
    case '1h':
      return { start: new Date(now - 60 * 60 * 1000), bucketFormat: '%H:%M', unit: 'minute', binSize: 5 };
    case '7d':
      return { start: new Date(now - 7 * 24 * 60 * 60 * 1000), bucketFormat: '%m-%d', unit: 'day', binSize: 1 };
    case 'all':
      return { start: new Date(0), bucketFormat: '%m-%d', unit: 'day', binSize: 1 };
    case '24h':
    default:
      return { start: new Date(now - 24 * 60 * 60 * 1000), bucketFormat: '%H:00', unit: 'hour', binSize: 1 };
  }
}

export const getDashboardAnalytics = asyncHandler(async (req, res) => {
  const range = req.query.range || '24h';
  const { start, unit, binSize } = resolveTimeRange(range);

  const matchStage = range === 'all' ? {} : { timestamp: { $gte: start } };

  const [
    outcomeStats,
    latencyStats,
    trafficSeriesRaw,
    serviceBreakdown,
    recentLogs,
    totalApiKeys,
    activeApiKeys,
  ] = await Promise.all([
    RequestLog.aggregate([
      { $match: matchStage },
      { $group: { _id: '$outcome', count: { $sum: 1 } } },
    ]),
    RequestLog.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: null,
          totalRequests: { $sum: 1 },
          avgLatencyMs: { $avg: '$latencyMs' },
          maxLatencyMs: { $max: '$latencyMs' },
        },
      },
    ]),
    RequestLog.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: {
            $dateTrunc: {
              date: '$timestamp',
              unit,
              binSize,
            },
          },
          total: { $sum: 1 },
          success: { $sum: { $cond: [{ $eq: ['$outcome', 'success'] }, 1, 0] } },
          blocked: { $sum: { $cond: [{ $eq: ['$outcome', 'blocked'] }, 1, 0] } },
          failed: {
            $sum: {
              $cond: [{ $in: ['$outcome', ['failed', 'unauthorized', 'not_found']] }, 1, 0],
            },
          },
          avgLatencyMs: { $avg: '$latencyMs' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    RequestLog.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: '$service',
          total: { $sum: 1 },
          success: { $sum: { $cond: [{ $eq: ['$outcome', 'success'] }, 1, 0] } },
          blocked: { $sum: { $cond: [{ $eq: ['$outcome', 'blocked'] }, 1, 0] } },
          failed: { $sum: { $cond: [{ $eq: ['$outcome', 'failed'] }, 1, 0] } },
          avgLatencyMs: { $avg: '$latencyMs' },
        },
      },
      { $sort: { total: -1 } },
    ]),
    RequestLog.find({}).sort({ timestamp: -1 }).limit(10).lean(),
    ApiKey.countDocuments({}),
    ApiKey.countDocuments({ isActive: true }),
  ]);

  const countsByOutcome = outcomeStats.reduce((acc, item) => {
    acc[item._id] = item.count;
    return acc;
  }, {});

  const totals = latencyStats[0] || { totalRequests: 0, avgLatencyMs: 0, maxLatencyMs: 0 };

  const summary = {
    totalRequests: totals.totalRequests || 0,
    successfulRequests: countsByOutcome.success || 0,
    blockedRequests: countsByOutcome.blocked || 0,
    unauthorizedRequests: countsByOutcome.unauthorized || 0,
    notFoundRequests: countsByOutcome.not_found || 0,
    failedRequests: countsByOutcome.failed || 0,
    avgLatencyMs: Math.round((totals.avgLatencyMs || 0) * 100) / 100,
    maxLatencyMs: Math.round((totals.maxLatencyMs || 0) * 100) / 100,
    totalApiKeys,
    activeApiKeys,
  };

  const trafficSeries = trafficSeriesRaw.map((point) => {
    const dt = new Date(point._id);
    const label =
      unit === 'day'
        ? dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
        : dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
    return {
      timestamp: dt.toISOString(),
      label,
      total: point.total,
      success: point.success,
      blocked: point.blocked,
      failed: point.failed,
      avgLatencyMs: Math.round((point.avgLatencyMs || 0) * 10) / 10,
    };
  });

  const formattedServices = serviceBreakdown.map((item) => ({
    service: item._id || 'unknown',
    total: item.total,
    success: item.success,
    blocked: item.blocked,
    failed: item.failed,
    avgLatencyMs: Math.round((item.avgLatencyMs || 0) * 10) / 10,
  }));

  res.json({
    success: true,
    range,
    summary,
    trafficSeries,
    serviceBreakdown: formattedServices,
    recentLogs,
  });
});

export const getRequestLogs = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const { search, service, method, outcome, statusCode, authType } = req.query;

  const filter = {};
  if (service) filter.service = service;
  if (method) filter.method = method.toUpperCase();
  if (outcome) filter.outcome = outcome;
  if (authType) filter.authType = authType;
  if (statusCode) filter.statusCode = Number.parseInt(statusCode, 10);
  if (search) {
    filter.$or = [
      { path: { $regex: search, $options: 'i' } },
      { userEmail: { $regex: search, $options: 'i' } },
      { apiKeyPrefix: { $regex: search, $options: 'i' } },
      { requestId: { $regex: search, $options: 'i' } },
      { errorMessage: { $regex: search, $options: 'i' } },
    ];
  }

  const [logs, total] = await Promise.all([
    RequestLog.find(filter)
      .sort({ timestamp: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    RequestLog.countDocuments(filter),
  ]);

  res.json({
    success: true,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
    data: logs,
  });
});

export const clearRequestLogs = asyncHandler(async (_req, res) => {
  const result = await RequestLog.deleteMany({});
  res.json({
    success: true,
    deletedCount: result.deletedCount,
    message: `Deleted ${result.deletedCount} request log(s)`,
  });
});
