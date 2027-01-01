<?php

namespace Tests\Feature;

use App\Enums\OrderStatus;
use App\Enums\OrderType;
use App\Enums\ReservationStatus;
use App\Enums\TableStatus;
use App\Enums\UserRole;
use App\Models\Category;
use App\Models\MenuItem;
use App\Models\Order;
use App\Models\Reservation;
use App\Models\Table;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class RbacIdorTest extends TestCase
{
    use RefreshDatabase;

    private function tokenFor(User $user): string
    {
        return $user->createToken('test')->plainTextToken;
    }

    public function test_guests_and_unauthorized_roles_cannot_access_or_mutate_resources_by_id(): void
    {
        $admin = User::factory()->admin()->create();
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();

        $category = Category::create(['name' => 'Main', 'is_active' => true, 'sort_order' => 0]);
        $menuItem = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Original Burger',
            'price' => '20.00',
            'is_available' => true,
        ]);
        $table = Table::create([
            'table_number' => 'T1',
            'capacity' => 4,
            'status' => TableStatus::Occupied->value,
        ]);
        $order = Order::create([
            'table_id' => $table->id,
            'user_id' => $cashier->id,
            'order_type' => OrderType::DineIn,
            'status' => OrderStatus::Pending,
            'subtotal' => '20.00',
            'tax' => '3.00',
            'discount' => '0.00',
            'total_amount' => '23.00',
        ]);
        $reservation = Reservation::create([
            'table_id' => $table->id,
            'customer_name' => 'Private Customer',
            'customer_phone' => '+963944123456',
            'party_size' => 2,
            'reserved_for' => now()->addDay()->setTime(19, 0),
            'status' => ReservationStatus::Pending,
        ]);

        $guestRequests = [
            ['GET', '/api/orders/'.$order->id, []],
            ['PATCH', '/api/orders/'.$order->id.'/status', ['status' => 'preparing']],
            ['GET', '/api/tables/'.$table->id.'/bill', []],
            ['POST', '/api/tables/'.$table->id.'/settle', []],
            ['GET', '/api/menu-items/'.$menuItem->id, []],
            ['PATCH', '/api/menu-items/'.$menuItem->id, ['name' => 'Hacked']],
            ['DELETE', '/api/menu-items/'.$menuItem->id, []],
            ['GET', '/api/reservations', []],
            ['PATCH', '/api/reservations/'.$reservation->id.'/approve', []],
            ['PATCH', '/api/reservations/'.$reservation->id.'/reject', []],
            ['GET', '/api/users', []],
            ['PATCH', '/api/users/'.$cashier->id.'/status', ['is_active' => false]],
            ['DELETE', '/api/users/'.$cashier->id, []],
            ['GET', '/api/reports/summary', []],
            ['GET', '/api/kitchen/orders', []],
            ['PATCH', '/api/kitchen/orders/'.$order->id.'/status', ['status' => 'preparing']],
        ];

        foreach ($guestRequests as [$method, $uri, $payload]) {
            $this->json($method, $uri, $payload)
                ->assertStatus(401)
                ->assertJsonPath('message', 'Unauthenticated.');
        }

        $kitchenToken = $this->tokenFor($kitchen);
        $kitchenRequests = [
            ['GET', '/api/orders/'.$order->id, []],
            ['PATCH', '/api/orders/'.$order->id.'/status', ['status' => 'completed']],
            ['GET', '/api/tables/'.$table->id.'/bill', []],
            ['POST', '/api/tables/'.$table->id.'/settle', []],
            ['GET', '/api/tables', []],
            ['PATCH', '/api/tables/'.$table->id.'/status', ['status' => 'available']],
            ['PATCH', '/api/menu-items/'.$menuItem->id.'/availability', ['is_available' => false]],
            ['GET', '/api/reservations', []],
            ['PATCH', '/api/reservations/'.$reservation->id.'/approve', []],
            ['PATCH', '/api/reservations/'.$reservation->id.'/reject', []],
            ['GET', '/api/users', []],
            ['PATCH', '/api/users/'.$cashier->id.'/status', ['is_active' => false]],
            ['DELETE', '/api/users/'.$cashier->id, []],
            ['GET', '/api/reports/summary', []],
        ];

        foreach ($kitchenRequests as [$method, $uri, $payload]) {
            $this->withToken($kitchenToken)
                ->json($method, $uri, $payload)
                ->assertStatus(403);
        }

        $cashierToken = $this->tokenFor($cashier);
        $cashierAdminRequests = [
            ['PATCH', '/api/categories/'.$category->id, ['name' => 'Hacked']],
            ['DELETE', '/api/categories/'.$category->id, []],
            ['PATCH', '/api/menu-items/'.$menuItem->id, ['name' => 'Hacked']],
            ['DELETE', '/api/menu-items/'.$menuItem->id, []],
            ['POST', '/api/tables', ['table_number' => 'T99', 'capacity' => 2]],
            ['PATCH', '/api/tables/'.$table->id, ['table_number' => 'Hacked']],
            ['DELETE', '/api/tables/'.$table->id, []],
            ['GET', '/api/users', []],
            ['POST', '/api/users', [
                'name' => 'Escalated Admin',
                'email' => 'escalated@example.com',
                'password' => 'Secret@123',
                'password_confirmation' => 'Secret@123',
                'role' => 'admin',
            ]],
            ['PATCH', '/api/users/'.$admin->id.'/status', ['is_active' => false]],
            ['DELETE', '/api/users/'.$admin->id, []],
            ['GET', '/api/reports/summary', []],
            ['GET', '/api/kitchen/orders', []],
            ['PATCH', '/api/kitchen/orders/'.$order->id.'/status', ['status' => 'preparing']],
        ];

        foreach ($cashierAdminRequests as [$method, $uri, $payload]) {
            $this->withToken($cashierToken)
                ->json($method, $uri, $payload)
                ->assertStatus(403);
        }

        // Forbidden attempts must not have changed any resource.
        $this->assertSame(OrderStatus::Pending, $order->fresh()->status);
        $this->assertSame(TableStatus::Occupied, $table->fresh()->status);
        $this->assertSame('Original Burger', $menuItem->fresh()->name);
        $this->assertSame('Main', $category->fresh()->name);
        $this->assertSame(ReservationStatus::Pending, $reservation->fresh()->status);
        $this->assertSame(UserRole::Admin, $admin->fresh()->role);
        $this->assertTrue($admin->fresh()->is_active);
        $this->assertTrue($cashier->fresh()->is_active);
        $this->assertDatabaseMissing('users', ['email' => 'escalated@example.com']);
        $this->assertDatabaseHas('tables', ['id' => $table->id]);
    }

    public function test_disabled_user_tokens_are_rejected_and_admin_deactivation_revokes_tokens(): void
    {
        $cashier = User::factory()->cashier()->create();
        $cashierToken = $this->tokenFor($cashier);

        // Simulate a stale token for an account disabled outside the API flow.
        $cashier->forceFill(['is_active' => false])->save();

        foreach ([
            ['GET', '/api/auth/me'],
            ['GET', '/api/orders'],
            ['GET', '/api/menu-items'],
            ['GET', '/api/tables'],
        ] as [$method, $uri]) {
            $this->withToken($cashierToken)
                ->json($method, $uri)
                ->assertStatus(403)
                ->assertJsonPath('message', 'Your account has been deactivated.');
        }

        $admin = User::factory()->admin()->create();
        $activeCashier = User::factory()->cashier()->create();
        $activeToken = $this->tokenFor($activeCashier);

        $this->withToken($this->tokenFor($admin))
            ->patchJson('/api/users/'.$activeCashier->id.'/status', ['is_active' => false])
            ->assertOk()
            ->assertJsonPath('data.is_active', false);

        $this->withToken($activeToken)
            ->getJson('/api/orders')
            ->assertStatus(401)
            ->assertJsonPath('message', 'Unauthenticated.');

        $this->assertSame(0, $activeCashier->tokens()->count());
    }

    public function test_public_availability_hides_customer_pii_and_reservation_management_is_role_protected(): void
    {
        $admin = User::factory()->admin()->create();
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();

        $table = Table::create([
            'table_number' => 'T1',
            'capacity' => 4,
            'status' => TableStatus::Available->value,
        ]);
        $slot = now()->addDay()->setTime(19, 0);
        $reservation = Reservation::create([
            'table_id' => $table->id,
            'customer_name' => 'Private Customer',
            'customer_phone' => '+963944123456',
            'party_size' => 2,
            'reserved_for' => $slot,
            'status' => ReservationStatus::Approved,
            'notes' => 'Private allergy note',
        ]);

        // Public availability must not expose customer identity, contact or notes.
        $publicResponse = $this->getJson('/api/public/tables?'.http_build_query([
            'reserved_for' => $slot->copy()->addMinutes(30)->toISOString(),
            'party_size' => 2,
        ]))
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.table_number', 'T1')
            ->assertJsonPath('data.0.is_available', false);

        $this->assertEqualsCanonicalizing(
            ['id', 'table_number', 'capacity', 'is_available'],
            array_keys($publicResponse->json('data.0')),
        );

        $publicContent = $publicResponse->getContent();
        foreach (['Private Customer', '+963944123456', 'Private allergy note', 'customer_name', 'customer_phone'] as $sensitive) {
            $this->assertStringNotContainsString($sensitive, $publicContent);
        }

        // Guests cannot list or moderate reservations containing customer PII.
        $this->getJson('/api/reservations')->assertStatus(401);
        $this->patchJson('/api/reservations/'.$reservation->id.'/approve')->assertStatus(401);

        // Kitchen staff cannot read reservation PII or change reservation state.
        $kitchenResponse = $this->withToken($this->tokenFor($kitchen))
            ->getJson('/api/reservations')
            ->assertStatus(403);
        $this->assertStringNotContainsString('Private Customer', $kitchenResponse->getContent());
        $this->assertStringNotContainsString('+963944123456', $kitchenResponse->getContent());

        $this->withToken($this->tokenFor($kitchen))
            ->patchJson('/api/reservations/'.$reservation->id.'/reject')
            ->assertStatus(403);

        $this->assertSame(ReservationStatus::Approved, $reservation->fresh()->status);

        // Authorized front-of-house staff can access reservations with customer details.
        foreach ([$cashier, $admin] as $staff) {
            $this->withToken($this->tokenFor($staff))
                ->getJson('/api/reservations')
                ->assertOk()
                ->assertJsonPath('data.0.id', $reservation->id)
                ->assertJsonPath('data.0.customer_name', 'Private Customer')
                ->assertJsonPath('data.0.customer_phone', '+963944123456');
        }
    }
}
