<?php

namespace Tests\Feature;

use App\Enums\OrderStatus;
use App\Enums\OrderType;
use App\Enums\TableStatus;
use App\Enums\UserRole;
use App\Models\Category;
use App\Models\MenuItem;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Table;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class DatabaseIntegrityTest extends TestCase
{
    use RefreshDatabase;

    public function test_models_expose_expected_relationships_casts_and_price_snapshots(): void
    {
        $category = Category::create(['name' => 'Main Courses', 'sort_order' => 1]);
        $menuItem = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Beef Burger',
            'price' => '25.50',
        ]);
        $table = Table::create(['table_number' => 'T1', 'capacity' => 4]);
        $user = User::factory()->cashier()->create();

        $order = Order::create([
            'table_id' => $table->id,
            'user_id' => $user->id,
            'order_type' => OrderType::DineIn,
            'status' => OrderStatus::Pending,
        ]);

        $orderItem = OrderItem::create([
            'order_id' => $order->id,
            'menu_item_id' => $menuItem->id,
            'quantity' => 2,
            'unit_price' => $menuItem->price,
        ]);

        $table->refresh();
        $order->refresh();

        $this->assertCount(1, $category->menuItems);
        $this->assertSame($category->id, $menuItem->category->id);
        $this->assertTrue($menuItem->is_available);

        $this->assertSame(TableStatus::Available, $table->status);
        $this->assertSame(4, $table->capacity);
        $this->assertCount(1, $table->orders);

        $this->assertSame(UserRole::Cashier, $user->role);
        $this->assertTrue($user->is_active);
        $this->assertCount(1, $user->orders);

        $this->assertSame(OrderType::DineIn, $order->order_type);
        $this->assertSame(OrderStatus::Pending, $order->status);
        $this->assertSame('0.00', $order->subtotal);
        $this->assertSame('0.00', $order->total_amount);
        $this->assertCount(1, $order->orderItems);
        $this->assertSame($table->id, $order->table->id);
        $this->assertSame($user->id, $order->user->id);

        $this->assertSame(2, $orderItem->quantity);
        $this->assertSame('25.50', $orderItem->unit_price);
        $this->assertSame($order->id, $orderItem->order->id);
        $this->assertSame($menuItem->id, $orderItem->menuItem->id);
        $this->assertCount(1, $menuItem->orderItems);

        // Changing the menu price later must not rewrite historical order lines.
        $menuItem->update(['price' => '30.00']);

        $this->assertSame('30.00', $menuItem->fresh()->price);
        $this->assertSame('25.50', $orderItem->fresh()->unit_price);
    }

    public function test_foreign_key_delete_rules_are_enforced(): void
    {
        $category = Category::create(['name' => 'Drinks', 'sort_order' => 1]);
        $menuItem = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Fresh Juice',
            'price' => '10.00',
        ]);
        $table = Table::create(['table_number' => 'T1', 'capacity' => 4]);
        $user = User::factory()->cashier()->create();

        $order = Order::create([
            'table_id' => $table->id,
            'user_id' => $user->id,
            'order_type' => OrderType::DineIn,
        ]);

        $orderItem = OrderItem::create([
            'order_id' => $order->id,
            'menu_item_id' => $menuItem->id,
            'quantity' => 1,
            'unit_price' => '10.00',
        ]);

        // Deleting a table keeps the order history and nulls its table_id.
        $table->delete();
        $this->assertDatabaseHas('orders', ['id' => $order->id, 'table_id' => null]);

        // Deleting an order cascades to its line items.
        $order->delete();
        $this->assertDatabaseMissing('order_items', ['id' => $orderItem->id]);

        // A user who owns orders cannot be deleted.
        $userOrder = Order::create([
            'user_id' => $user->id,
            'order_type' => OrderType::Takeaway,
        ]);
        $userOrderItem = OrderItem::create([
            'order_id' => $userOrder->id,
            'menu_item_id' => $menuItem->id,
            'quantity' => 1,
            'unit_price' => '10.00',
        ]);

        try {
            $user->delete();
            $this->fail('Deleting a user with orders should be restricted.');
        } catch (QueryException) {
            $this->assertDatabaseHas('users', ['id' => $user->id]);
        }

        // A menu item referenced by an order line cannot be deleted.
        try {
            $menuItem->delete();
            $this->fail('Deleting a menu item referenced by an order item should be restricted.');
        } catch (QueryException) {
            $this->assertDatabaseHas('menu_items', ['id' => $menuItem->id]);
        }

        // Clean up the order, then deleting the category cascades to its menu items.
        $userOrder->delete();
        $this->assertDatabaseMissing('order_items', ['id' => $userOrderItem->id]);

        $category->delete();
        $this->assertDatabaseMissing('menu_items', ['id' => $menuItem->id]);
    }

    public function test_database_seeder_creates_demo_data_and_can_run_twice(): void
    {
        $this->seed();

        $this->assertDatabaseHas('users', [
            'email' => 'admin@restaurant.test',
            'role' => UserRole::Admin->value,
            'is_active' => true,
        ]);
        $this->assertDatabaseHas('users', [
            'email' => 'cashier@restaurant.test',
            'role' => UserRole::Cashier->value,
            'is_active' => true,
        ]);
        $this->assertDatabaseHas('users', [
            'email' => 'kitchen@restaurant.test',
            'role' => UserRole::Kitchen->value,
            'is_active' => true,
        ]);

        $admin = User::where('email', 'admin@restaurant.test')->firstOrFail();
        $this->assertTrue(Hash::check('Password@123', $admin->password));

        $this->assertSame(4, Category::count());
        $this->assertSame(16, MenuItem::count());
        $this->assertSame(10, Table::count());
        $this->assertDatabaseHas('tables', [
            'table_number' => 'T10',
            'status' => TableStatus::Reserved->value,
        ]);

        $this->seed();

        $this->assertSame(3, User::count());
        $this->assertSame(4, Category::count());
        $this->assertSame(16, MenuItem::count());
        $this->assertSame(10, Table::count());
    }

    public function test_database_seeder_uses_configured_passwords_and_preserves_existing_staff_passwords(): void
    {
        config(['seeder.users.admin.password' => 'Configured@123']);

        $this->seed();

        $admin = User::where('email', 'admin@restaurant.test')->firstOrFail();
        $this->assertTrue(Hash::check('Configured@123', $admin->password));

        $admin->update(['password' => Hash::make('Changed@456')]);

        $this->seed();

        $this->assertTrue(Hash::check('Changed@456', $admin->fresh()->password));
        $this->assertSame(3, User::count());
    }

    public function test_database_seeder_skips_demo_accounts_in_production(): void
    {
        $this->app['env'] = 'production';

        $this->app->make(DatabaseSeeder::class)->run();

        $this->assertSame(0, User::count());
        $this->assertSame(4, Category::count());
        $this->assertSame(10, Table::count());
    }
}
