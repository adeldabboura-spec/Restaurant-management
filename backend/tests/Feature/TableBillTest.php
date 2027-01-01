<?php

namespace Tests\Feature;

use App\Enums\OrderStatus;
use App\Enums\OrderType;
use App\Models\Category;
use App\Models\MenuItem;
use App\Models\Order;
use App\Models\Table;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TableBillTest extends TestCase
{
    use RefreshDatabase;

    private function tokenFor(User $user): string
    {
        return $user->createToken('test')->plainTextToken;
    }

    private function menuItem(Category $category, string $name, string $price): MenuItem
    {
        return MenuItem::create([
            'category_id' => $category->id,
            'name' => $name,
            'price' => $price,
            'is_available' => true,
        ]);
    }

    /**
     * @param  array<int, array<string, mixed>>  $items
     */
    private function createDineInOrder(string $token, int $tableId, array $items, float $discount = 0.0): int
    {
        $payload = [
            'order_type' => 'dine_in',
            'table_id' => $tableId,
            'items' => $items,
        ];

        if ($discount > 0) {
            $payload['discount'] = $discount;
        }

        return (int) $this->withToken($token)
            ->postJson('/api/orders', $payload)
            ->assertCreated()
            ->json('data.id');
    }

    public function test_bill_consolidates_all_open_orders_for_a_table(): void
    {
        $cashier = User::factory()->cashier()->create();
        $admin = User::factory()->admin()->create();
        $token = $this->tokenFor($cashier);
        $adminToken = $this->tokenFor($admin);

        $category = Category::create(['name' => 'Food']);
        $meal = $this->menuItem($category, 'Meal', '50.00');
        $cola = $this->menuItem($category, 'Cola', '5.00');
        $tea = $this->menuItem($category, 'Tea', '3.00');

        $table = Table::create(['table_number' => 'T1', 'capacity' => 4, 'status' => 'available']);
        $otherTable = Table::create(['table_number' => 'T2', 'capacity' => 2, 'status' => 'available']);

        // Order #1: 2 x Meal (100.00) + 1 x Cola (5.00) = 105.00, tax 15.75, total 120.75.
        $firstOrderId = $this->createDineInOrder($token, $table->id, [
            ['menu_item_id' => $meal->id, 'quantity' => 2],
            ['menu_item_id' => $cola->id, 'quantity' => 1],
        ]);

        // Order #2 on the now occupied table: 3 x Cola (15.00) - 5.00 (admin discount) = 10.00, tax 1.50, total 11.50.
        $secondOrderId = $this->createDineInOrder($adminToken, $table->id, [
            ['menu_item_id' => $cola->id, 'quantity' => 3],
        ], 5.0);

        $this->assertSame('occupied', $table->fresh()->status->value);

        // An open order on another table must not be included.
        $this->createDineInOrder($token, $otherTable->id, [
            ['menu_item_id' => $meal->id, 'quantity' => 1],
        ]);

        // Completed and cancelled orders on the same table must not be included.
        $closedOrder = Order::create([
            'table_id' => $table->id,
            'user_id' => $cashier->id,
            'order_type' => OrderType::DineIn,
            'status' => OrderStatus::Completed,
            'subtotal' => '30.00',
            'tax' => '4.50',
            'discount' => '0.00',
            'total_amount' => '34.50',
        ]);
        $closedOrder->orderItems()->create([
            'menu_item_id' => $tea->id,
            'quantity' => 10,
            'unit_price' => '3.00',
        ]);

        $cancelledOrder = Order::create([
            'table_id' => $table->id,
            'user_id' => $cashier->id,
            'order_type' => OrderType::DineIn,
            'status' => OrderStatus::Cancelled,
            'subtotal' => '50.00',
            'tax' => '7.50',
            'discount' => '0.00',
            'total_amount' => '57.50',
        ]);
        $cancelledOrder->orderItems()->create([
            'menu_item_id' => $meal->id,
            'quantity' => 5,
            'unit_price' => '50.00',
        ]);

        $this->withToken($token)
            ->getJson('/api/tables/'.$table->id.'/bill')
            ->assertOk()
            ->assertJsonPath('data.table.id', $table->id)
            ->assertJsonPath('data.table.table_number', 'T1')
            ->assertJsonPath('data.table.status', 'occupied')
            ->assertJsonPath('data.orders_count', 2)
            ->assertJsonCount(2, 'data.orders')
            ->assertJsonPath('data.orders.0.id', $firstOrderId)
            ->assertJsonPath('data.orders.1.id', $secondOrderId)
            ->assertJsonPath('data.orders.0.total_amount', '120.75')
            ->assertJsonPath('data.orders.1.total_amount', '11.50')
            ->assertJsonCount(2, 'data.items')
            ->assertJsonPath('data.items.0.menu_item_id', $cola->id)
            ->assertJsonPath('data.items.0.item_name', 'Cola')
            ->assertJsonPath('data.items.0.total_quantity', 4)
            ->assertJsonPath('data.items.0.unit_price', '5.00')
            ->assertJsonPath('data.items.0.line_total', '20.00')
            ->assertJsonPath('data.items.1.menu_item_id', $meal->id)
            ->assertJsonPath('data.items.1.item_name', 'Meal')
            ->assertJsonPath('data.items.1.total_quantity', 2)
            ->assertJsonPath('data.items.1.unit_price', '50.00')
            ->assertJsonPath('data.items.1.line_total', '100.00')
            ->assertJsonPath('data.subtotal', '120.00')
            ->assertJsonPath('data.discount', '5.00')
            ->assertJsonPath('data.tax', '17.25')
            ->assertJsonPath('data.total', '132.25');

        // Administrators can view the same consolidated bill.
        $this->withToken($this->tokenFor($admin))
            ->getJson('/api/tables/'.$table->id.'/bill')
            ->assertOk()
            ->assertJsonPath('data.orders_count', 2)
            ->assertJsonPath('data.total', '132.25');
    }

    public function test_settling_a_table_closes_all_its_open_orders_and_frees_it(): void
    {
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();
        $token = $this->tokenFor($cashier);

        $category = Category::create(['name' => 'Food']);
        $meal = $this->menuItem($category, 'Meal', '50.00');

        $table = Table::create(['table_number' => 'T1', 'capacity' => 4, 'status' => 'available']);
        $otherTable = Table::create(['table_number' => 'T2', 'capacity' => 2, 'status' => 'available']);
        $emptyTable = Table::create(['table_number' => 'T3', 'capacity' => 2, 'status' => 'occupied']);

        // 2 x Meal = 100.00, tax 15.00, total 115.00.
        $firstOrderId = $this->createDineInOrder($token, $table->id, [
            ['menu_item_id' => $meal->id, 'quantity' => 2],
        ]);

        // 1 x Meal = 50.00, tax 7.50, total 57.50.
        $secondOrderId = $this->createDineInOrder($token, $table->id, [
            ['menu_item_id' => $meal->id, 'quantity' => 1],
        ]);

        // Open order on another table must remain active after settling T1.
        $otherOrderId = $this->createDineInOrder($token, $otherTable->id, [
            ['menu_item_id' => $meal->id, 'quantity' => 3],
        ]);

        // Already completed order on the settled table stays completed.
        $closedOrder = Order::create([
            'table_id' => $table->id,
            'user_id' => $cashier->id,
            'order_type' => OrderType::DineIn,
            'status' => OrderStatus::Completed,
            'subtotal' => '100.00',
            'tax' => '15.00',
            'discount' => '0.00',
            'total_amount' => '115.00',
        ]);

        $this->withToken($token)
            ->postJson('/api/tables/'.$table->id.'/settle')
            ->assertOk()
            ->assertJsonPath('data.table.id', $table->id)
            ->assertJsonPath('data.table.status', 'available')
            ->assertJsonPath('data.settled_orders_count', 2)
            ->assertJsonPath('data.settled_total', '172.50');

        $this->assertSame(OrderStatus::Completed, Order::findOrFail($firstOrderId)->status);
        $this->assertSame(OrderStatus::Completed, Order::findOrFail($secondOrderId)->status);
        $this->assertSame(OrderStatus::Completed, $closedOrder->fresh()->status);
        $this->assertSame(OrderStatus::Pending, Order::findOrFail($otherOrderId)->status);
        $this->assertSame('available', $table->fresh()->status->value);
        $this->assertSame('occupied', $otherTable->fresh()->status->value);

        // KDS no longer lists the settled orders; the other table's order is still active.
        $this->withToken($this->tokenFor($kitchen))
            ->getJson('/api/kitchen/orders')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $otherOrderId);

        // The settled table now reports an empty bill.
        $this->withToken($token)
            ->getJson('/api/tables/'.$table->id.'/bill')
            ->assertOk()
            ->assertJsonPath('data.orders_count', 0)
            ->assertJsonCount(0, 'data.orders')
            ->assertJsonCount(0, 'data.items')
            ->assertJsonPath('data.subtotal', '0.00')
            ->assertJsonPath('data.discount', '0.00')
            ->assertJsonPath('data.tax', '0.00')
            ->assertJsonPath('data.total', '0.00');

        // Settling again is rejected because there are no open orders anymore.
        $this->withToken($token)
            ->postJson('/api/tables/'.$table->id.'/settle')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['table']);

        // A table without any open orders cannot be settled either.
        $this->withToken($token)
            ->postJson('/api/tables/'.$emptyTable->id.'/settle')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['table']);

        $this->assertSame('occupied', $emptyTable->fresh()->status->value);
    }

    public function test_table_bill_and_settlement_require_authentication_and_admin_or_cashier_role(): void
    {
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();
        $table = Table::create(['table_number' => 'T1', 'capacity' => 2, 'status' => 'occupied']);
        $order = Order::create([
            'table_id' => $table->id,
            'user_id' => $cashier->id,
            'order_type' => OrderType::DineIn,
            'status' => OrderStatus::Pending,
            'subtotal' => '10.00',
            'tax' => '1.50',
            'discount' => '0.00',
            'total_amount' => '11.50',
        ]);

        // Guests are rejected.
        $this->getJson('/api/tables/'.$table->id.'/bill')->assertStatus(401);
        $this->postJson('/api/tables/'.$table->id.'/settle')->assertStatus(401);

        // Kitchen staff are forbidden from both reading the bill and settling it.
        $kitchenToken = $this->tokenFor($kitchen);

        $this->withToken($kitchenToken)
            ->getJson('/api/tables/'.$table->id.'/bill')
            ->assertStatus(403);

        $this->withToken($kitchenToken)
            ->postJson('/api/tables/'.$table->id.'/settle')
            ->assertStatus(403);

        // Forbidden attempts must not have settled anything.
        $this->assertSame(OrderStatus::Pending, $order->fresh()->status);
        $this->assertSame('occupied', $table->fresh()->status->value);
    }
}
