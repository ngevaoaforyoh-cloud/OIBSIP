# Palash Pizza — Pizza Delivery

A responsive JavaScript MERN pizza ordering, inventory, and order tracking app for the Oasis Infobyte internship demonstration. The storefront includes a searchable menu, category and saved-pizza filters, product details, a local cart, a custom pizza builder, delivery checkout, saved profile addresses, order confirmation, and polling order history. Customers can pay with Cash on Delivery or an explicitly simulated online option. Simulated payments are demonstration records only; no real money is charged or transferred.

## Local setup

Requirements: Node.js 20.19+ (or 22.12+) and a MongoDB replica set because order creation and ingredient stock reservation use transactions.

1. Install packages from the project root: `npm --prefix server install` and `npm --prefix client install`.
2. Keep `server/.env` private. It is ignored by Git. The application requires `MONGO_URI` and a `JWT_SECRET` of at least 32 characters. If the MongoDB URI has no database path, the app defaults to `palash_pizza`; optionally set `MONGO_DB_NAME` to override that. Atlas DNS defaults to Google resolvers; optionally set `MONGODB_DNS_SERVERS` to a comma-separated resolver list. For email verification/reset flows, configure `EMAIL_USER`, `EMAIL_PASS`, and optionally `EMAIL_SERVICE`/`EMAIL_FROM`. Admin seeding requires `ADMIN_EMAIL` and a 12–128 character `ADMIN_PASSWORD`.
3. Run `npm run check:mongodb` for a read-only Node SRV, Mongoose authentication, database-selection, and ping check. It never prints the URI or credentials and does not write to the database.
4. `CURRENCY` defaults to `SLE` (Sierra Leone new leone). Existing catalogue price values are unchanged; no currency conversion is applied.
5. Optional: provision the admin with `npm run seed:admin` from the project root after MongoDB is available.
6. Run `npm run dev` from the root. The API is at `http://localhost:5000`, Vite is at `http://localhost:5173`; stop both with Ctrl+C. `client/.env.example` is optional because the client defaults to `http://localhost:5000/api`; set `VITE_API_URL` only for a different API URL.

Copy `server/.env.example` to initialize environment configuration if needed. Never put server credentials in `client/.env` or any `VITE_*` variable. For the local app, the session cookie is HttpOnly and SameSite=Strict; production cookies are Secure. `CLIENT_URL` controls credentialed CORS. `GET /api/health` reports process liveness and Mongo/SMTP configuration without revealing credentials.

## Database migration record

Migration 006 has been applied to the development database, as confirmed by the project maintainer. This entry records development status only; it does not imply that any production migration has been run.

## Payment and order behavior

- `cash_on_delivery`: the order is created as `cod_due`; payment is due on delivery. The order enters the kitchen queue.
- `simulated_online`: the order is created as `demo_paid` and visibly labeled “Demo payment (simulated)”. This is not a real transaction.
- The server computes all prices from inventory records, validates the selected payment method, and uses MongoDB transactions to reserve stock and create an order atomically.
- Client requests include an idempotency key; a unique per-user key and request fingerprint make retries return the original order instead of placing duplicates.
- Valid delivery statuses advance one step at a time: received → in kitchen → sent to delivery → delivered.

## API routes

### Authentication

- `POST /api/auth/register` — `{name,email,password}`; public sign-up always creates a customer.
- `GET /api/auth/verify-email/:token` and `POST /api/auth/resend-verification` — verify/resend email.
- `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout` — cookie session.
- `POST /api/auth/forgot-password` and `POST /api/auth/reset-password/:token` — password recovery.

### Catalogue, checkout, and admin

- `GET /api/inventory` — ingredient catalogue with stock and SLE prices.
- `GET /api/menu` — server-priced pizza recipes composed from current inventory.
- `POST /api/orders/payment` — authenticated cart `{pizzas:[{productId,quantity,ingredients?}],delivery:{name,phone,address,instructions},paymentMethod,idempotencyKey}`; method must be `cash_on_delivery` or `simulated_online`. The older custom ingredient request shape `{items:[{id,quantity}],paymentMethod,idempotencyKey}` is still accepted.
- `GET /api/orders` — customer's orders or all orders for admins.
- `PATCH /api/orders/:id/status` — admin-only, next valid delivery status.
- `PATCH /api/inventory/:id` — admin-only `{stock,threshold}`.
- `PATCH /api/auth/profile` — authenticated `{name,phone,savedAddresses,preferredPaymentMethod}`; saved addresses are limited to five.

Unknown JSON fields are rejected. Auth and checkout routes are rate limited. API errors do not return stack traces. The in-memory rate limiter is per process; use shared storage before horizontal scaling.

## Tests and manual verification

Run `npm test` from the project root. Node's built-in test runner covers auth/profile/cart validation, menu pricing, admin authorization, COD/demo checkout creation, idempotent retries, order transitions, CORS/health, and atomic stock update behavior. A MongoDB replica-set integration test exercises transaction-backed COD/demo order creation and contention; it runs only when `TEST_MONGO_URI` points to a disposable test replica set.

1. Start MongoDB as a replica set, configure `MONGO_URI`, then run `npm run dev`. Confirm `/api/health` responds and `GET /api/inventory` shows the seeded catalogue.
2. Configure `ADMIN_EMAIL`/`ADMIN_PASSWORD`, run `npm run seed:admin`, sign in, and verify `/admin` is available only to the admin.
3. If SMTP is configured, register a customer and test verification, resend, and password reset. These email features are optional for checkout testing.
4. Search/filter the menu, open product details, save a favourite, add multiple pizzas to the bag, change quantities, remove one, and build a custom pizza. Check product/cart/checkout prices use `Le` formatting.
5. Save a customer name, Sierra Leone phone number, preferred payment choice, and address in Account. Place a COD cart order, verify the confirmation summary, delivery details, order history, and admin kitchen list.
6. Place a simulated online order. Verify the explicit demo-only label, `demo_paid` status, order tracking, and the message that no real payment was processed.
7. Double-click Place Order or retry the same request and confirm one order and one stock deduction. Submit unsupported payment methods, prices, extra payload fields, invalid IDs, and unavailable stock; the server must reject them.
8. In admin, advance orders one status at a time, restock an ingredient, and check low-stock email alerts if SMTP is configured. Verify customer order tracking updates through polling.
9. For mobile/desktop review, use responsive browser widths and check the storefront, bottom navigation, product details, cart checkout, account, orders, and admin pages.

No third-party payment SDK, payment verification route, or webhook is used. Delivery fees are not currently configured or included in the order total; the checkout states this clearly instead of inventing a fee.
