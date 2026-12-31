<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CategoryController;
use App\Http\Controllers\Api\KitchenController;
use App\Http\Controllers\Api\MenuItemController;
use App\Http\Controllers\Api\OrderController;
use App\Http\Controllers\Api\PublicReservationController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\ReservationController;
use App\Http\Controllers\Api\TableBillController;
use App\Http\Controllers\Api\TableController;
use App\Http\Controllers\Api\UserController;
use Illuminate\Support\Facades\Route;

Route::prefix('auth')->name('auth.')->group(function (): void {
    Route::post('register', [AuthController::class, 'register'])
        ->middleware('throttle:auth')
        ->name('register');

    Route::post('login', [AuthController::class, 'login'])
        ->middleware(['throttle:login', 'throttle:login-ip', 'throttle:login-account'])
        ->name('login');

    Route::middleware(['auth:sanctum', 'active'])->group(function (): void {
        Route::post('logout', [AuthController::class, 'logout'])->name('logout');
        Route::get('me', [AuthController::class, 'me'])->name('me');
    });
});

// Public table reservation endpoints (no authentication, rate limited by IP).
Route::prefix('public')->name('public.')->group(function (): void {
    Route::get('tables', [PublicReservationController::class, 'tables'])
        ->middleware('throttle:public-tables')
        ->name('tables');

    Route::post('reservations', [PublicReservationController::class, 'store'])
        ->middleware('throttle:public-reservations')
        ->name('reservations.store');
});

Route::middleware(['auth:sanctum', 'active'])->group(function (): void {
    // Authenticated read access to the menu catalog.
    Route::get('categories', [CategoryController::class, 'index'])->name('categories.index');
    Route::get('categories/{category}', [CategoryController::class, 'show'])->name('categories.show');
    Route::get('menu-items', [MenuItemController::class, 'index'])->name('menu-items.index');
    Route::get('menu-items/{menuItem}', [MenuItemController::class, 'show'])->name('menu-items.show');

    // Admin-only management endpoints.
    Route::middleware('role:admin')->group(function (): void {
        Route::post('categories', [CategoryController::class, 'store'])->name('categories.store');
        Route::match(['put', 'patch'], 'categories/{category}', [CategoryController::class, 'update'])
            ->name('categories.update');
        Route::delete('categories/{category}', [CategoryController::class, 'destroy'])
            ->name('categories.destroy');

        Route::post('menu-items', [MenuItemController::class, 'store'])->name('menu-items.store');
        Route::match(['put', 'patch'], 'menu-items/{menuItem}', [MenuItemController::class, 'update'])
            ->name('menu-items.update');
        Route::delete('menu-items/{menuItem}', [MenuItemController::class, 'destroy'])
            ->name('menu-items.destroy');

        Route::post('tables', [TableController::class, 'store'])->name('tables.store');
        Route::match(['put', 'patch'], 'tables/{table}', [TableController::class, 'update'])
            ->name('tables.update');
        Route::delete('tables/{table}', [TableController::class, 'destroy'])->name('tables.destroy');

        Route::get('users', [UserController::class, 'index'])->name('users.index');
        Route::post('users', [UserController::class, 'store'])->name('users.store');
        Route::patch('users/{user}/status', [UserController::class, 'updateStatus'])
            ->name('users.status');
        Route::delete('users/{user}', [UserController::class, 'destroy'])->name('users.destroy');

        Route::get('reports/summary', [ReportController::class, 'summary'])->name('reports.summary');
    });

    // Admin + Cashier endpoints (POS operations).
    Route::middleware('role:admin,cashier')->group(function (): void {
        Route::patch('menu-items/{menuItem}/availability', [MenuItemController::class, 'updateAvailability'])
            ->name('menu-items.availability');

        Route::get('tables', [TableController::class, 'index'])->name('tables.index');
        Route::patch('tables/{table}/status', [TableController::class, 'updateStatus'])
            ->name('tables.status');

        // Consolidated table bill (open tab) and settlement.
        Route::get('tables/{table}/bill', [TableBillController::class, 'show'])->name('tables.bill');
        Route::post('tables/{table}/settle', [TableBillController::class, 'settle'])->name('tables.settle');

        Route::get('orders', [OrderController::class, 'index'])->name('orders.index');
        Route::post('orders', [OrderController::class, 'store'])->name('orders.store');
        Route::get('orders/{order}', [OrderController::class, 'show'])->name('orders.show');
        Route::patch('orders/{order}/status', [OrderController::class, 'updateStatus'])
            ->name('orders.status');

        // Table reservations management.
        Route::get('reservations', [ReservationController::class, 'index'])->name('reservations.index');
        Route::patch('reservations/{reservation}/approve', [ReservationController::class, 'approve'])
            ->name('reservations.approve');
        Route::patch('reservations/{reservation}/reject', [ReservationController::class, 'reject'])
            ->name('reservations.reject');
    });

    // Kitchen Display System endpoints.
    Route::middleware('role:admin,kitchen')->group(function (): void {
        Route::get('kitchen/orders', [KitchenController::class, 'index'])->name('kitchen.orders.index');
        Route::patch('kitchen/orders/{order}/status', [KitchenController::class, 'updateStatus'])
            ->name('kitchen.orders.status');
    });
});
