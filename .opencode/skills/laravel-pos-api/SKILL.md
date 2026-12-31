---
name: laravel-pos-api
description: Enforce Laravel 13 REST API structure, Sanctum RBAC, Form Requests, API Resources, and server-side POS pricing.
---

# Laravel 13 POS API Rules

- Use Form Requests for validation and API Resources for JSON responses.
- Enforce role middleware on protected routes.
- Reject inactive accounts (is_active = false) during login and protected checks.
- Never return password or raw tokens in logs.
- Calculate subtotal, tax, discount, and total_amount strictly on the server; ignore client-sent totals.
- Run php artisan migrate:fresh --seed and verify auth/CRUD endpoints before finishing any phase.
