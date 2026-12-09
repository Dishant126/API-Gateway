import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '';
const ENV_API_KEY = import.meta.env.VITE_GATEWAY_API_KEY || '';

export const TOKEN_STORAGE_KEY = 'user_gw_token';

// Lightweight listener so UI can optionally show the latest Gateway header telemetry
let telemetryListener = null;
export function onGatewayTelemetry(fn) {
  telemetryListener = fn;
  return () => {
    if (telemetryListener === fn) telemetryListener = null;
  };
}

export const gatewayClient = axios.create({
  baseURL: BASE_URL,
  timeout: 12000,
});

gatewayClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  } else if (ENV_API_KEY) {
    config.headers['x-api-key'] = ENV_API_KEY;
  }
  return config;
});

gatewayClient.interceptors.response.use(
  (response) => {
    if (telemetryListener && response.config?.url?.startsWith('/gateway')) {
      telemetryListener({
        path: response.config.url,
        status: response.status,
        service: response.headers['x-gateway-service'] || null,
        remaining: response.headers['x-ratelimit-remaining'] || null,
        limit: response.headers['x-ratelimit-limit'] || null,
        latencyMs: response.headers['x-upstream-latency-ms'] || null,
        requestId: response.headers['x-request-id'] || null,
      });
    }
    return response;
  },
  (error) => {
    const status = error.response?.status;
    if (status === 401 && !error.config?.url?.includes('/api/auth/')) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }

    if (status === 429) {
      const retry = error.response?.headers?.['retry-after'] || error.response?.data?.retryAfterSeconds || 5;
      error.friendlyMessage = `Rate limit exceeded. Please wait ${retry}s before trying again.`;
    } else if (status === 503 || status === 504 || status === 502) {
      error.friendlyMessage =
        error.response?.data?.error || 'Backend service is temporarily unavailable via API Gateway.';
    } else {
      error.friendlyMessage =
        error.response?.data?.error || error.message || 'Request failed through API Gateway.';
    }

    return Promise.reject(error);
  }
);

export const authApi = {
  register: (payload) => gatewayClient.post('/api/auth/register', payload),
  login: (payload) => gatewayClient.post('/api/auth/login', payload),
  me: () => gatewayClient.get('/api/auth/me'),
};

export const productsApi = {
  list: (params = {}) => gatewayClient.get('/gateway/products', { params }),
  getById: (id) => gatewayClient.get(`/gateway/products/${id}`),
};

export const ordersApi = {
  list: (params = {}) => gatewayClient.get('/gateway/orders', { params }),
  getById: (id) => gatewayClient.get(`/gateway/orders/${id}`),
  create: (payload) => gatewayClient.post('/gateway/orders', payload),
  update: (id, payload) => gatewayClient.put(`/gateway/orders/${id}`, payload),
};

export const usersApi = {
  list: (params = {}) => gatewayClient.get('/gateway/users', { params }),
  create: (payload) => gatewayClient.post('/gateway/users', payload),
  update: (id, payload) => gatewayClient.put(`/gateway/users/${id}`, payload),
};
