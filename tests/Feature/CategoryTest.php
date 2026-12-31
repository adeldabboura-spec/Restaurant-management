<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CategoryTest extends TestCase
{
    use RefreshDatabase;

    private function tokenFor(User $user): string
    {
        return $user->createToken('test')->plainTextToken;
    }

    public function test_authenticated_users_can_read_categories_with_filters_and_ordering(): void
    {
        $kitchen = User::factory()->kitchen()->create();

        $second = Category::create(['name' => 'Drinks', 'is_active' => true, 'sort_order' => 2]);
        $first = Category::create(['name' => 'Starters', 'is_active' => true, 'sort_order' => 1]);
        $inactive = Category::create(['name' => 'Old Menu', 'is_active' => false, 'sort_order' => 0]);

        $this->getJson('/api/categories')->assertStatus(401);

        $this->withToken($this->tokenFor($kitchen))
            ->getJson('/api/categories')
            ->assertOk()
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.id', $inactive->id)
            ->assertJsonPath('data.1.id', $first->id)
            ->assertJsonPath('data.2.id', $second->id);

        $this->withToken($this->tokenFor($kitchen))
            ->getJson('/api/categories?active_only=1')
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.id', $first->id)
            ->assertJsonPath('data.1.id', $second->id);

        $this->withToken($this->tokenFor($kitchen))
            ->getJson('/api/categories/'.$first->id)
            ->assertOk()
            ->assertJsonPath('data.name', 'Starters');
    }

    public function test_only_admin_can_create_update_and_delete_categories(): void
    {
        $admin = User::factory()->admin()->create();
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();

        foreach ([$cashier, $kitchen] as $user) {
            $this->withToken($this->tokenFor($user))
                ->postJson('/api/categories', ['name' => 'Forbidden'])
                ->assertStatus(403);
        }

        $createResponse = $this->withToken($this->tokenFor($admin))
            ->postJson('/api/categories', [
                'name' => '  Main Courses  ',
                'is_active' => true,
                'sort_order' => 5,
            ])
            ->assertCreated()
            ->assertJsonPath('data.name', 'Main Courses')
            ->assertJsonPath('data.sort_order', 5)
            ->assertJsonPath('data.is_active', true);

        $categoryId = $createResponse->json('data.id');

        $this->assertDatabaseHas('categories', ['id' => $categoryId, 'name' => 'Main Courses']);

        $this->withToken($this->tokenFor($cashier))
            ->patchJson('/api/categories/'.$categoryId, ['name' => 'Hacked'])
            ->assertStatus(403);

        $this->withToken($this->tokenFor($admin))
            ->patchJson('/api/categories/'.$categoryId, [
                'name' => 'Grills',
                'is_active' => false,
                'sort_order' => 9,
            ])
            ->assertOk()
            ->assertJsonPath('data.name', 'Grills')
            ->assertJsonPath('data.is_active', false)
            ->assertJsonPath('data.sort_order', 9);

        $this->withToken($this->tokenFor($admin))
            ->putJson('/api/categories/'.$categoryId, [
                'name' => 'Grills & BBQ',
                'sort_order' => 3,
            ])
            ->assertOk()
            ->assertJsonPath('data.name', 'Grills & BBQ')
            ->assertJsonPath('data.sort_order', 3);

        $this->withToken($this->tokenFor($cashier))
            ->deleteJson('/api/categories/'.$categoryId)
            ->assertStatus(403);

        $this->withToken($this->tokenFor($admin))
            ->deleteJson('/api/categories/'.$categoryId)
            ->assertOk()
            ->assertJsonPath('message', 'Category deleted successfully.');

        $this->assertDatabaseMissing('categories', ['id' => $categoryId]);
    }

    public function test_category_validation_rejects_invalid_payloads(): void
    {
        $admin = User::factory()->admin()->create();
        $token = $this->tokenFor($admin);

        $this->withToken($token)
            ->postJson('/api/categories', [
                'name' => '',
                'is_active' => 'not-boolean',
                'sort_order' => -1,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name', 'is_active', 'sort_order']);

        $category = Category::create(['name' => 'Existing']);
        $this->withToken($token)
            ->patchJson('/api/categories/'.$category->id, ['name' => ''])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }
}
