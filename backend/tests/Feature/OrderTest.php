<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\MenuItem;
use App\Models\Order;
use App\Models\Table;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Log;
use Tests\TestCase;

class OrderTest extends TestCase
{
    use RefreshDatabase;

    private function tokenFor(User $user): string
    {
        return $user->createToken('test')->plainTextToken;
    }

    public function test_order_creation_requires_allowed_role_and_authentication(): void
    {
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();
        $category = Category::create(['name' => 'Drinks']);
        $item = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Cola',
            'price' => '5.00',
            'is_available' => true,
        ]);

        $payload = [
            'order_type' => 'takeaway',
            'items' => [['menu_item_id' => $item->id, 'quantity' => 1]],
        ];

        $this->postJson('/api/orders', $payload)->assertStatus(401);

        $this->withToken($this->tokenFor($kitchen))
            ->postJson('/api/orders', $payload)
            ->assertStatus(403);

        $this->withToken($this->tokenFor($kitchen))
            ->getJson('/api/orders')
            ->assertStatus(403);

        $this->withToken($this->tokenFor($cashier))
            ->postJson('/api/orders', $payload)
            ->assertCreated();
    }

    public function test_order_totals_are_calculated_on_server_and_unit_prices_are_snapshotted(): void
    {
        $admin = User::factory()->admin()->create();
        $category = Category::create(['name' => 'Food']);
        $burger = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Burger',
            'price' => '20.00',
            'is_available' => true,
        ]);
        $water = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Water',
            'price' => '5.50',
            'is_available' => true,
        ]);

        $response = $this->withToken($this->tokenFor($admin))
            ->postJson('/api/orders', [
                'order_type' => 'takeaway',
                'notes' => 'No onion',
                'subtotal' => '1.00',
                'tax' => '999.00',
                'discount' => '5.50',
                'total_amount' => '1.00',
                'status' => 'completed',
                'items' => [
                    [
                        'menu_item_id' => $burger->id,
                        'quantity' => 2,
                        'unit_price' => '0.01',
                        'notes' => 'Well done',
                    ],
                    [
                        'menu_item_id' => $water->id,
                        'quantity' => 1,
                        'unit_price' => '0.01',
                    ],
                ],
            ])
            ->assertCreated()
            ->assertJsonPath('data.order_type', 'takeaway')
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.user_id', $admin->id)
            ->assertJsonPath('data.subtotal', '45.50')
            ->assertJsonPath('data.discount', '5.50')
            ->assertJsonPath('data.tax', '6.00')
            ->assertJsonPath('data.total_amount', '46.00')
            ->assertJsonPath('data.order_items.0.unit_price', '20.00')
            ->assertJsonPath('data.order_items.0.line_total', '40.00')
            ->assertJsonPath('data.order_items.1.unit_price', '5.50');

        $orderId = $response->json('data.id');

        // Later menu price changes must never rewrite the historical order.
        $burger->update(['price' => '99.99']);
        $water->update(['price' => '12.00']);

        $this->withToken($this->tokenFor($admin))
            ->getJson('/api/orders/'.$orderId)
            ->assertOk()
            ->assertJsonPath('data.total_amount', '46.00')
            ->assertJsonPath('data.order_items.0.unit_price', '20.00')
            ->assertJsonPath('data.order_items.1.unit_price', '5.50');
    }

    public function test_only_admin_can_apply_discount_and_discounts_are_audited(): void
    {
        Log::spy();

        $admin = User::factory()->admin()->create();
        $cashier = User::factory()->cashier()->create();
        $category = Category::create(['name' => 'Food']);
        $item = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Meal',
            'price' => '20.00',
            'is_available' => true,
        ]);

        $payload = [
            'order_type' => 'takeaway',
            'discount' => '5.00',
            'items' => [['menu_item_id' => $item->id, 'quantity' => 1]],
        ];

        $this->withToken($this->tokenFor($cashier))
            ->postJson('/api/orders', $payload)
            ->assertStatus(403)
            ->assertJsonPath('message', 'Only administrators can apply discounts.');

        $this->assertDatabaseCount('orders', 0);
        Log::shouldNotHaveReceived('info');

        $response = $this->withToken($this->tokenFor($admin))
            ->postJson('/api/orders', $payload)
            ->assertCreated()
            ->assertJsonPath('data.discount', '5.00')
            ->assertJsonPath('data.total_amount', '17.25');

        $orderId = $response->json('data.id');

        Log::shouldHaveReceived('info')
            ->once()
            ->withArgs(function (string $message, array $context = []) use ($admin, $orderId): bool {
                return $message === 'Order discount applied.'
                    && ($context['event'] ?? null) === 'order.discount_applied'
                    && ($context['order_id'] ?? null) === $orderId
                    && ($context['actor_id'] ?? null) === $admin->id
                    && ($context['actor_email'] ?? null) === $admin->email
                    && ($context['actor_role'] ?? null) === 'admin'
                    && ($context['discount'] ?? null) === '5.00';
            });
    }

    public function test_discount_cannot_exceed_max_discount_percentage(): void
    {
        config(['pos.max_discount_percent' => 20]);

        $admin = User::factory()->admin()->create();
        $category = Category::create(['name' => 'Food']);
        $item = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Meal',
            'price' => '100.00',
            'is_available' => true,
        ]);
        $token = $this->tokenFor($admin);

        $this->withToken($token)
            ->postJson('/api/orders', [
                'order_type' => 'takeaway',
                'discount' => '20.01',
                'items' => [['menu_item_id' => $item->id, 'quantity' => 1]],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['discount']);

        $this->assertDatabaseCount('orders', 0);

        $this->withToken($token)
            ->postJson('/api/orders', [
                'order_type' => 'takeaway',
                'discount' => '20.00',
                'items' => [['menu_item_id' => $item->id, 'quantity' => 1]],
            ])
            ->assertCreated()
            ->assertJsonPath('data.discount', '20.00')
            ->assertJsonPath('data.subtotal', '100.00')
            ->assertJsonPath('data.tax', '12.00')
            ->assertJsonPath('data.total_amount', '92.00');
    }

    public function test_order_creation_validates_items_availability_quantity_and_discount(): void
    {
        $cashier = User::factory()->cashier()->create();
        $token = $this->tokenFor($cashier);
        $category = Category::create(['name' => 'Food']);
        $available = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Pasta',
            'price' => '30.00',
            'is_available' => true,
        ]);
        $unavailable = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Sold Out Soup',
            'price' => '15.00',
            'is_available' => false,
        ]);

        $this->withToken($token)
            ->postJson('/api/orders', [
                'order_type' => 'takeaway',
                'items' => [],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['items']);

        $this->withToken($token)
            ->postJson('/api/orders', [
                'order_type' => 'takeaway',
                'items' => [['menu_item_id' => $available->id, 'quantity' => 0]],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['items.0.quantity']);

        $this->withToken($token)
            ->postJson('/api/orders', [
                'order_type' => 'takeaway',
                'items' => [['menu_item_id' => 99999, 'quantity' => 1]],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['items.0.menu_item_id']);

        $this->withToken($token)
            ->postJson('/api/orders', [
                'order_type' => 'takeaway',
                'items' => [['menu_item_id' => $unavailable->id, 'quantity' => 1]],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['items']);

        $this->withToken($token)
            ->postJson('/api/orders', [
                'order_type' => 'takeaway',
                'discount' => '100.00',
                'items' => [['menu_item_id' => $available->id, 'quantity' => 1]],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['discount']);

        $this->assertDatabaseCount('orders', 0);
    }

    public function test_dine_in_order_requires_available_table_and_occupies_it_until_completion_or_cancellation(): void
    {
        $cashier = User::factory()->cashier()->create();
        $token = $this->tokenFor($cashier);
        $category = Category::create(['name' => 'Food']);
        $item = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Meal',
            'price' => '50.00',
            'is_available' => true,
        ]);
        $table = Table::create(['table_number' => 'T1', 'capacity' => 4, 'status' => 'available']);
        $reservedTable = Table::create(['table_number' => 'T2', 'capacity' => 4, 'status' => 'reserved']);

        $this->withToken($token)
            ->postJson('/api/orders', [
                'order_type' => 'dine_in',
                'items' => [['menu_item_id' => $item->id, 'quantity' => 1]],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['table_id']);

        $this->withToken($token)
            ->postJson('/api/orders', [
                'order_type' => 'dine_in',
                'table_id' => $reservedTable->id,
                'items' => [['menu_item_id' => $item->id, 'quantity' => 1]],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['table_id']);

        $createResponse = $this->withToken($token)
            ->postJson('/api/orders', [
                'order_type' => 'dine_in',
                'table_id' => $table->id,
                'items' => [['menu_item_id' => $item->id, 'quantity' => 2]],
            ])
            ->assertCreated()
            ->assertJsonPath('data.table_id', $table->id)
            ->assertJsonPath('data.table.status', 'occupied')
            ->assertJsonPath('data.subtotal', '100.00')
            ->assertJsonPath('data.tax', '15.00')
            ->assertJsonPath('data.total_amount', '115.00');

        $orderId = $createResponse->json('data.id');
        $this->assertSame('occupied', $table->fresh()->status->value);
        $this->assertSame('reserved', $reservedTable->fresh()->status->value);

        // Table cannot be freed while the dine-in order is still active.
        $this->withToken($token)
            ->patchJson('/api/tables/'.$table->id.'/status', ['status' => 'available'])
            ->assertStatus(422);

        // Invalid skip transition is rejected.
        $this->withToken($token)
            ->patchJson('/api/orders/'.$orderId.'/status', ['status' => 'completed'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        foreach (['preparing', 'ready', 'completed'] as $status) {
            $this->withToken($token)
                ->patchJson('/api/orders/'.$orderId.'/status', ['status' => $status])
                ->assertOk()
                ->assertJsonPath('data.status', $status);
        }

        $this->assertSame('available', $table->fresh()->status->value);

        // Completed orders are terminal.
        $this->withToken($token)
            ->patchJson('/api/orders/'.$orderId.'/status', ['status' => 'cancelled'])
            ->assertStatus(422);

        // Cancelling another active dine-in order frees the table too.
        $secondOrder = $this->withToken($token)
            ->postJson('/api/orders', [
                'order_type' => 'dine_in',
                'table_id' => $table->id,
                'items' => [['menu_item_id' => $item->id, 'quantity' => 1]],
            ])
            ->assertCreated();

        $this->assertSame('occupied', $table->fresh()->status->value);

        $this->withToken($token)
            ->patchJson('/api/orders/'.$secondOrder->json('data.id').'/status', ['status' => 'cancelled'])
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled');

        $this->assertSame('available', $table->fresh()->status->value);
    }

    public function test_orders_can_be_filtered_by_status_type_and_table(): void
    {
        $cashier = User::factory()->cashier()->create();
        $token = $this->tokenFor($cashier);
        $table = Table::create(['table_number' => 'T9', 'capacity' => 4]);

        $takeaway = Order::create([
            'user_id' => $cashier->id,
            'order_type' => 'takeaway',
            'status' => 'pending',
        ]);
        $dineIn = Order::create([
            'table_id' => $table->id,
            'user_id' => $cashier->id,
            'order_type' => 'dine_in',
            'status' => 'preparing',
        ]);
        Order::create([
            'user_id' => $cashier->id,
            'order_type' => 'delivery',
            'status' => 'ready',
        ]);

        $this->withToken($token)
            ->getJson('/api/orders')
            ->assertOk()
            ->assertJsonCount(3, 'data');

        $this->withToken($token)
            ->getJson('/api/orders?status=preparing')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $dineIn->id);

        $this->withToken($token)
            ->getJson('/api/orders?order_type=takeaway')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $takeaway->id);

        $this->withToken($token)
            ->getJson('/api/orders?table_id='.$table->id)
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $dineIn->id);
    }
}
