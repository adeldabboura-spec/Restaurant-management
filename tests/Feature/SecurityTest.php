<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\MenuItem;
use App\Models\Table;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SecurityTest extends TestCase
{
    use RefreshDatabase;

    private function tokenFor(User $user): string
    {
        return $user->createToken('test')->plainTextToken;
    }

    public function test_security_headers_are_present_on_api_responses(): void
    {
        $response = $this->getJson('/api/auth/me');

        $response->assertStatus(401)
            ->assertHeader('X-Frame-Options', 'DENY')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
            ->assertHeaderMissing('Strict-Transport-Security');

        $permissionsPolicy = (string) $response->headers->get('Permissions-Policy');
        $this->assertStringContainsString('camera=()', $permissionsPolicy);
        $this->assertStringContainsString('microphone=()', $permissionsPolicy);
        $this->assertStringContainsString('geolocation=()', $permissionsPolicy);

        $csp = (string) $response->headers->get('Content-Security-Policy');
        $this->assertStringContainsString("default-src 'self'", $csp);
        $this->assertStringContainsString("script-src 'self'", $csp);
        $this->assertStringContainsString("object-src 'none'", $csp);
        $this->assertStringContainsString("frame-ancestors 'none'", $csp);
        $this->assertStringContainsString('https://fonts.gstatic.com', $csp);
    }

    public function test_hsts_header_is_sent_only_when_enabled(): void
    {
        config(['security.hsts' => true, 'security.hsts_max_age' => 31536000]);

        $response = $this->getJson('/api/auth/me');

        $response->assertStatus(401)
            ->assertHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    public function test_unauthenticated_api_requests_without_json_accept_header_return_json_401(): void
    {
        $this->get('/api/tables')
            ->assertStatus(401)
            ->assertJsonPath('message', 'Unauthenticated.');
    }

    public function test_guest_requests_are_rejected_on_all_protected_route_groups(): void
    {
        $table = Table::create(['table_number' => 'T1', 'capacity' => 4, 'status' => 'available']);

        $requests = [
            ['GET', '/api/auth/me'],
            ['POST', '/api/auth/logout'],
            ['GET', '/api/categories'],
            ['GET', '/api/menu-items'],
            ['POST', '/api/categories'],
            ['GET', '/api/tables'],
            ['GET', '/api/tables/'.$table->id.'/bill'],
            ['POST', '/api/tables/'.$table->id.'/settle'],
            ['GET', '/api/orders'],
            ['POST', '/api/orders'],
            ['GET', '/api/reservations'],
            ['GET', '/api/users'],
            ['GET', '/api/reports/summary'],
            ['GET', '/api/kitchen/orders'],
            ['PATCH', '/api/kitchen/orders/1/status'],
        ];

        foreach ($requests as [$method, $uri]) {
            $response = $method === 'GET'
                ? $this->getJson($uri)
                : $this->json($method, $uri, []);

            $response->assertStatus(401)
                ->assertJsonPath('message', 'Unauthenticated.');
        }
    }

    public function test_role_matrix_blocks_cross_role_access_and_unsafe_status_changes(): void
    {
        $admin = User::factory()->admin()->create();
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();

        $category = Category::create(['name' => 'Main', 'is_active' => true, 'sort_order' => 0]);
        $menuItem = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Burger',
            'price' => '10.00',
            'is_available' => true,
        ]);
        $table = Table::create(['table_number' => 'T1', 'capacity' => 4, 'status' => 'available']);

        $orderResponse = $this->withToken($this->tokenFor($cashier))
            ->postJson('/api/orders', [
                'order_type' => 'dine_in',
                'table_id' => $table->id,
                'items' => [
                    ['menu_item_id' => $menuItem->id, 'quantity' => 1],
                ],
            ])
            ->assertCreated();

        $orderId = (int) $orderResponse->json('data.id');

        // Kitchen cannot reach POS, table bill, admin or report endpoints.
        foreach ([
            ['GET', '/api/orders'],
            ['GET', '/api/tables'],
            ['GET', '/api/tables/'.$table->id.'/bill'],
            ['POST', '/api/tables/'.$table->id.'/settle'],
            ['GET', '/api/reservations'],
            ['GET', '/api/users'],
            ['GET', '/api/reports/summary'],
            ['POST', '/api/categories'],
        ] as [$method, $uri]) {
            $response = $method === 'GET'
                ? $this->withToken($this->tokenFor($kitchen))->getJson($uri)
                : $this->withToken($this->tokenFor($kitchen))->json($method, $uri, []);

            $response->assertStatus(403);
        }

        // Kitchen cannot use the general order status endpoint or skip states.
        $this->withToken($this->tokenFor($kitchen))
            ->patchJson('/api/orders/'.$orderId.'/status', ['status' => 'cancelled'])
            ->assertStatus(403);

        $this->withToken($this->tokenFor($kitchen))
            ->patchJson('/api/kitchen/orders/'.$orderId.'/status', ['status' => 'ready'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        $this->withToken($this->tokenFor($kitchen))
            ->patchJson('/api/kitchen/orders/'.$orderId.'/status', ['status' => 'completed'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        $this->withToken($this->tokenFor($kitchen))
            ->patchJson('/api/kitchen/orders/'.$orderId.'/status', ['status' => 'preparing'])
            ->assertOk()
            ->assertJsonPath('data.status', 'preparing');

        $this->withToken($this->tokenFor($kitchen))
            ->patchJson('/api/kitchen/orders/'.$orderId.'/status', ['status' => 'ready'])
            ->assertOk()
            ->assertJsonPath('data.status', 'ready');

        $this->withToken($this->tokenFor($kitchen))
            ->getJson('/api/kitchen/orders')
            ->assertOk();

        // Cashier cannot use admin-only endpoints.
        $adminRoutes = [
            ['POST', '/api/categories'],
            ['POST', '/api/menu-items'],
            ['POST', '/api/tables'],
            ['GET', '/api/users'],
            ['POST', '/api/users'],
            ['PATCH', '/api/users/'.$admin->id.'/status'],
            ['DELETE', '/api/users/'.$admin->id],
            ['GET', '/api/reports/summary'],
        ];

        foreach ($adminRoutes as [$method, $uri]) {
            $response = $method === 'GET'
                ? $this->withToken($this->tokenFor($cashier))->getJson($uri)
                : $this->withToken($this->tokenFor($cashier))->json($method, $uri, []);

            $response->assertStatus(403);
        }

        // Cashier can operate POS endpoints for the open table.
        $this->withToken($this->tokenFor($cashier))
            ->getJson('/api/tables/'.$table->id.'/bill')
            ->assertOk()
            ->assertJsonPath('data.total', '11.50');

        $this->withToken($this->tokenFor($cashier))
            ->patchJson('/api/orders/'.$orderId.'/status', ['status' => 'completed'])
            ->assertOk()
            ->assertJsonPath('data.status', 'completed');

        // Admin keeps full access.
        $this->withToken($this->tokenFor($admin))
            ->getJson('/api/reports/summary')
            ->assertOk();

        $this->withToken($this->tokenFor($admin))
            ->getJson('/api/users')
            ->assertOk();
    }

    public function test_cors_only_allows_configured_origins_and_never_wildcards(): void
    {
        $this->assertNotContains('*', config('cors.allowed_origins'));
        $this->assertNotContains('*', config('cors.allowed_methods'));
        $this->assertContains('http://localhost:5173', config('cors.allowed_origins'));
        $this->assertFalse(config('cors.supports_credentials'));
        $this->assertGreaterThan(0, config('cors.max_age'));

        $allowed = $this->withHeaders([
            'Origin' => 'http://localhost:5173',
            'Access-Control-Request-Method' => 'POST',
            'Access-Control-Request-Headers' => 'authorization, content-type',
        ])->options('/api/auth/login');

        $allowed->assertHeader('Access-Control-Allow-Origin', 'http://localhost:5173');
        $this->assertStringContainsString('POST', (string) $allowed->headers->get('Access-Control-Allow-Methods'));
        $this->assertStringContainsString(
            'authorization',
            strtolower((string) $allowed->headers->get('Access-Control-Allow-Headers')),
        );

        $blocked = $this->withHeaders([
            'Origin' => 'https://evil.example',
            'Access-Control-Request-Method' => 'POST',
        ])->options('/api/auth/login');

        $blocked->assertHeaderMissing('Access-Control-Allow-Origin');
    }

    public function test_sanctum_tokens_expire_after_the_configured_lifetime(): void
    {
        $this->assertGreaterThan(0, (int) config('sanctum.expiration'));

        $user = User::factory()->create();
        $token = $user->createToken('expiry-test')->plainTextToken;

        $this->withToken($token)
            ->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('user.id', $user->id);

        $this->travel(1441)->minutes();

        $this->withToken($token)
            ->getJson('/api/auth/me')
            ->assertStatus(401)
            ->assertJsonPath('message', 'Unauthenticated.');

        $this->travelBack();
    }

    public function test_login_is_rate_limited_per_ip_across_different_emails(): void
    {
        for ($attempt = 0; $attempt < 20; $attempt++) {
            $email = 'attacker'.intdiv($attempt, 10).'@example.com';

            $this->postJson('/api/auth/login', [
                'email' => $email,
                'password' => 'wrong-password',
            ])->assertStatus(401);
        }

        $this->postJson('/api/auth/login', [
            'email' => 'another@example.com',
            'password' => 'wrong-password',
        ])->assertStatus(429);
    }

    public function test_login_is_rate_limited_per_account_across_different_ips(): void
    {
        for ($attempt = 1; $attempt <= 10; $attempt++) {
            $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.'.$attempt])
                ->postJson('/api/auth/login', [
                    'email' => 'target@example.com',
                    'password' => 'wrong-password',
                ])->assertStatus(401);
        }

        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.99'])
            ->postJson('/api/auth/login', [
                'email' => 'target@example.com',
                'password' => 'wrong-password',
            ])->assertStatus(429);
    }

    public function test_public_registration_can_be_disabled(): void
    {
        config(['security.allow_public_registration' => false]);

        $this->postJson('/api/auth/register', [
            'name' => 'Blocked Cashier',
            'email' => 'blocked@example.com',
            'password' => 'Secret@123',
            'password_confirmation' => 'Secret@123',
        ])
            ->assertStatus(403)
            ->assertJsonPath('message', 'Public registration is disabled.');

        $this->assertDatabaseMissing('users', ['email' => 'blocked@example.com']);
    }

    public function test_category_image_rejects_unsafe_schemes_and_unsafe_urls(): void
    {
        $admin = User::factory()->admin()->create();
        $token = $this->tokenFor($admin);

        foreach ([
            'javascript:alert(1)',
            'data:image/svg+xml;base64,PHN2Zy8+',
            '//evil.example/category.jpg',
        ] as $unsafeImage) {
            $this->withToken($token)
                ->postJson('/api/categories', [
                    'name' => 'Unsafe Image',
                    'image' => $unsafeImage,
                ])
                ->assertStatus(422)
                ->assertJsonValidationErrors(['image']);
        }

        $this->withToken($token)
            ->postJson('/api/categories', [
                'name' => 'Safe Image',
                'image' => 'https://cdn.example.com/categories/main.jpg',
            ])
            ->assertCreated();
    }
}
