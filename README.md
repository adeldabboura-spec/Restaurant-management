# Restaurant POS, KDS & Table Reservation System

A full-stack restaurant operations platform built with **Laravel 13** (REST API + Sanctum) and **React + Vite + TypeScript** (RTL/LTR support), designed for internal restaurant workflows (**Admin**, **Cashier**, **Kitchen**) alongside a public-facing table reservation portal.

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
- **Global Security Headers & CSP** (`SecurityHeaders` middleware + Nginx reference config in `deploy/nginx.conf.example`).
- **Multi-layer Rate Limiting** on login and public reservation/availability endpoints.
- **Strict JSON `401` handling** on unauthenticated API requests and safe category image URL validation.

## Tech Stack

- **Backend:** Laravel 13, PHP 8.x, Laravel Sanctum, MySQL (`restaurant_pos`)
- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Testing:** PHPUnit / Pest (`php artisan test`)

## Quick Start (Local Development)

### 1. Backend
```bash
composer install
cp .env.example .env
php artisan key:generate
php artisan migrate --seed
php artisan serve --host=127.0.0.1 --port=8000
