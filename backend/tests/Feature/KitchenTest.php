<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\MenuItem;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Table;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class KitchenTest extends TestCase
{
    use RefreshDatabase;

    private function tokenFor(User $user): string
    {
        return $user->createToken('test')->plainTextToken;
    }

    private function createOrder(User $user, string $status, string $createdAt, ?Table $table = null): Order
    {
        $order = Order::create([
            'user_id' => $user->id,
            'table_id' => $table?->id,
            'order_type' => $table !== null ? 'dine_in' : 'takeaway',
            'status' => $status,
        ]);

        $order->forceFill(['created_at' => $createdAt, 'updated_at' => $createdAt])->save();

        return $order;
    }

    public function test_kitchen_screen_is_restricted_to_kitchen_and_admin_roles(): void
    {
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();
        $admin = User::factory()->admin()->create();

        $this->getJson('/api/kitchen/orders')->assertStatus(401);

        $this->withToken($this->tokenFor($cashier))
            ->getJson('/api/kitchen/orders')
            ->assertStatus(403);

        $this->withToken($this->tokenFor($kitchen))
            ->getJson('/api/kitchen/orders')
            ->assertOk();

        $this->withToken($this->tokenFor($admin))
            ->getJson('/api/kitchen/orders')
            ->assertOk();
    }

    public function test_kitchen_orders_returns_only_pending_and_preparing_oldest_first_with_items_and_table(): void
    {
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();
        $category = Category::create(['name' => 'Food']);
        $item = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Burger',
            'price' => '20.00',
            'is_available' => true,
        ]);
        $table = Table::create(['table_number' => 'T1', 'capacity' => 4, 'status' => 'occupied']);

        $preparing = $this->createOrder($cashier, 'preparing', '2026-01-01 10:05:00', $table);
        $pendingLater = $this->createOrder($cashier, 'pending', '2026-01-01 10:10:00');
        $pendingEarliest = $this->createOrder($cashier, 'pending', '2026-01-01 10:00:00');
        $this->createOrder($cashier, 'ready', '2026-01-01 09:50:00');
        $this->createOrder($cashier, 'completed', '2026-01-01 09:40:00');
        $this->createOrder($cashier, 'cancelled', '2026-01-01 09:30:00');

        OrderItem::create([
            'order_id' => $preparing->id,
            'menu_item_id' => $item->id,
            'quantity' => 2,
            'unit_price' => '20.00',
        ]);

        $response = $this->withToken($this->tokenFor($kitchen))
            ->getJson('/api/kitchen/orders')
            ->assertOk()
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.id', $pendingEarliest->id)
            ->assertJsonPath('data.1.id', $preparing->id)
            ->assertJsonPath('data.2.id', $pendingLater->id)
            ->assertJsonPath('data.1.table.table_number', 'T1')
            ->assertJsonPath('data.1.order_items.0.menu_item.name', 'Burger')
            ->assertJsonPath('data.1.order_items.0.quantity', 2);
    }

    public function test_kitchen_status_transitions_are_limited_to_pending_to_preparing_and_preparing_to_ready(): void
    {
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();
        $token = $this->tokenFor($kitchen);

        $pending = $this->createOrder($cashier, 'pending', '2026-01-01 10:00:00');
        $preparing = $this->createOrder($cashier, 'preparing', '2026-01-01 10:01:00');
        $ready = $this->createOrder($cashier, 'ready', '2026-01-01 10:02:00');

        // pending -> ready is not allowed.
        $this->withToken($token)
            ->patchJson('/api/kitchen/orders/'.$pending->id.'/status', ['status' => 'ready'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        // Kitchen cannot complete or cancel an order.
        $this->withToken($token)
            ->patchJson('/api/kitchen/orders/'.$pending->id.'/status', ['status' => 'completed'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        // pending -> preparing is allowed.
        $this->withToken($token)
            ->patchJson('/api/kitchen/orders/'.$pending->id.'/status', ['status' => 'preparing'])
            ->assertOk()
            ->assertJsonPath('data.status', 'preparing');

        // Backwards transition preparing -> pending is not allowed.
        $this->withToken($token)
            ->patchJson('/api/kitchen/orders/'.$preparing->id.'/status', ['status' => 'pending'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        // preparing -> ready is allowed.
        $this->withToken($token)
            ->patchJson('/api/kitchen/orders/'.$preparing->id.'/status', ['status' => 'ready'])
            ->assertOk()
            ->assertJsonPath('data.status', 'ready');

        // ready -> preparing is not allowed.
        $this->withToken($token)
            ->patchJson('/api/kitchen/orders/'.$ready->id.'/status', ['status' => 'preparing'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        // Cashier cannot use kitchen status endpoint.
        $this->withToken($this->tokenFor($cashier))
            ->patchJson('/api/kitchen/orders/'.$ready->id.'/status', ['status' => 'preparing'])
            ->assertStatus(403);

        // Ready orders disappear from the kitchen display.
        $this->withToken($token)
            ->getJson('/api/kitchen/orders')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $pending->id);
    }
}
