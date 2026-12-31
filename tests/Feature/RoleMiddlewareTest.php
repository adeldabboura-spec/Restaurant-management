<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class RoleMiddlewareTest extends TestCase
{
    use RefreshDatabase;

    public function test_role_middleware_accepts_multiple_roles_and_rejects_others(): void
    {
        Route::middleware(['auth:sanctum', 'active', 'role:admin,cashier'])
            ->get('/api/test/role-protected', fn () => response()->json(['allowed' => true]));

        $admin = User::factory()->admin()->create();
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();
        $inactiveAdmin = User::factory()->admin()->inactive()->create();

        $this->getJson('/api/test/role-protected')
            ->assertStatus(401);

        $this->withToken($admin->createToken('test')->plainTextToken)
            ->getJson('/api/test/role-protected')
            ->assertOk()
            ->assertJsonPath('allowed', true);

        $this->withToken($cashier->createToken('test')->plainTextToken)
            ->getJson('/api/test/role-protected')
            ->assertOk()
            ->assertJsonPath('allowed', true);

        $this->withToken($kitchen->createToken('test')->plainTextToken)
            ->getJson('/api/test/role-protected')
            ->assertStatus(403)
            ->assertJsonPath('message', 'You do not have permission to access this resource.');

        $this->withToken($inactiveAdmin->createToken('test')->plainTextToken)
            ->getJson('/api/test/role-protected')
            ->assertStatus(403)
            ->assertJsonPath('message', 'Your account has been deactivated.');
    }

    public function test_role_middleware_rejects_a_single_role_that_does_not_match(): void
    {
        Route::middleware(['auth:sanctum', 'active', 'role:kitchen'])
            ->get('/api/test/kitchen-only', fn () => response()->json(['allowed' => true]));

        $admin = User::factory()->admin()->create();
        $kitchen = User::factory()->kitchen()->create();

        $this->withToken($admin->createToken('test')->plainTextToken)
            ->getJson('/api/test/kitchen-only')
            ->assertStatus(403);

        $this->withToken($kitchen->createToken('test')->plainTextToken)
            ->getJson('/api/test/kitchen-only')
            ->assertOk()
            ->assertJsonPath('allowed', true);
    }
}
