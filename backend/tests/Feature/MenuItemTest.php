<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\MenuItem;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MenuItemTest extends TestCase
{
    use RefreshDatabase;

    private function tokenFor(User $user): string
    {
        return $user->createToken('test')->plainTextToken;
    }

    public function test_authenticated_users_can_filter_and_search_menu_items(): void
    {
        $kitchen = User::factory()->kitchen()->create();
        $drinks = Category::create(['name' => 'Drinks']);
        $food = Category::create(['name' => 'Food']);

        $cola = MenuItem::create([
            'category_id' => $drinks->id,
            'name' => 'Cola',
            'price' => '5.00',
            'is_available' => true,
        ]);
        $unavailableJuice = MenuItem::create([
            'category_id' => $drinks->id,
            'name' => 'Mango Juice',
            'price' => '8.00',
            'is_available' => false,
        ]);
        $burger = MenuItem::create([
            'category_id' => $food->id,
            'name' => 'Beef Burger',
            'price' => '25.00',
            'is_available' => true,
        ]);

        $token = $this->tokenFor($kitchen);

        $this->withToken($token)
            ->getJson('/api/menu-items')
            ->assertOk()
            ->assertJsonCount(3, 'data');

        $this->withToken($token)
            ->getJson('/api/menu-items?category_id='.$drinks->id)
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.id', $cola->id)
            ->assertJsonPath('data.1.id', $unavailableJuice->id);

        $this->withToken($token)
            ->getJson('/api/menu-items?is_available=1')
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.id', $cola->id)
            ->assertJsonPath('data.1.id', $burger->id);

        $this->withToken($token)
            ->getJson('/api/menu-items?search=burger')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $burger->id);

        $this->withToken($token)
            ->getJson('/api/menu-items/'.$burger->id)
            ->assertOk()
            ->assertJsonPath('data.name', 'Beef Burger')
            ->assertJsonPath('data.category.name', 'Food');
    }

    public function test_admin_can_create_and_update_a_menu_item_with_image(): void
    {
        Storage::fake('public');

        $admin = User::factory()->admin()->create();
        $category = Category::create(['name' => 'Burgers']);
        $token = $this->tokenFor($admin);

        $response = $this->withToken($token)
            ->post('/api/menu-items', [
                'category_id' => $category->id,
                'name' => 'Chicken Burger',
                'description' => 'Crispy chicken',
                'price' => 18.50,
                'is_available' => true,
                'image' => UploadedFile::fake()->image('burger.jpg', 200, 200),
            ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('data.name', 'Chicken Burger')
            ->assertJsonPath('data.price', '18.50')
            ->assertJsonPath('data.is_available', true);

        $menuItem = MenuItem::findOrFail($response->json('data.id'));
        $this->assertNotNull($menuItem->image);
        $this->assertMatchesRegularExpression('/^menu-items\/[A-Za-z0-9]{40}\.jpg$/', $menuItem->image);
        $this->assertStringNotContainsString('burger', $menuItem->image);
        Storage::disk('public')->assertExists($menuItem->image);
        $this->assertStringContainsString('/storage/', $response->json('data.image_url'));

        $oldImage = $menuItem->image;

        $this->withToken($token)
            ->post('/api/menu-items', [
                'category_id' => $category->id,
                'name' => 'Uploaded',
                'price' => 10,
                'image' => UploadedFile::fake()->image('menu.png', 100, 100),
            ], ['Accept' => 'application/json'])
            ->assertCreated();

        $this->withToken($token)
            ->patch('/api/menu-items/'.$menuItem->id, [
                'name' => 'Spicy Chicken Burger',
                'price' => 20.00,
                'image' => UploadedFile::fake()->image('new-burger.png', 200, 200),
            ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.name', 'Spicy Chicken Burger')
            ->assertJsonPath('data.price', '20.00');

        $menuItem->refresh();
        $this->assertNotSame($oldImage, $menuItem->image);
        $this->assertMatchesRegularExpression('/^menu-items\/[A-Za-z0-9]{40}\.png$/', $menuItem->image);
        $this->assertStringNotContainsString('new-burger', $menuItem->image);
        Storage::disk('public')->assertMissing($oldImage);
        Storage::disk('public')->assertExists($menuItem->image);

        $this->withToken($token)
            ->putJson('/api/menu-items/'.$menuItem->id, [
                'category_id' => $category->id,
                'name' => 'Classic Chicken Burger',
                'description' => null,
                'price' => 21.00,
                'is_available' => false,
            ])
            ->assertOk()
            ->assertJsonPath('data.name', 'Classic Chicken Burger')
            ->assertJsonPath('data.is_available', false);
    }

    public function test_menu_item_image_validation_rejects_invalid_files(): void
    {
        Storage::fake('public');

        $admin = User::factory()->admin()->create();
        $category = Category::create(['name' => 'Burgers']);

        $this->withToken($this->tokenFor($admin))
            ->post('/api/menu-items', [
                'category_id' => $category->id,
                'name' => 'Bad Image',
                'price' => 10,
                'image' => UploadedFile::fake()->create('document.pdf', 100, 'application/pdf'),
            ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['image']);

        $this->withToken($this->tokenFor($admin))
            ->post('/api/menu-items', [
                'category_id' => $category->id,
                'name' => 'Huge Image',
                'price' => 10,
                'image' => UploadedFile::fake()->image('huge.jpg')->size(5000),
            ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['image']);

        $this->withToken($this->tokenFor($admin))
            ->postJson('/api/menu-items', [
                'category_id' => 9999,
                'name' => '',
                'price' => -5,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['category_id', 'name', 'price']);
    }

    public function test_menu_item_image_validation_checks_real_mime_blocks_svg_and_enforces_dimensions(): void
    {
        Storage::fake('public');

        $admin = User::factory()->admin()->create();
        $category = Category::create(['name' => 'Burgers']);
        $token = $this->tokenFor($admin);

        $invalidFiles = [
            // SVG disguised with a raster extension and a fake client MIME type.
            UploadedFile::fake()->createWithContent(
                'evil.png',
                '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
            ),
            UploadedFile::fake()->create('icon.svg', 10, 'image/svg+xml'),
            // Empty content pretending to be a JPEG.
            UploadedFile::fake()->create('fake.jpg', 10, 'image/jpeg'),
            // Dimensions too small.
            UploadedFile::fake()->image('tiny.jpg', 8, 8),
            // Dimensions too large.
            UploadedFile::fake()->image('wide.png', 5000, 32),
        ];

        foreach ($invalidFiles as $index => $file) {
            $this->withToken($token)
                ->post('/api/menu-items', [
                    'category_id' => $category->id,
                    'name' => 'Invalid Image '.$index,
                    'price' => 10,
                    'image' => $file,
                ], ['Accept' => 'application/json'])
                ->assertStatus(422)
                ->assertJsonValidationErrors(['image']);
        }

        $response = $this->withToken($token)
            ->post('/api/menu-items', [
                'category_id' => $category->id,
                'name' => 'Valid PNG',
                'price' => 12,
                'image' => UploadedFile::fake()->image('valid.png', 320, 240),
            ], ['Accept' => 'application/json'])
            ->assertCreated();

        $menuItem = MenuItem::findOrFail($response->json('data.id'));
        $this->assertMatchesRegularExpression('/^menu-items\/[A-Za-z0-9]{40}\.png$/', $menuItem->image);
        Storage::disk('public')->assertExists($menuItem->image);
    }

    public function test_failed_menu_item_update_preserves_old_image_and_removes_new_upload(): void
    {
        Storage::fake('public');

        $admin = User::factory()->admin()->create();
        $category = Category::create(['name' => 'Burgers']);
        $oldImage = 'menu-items/old-image.jpg';
        Storage::disk('public')->put($oldImage, 'old-image');

        $menuItem = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Original Burger',
            'price' => '15.00',
            'image' => $oldImage,
        ]);

        MenuItem::updating(function (): void {
            throw new \RuntimeException('Simulated DB failure');
        });

        $this->withoutExceptionHandling();

        try {
            $this->withToken($this->tokenFor($admin))
                ->patch('/api/menu-items/'.$menuItem->id, [
                    'name' => 'Updated Burger',
                    'image' => UploadedFile::fake()->image('new-burger.jpg', 200, 200),
                ], ['Accept' => 'application/json']);

            $this->fail('Expected the simulated database failure to be thrown.');
        } catch (\RuntimeException $exception) {
            $this->assertSame('Simulated DB failure', $exception->getMessage());
        }

        $this->assertSame($oldImage, $menuItem->fresh()->image);
        Storage::disk('public')->assertExists($oldImage);
        $this->assertSame([$oldImage], Storage::disk('public')->allFiles('menu-items'));
    }

    public function test_cashier_can_toggle_availability_but_cannot_manage_items(): void
    {
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();
        $category = Category::create(['name' => 'Drinks']);
        $item = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Tea',
            'price' => '3.00',
            'is_available' => true,
        ]);

        $this->withToken($this->tokenFor($cashier))
            ->postJson('/api/menu-items', [
                'category_id' => $category->id,
                'name' => 'Forbidden',
                'price' => 5,
            ])
            ->assertStatus(403);

        $this->withToken($this->tokenFor($cashier))
            ->patchJson('/api/menu-items/'.$item->id, ['name' => 'Forbidden'])
            ->assertStatus(403);

        $this->withToken($this->tokenFor($cashier))
            ->patchJson('/api/menu-items/'.$item->id.'/availability', [])
            ->assertOk()
            ->assertJsonPath('data.is_available', false);

        $this->withToken($this->tokenFor($cashier))
            ->patchJson('/api/menu-items/'.$item->id.'/availability', ['is_available' => true])
            ->assertOk()
            ->assertJsonPath('data.is_available', true);

        $this->withToken($this->tokenFor($kitchen))
            ->patchJson('/api/menu-items/'.$item->id.'/availability', ['is_available' => false])
            ->assertStatus(403);

        $this->withToken($this->tokenFor($cashier))
            ->deleteJson('/api/menu-items/'.$item->id)
            ->assertStatus(403);
    }

    public function test_deleting_a_menu_item_referenced_by_orders_returns_409(): void
    {
        $admin = User::factory()->admin()->create();
        $cashier = User::factory()->cashier()->create();
        $category = Category::create(['name' => 'Mains']);
        $item = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Steak',
            'price' => '50.00',
        ]);
        $freeItem = MenuItem::create([
            'category_id' => $category->id,
            'name' => 'Water',
            'price' => '2.00',
        ]);

        $order = Order::create([
            'user_id' => $cashier->id,
            'order_type' => 'takeaway',
            'subtotal' => '50.00',
            'tax' => '0.00',
            'discount' => '0.00',
            'total_amount' => '50.00',
        ]);
        OrderItem::create([
            'order_id' => $order->id,
            'menu_item_id' => $item->id,
            'quantity' => 1,
            'unit_price' => '50.00',
        ]);

        $this->withToken($this->tokenFor($admin))
            ->deleteJson('/api/menu-items/'.$item->id)
            ->assertStatus(409)
            ->assertJsonPath('message', 'Cannot delete this menu item because it is referenced by orders.');

        $this->assertDatabaseHas('menu_items', ['id' => $item->id]);

        $this->withToken($this->tokenFor($admin))
            ->deleteJson('/api/menu-items/'.$freeItem->id)
            ->assertOk();

        $this->assertDatabaseMissing('menu_items', ['id' => $freeItem->id]);
    }
}
