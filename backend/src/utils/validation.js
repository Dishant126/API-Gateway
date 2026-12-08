export const VALID_API_KEY_SCOPES = new Set([
  'users:read',
  'users:write',
  'products:read',
  'products:write',
  'orders:read',
  'orders:write',
]);

/**
 * Escape user-supplied search strings before passing to MongoDB $regex.
 */
export function escapeRegex(value = '') {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parse a bounded positive integer from query/input values.
 */
export function parseBoundedInt(value, fallback, min = 1, max = 100) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

/**
 * Resolve the required API key scope for a gateway service and HTTP method.
 */
export function getRequiredScope(serviceName, method) {
  if (!serviceName) return null;
  const action = ['GET', 'HEAD'].includes(method?.toUpperCase()) ? 'read' : 'write';
  return `${serviceName.toLowerCase()}:${action}`;
}
