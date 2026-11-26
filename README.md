# Ecom API

REST E-Commerce backend API built with Node.js, Express 5, and MongoDB/Mongoose.

## Tech Stack

- **Runtime:** Node.js (CommonJS)
- **Framework:** Express 5 (`express`)
- **Database & ODM:** MongoDB with Mongoose (`mongoose`)
- **Authentication & Security:** JWT (`jsonwebtoken`), password hashing (`bcryptjs`), route rate limiting (`express-rate-limit`)
- **Logging & Configuration:** HTTP request logging (`morgan`), environment variables (`dotenv`)

## Implemented Features

- **Authentication & Role-Based Authorization:** Customer registration, login, JWT Bearer authentication (`protect`), and role-based access control (`authorize("admin")`) for `customer` and `admin` roles, plus active-account checks.
- **User Management:** Authenticated user profile retrieval (`GET /api/users/me`), admin listing of all users without password hashes, and admin user activation/deactivation (with self-modification protection).
- **Nested Categories:** Public flat listing and nested category tree (`children` hierarchy), admin creation/update/deletion, circular-reference and self-parent prevention, and delete guards when child categories or products exist.
- **Product Management & Discovery:** Public listing of active products with regex-escaped search (`name`, `description`, `sku`), category filtering (automatically including all active descendant categories), price range filtering (`minPrice`, `maxPrice`), sorting, and pagination; plus admin product CRUD.
- **Order Processing & Transactional Stock Management:** Customer order placement inside a MongoDB transaction (`session.withTransaction`) with duplicate-item merging, active product verification, sale-price resolution, and atomic conditional stock deduction (`stock >= quantity`). Includes customer order history and admin order listing/filtering.
- **Order Lifecycle & Stock Restoration:** Admin order status updates enforcing allowed state transitions (`Pending` → `Confirmed` / `Cancelled`, `Confirmed` → `Processing` / `Cancelled`, `Processing` → `Shipped` / `Cancelled`, `Shipped` → `Delivered`), restoring product stock inside a MongoDB transaction when an order is cancelled.
- **Centralized Error Handling:** Unified JSON error responses for Mongoose `ValidationError`, `CastError` (invalid ObjectId), MongoDB duplicate key errors (`11000`), malformed JSON request bodies, and uncaught errors (with stack traces exposed only when `NODE_ENV=development`).
- **Rate Limiting & Request Logging:** Auth endpoints under `/api/auth` are limited to 10 requests per 15-minute window via `express-rate-limit` (`draft-8` standard headers), and all HTTP requests are logged with `morgan("dev")`.

## Project Structure

```text
ecom-api/
├── src/
│   ├── config/
│   │   ├── database.js            # Mongoose connection setup
│   │   └── dns.js                 # Sets DNS servers (8.8.8.8, 8.8.4.4)
│   ├── controllers/
│   │   ├── authController.js      # Register and login handlers
│   │   ├── categoryController.js  # Category CRUD and tree builder
│   │   ├── orderController.js     # Order placement, queries, and status transitions
│   │   ├── productController.js   # Product search/filter/sort/paginate and CRUD
│   │   └── userController.js      # Profile, user listing, and status updates
│   ├── middleware/
│   │   ├── authMiddleware.js      # JWT verification (protect) and RBAC (authorize)
│   │   ├── errorMiddleware.js     # Centralized Express error handler
│   │   └── rateLimitMiddleware.js # Rate limiter for /api/auth
│   ├── models/
│   │   ├── Category.js            # Category schema with parent reference
│   │   ├── Order.js               # Order and embedded orderItem schemas
│   │   ├── Product.js             # Product schema with SKU, pricing, stock, status
│   │   └── User.js                # User schema with role and isActive
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── categoryRoutes.js
│   │   ├── orderRoutes.js
│   │   ├── productRoutes.js
│   │   └── userRoutes.js
│   ├── scripts/
│   │   └── seedAdmin.js           # Standalone admin user seed script
│   ├── utils/
│   │   └── asyncHandler.js        # Async route wrapper utility
│   ├── app.js                     # Express app, middleware, and route mounting
│   └── server.js                  # Entry point (loads DNS/env, connects DB, starts server)
├── .env.example
├── ecom-api.postman_collection.json
└── package.json
```

## Prerequisites

- **Node.js** (v18+ recommended) and **npm**
- **MongoDB** configured as a **replica set** (for example, MongoDB Atlas or a local replica set). This is required because order placement (`POST /api/orders`) and order status updates (`PATCH /api/orders/:id/status`) use `mongoose.startSession()` and `session.withTransaction()`.

