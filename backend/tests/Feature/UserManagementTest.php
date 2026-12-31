<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class UserManagementTest extends TestCase
{
    use RefreshDatabase;

    private function tokenFor(User $user): string
    {
        return $user->createToken('test')->plainTextToken;
    }

    public function test_only_admin_can_manage_users(): void
    {
        $admin = User::factory()->admin()->create();
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();

        $this->getJson('/api/users')->assertStatus(401);

        foreach ([$cashier, $kitchen] as $user) {
            $token = $this->tokenFor($user);

            $this->withToken($token)->getJson('/api/users')->assertStatus(403);
            $this->withToken($token)->postJson('/api/users', [
                'name' => 'New Staff',
                'email' => 'new.staff@example.com',
                'password' => 'Password@123',
                'role' => 'cashier',
            ])->assertStatus(403);
            $this->withToken($token)
                ->patchJson('/api/users/'.$cashier->id.'/status', ['is_active' => false])
                ->assertStatus(403);
        }

        $this->withToken($this->tokenFor($admin))
            ->getJson('/api/users')
            ->assertOk()
            ->assertJsonCount(3, 'data');
    }

    public function test_admin_can_create_list_and_deactivate_users_revoking_tokens(): void
    {
        $admin = User::factory()->admin()->create();
        $adminToken = $this->tokenFor($admin);

        $response = $this->withToken($adminToken)
            ->postJson('/api/users', [
                'name' => '  New Cashier  ',
                'email' => '  NEW.CASHIER@Example.COM ',
                'password' => 'Secret@123',
                'role' => 'cashier',
                'is_active' => true,
            ])
            ->assertCreated()
            ->assertJsonPath('data.name', 'New Cashier')
            ->assertJsonPath('data.email', 'new.cashier@example.com')
            ->assertJsonPath('data.role', 'cashier')
            ->assertJsonPath('data.is_active', true);

        $userId = $response->json('data.id');
        $this->assertArrayNotHasKey('password', $response->json('data'));

        $this->withToken($adminToken)
            ->postJson('/api/users', [
                'name' => 'Duplicate',
                'email' => 'new.cashier@example.com',
                'password' => 'Secret@123',
                'role' => 'cashier',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['email']);

        $this->withToken($adminToken)
            ->postJson('/api/users', [
                'name' => 'Bad Role',
                'email' => 'bad.role@example.com',
                'password' => '123',
                'role' => 'superadmin',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['password', 'role']);

        $newUser = User::findOrFail($userId);
        $newUser->createToken('device-1');
        $newUser->createToken('device-2');

        $this->withToken($adminToken)
            ->getJson('/api/users?role=cashier&search=new.cashier')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $userId);

        $this->withToken($adminToken)
            ->patchJson('/api/users/'.$userId.'/status', ['is_active' => false])
            ->assertOk()
            ->assertJsonPath('data.is_active', false);

        $this->assertSame(0, $newUser->tokens()->count());
        $this->assertFalse($newUser->fresh()->is_active);

        $this->withToken($adminToken)
            ->patchJson('/api/users/'.$userId.'/status', ['is_active' => true])
            ->assertOk()
            ->assertJsonPath('data.is_active', true);
    }

    public function test_admin_cannot_deactivate_or_delete_self(): void
    {
        $admin = User::factory()->admin()->create();
        $token = $this->tokenFor($admin);

        $this->withToken($token)
            ->patchJson('/api/users/'.$admin->id.'/status', ['is_active' => false])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['is_active']);

        $this->assertTrue($admin->fresh()->is_active);

        $this->withToken($token)
            ->deleteJson('/api/users/'.$admin->id)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user']);

        $this->assertDatabaseHas('users', ['id' => $admin->id]);
    }

    public function test_admin_can_delete_unreferenced_user_but_not_user_with_orders(): void
    {
        $admin = User::factory()->admin()->create();
        $staff = User::factory()->cashier()->create(['email' => 'staff@example.com']);
        $withOrders = User::factory()->cashier()->create(['email' => 'orders@example.com']);
        $token = $this->tokenFor($admin);

        Order::create([
            'user_id' => $withOrders->id,
            'order_type' => 'takeaway',
        ]);

        $this->withToken($token)
            ->deleteJson('/api/users/'.$withOrders->id)
            ->assertStatus(409);

        $this->assertDatabaseHas('users', ['id' => $withOrders->id]);

        $this->withToken($token)
            ->deleteJson('/api/users/'.$staff->id)
            ->assertOk()
            ->assertJsonPath('message', 'User deleted successfully.');

        $this->assertDatabaseMissing('users', ['id' => $staff->id]);
    }
}
