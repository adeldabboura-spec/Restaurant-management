<?php

$defaultCsp = implode('; ', [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
]);

return [

    /*
    |--------------------------------------------------------------------------
    | Content-Security-Policy
    |--------------------------------------------------------------------------
    |
    | Sent by the SecurityHeaders middleware. The default policy works for the
    | built SPA behind a same-origin Nginx reverse proxy (self-hosted scripts,
    | inline style attributes used by React/Recharts, Google Fonts, and print
    | styles). Override with SECURITY_CSP (quoted) when assets are hosted on a
    | separate origin. Keep 'unsafe-inline' for styles; avoid it for scripts.
    |
    */

    'csp' => env('SECURITY_CSP', $defaultCsp),

    /*
    |--------------------------------------------------------------------------
    | HTTP Strict Transport Security
    |--------------------------------------------------------------------------
    |
    | Enable only when the application is served over HTTPS, otherwise browsers
    | will pin the plain-HTTP origin to HTTPS and break local access.
    |
    */

    'hsts' => (bool) env('SECURITY_HSTS', false),
    'hsts_max_age' => (int) env('SECURITY_HSTS_MAX_AGE', 31536000),

    /*
    |--------------------------------------------------------------------------
    | Public Self-Registration
    |--------------------------------------------------------------------------
    |
    | Public registration creates an active cashier account. Keep it disabled
    | in production and create staff accounts from the admin panel instead.
    |
    */

    'allow_public_registration' => (bool) env('ALLOW_PUBLIC_REGISTRATION', false),

];