> **Note on DNS:** [src/config/dns.js](src/config/dns.js) configures Node's DNS resolver to `["8.8.8.8", "8.8.4.4"]` at startup (both in [src/server.js](src/server.js) and [src/scripts/seedAdmin.js](src/scripts/seedAdmin.js)) to support SRV hostname resolution (e.g., `mongodb+srv://`).

## Setup & Installation

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Configure environment variables:**

   Copy `.env.example` to `.env` and fill in your values (never commit `.env`):

   ```bash
   cp .env.example .env
   ```

   | Variable | Required | Default | Description |
   | --- | --- | --- | --- |
   | `PORT` | No | `5000` | Port the HTTP server listens on |
   | `NODE_ENV` | No | — | Set to `development` to include `stack` in error responses |
   | `MONGODB_URI` | Yes | — | MongoDB connection string (replica set required for transactions) |
   | `JWT_SECRET` | Yes | — | Secret key used to sign and verify JWT tokens |
   | `JWT_EXPIRES_IN` | No | `1d` | Token expiration passed to `jsonwebtoken` |
   | `ADMIN_NAME` | Seed only | `Admin` | Display name for the seeded admin account |
   | `ADMIN_EMAIL` | Seed only | — | Email for the seeded admin account |
   | `ADMIN_PASSWORD` | Seed only | — | Password for the seeded admin account (minimum 12 characters) |

3. **Seed an initial admin user (optional):**

   Ensure `MONGODB_URI`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` (at least 12 characters) are set in `.env`, then run:

   ```bash
   node src/scripts/seedAdmin.js
   ```

4. **Start the server:**

   ```bash
   # Development (with nodemon)
   npm run dev

   # Production
   npm start
   ```

   The API will be available at `http://localhost:5000` (or the configured `PORT`).

## Authentication & Authorization

- Protected endpoints require an `Authorization` header with a Bearer token:

  ```text
  Authorization: Bearer <token>
  ```

- Tokens are issued on `POST /api/auth/register` (always creates a `customer` account) and `POST /api/auth/login`.
- Deactivated users (`isActive: false`) receive `403 Forbidden` on login and on any protected route.
- Endpoints marked **Admin** require `role: "admin"` (`403 Forbidden` otherwise).

## Rate Limiting & Error Responses

- **Auth Rate Limiter:** `/api/auth/*` allows **10 requests per 15 minutes** per client. Exceeding the limit returns HTTP `429`:

  ```json
  {
    "success": false,
    "message": "Too many authentication attempts. Please try again later."
  }
  ```

- **Error Format:** Errors return JSON with `success: false` and `message` (plus `stack` when `NODE_ENV=development`):

  ```json
  {
    "success": false,
    "message": "Error description"
  }
  ```

## API Endpoints

Base URL: `http://localhost:5000`

### Health Check

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Returns API health status (`{ success: true, message: "Ecom API is running!" }`) |

---

### Authentication (`/api/auth`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register a new `customer` account and receive a JWT |
| `POST` | `/api/auth/login` | Public | Authenticate an active user and receive a JWT |

**Register (`POST /api/auth/register`)**
- Body: `name` (required), `email` (required, valid email), `password` (required, min 8 characters).
- Responses: `201 Created`, `400 Bad Request`, `409 Conflict` (email already registered).

**Login (`POST /api/auth/login`)**
- Body: `email` (required), `password` (required).
- Responses: `200 OK`, `400 Bad Request`, `401 Unauthorized`, `403 Forbidden` (account deactivated).

---

### Users (`/api/users`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/users/me` | Customer / Admin | Get the authenticated user's profile |
| `GET` | `/api/users` | Admin | List all users (passwords excluded) |
| `PATCH` | `/api/users/:id/status` | Admin | Activate or deactivate a user account |

**Update User Status (`PATCH /api/users/:id/status`)**
- Body: `{ "isActive": false }` (`isActive` must be a boolean).
- Admins cannot change their own `isActive` status (`400 Bad Request`).

---

### Categories (`/api/categories`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/categories` | Public | List all active categories sorted by `name` ascending |
| `GET` | `/api/categories/tree` | Public | Return active categories as a nested tree (`children` arrays) |
| `POST` | `/api/categories` | Admin | Create a category (optional `parent` category ID) |
| `PATCH` | `/api/categories/:id` | Admin | Update category fields (`name`, `description`, `parent`, `isActive`) |
| `DELETE` | `/api/categories/:id` | Admin | Delete a category if it has no child categories or products |

**Create Category (`POST /api/categories`)**
- Body: `name` (required), `description` (optional), `parent` (optional ObjectId or `null`).

