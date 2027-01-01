# Restaurant POS, KDS & Table Reservation System

A full-stack restaurant operations platform built with **Laravel 13** (REST API + Sanctum) and **React + Vite + TypeScript** (RTL/LTR support), designed for internal restaurant workflows (**Admin**, **Cashier**, **Kitchen**) alongside a public-facing table reservation portal.

## Repository Layout

- `public/index.php` — front controller; loads the Laravel application from `backend/`.
- `backend/` — Laravel API, migrations, seeders, tests, and `backend/.env.example`.
- `frontend/` — React + Vite SPA, its own `.env.example`, and production build output in `frontend/dist/`.

## Key Features

- **Public Table Reservation (`/reserve` & `/`):** Real-time availability checks, 90-minute slot overlap protection (based on approved reservations), canonical Syrian phone validation (`+963` + 9 digits), and pending confirmation notice.
- **Hardened Staff Access (`/staff-portal`):** Dedicated staff login portal; `/login` returns `404`. Role-Based Access Control (**RBAC**) across Admin, Cashier, and Kitchen.
- **Point of Sale & Open Tab / Consolidated Table Bill (`/pos`):** Create `dine_in`, `takeaway`, and `delivery` orders, append additional `dine_in` orders to occupied tables, view aggregated items & totals in **SYP / ل.س**, print unified receipts (`@media print`), and settle all open orders in a single `DB::transaction` with row locking (`lockForUpdate`).
- **Kitchen Display System (`/kitchen`):** Live polling KDS scoped strictly to kitchen/admin roles with order timers and status transitions.
- **Orders, Reservations & Admin Management:** Order filtering/details, reservation approval/rejection, menu/categories/tables management, staff administration, and sales reports.
- **Responsive UI:** Verified across mobile (`390px`), tablet (`768px`), and desktop viewports with Arabic (RTL) and English (LTR) translations.

## Security Hardening

- **No bundled secrets or demo passwords** in production frontend builds.
- **Configurable Sanctum token expiration** (`SANCTUM_EXPIRATION`, default `1440` minutes).
- **Gated public registration** (`ALLOW_PUBLIC_REGISTRATION=false` in production).
- **Environment-driven CORS** (`CORS_ALLOWED_ORIGINS`, no wildcard `*`).
- **Global Security Headers & CSP** (`SecurityHeaders` middleware + Nginx reference config in `backend/deploy/nginx.conf.example`).
- **Multi-layer Rate Limiting** on login and public reservation/availability endpoints.
- **Strict JSON `401` handling** on unauthenticated API requests and safe category image URL validation.

## Tech Stack

- **Backend:** Laravel 13, PHP 8.3+, Laravel Sanctum, MySQL (`restaurant_pos`)
- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Testing:** PHPUnit (`php artisan test`)

## Quick Start (Local Development)

### Prerequisites

- PHP 8.3+ with required Laravel extensions, Composer
- MySQL 8+
- Node.js 20+ and npm

### 1. Database Setup

Create the database and application user in MySQL:

```sql
CREATE DATABASE restaurant_pos CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'restaurant_app'@'localhost' IDENTIFIED BY 'choose-a-strong-password';
GRANT ALL PRIVILEGES ON restaurant_pos.* TO 'restaurant_app'@'localhost';
FLUSH PRIVILEGES;
```

### 2. Backend Setup (run all commands inside `backend/`)

```bash
cd backend
composer install
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
```

Edit `backend/.env` for local development:

- Set `APP_ENV=local` (the template defaults to production, and demo accounts are only seeded outside production); you may set `APP_DEBUG=true` locally.
- Set `DB_DATABASE=restaurant_pos`, `DB_USERNAME=restaurant_app`, and `DB_PASSWORD`.
- Set `APP_URL=http://127.0.0.1:8000`.
- Keep `APP_DEBUG=false` and `ALLOW_PUBLIC_REGISTRATION=false` in production.
- The shipped template defaults are production-safe: `APP_ENV=production`, `APP_DEBUG=false`, `ALLOW_PUBLIC_REGISTRATION=false`, `CORS_ALLOWED_ORIGINS=https://pos.example.com`.

Then generate the key, migrate, and seed:

```bash
php artisan key:generate
php artisan migrate --seed
php artisan serve --host=127.0.0.1 --port=8000
```

To reset the local database later: `php artisan migrate:fresh --seed` (run from `backend/`).

### 3. Frontend Setup (run all commands inside `frontend/`)

```bash
cd frontend
npm install
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
npm run dev
```

The Vite dev server proxies `/api` to `http://127.0.0.1:8000` automatically. For production builds run `npm run build` inside `frontend/`; the output is written to `frontend/dist/`.

### 4. Development Accounts

Running the seeder in local/testing seeds demo staff accounts for `admin@restaurant.test`, `cashier@restaurant.test`, and `kitchen@restaurant.test`. Their passwords are configurable through `DEMO_ADMIN_PASSWORD`, `DEMO_CASHIER_PASSWORD`, and `DEMO_KITCHEN_PASSWORD` (or a shared `DEMO_PASSWORD` fallback) in `backend/.env`; the local/testing default is documented only in `backend/config/seeder.php`.

- Demo accounts are **never seeded when `APP_ENV=production`**; create real staff from the admin panel instead.
- Override the demo credentials before seeding any shared or staging database, and change them if they are ever used outside a local machine.
- Re-running the seeder does **not** overwrite existing staff passwords or accounts.

### 5. Tests

Run backend tests from `backend/`:

```bash
cd backend
php artisan test
```

Run the frontend production build check from `frontend/`:

```bash
cd frontend
npm run build
```

## Production Notes

- Keep `APP_DEBUG=false` and `ALLOW_PUBLIC_REGISTRATION=false` in `backend/.env` (`backend/.env.example` already defaults to both). Create staff accounts through the admin panel.
- Set `APP_ENV=production`, `APP_URL=https://your-domain`, `CORS_ALLOWED_ORIGINS` to the exact SPA origin(s), and real database credentials.
- Serve over HTTPS and enable HSTS only after HTTPS is verified. Use `backend/deploy/nginx.conf.example` as a starting point for Nginx security headers/CSP.
- Run `composer install --no-dev --optimize-autoloader` inside `backend/` and `npm run build` inside `frontend/`, then deploy `frontend/dist/` and point Nginx at the repository `public/index.php`.
- Run `php artisan migrate --force` inside `backend/`. Demo staff accounts are skipped automatically when `APP_ENV=production`.
- Store `.env` files only on the server, never commit them, and keep regular database/backups and log rotation in place.
