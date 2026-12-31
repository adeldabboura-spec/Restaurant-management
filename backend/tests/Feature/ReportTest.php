<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\MenuItem;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ReportTest extends TestCase
{
    use RefreshDatabase;

    private function tokenFor(User $user): string
    {
        return $user->createToken('test')->plainTextToken;
    }

    public function test_reports_summary_is_admin_only(): void
    {
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();

        $this->getJson('/api/reports/summary')->assertStatus(401);

        $this->withToken($this->tokenFor($cashier))
            ->getJson('/api/reports/summary')
            ->assertStatus(403);

        $this->withToken($this->tokenFor($kitchen))
            ->getJson('/api/reports/summary')
            ->assertStatus(403);
    }

    public function test_reports_summary_aggregates_completed_sales_statuses_types_and_top_items(): void
    {
        $admin = User::factory()->admin()->create();
        $cashier = User::factory()->cashier()->create();
        $category = Category::create(['name' => 'Food']);

        $items = [];
        for ($i = 1; $i <= 6; $i++) {
            $items[$i] = MenuItem::create([
                'category_id' => $category->id,
                'name' => "Item {$i}",
                'price' => '10.00',
                'is_available' => true,
            ]);
        }

        $completedOrder1 = Order::create([
            'user_id' => $cashier->id,
            'order_type' => 'dine_in',
            'status' => 'completed',
            'subtotal' => '100.00',
            'tax' => '15.00',
            'discount' => '0.00',
            'total_amount' => '115.00',
        ]);
        $completedOrder2 = Order::create([
            'user_id' => $cashier->id,
            'order_type' => 'takeaway',
            'status' => 'completed',
            'subtotal' => '55.00',
            'tax' => '5.00',
            'discount' => '0.00',
            'total_amount' => '60.00',
        ]);
        $pendingOrder = Order::create([
            'user_id' => $cashier->id,
            'order_type' => 'delivery',
            'status' => 'pending',
            'subtotal' => '80.00',
            'tax' => '12.00',
            'discount' => '0.00',
            'total_amount' => '92.00',
        ]);
        $cancelledOrder = Order::create([
            'user_id' => $cashier->id,
            'order_type' => 'takeaway',
            'status' => 'cancelled',
            'subtotal' => '20.00',
            'tax' => '3.00',
            'discount' => '0.00',
            'total_amount' => '23.00',
        ]);

        $addItem = function (Order $order, MenuItem $item, int $quantity, string $unitPrice): void {
            OrderItem::create([
                'order_id' => $order->id,
                'menu_item_id' => $item->id,
                'quantity' => $quantity,
                'unit_price' => $unitPrice,
            ]);
        };

        // Completed items: Item1=7, Item2=6, Item3=5, Item4=4, Item5=3, Item6=1.
        $addItem($completedOrder1, $items[1], 5, '10.00');
        $addItem($completedOrder2, $items[1], 2, '10.00');
        $addItem($completedOrder1, $items[2], 6, '10.00');
        $addItem($completedOrder2, $items[3], 5, '10.00');
        $addItem($completedOrder1, $items[4], 4, '10.00');
        $addItem($completedOrder1, $items[5], 3, '10.00');
        $addItem($completedOrder2, $items[6], 1, '10.00');

        // Pending/cancelled orders must not contribute to sales or top items.
        $addItem($pendingOrder, $items[6], 100, '10.00');
        $addItem($cancelledOrder, $items[5], 100, '10.00');

        $response = $this->withToken($this->tokenFor($admin))
            ->getJson('/api/reports/summary')
            ->assertOk()
            ->assertJsonPath('data.total_sales', '175.00')
            ->assertJsonPath('data.orders_count_by_status.pending', 1)
            ->assertJsonPath('data.orders_count_by_status.preparing', 0)
            ->assertJsonPath('data.orders_count_by_status.ready', 0)
            ->assertJsonPath('data.orders_count_by_status.completed', 2)
            ->assertJsonPath('data.orders_count_by_status.cancelled', 1)
            ->assertJsonPath('data.orders_by_type.dine_in', 1)
            ->assertJsonPath('data.orders_by_type.takeaway', 2)
            ->assertJsonPath('data.orders_by_type.delivery', 1)
            ->assertJsonCount(5, 'data.top_selling_items')
            ->assertJsonPath('data.top_selling_items.0.menu_item_id', $items[1]->id)
            ->assertJsonPath('data.top_selling_items.0.quantity_sold', 7)
            ->assertJsonPath('data.top_selling_items.0.revenue', '70.00')
            ->assertJsonPath('data.top_selling_items.1.menu_item_id', $items[2]->id)
            ->assertJsonPath('data.top_selling_items.2.menu_item_id', $items[3]->id)
            ->assertJsonPath('data.top_selling_items.3.menu_item_id', $items[4]->id)
            ->assertJsonPath('data.top_selling_items.4.menu_item_id', $items[5]->id);
    }

    public function test_reports_summary_returns_zeroes_when_there_are_no_orders(): void
    {
        $admin = User::factory()->admin()->create();

        $this->withToken($this->tokenFor($admin))
            ->getJson('/api/reports/summary')
            ->assertOk()
            ->assertJsonPath('data.total_sales', '0.00')
            ->assertJsonPath('data.orders_count_by_status.pending', 0)
            ->assertJsonPath('data.orders_by_type.dine_in', 0)
            ->assertJsonCount(0, 'data.top_selling_items');
    }
}
