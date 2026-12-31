<?php

namespace Tests\Feature\Auth;

use App\Enums\UserRole;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AuthTest extends TestCase
{
    use RefreshDatabase;

    public function test_register_creates_a_cashier_and_ignores_role_escalation_attempts(): void
    {
        $response = $this->postJson('/api/auth/register', [
            'name' => '  Test Cashier  ',
            'email' => '  NEW.CASHIER@Example.COM ',
            'password' => 'Secret@123',
            'password_confirmation' => 'Secret@123',
            'role' => 'admin',
            'is_active' => false,
        ]);

        $response->assertCreated()
            ->assertJsonPath('message', 'User registered successfully.')
            ->assertJsonPath('user.name', 'Test Cashier')
            ->assertJsonPath('user.email', 'new.cashier@example.com')
            ->assertJsonPath('user.role', 'cashier')
            ->assertJsonPath('user.is_active', true)
            ->assertJsonPath('token_type', 'Bearer')
            ->assertJsonStructure([
                'message',
                'user' => ['id', 'name', 'email', 'role', 'is_active', 'created_at', 'updated_at'],
                'token',
                'token_type',
            ]);

        $this->assertArrayNotHasKey('password', $response->json('user'));
        $this->assertNotEmpty($response->json('token'));

        $user = User::where('email', 'new.cashier@example.com')->firstOrFail();

        $this->assertSame(UserRole::Cashier, $user->role);
        $this->assertTrue($user->is_active);
        $this->assertNotSame('Secret@123', $user->password);
        $this->assertTrue(Hash::check('Secret@123', $user->password));
        $this->assertStringNotContainsString('Secret@123', $response->getContent());
        $this->assertStringNotContainsString($user->password, $response->getContent());

        $this->withToken($response->json('token'))
            ->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('user.id', $user->id)
            ->assertJsonPath('user.role', 'cashier');
    }

    public function test_register_validates_input_and_rejects_duplicate_emails(): void
    {
        $this->postJson('/api/auth/register', [
            'name' => '',
            'email' => 'not-an-email',
            'password' => 'short',
            'password_confirmation' => 'different',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['name', 'email', 'password']);

        User::factory()->create(['email' => 'taken@example.com']);

        $this->postJson('/api/auth/register', [
            'name' => 'Another User',
            'email' => 'taken@example.com',
            'password' => 'Secret@123',
            'password_confirmation' => 'Secret@123',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['email']);

        $this->assertDatabaseCount('users', 1);
    }

    public function test_login_returns_a_token_and_user_data_without_the_password(): void
    {
        $user = User::factory()->create([
            'email' => 'cashier@example.com',
            'password' => 'Secret@123',
        ]);

        $response = $this->postJson('/api/auth/login', [
            'email' => '  CASHIER@example.com ',
            'password' => 'Secret@123',
        ]);

        $response->assertOk()
            ->assertJsonPath('message', 'Logged in successfully.')
            ->assertJsonPath('user.id', $user->id)
            ->assertJsonPath('user.email', 'cashier@example.com')
            ->assertJsonPath('user.role', 'cashier')
            ->assertJsonPath('token_type', 'Bearer')
            ->assertJsonStructure([
                'message',
                'user' => ['id', 'name', 'email', 'role', 'is_active', 'created_at', 'updated_at'],
                'token',
                'token_type',
            ]);

        $this->assertArrayNotHasKey('password', $response->json('user'));
        $this->assertNotEmpty($response->json('token'));
        $this->assertDatabaseCount('personal_access_tokens', 1);

        $this->withToken($response->json('token'))
            ->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('user.id', $user->id);
    }

    public function test_login_rejects_invalid_credentials_with_401(): void
    {
        User::factory()->create([
            'email' => 'cashier@example.com',
            'password' => 'Secret@123',
        ]);

        $this->postJson('/api/auth/login', [
            'email' => 'cashier@example.com',
            'password' => 'wrong-password',
        ])->assertStatus(401)
            ->assertJsonPath('message', 'Invalid email or password.');

        $this->postJson('/api/auth/login', [
            'email' => 'nobody@example.com',
            'password' => 'Secret@123',
        ])->assertStatus(401)
            ->assertJsonPath('message', 'Invalid email or password.');

        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_login_rejects_deactivated_accounts_with_403(): void
    {
        User::factory()->inactive()->create([
            'email' => 'inactive@example.com',
            'password' => 'Secret@123',
        ]);

        $this->postJson('/api/auth/login', [
            'email' => 'inactive@example.com',
            'password' => 'Secret@123',
        ])->assertStatus(403)
            ->assertJsonPath('message', 'Your account has been deactivated.');

        $this->postJson('/api/auth/login', [
            'email' => 'inactive@example.com',
            'password' => 'wrong-password',
        ])->assertStatus(401);

        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_login_validates_input(): void
    {
        $this->postJson('/api/auth/login', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['email', 'password']);
    }

    public function test_login_is_rate_limited_after_too_many_failed_attempts(): void
    {
        User::factory()->create([
            'email' => 'limited@example.com',
            'password' => 'Secret@123',
        ]);

        for ($attempt = 0; $attempt < 10; $attempt++) {
            $this->postJson('/api/auth/login', [
                'email' => 'limited@example.com',
                'password' => 'wrong-password',
            ])->assertStatus(401);
        }

        $this->postJson('/api/auth/login', [
            'email' => 'limited@example.com',
            'password' => 'wrong-password',
        ])->assertStatus(429);
    }

    public function test_me_requires_authentication(): void
    {
        $this->getJson('/api/auth/me')
            ->assertStatus(401)
            ->assertJsonPath('message', 'Unauthenticated.');
    }

    public function test_me_returns_the_authenticated_user_and_hides_the_password(): void
    {
        $user = User::factory()->admin()->create();
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)->getJson('/api/auth/me');

        $response->assertOk()
            ->assertJsonPath('user.id', $user->id)
            ->assertJsonPath('user.email', $user->email)
            ->assertJsonPath('user.role', 'admin')
            ->assertJsonPath('user.is_active', true);

        $this->assertArrayNotHasKey('password', $response->json('user'));
    }

    public function test_logout_revokes_only_the_current_token(): void
    {
        $user = User::factory()->create();
        $currentToken = $user->createToken('current-device')->plainTextToken;
        $otherToken = $user->createToken('other-device')->plainTextToken;

        $this->withToken($currentToken)
            ->postJson('/api/auth/logout')
            ->assertOk()
            ->assertJsonPath('message', 'Logged out successfully.');

        $this->assertDatabaseCount('personal_access_tokens', 1);

        $this->withToken($currentToken)
            ->getJson('/api/auth/me')
            ->assertStatus(401);

        $this->withToken($otherToken)
            ->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('user.id', $user->id);
    }

    public function test_deactivated_user_tokens_are_rejected_on_protected_routes(): void
    {
        $user = User::factory()->inactive()->create();
        $token = $user->createToken('test')->plainTextToken;

        $this->withToken($token)
            ->getJson('/api/auth/me')
            ->assertStatus(403)
            ->assertJsonPath('message', 'Your account has been deactivated.');

        $this->withToken($token)
            ->postJson('/api/auth/logout')
            ->assertStatus(403);
    }
}
