<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Demo Seed Accounts
    |--------------------------------------------------------------------------
    |
    | Credentials used only when seeding demo staff accounts outside production.
    | Override the emails/passwords per role in .env, especially when seeding a
    | shared or staging database. Production seeding skips demo accounts.
    |
    */

    'users' => [
        'admin' => [
            'name' => env('DEMO_ADMIN_NAME', 'Restaurant Admin'),
            'email' => env('DEMO_ADMIN_EMAIL', 'admin@restaurant.test'),
            'password' => env('DEMO_ADMIN_PASSWORD', env('DEMO_PASSWORD', 'Password@123')),
        ],
        'cashier' => [
            'name' => env('DEMO_CASHIER_NAME', 'Restaurant Cashier'),
            'email' => env('DEMO_CASHIER_EMAIL', 'cashier@restaurant.test'),
            'password' => env('DEMO_CASHIER_PASSWORD', env('DEMO_PASSWORD', 'Password@123')),
        ],
        'kitchen' => [
            'name' => env('DEMO_KITCHEN_NAME', 'Restaurant Kitchen'),
            'email' => env('DEMO_KITCHEN_EMAIL', 'kitchen@restaurant.test'),
            'password' => env('DEMO_KITCHEN_PASSWORD', env('DEMO_PASSWORD', 'Password@123')),
        ],
    ],

];
