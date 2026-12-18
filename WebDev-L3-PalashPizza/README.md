# Palash Pizza — Pizza Delivery

Palash Pizza is a responsive JavaScript MERN-stack pizza ordering, inventory management, and order-tracking application developed for the Oasis Infobyte Student Internship Program (OIBSIP).

The application allows customers to explore pizzas, build custom pizzas, manage their accounts, place orders, and track deliveries. Administrators can manage inventory and monitor customer orders.

## Features

### Customer Features

- Responsive pizza storefront.

- Searchable pizza menu and category filters.

- Product details and saved favourites.

- Custom pizza builder.

- Shopping cart and quantity management.

- Delivery checkout.

- Customer profiles and saved addresses.

- Order confirmation and order history.

- Live order-status updates.

- Customer registration and login.

- Email verification and password recovery.

### Administrator Features

- Secure administrator authentication.

- Inventory management.

- Stock threshold monitoring.

- Order management and status updates.

- Low-stock notifications.

### Payment Options

- Cash on Delivery (COD).

- Simulated online payment for demonstration purposes.

**Important:** Simulated payments are demonstration records only. No real money is charged or transferred.

## Technology Stack

| Component | Technology |

|---|---|

| Frontend | React |

| Build Tool | Vite |

| Styling | Tailwind CSS |

| Backend | Node.js and Express |

| Database | MongoDB Atlas |

| ODM | Mongoose |

| Authentication | JWT and HttpOnly cookies |

| Email Service | Brevo Transactional Email API |

| Deployment | Render |

| Version Control | Git and GitHub |

## Project Structure

```text

PalashPizza/

│

├── client/

│   ├── public/

│   │   ├── favicon.ico

│   │   └── favicon-*.png

│   ├── src/

│   ├── index.html

│   ├── package.json

│   └── vite.config.js

│

├── server/

│   ├── config/

│   ├── controllers/

│   ├── middleware/

│   ├── models/

│   ├── routes/

│   ├── scripts/

│   ├── test/

│   ├── utils/

│   ├── server.js

│   └── package.json

│

├── dev.js

├── package.json

└── README.md

```

## Requirements

- Node.js 20.19+ or 22.12+.

- npm.

- MongoDB Atlas account or a suitable MongoDB replica-set deployment.

- Brevo account for transactional email functionality.

MongoDB transactions require a replica set. MongoDB Atlas supports this requirement.

## Installation and Local Setup

### 1. Clone the repository

```bash

git clone YOUR_GITHUB_REPOSITORY_URL

cd PalashPizza

```

Replace the repository URL with the actual GitHub repository URL.

### 2. Install dependencies

From the project root:

```bash

npm --prefix server install

npm --prefix client install

```

### 3. Configure environment variables

Create a private environment file:

```text

server/.env

```

Use `server/.env.example` as your reference.

Configure the following variables:

| Variable | Description |

|---|---|

| PORT | Backend server port |

| NODE_ENV | Application environment |

| CLIENT_URL | Frontend URL |

| MONGO_URI | MongoDB connection string |

| MONGO_DB_NAME | Optional database name override |

| MONGODB_DNS_SERVERS | Optional DNS resolver list |

| JWT_SECRET | Authentication secret, minimum 32 characters |

| BREVO_API_KEY | Brevo transactional email API key |

| EMAIL_FROM | Configured email sender |

| ADMIN_EMAIL | Administrator email |

| ADMIN_PASSWORD | Administrator password |

| CURRENCY | Currency code; defaults to SLE |

Never commit `.env` files or expose API keys, database credentials, or authentication secrets.

Never place server credentials inside frontend environment variables or `VITE_*` variables.

### 4. Configure Brevo

Palash Pizza uses the Brevo Transactional Email API over HTTPS.

Configure:

```env

BREVO_API_KEY=your_brevo_api_key

EMAIL_FROM=Palash Pizza <your-configured-sender@example.com>

```

The sender must be accepted by your Brevo account.

Brevo is used for:

- Account verification emails.

- Password-reset emails.

- Other configured transactional notifications.

Email delivery can depend on sender authentication and recipient email-provider filtering.

### 5. Check MongoDB connectivity

Run:

```bash

npm run check:mongodb

```

This checks DNS resolution, MongoDB authentication, database selection, and connectivity.

### 6. Provision the administrator

Configure `ADMIN_EMAIL` and `ADMIN_PASSWORD`, then run:

```bash

npm run seed:admin

```

The administrator password must contain between 12 and 128 characters.

Existing customer accounts cannot be promoted unless the promotion is explicitly authorized.

### 7. Start the application

Run from the project root:

```bash

npm run dev

```

Local addresses:

| Service | Address |

|---|---|

| React frontend | http://localhost:5173 |

| Express API | http://localhost:5000 |

| API health | http://localhost:5000/api/health |

| API readiness | http://localhost:5000/api/ready |

