# KisanNexus Backend Server

## Setup

### 1. Install dependencies
```bash
cd server
npm install
```

### 2. Configure PostgreSQL
Make sure PostgreSQL is running and create a database:
```sql
CREATE DATABASE kisannexus;
```

Update `.env` with your PostgreSQL credentials:
```
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/kisannexus?schema=public"
JWT_SECRET="your-super-secret-jwt-key"
```

### 3. Generate Prisma Client & Push Schema
```bash
npm run db:generate   # Generate Prisma client
npm run db:push       # Push schema to database (creates tables)
```

### 4. Seed Demo Data
```bash
npm run db:seed
```

### 5. Start Development Server
```bash
npm run dev
```
Server runs on **http://localhost:3001**

## Demo Credentials
| Role   | Email                     | Password   |
|--------|---------------------------|-----------|
| Farmer | farmer@kisannexus.in     | farmer123 |
| FPO    | fpo@sahyadri.coop         | fpo123    |
| Buyer  | buyer@freshroots.com      | buyer123  |
| Admin  | admin@kisannexus.in       | admin123  |

## API Endpoints

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login (returns JWT)
- `GET /api/auth/me` - Get current user
- `PUT /api/auth/profile` - Update profile
- `PUT /api/auth/password` - Change password

### Farmer (requires JWT)
- `GET /api/farmer/profile` - Get farmer profile
- `PUT /api/farmer/profile` - Update profile
- `GET /api/farmer/farms` - List farms
- `POST /api/farmer/farms` - Add farm
- `PUT /api/farmer/farms/:id` - Update farm
- `DELETE /api/farmer/farms/:id` - Delete farm
- `GET /api/farmer/produce` - List produce
- `POST /api/farmer/produce` - Add produce
- `POST /api/farmer/produce/:id/publish` - Publish produce
- `GET /api/farmer/orders` - List orders
- `POST /api/farmer/orders/:id/accept` - Accept order
- `POST /api/farmer/orders/:id/reject` - Reject order
- `POST /api/farmer/orders/:id/ship` - Ship order
- `GET /api/farmer/payments` - List payments
- `GET /api/farmer/schemes` - List schemes
- `GET /api/farmer/notifications` - List notifications
- `GET /api/farmer/analytics/summary` - Dashboard analytics

### Marketplace
- `GET /api/marketplace` - List active marketplace listings
- `GET /api/marketplace/:id` - Get listing details
- `POST /api/marketplace/:id/offer` - Make offer (farmer)

### Orders
- `GET /api/orders` - List orders
- `POST /api/orders` - Place order (buyer)
- `POST /api/orders/:id/cancel` - Cancel order (buyer)
- `POST /api/orders/:id/status` - Update status (seller)

### Payments
- `GET /api/payments` - List payments
- `POST /api/payments/:id/initiate` - Initiate payment

### AI Services
- `POST /api/ai/demand` - Get demand forecast
- `POST /api/ai/price` - Get price prediction
- `POST /api/ai/quality` - Quality check (CV)
- `POST /api/ai/assistant` - AI assistant chat

### Traceability
- `GET /api/traceability/:batchCode` - Get batch (public)
- `GET /api/traceability` - Get farmer's batches (auth)
- `POST /api/traceability/:batchCode/events` - Add trace event

### Admin
- `GET /api/admin/overview` - Platform overview
- `GET /api/admin/users` - List users
- `PUT /api/admin/users/:id/status` - Update user status
- `GET /api/admin/verify/farmers` - Pending verifications
- `POST /api/admin/verify/farmers/:id` - Approve/reject farmer

## Frontend Connection
The frontend runs on port 5173 with Vite proxy configured to forward `/api` requests to port 3001.
Start both with:
```bash
# Terminal 1: Backend
cd server && npm run dev

# Terminal 2: Frontend
npm run dev
```
