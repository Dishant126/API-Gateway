# PulseGate — API Gateway & Rate Limiting System

A full-stack, microservices-based **API Gateway & Rate Limiting System** featuring a centralized Node.js/Express gateway, three independent backend microservices, **Redis-backed Sliding Window & Token Bucket** rate limiting, **MongoDB** request telemetry, an **Admin Control Plane Dashboard** (`:5173`), and a separate **User-Facing E-Commerce Storefront** (`:5174`).

---

## Architecture Overview

Every client request—whether from the **Admin Dashboard**, the **User Storefront**, or **Postman**—passes through the centralized API Gateway on port `5000`. Clients never talk directly to microservices (`5001`, `5002`, `5003`).

```text
┌────────────────────────────────────┐    ┌────────────────────────────────────┐
│   Admin Dashboard (PulseGate)      │    │   User Storefront (PulseStore)     │
│   React + Vite + Tailwind (:5173)  │    │   React + Vite + Tailwind (:5174)  │
└─────────────────┬──────────────────┘    └─────────────────┬──────────────────┘
                  │  Control Plane (/api/*)                 │  Store Traffic (/api/auth/* & /gateway/*)
                  └────────────────────┬────────────────────┘
                                       ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                         API Gateway (Port 5000)                              │
│                                                                              │
│  1. Request Logger      → Assigns X-Request-Id, tracks latency → MongoDB     │
│  2. Auth Middleware     → Verifies JWT Bearer OR SHA-256 API Key (x-api-key) │
│  3. Rate Limiter        → Atomic Redis Lua (Sliding Window / Token Bucket)   │
│  4. Proxy & Resilience  → Axios (validateStatus: () => true), Abort Timeout, │
│                           Circuit Breaker (CLOSED / OPEN / HALF_OPEN)        │
└───────────┬──────────────────────────┬──────────────────────────┬────────────┘
            │                          │                          │
            ▼                          ▼                          ▼
┌──────────────────────┐   ┌──────────────────────┐   ┌──────────────────────┐
│    User Service      │   │   Product Service    │   │    Order Service     │
│    Port 5001         │   │   Port 5002          │   │    Port 5003         │
│    /users/*          │   │   /products/*        │   │    /orders/*         │
└──────────┬───────────┘   └──────────┬───────────┘   └──────────┬───────────┘
           │                          │                          │
           └──────────────────────────┼──────────────────────────┘
                                      ▼
                    ┌───────────────────────────────────┐
                    │   MongoDB (27017) & Redis (6379)  │
                    └───────────────────────────────────┘
```

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **API Gateway** | Node.js, Express.js, Axios (`validateStatus: () => true`), Helmet, CORS |
| **Authentication** | JWT (`jsonwebtoken`), `bcryptjs`, SHA-256 Hashed API Keys |
| **Rate Limiting** | Redis (`ioredis`) with atomic Lua scripts + automatic in-memory fallback |
| **Database** | MongoDB + Mongoose ODM |
| **Microservices** | 3 standalone Express apps (`user-service`, `product-service`, `order-service`) |
| **Admin Dashboard** | React 18, Vite, Tailwind CSS, Recharts, Lucide Icons (`localhost:5173`) |
| **User Frontend** | React 18, Vite, Tailwind CSS, Axios (`localhost:5174`) |
| **Testing** | Node.js built-in test runner (`node --test`), Postman Collection v2.1 |

---

## Core Features

### 1. Authentication & API Key Management
- **JWT Auth**: Registration, login, and protected routes via `Authorization: Bearer <token>`.
- **API Keys**: Generate `gw_live_...` keys shown once on creation, stored as **SHA-256 hashes** in MongoDB (`ApiKey` model), with instant revocation/activation, expiry support, and per-key rate-limit overrides.
- **Unauthorized Access**: Missing, invalid, expired, or revoked credentials return structured `401 Unauthorized` or `403 Forbidden` JSON responses and are logged.

### 2. Centralized Routing & Microservices
- `/gateway/users/*` → **User Service (`5001`)** — full CRUD (`GET`, `POST`, `PUT`, `DELETE`) on user directory profiles.
- `/gateway/products/*` → **Product Service (`5002`)** — full CRUD on product catalog, SKUs, stock status, and INR pricing.
- `/gateway/orders/*` → **Order Service (`5003`)** — full CRUD on customer orders with server-side `totalAmount` calculation.
- Unregistered gateway routes (e.g. `/gateway/unknown`) return `404 Not Found`.