Stop both development processes using `Ctrl + C`.

## Production Deployment — Render

Palash Pizza is configured to run as a single Render Web Service.

Express serves both the production React frontend and the backend API.

### Build Command

```bash

npm run build

```

This builds the React application into:

```text

client/dist/

```

### Start Command

```bash

npm --prefix server start

```

### Render Environment Variables

Configure the required environment variables in the Render Dashboard.

At minimum:

```env

NODE_ENV=production

JWT_SECRET=your_secure_random_secret

MONGO_URI=your_mongodb_atlas_connection_string

CLIENT_URL=https://your-render-service.onrender.com

BREVO_API_KEY=your_brevo_api_key

EMAIL_FROM=your-configured-sender

CURRENCY=SLE

```

Also configure administrator variables if required.

Render provides the `PORT` environment variable automatically.

Do not commit production credentials to GitHub.

### Frontend and API Routing

In production, the React frontend uses:

```text

/api

```

for backend requests.

Express serves the built React application from `client/dist`, including React Router routes such as:

- `/login`

- `/register`

- `/forgot-password`

- `/reset-password/:token`

- `/account`

- `/orders`

- `/admin`

### Health Checks

Application health endpoint:

```text

/api/health

```

Database readiness endpoint:

```text

/api/ready

```

The health endpoint reports application and integration status without exposing credentials.

**Note:** Render Free services may spin down after inactivity. The first request after a period of inactivity can take longer.

## Database Migration Record

Migration 006 has been applied to the development database, as confirmed by the project maintainer.

This entry records development status only; it does not imply that any production migration has been run.

## Payment and Order Behaviour

- `cash_on_delivery`: The order is created as `cod_due`; payment is due on delivery.

- `simulated_online`: The order is created as `demo_paid` and visibly labelled as simulated.

The server:

- Calculates prices from inventory records.

- Validates payment methods.

- Uses MongoDB transactions for stock reservation and order creation.

- Uses idempotency keys to prevent duplicate orders.

Valid delivery statuses advance one step at a time:

```text

received

&#x20;  ↓

in kitchen

&#x20;  ↓

sent to delivery

&#x20;  ↓

delivered

```

No real online payment provider is integrated.

Delivery fees are not currently configured or included in the order total.

## API Routes

### Authentication

| Method | Endpoint | Purpose |

|---|---|---|

| POST | `/api/auth/register` | Customer registration |

| GET | `/api/auth/verify-email/:token` | Email verification |

| POST | `/api/auth/resend-verification` | Resend verification |

| POST | `/api/auth/login` | Customer login |

| GET | `/api/auth/me` | Current authenticated user |

| POST | `/api/auth/logout` | Logout |

| POST | `/api/auth/forgot-password` | Password recovery |

| POST | `/api/auth/reset-password/:token` | Reset password |

### Catalogue and Orders

| Method | Endpoint | Purpose |

|---|---|---|

| GET | `/api/inventory` | Ingredient catalogue |

| GET | `/api/menu` | Pizza menu |

| POST | `/api/orders/payment` | Checkout |

| GET | `/api/orders` | Customer/admin orders |

| PATCH | `/api/orders/:id/status` | Update order status |

| PATCH | `/api/inventory/:id` | Update inventory |

| PATCH | `/api/auth/profile` | Update customer profile |

## Tests

Run the backend test suite:

```bash

npm test

```

The tests cover:

- Authentication and session cookies.

- Email verification.

- Password-reset validation.

- Customer and administrator authorization.

- Checkout validation.

- Menu pricing.

- Inventory updates.

- Order cancellation and status transitions.

- Health checks and CORS.

- Security validation.

MongoDB integration tests require `TEST_MONGO_URI` pointing to a disposable MongoDB replica-set database.

## Manual Verification

Before considering a deployment complete, verify:

1\. Customer registration.

2\. Email verification.

3\. Customer login and logout.

4\. Password recovery and reset.

5\. Menu browsing and searching.

6\. Custom pizza creation.

7\. Cart and checkout.

8\. Cash on Delivery orders.

9\. Simulated online orders.

10\. Customer order tracking.

11\. Administrator authentication.

12\. Inventory management.

13\. Responsive mobile and desktop layouts.

14\. Transactional email delivery.

## Security

The application includes:

- HttpOnly authentication cookies.

- Secure production cookies.

- SameSite cookie protection.

- JWT authentication.

- Password hashing.

- Input validation.

- Request rate limiting.

- Restricted administrator access.

- Generic password-reset responses.

- Protected server environment variables.

The in-memory rate limiter is per process; shared storage would be needed before horizontal scaling.

## Project Purpose

Palash Pizza was developed as a practical software development project under the Oasis Infobyte Student Internship Program (OIBSIP).

The project demonstrates frontend development, backend API design, database management, authentication, inventory management, order processing, and deployment.