**Update Category (`PATCH /api/categories/:id`)**
- Body (partial): `name`, `description`, `parent` (`null` or `""` moves to root), `isActive` (boolean).
- Rejects self-parenting and circular ancestor/descendant relationships (`400 Bad Request`).

**Delete Category (`DELETE /api/categories/:id`)**
- Rejects deletion (`400 Bad Request`) if any category references it as `parent` or any product references it as `category`.

---

### Products (`/api/products`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/products` | Public | List active products with search, filtering, sorting, and pagination |
| `GET` | `/api/products/:id` | Public | Get a single active product by ID |
| `POST` | `/api/products` | Admin | Create a new product |
| `PATCH` | `/api/products/:id` | Admin | Update product fields (`name`, `description`, `price`, `salePrice`, `stock`, `category`, `status`) |
| `DELETE` | `/api/products/:id` | Admin | Permanently delete a product |

**Query Parameters for `GET /api/products`:**
- `search` — Case-insensitive match against `name`, `description`, or `sku`.
- `category` — Category ID; includes products belonging to that category and all active descendant categories (`404` if not found).
- `minPrice` / `maxPrice` — Non-negative numbers with `minPrice <= maxPrice`.
- `sort` — One of: `newest` (default), `oldest`, `price_asc`, `price_desc`, `name_asc`, `name_desc`.
- `page` — Positive integer (default `1`).
- `limit` — Positive integer, max `100` (default `10`).

**Create Product (`POST /api/products`)**
- Required: `name`, `sku` (unique, stored uppercase), `price` (`>= 0`), `category` (must be an active category ID).
- Optional: `description`, `salePrice` (`null` or `>= 0` and strictly `< price`), `stock` (non-negative integer, default `0`).

**Update Product (`PATCH /api/products/:id`)**
- Updatable fields: `name`, `description`, `price`, `salePrice`, `stock`, `category`, `status` (`"active"` or `"inactive"`). `sku` cannot be updated through this endpoint.

---

### Orders (`/api/orders`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/orders` | Customer / Admin | Place an order (atomic stock deduction via MongoDB transaction) |
| `GET` | `/api/orders/my-orders` | Customer / Admin | List orders belonging to the logged-in user (newest first) |
| `GET` | `/api/orders/my-orders/:id` | Customer / Admin | Get a single order belonging to the logged-in user |
| `GET` | `/api/orders` | Admin | List all orders with optional `status` filter and pagination |
| `PATCH` | `/api/orders/:id/status` | Admin | Transition order status (restores stock on `Cancelled`) |

**Place Order (`POST /api/orders`)**
- Body:
  ```json
  {
    "items": [
      { "product": "<productId>", "quantity": 2 }
    ]
  }
  ```
- Duplicate product entries in `items` are merged by summing quantities.
- Only `active` products with sufficient `stock` can be ordered.
- `unitPrice` uses `salePrice` if set (`!== null`) and lower than `price`; otherwise `price`.

**Query Parameters for `GET /api/orders` (Admin):**
- `status` — Optional filter: `Pending`, `Confirmed`, `Processing`, `Shipped`, `Delivered`, `Cancelled`.
- `page` — Positive integer (default `1`).
- `limit` — Positive integer, max `100` (default `10`).

**Allowed Status Transitions (`PATCH /api/orders/:id/status`):**
- `Pending` → `Confirmed` or `Cancelled`
- `Confirmed` → `Processing` or `Cancelled`
- `Processing` → `Shipped` or `Cancelled`
- `Shipped` → `Delivered`
- `Delivered` → *(terminal state)*
- `Cancelled` → *(terminal state)*

Transitioning to `Cancelled` atomically restores each item's `quantity` back to `Product.stock` within the same MongoDB transaction.

## Postman Collection

An importable Postman Collection v2.1.0 file is included at [ecom-api.postman_collection.json](ecom-api.postman_collection.json).

1. Open Postman and click **Import**.
2. Select `ecom-api.postman_collection.json`.
3. Adjust the collection variable `baseUrl` if your server is not running on `http://localhost:5000`.
4. Run **Auth → Login Admin** (after seeding an admin) and/or **Auth → Register Customer** / **Login Customer**. Collection test scripts automatically store the returned JWTs into `adminToken` and `customerToken`, and capture created resource IDs (`parentCategoryId`, `categoryId`, `productId`, `orderId`).

## Testing

No automated test suite is configured in `package.json` (`npm test` exits with the default `"Error: no test specified"` placeholder). Endpoint behavior was verified manually against the running API.
