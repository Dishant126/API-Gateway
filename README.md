# API Gateway & Rate Limiting System (PulseGate)

A full-stack, production-structured **API Gateway & Rate Limiting System** built with **Node.js, Express, MongoDB, Redis, React, Vite, and Tailwind CSS**.

The gateway sits between clients and three independent backend microservices (**User Service**, **Product Service**, and **Order Service**) to handle authentication, dynamic routing, atomic Redis rate limiting, request telemetry logging, and downstream failure resilience.

---

## Architecture

```
Client / Dashboard / Postman
          │
          ▼  (HTTP + JWT or x-api-key)
┌──────────────────────────────────────────────────────────┐
│                 API Gateway (Port 5000)                  │
│  1. Request Logger (requestId, latency, MongoDB audit)   │
│  2. Auth Middleware (JWT Bearer or SHA-256 API Key)      │
│  3. Redis Rate Limiter (Sliding Window & Token Bucket)   │
│  4. Proxy Router + Circuit Breaker + Abort Timeout       │
└───────┬─────────────────────┬─────────────────────┬──────┘
        │                     │                     │
        ▼                     ▼                     ▼
 User Service          Product Service        Order Service
 (Port 5001)             (Port 5002)           (Port 5003)
        │                     │                     │
        └─────────────────────┴─────────────────────┘
                              │
                    MongoDB + Redis (6379)
```

---

## Core Features

1. **Authentication (`JWT` + `API Keys`)**
   - User registration & login (`bcrypt` password hashing + `jsonwebtoken`).
   - API key generation (`gw_live_...`), SHA-256 hashed storage, revocation/activation, expiry, and per-key rate-limit overrides.
   - Structured `401 Unauthorized` / `403 Forbidden` responses.
2. **Centralized API Request Routing**
   - Routes `/gateway/users/*` -> User Service (`5001`)
   - Routes `/gateway/products/*` -> Product Service (`5002`)
   - Routes `/gateway/orders/*` -> Order Service (`5003`)
   - Full `GET`, `POST`, `PUT`, `DELETE` support and `404` handling for unregistered routes.
3. **Redis Rate Limiting**
   - Atomic Lua implementations for both **Sliding Window Log** (`ZSET`) and **Token Bucket** (`HASH`).
   - Enforced per API key, per user, or per IP, with global, per-service, and per-key rules.
   - Standard headers on every response: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, `X-RateLimit-Policy`, `X-RateLimit-Backend`, and `Retry-After` on HTTP `429`.
4. **Request Logging & Analytics**
   - Persists every gateway request (success, 429 blocked, 401/403 unauthorized, 404 not found, 502/503/504 failed) with method, path, service, status, identity, and latency in MongoDB.
5. **Failure Handling & Circuit Breaker**
   - Configurable proxy timeouts (`GATEWAY_TIMEOUT_MS` or `x-gateway-timeout`) returning `504 Gateway Timeout`.
   - Unavailable downstream detection (`ECONNREFUSED`) returning `503 Service Unavailable`.
   - Per-service circuit breaker (`CLOSED` -> `OPEN` -> `HALF_OPEN`) and periodic health checks.
6. **SaaS Admin Dashboard (`React + Tailwind CSS`)**
   - Dark/Light theme, KPI cards, Recharts traffic & microservice graphs, live request logs inspector, API key manager, Redis bucket inspector, service health monitor, and built-in **API Playground** with 10x burst testing.

---

## Project Structure

```
API Gateway/
├── .env.example
├── docker-compose.yml
├── package.json
├── postman/
│   └── API-Gateway-System.postman_collection.json
├── backend/
│   ├── .env.example
│   ├── package.json
│   ├── src/
│   │   ├── config/          # env, MongoDB, Redis + Lua scripts
│   │   ├── controllers/     # auth, apiKey, rateLimit, analytics, service controllers
│   │   ├── gateway/         # serviceRegistry (health + circuit breaker), proxyRouter
│   │   ├── middleware/      # authMiddleware, rateLimiter, requestLogger, errorHandler
│   │   ├── models/          # User, ApiKey, RequestLog, RateLimitConfig, ServiceUser, Product, Order
│   │   ├── routes/          # Express control-plane routes
│   │   ├── scripts/seed.js  # Demo data seeder
│   │   ├── services/        # Standalone User, Product, Order microservices
│   │   └── server.js        # API Gateway entrypoint
│   └── tests/               # Integration test suite
└── frontend/
    ├── index.html
    ├── package.json
    └── src/
        ├── components/      # Layout, Modal, StatCard, StatusBadge, Toast
        ├── context/         # AuthContext, ThemeContext
        ├── pages/           # Overview, Logs, ApiKeys, RateLimits, Services, Playground, Auth
        └── services/api.js  # Axios client + gateway playground caller
```

---

## Prerequisites

- **Node.js** `v18+` (tested on `v20.20.2`)
- **MongoDB** running locally on `127.0.0.1:27017`
- **Redis** running locally on `127.0.0.1:6379` (or start with Docker: `docker compose up -d redis`)

---

## Setup & Execution

### 1. Install all dependencies
```bash
npm run install:all
```

### 2. Configure environment variables
Copy `backend/.env.example` to `backend/.env` (already created for local development, update secrets for production):
```bash
cp backend/.env.example backend/.env
```

### 3. Ensure MongoDB and Redis are running
If you use Docker for Redis (or both):
```bash
docker compose up -d redis
```

### 4. Seed demo users, API keys, and microservice data
```bash
npm run seed
```
Seeded credentials:
- **Admin**: `admin@gateway.dev` / `Password123!`
- **Developer**: `dev@gateway.dev` / `Password123!`
- **Demo API Key**: `gw_live_demo_admin_key_1234567890abcdef12345678`
- **Burst Test API Key (5 req / 30s)**: `gw_live_strict_burst_test_9876543210fedcba9876`

### 5. Run the full stack (Gateway + 3 Microservices + React Dashboard)
```bash
npm run dev
```
- **Frontend Dashboard**: `http://localhost:5173`
- **API Gateway**: `http://localhost:5000`
- **User Service**: `http://127.0.0.1:5001`
- **Product Service**: `http://127.0.0.1:5002`
- **Order Service**: `http://127.0.0.1:5003`

### 6. Run automated integration tests
```bash
npm test
```

### 7. Postman Testing
Import `postman/API-Gateway-System.postman_collection.json` into Postman and run **Login Admin** first to populate `{{jwtToken}}`.