### 3. Redis Rate Limiting (Sliding Window & Token Bucket)
- Implemented using **atomic Redis Lua scripts** in [redis.js](backend/src/config/redis.js):
  - **Sliding Window Log (`ZSET`)**: Exact timestamp window tracking.
  - **Token Bucket (`HASH`)**: Configurable bucket capacity and continuous token refill rate.
- **Policy Precedence**: Per-API-Key Override → Per-Service Rule → Global Default Rule.
- **Standard Response Headers**:
  - `X-RateLimit-Limit`
  - `X-RateLimit-Remaining`
  - `X-RateLimit-Reset`
  - `X-RateLimit-Policy`
  - `X-RateLimit-Backend` (`redis` or `memory-fallback`)
  - `Retry-After` (on HTTP `429 Too Many Requests`)

### 4. Request Logging & Telemetry
- Every request hitting `/gateway/*` (including `2xx`, `401/403`, `404`, `429`, and `5xx`) is recorded via `res.on('finish')` into MongoDB (`RequestLog`) with endpoint, HTTP method, status code, outcome, latency (`ms`), client IP, user/API key prefix, and error reason.

### 5. Failure Handling & Circuit Breaker
- **Configurable Timeouts**: `GATEWAY_TIMEOUT_MS` (or `x-gateway-timeout` header) aborts slow upstream calls and returns `504 Gateway Timeout`.
- **Service Unavailable Detection**: Connection failures (`ECONNREFUSED`) return `503 Service Unavailable` without crashing the gateway.
- **Circuit Breaker**: Automatically opens after consecutive failures (`CIRCUIT_BREAKER_THRESHOLD`), fast-failing during outage windows and probing via `HALF_OPEN` after `CIRCUIT_BREAKER_RESET_MS`.
- **Health Monitoring**: Periodic probes on each microservice's `/health` endpoint plus MongoDB and Redis latency checks.

### 6. Two Independent React Applications
- **Admin Dashboard (`localhost:5173`)**:
  - Real-time KPI cards, Recharts traffic & service analytics, live filterable Request Logs modal inspector, API Key manager, Sliding Window / Token Bucket policy editor, live Redis bucket inspector, Service Health monitor, and built-in **API Playground** with **10x Rapid Burst Testing**.
- **User Storefront (`localhost:5174`)**:
  - Separate e-commerce client UI (**PulseStore**) with Registration/Login, Hero & Product Grid with search/category/stock filters, Product Details, persistent Shopping Cart, Checkout (`POST /gateway/orders`), Order History & Cancellation, User Profile sync (`/gateway/users`), and prices formatted in **INR (`Rs.`)**.

---

## Project Structure

```text
API Gateway/
├── .env.example                     # Root environment variable template
├── docker-compose.yml               # Redis 7 & MongoDB 7 containers
├── package.json                     # Workspace scripts (dev, dev:all, seed, test, build)
├── postman/
│   └── API-Gateway-System.postman_collection.json
├── backend/
│   ├── .env.example
│   ├── package.json
│   ├── src/
│   │   ├── config/                  # env.js, database.js, redis.js (Lua scripts)
│   │   ├── controllers/             # auth, apiKey, rateLimit, analytics, service
│   │   ├── gateway/                 # proxyRouter.js (Axios), serviceRegistry.js
│   │   ├── middleware/              # authMiddleware, rateLimiter, requestLogger, errorHandler
│   │   ├── models/                  # User, ApiKey, RequestLog, RateLimitConfig, ServiceUser, Product, Order
│   │   ├── routes/                  # Control-plane routes (/api/*)
│   │   ├── scripts/seed.js          # Seeds users, API keys, configs, products (INR), orders, logs
│   │   ├── services/                # Standalone User, Product, Order microservices
│   │   └── server.js                # API Gateway entrypoint (Port 5000)
│   └── tests/
│       └── gateway.integration.test.js
├── frontend/                        # Admin Dashboard (Port 5173)
│   ├── vite.config.js
│   └── src/
│       ├── components/              # Layout, Modal, StatCard, StatusBadge, Toast
│       ├── context/                 # AuthContext, ThemeContext
│       ├── pages/                   # Overview, RequestLogs, ApiKeys, RateLimits, Services, Playground, Auth
│       └── services/api.js
└── user-frontend/                   # User-Facing E-Commerce Client (Port 5174)
    ├── .env.example
    ├── vite.config.js
    └── src/
        ├── components/              # Navbar, Footer, ProductVisual
        ├── context/                 # AuthContext, CartContext, ToastContext
        ├── pages/                   # Home, ProductDetail, Cart, Checkout, Orders, OrderDetail, Profile, Auth
        ├── services/api.js
        └── utils/currency.js        # formatINR helper (Rs.)
```

