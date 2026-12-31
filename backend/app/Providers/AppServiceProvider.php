<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        RateLimiter::for('auth', function (Request $request): Limit {
            return Limit::perMinute(30)->by($request->ip());
        });

        $emailResolver = static function (Request $request): string {
            $email = $request->input('email');

            return is_string($email) ? Str::lower(trim($email)) : '';
        };

        // Per IP + account: stops password guessing against one staff account.
        RateLimiter::for('login', function (Request $request) use ($emailResolver): Limit {
            return Limit::perMinute(10)->by($request->ip().'|'.$emailResolver($request));
        });

        // Per IP across all emails: stops credential stuffing with many accounts.
        RateLimiter::for('login-ip', function (Request $request): Limit {
            return Limit::perMinute(20)->by($request->ip());
        });

        // Per account across all IPs: stops distributed guessing of one account.
        RateLimiter::for('login-account', function (Request $request) use ($emailResolver): Limit {
            $email = $emailResolver($request);

            return Limit::perMinute(10)->by($email !== '' ? 'email|'.$email : 'ip|'.$request->ip());
        });

        RateLimiter::for('public-tables', function (Request $request): Limit {
            return Limit::perMinute(30)->by($request->ip());
        });

        RateLimiter::for('public-reservations', function (Request $request): Limit {
            return Limit::perMinute(5)->by($request->ip());
        });
    }
}
