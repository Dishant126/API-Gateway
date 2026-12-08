import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

export const apiClient = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('gw_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !err.config?.url?.includes('/api/auth/login')) {
      localStorage.removeItem('gw_token');
      if (window.location.pathname !== '/login' && window.location.pathname !== '/register') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(err);
  }
);

export const authApi = {
  login: (data) => apiClient.post('/api/auth/login', data),
  register: (data) => apiClient.post('/api/auth/register', data),
  me: () => apiClient.get('/api/auth/me'),
};

export const analyticsApi = {
  getDashboard: (range = '24h') => apiClient.get('/api/analytics/dashboard', { params: { range } }),
  getLogs: (params) => apiClient.get('/api/analytics/logs', { params }),
  clearLogs: () => apiClient.delete('/api/analytics/logs'),
};

export const apiKeysApi = {
  list: () => apiClient.get('/api/keys'),
  create: (data) => apiClient.post('/api/keys', data),
  update: (id, data) => apiClient.put(`/api/keys/${id}`, data),
  remove: (id) => apiClient.delete(`/api/keys/${id}`),
};

export const rateLimitsApi = {
  list: () => apiClient.get('/api/rate-limits'),
  update: (key, data) => apiClient.put(`/api/rate-limits/${encodeURIComponent(key)}`, data),
  getRedisBuckets: () => apiClient.get('/api/rate-limits/redis/buckets'),
  resetRedisBuckets: (key) => apiClient.post('/api/rate-limits/redis/reset', key ? { key } : {}),
};

export const servicesApi = {
  getHealth: () => apiClient.get('/api/services/health'),
  refreshAll: () => apiClient.post('/api/services/refresh'),
  refreshOne: (name) => apiClient.post(`/api/services/${name}/refresh`),
  resetCircuit: (name) => apiClient.post(`/api/services/${name}/reset-circuit`),
};

export async function executeGatewayCall({
  method,
  path,
  authMode,
  apiKey,
  jwtToken,
  body,
  timeoutHeaderMs,
}) {
  const headers = { 'Content-Type': 'application/json' };
  if (authMode === 'api_key' && apiKey) {
    headers['x-api-key'] = apiKey.trim();
  } else if (authMode === 'jwt' && jwtToken) {
    headers.Authorization = `Bearer ${jwtToken.trim()}`;
  }
  if (timeoutHeaderMs) {
    headers['x-gateway-timeout'] = String(timeoutHeaderMs);
  }

  const startedAt = performance.now();
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: ['POST', 'PUT', 'PATCH'].includes(method) && body ? body : undefined,
  });
  const elapsedMs = Math.round(performance.now() - startedAt);
  const raw = await res.text();
  let parsedBody = raw;
  try {
    parsedBody = JSON.parse(raw);
  } catch {
    // leave text
  }

  const rateLimitHeaders = {
    limit: res.headers.get('X-RateLimit-Limit'),
    remaining: res.headers.get('X-RateLimit-Remaining'),
    reset: res.headers.get('X-RateLimit-Reset'),
    policy: res.headers.get('X-RateLimit-Policy'),
    backend: res.headers.get('X-RateLimit-Backend'),
    retryAfter: res.headers.get('Retry-After'),
    service: res.headers.get('X-Gateway-Service'),
    upstreamLatency: res.headers.get('X-Upstream-Latency-Ms'),
    requestId: res.headers.get('X-Request-Id'),
  };

  return {
    status: res.status,
    ok: res.ok,
    elapsedMs,
    headers: rateLimitHeaders,
    data: parsedBody,
  };
}