---

## Getting Started

### Prerequisites
- **Node.js** `v18+` (tested on `v20.20.2`)
- **MongoDB** running on `127.0.0.1:27017`
- **Redis** running on `127.0.0.1:6379` *(optional fallback to in-memory if Redis is offline, or start via Docker)*

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Environment Variables
```bash
cp backend/.env.example backend/.env
cp user-frontend/.env.example user-frontend/.env
```
*(Update `JWT_SECRET`, `MONGODB_URI`, or `REDIS_URL` in `backend/.env` if needed.)*

### 3. Start Redis (Optional via Docker)
```bash
docker compose up -d redis
```

### 4. Seed Demo Data
```bash
npm run seed
```
Seeded accounts & keys:
- **Admin Dashboard Login**: `admin@gateway.dev` / `Password123!` (`Dishant Bajaj (Admin)`)
- **User Storefront Login**: `dev@gateway.dev` / `Password123!` (`Dishant Bajaj`)
- **Demo API Key**: `gw_live_demo_admin_key_1234567890abcdef12345678`
- **Burst Test Key (`5 req / 30s`)**: `gw_live_strict_burst_test_9876543210fedcba9876`

### 5. Run the Full System
Start Gateway + all 3 Microservices + Admin Dashboard + User Storefront together:
```bash
npm run dev:all
```
Or start them separately:
```bash
npm run dev          # Gateway (5000) + 3 Services (5001-5003) + Admin Dashboard (5173)
npm run dev:user     # User Storefront (5174)
```

| Application | URL |
| :--- | :--- |
| **Admin Dashboard (PulseGate)** | http://localhost:5173 |
| **User Storefront (PulseStore)** | http://localhost:5174 |
| **API Gateway** | http://localhost:5000 |
| **User / Product / Order Services** | `127.0.0.1:5001` / `5002` / `5003` |

---

## API Endpoints Reference

### Control Plane (`/api/*`)
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register a new user and return JWT |
| `POST` | `/api/auth/login` | Public | Authenticate user and return JWT |
| `GET` | `/api/auth/me` | JWT | Fetch current user profile |
| `GET/POST` | `/api/keys` | JWT | List or generate API keys |
| `PUT/DELETE` | `/api/keys/:id` | JWT | Revoke/edit per-key limits or delete key |
| `GET` | `/api/rate-limits` | JWT | View global & per-service rate limit rules |
| `PUT` | `/api/rate-limits/:key` | Admin JWT | Update Sliding Window / Token Bucket rules |
| `GET/POST` | `/api/rate-limits/redis/buckets`, `/reset` | JWT / Admin | Inspect or reset active Redis keys |
| `GET` | `/api/analytics/dashboard`, `/logs` | JWT | Dashboard KPIs, charts, and paginated logs |
| `GET/POST` | `/api/services/health`, `/refresh` | JWT | Live MongoDB, Redis, and service health |

### Gateway Data Plane (`/gateway/*`)
Requires either `Authorization: Bearer <JWT>` or `x-api-key: <API_KEY>`:
- `GET | POST | PUT | DELETE` `/gateway/users` (`/:id`)
- `GET | POST | PUT | DELETE` `/gateway/products` (`/:id`)
- `GET | POST | PUT | DELETE` `/gateway/orders` (`/:id`)
- Append `?delay=6000` (or send `x-gateway-timeout: 500`) to test **`504 Gateway Timeout`** handling.

---

## Testing & Postman

- **Run Automated Integration Tests**:
  ```bash
  npm test
  ```
  Covers `/health`, JWT auth, API key creation & revocation (`403`), unauthorized rejection (`401`), CRUD routing across all 3 microservices, `404` invalid route, Sliding Window & Token Bucket `429` enforcement, `504` timeout, `503` service down, and analytics logging.
- **Postman Collection**: Import [API-Gateway-System.postman_collection.json](postman/API-Gateway-System.postman_collection.json) into Postman and execute **Login Admin** first to populate `{{jwtToken}}`.
- **Production Build Check**:
  ```bash
  npm run build
  ```
