<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\Table;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TableTest extends TestCase
{
    use RefreshDatabase;

    private function tokenFor(User $user): string
    {
        return $user->createToken('test')->plainTextToken;
    }

    public function test_admin_and_cashier_can_list_tables_with_status_filter_but_kitchen_cannot(): void
    {
        $admin = User::factory()->admin()->create();
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();

        $available = Table::create(['table_number' => 'T1', 'capacity' => 2, 'status' => 'available']);
        $occupied = Table::create(['table_number' => 'T2', 'capacity' => 4, 'status' => 'occupied']);
        Table::create(['table_number' => 'T3', 'capacity' => 4, 'status' => 'reserved']);

        $this->getJson('/api/tables')->assertStatus(401);

        $this->withToken($this->tokenFor($kitchen))
            ->getJson('/api/tables')
            ->assertStatus(403);

        $this->withToken($this->tokenFor($cashier))
            ->getJson('/api/tables')
            ->assertOk()
            ->assertJsonCount(3, 'data');

        $this->withToken($this->tokenFor($admin))
            ->getJson('/api/tables?status=occupied')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $occupied->id)
            ->assertJsonPath('data.0.status', 'occupied');

        $this->withToken($this->tokenFor($admin))
            ->getJson('/api/tables?status=available')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $available->id);
    }

    public function test_admin_can_create_update_and_delete_tables(): void
    {
        $admin = User::factory()->admin()->create();
        $cashier = User::factory()->cashier()->create();
        $token = $this->tokenFor($admin);

        $this->withToken($this->tokenFor($cashier))
            ->postJson('/api/tables', ['table_number' => 'T5', 'capacity' => 4])
            ->assertStatus(403);

        $response = $this->withToken($token)
            ->postJson('/api/tables', [
                'table_number' => 'T5',
                'capacity' => 6,
                'status' => 'reserved',
            ])
            ->assertCreated()
            ->assertJsonPath('data.table_number', 'T5')
            ->assertJsonPath('data.capacity', 6)
            ->assertJsonPath('data.status', 'reserved');

        $tableId = $response->json('data.id');

        $this->withToken($token)
            ->postJson('/api/tables', ['table_number' => 'T5', 'capacity' => 4])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['table_number']);

        $this->withToken($token)
            ->patchJson('/api/tables/'.$tableId, ['capacity' => 8, 'table_number' => 'T5-A'])
            ->assertOk()
            ->assertJsonPath('data.table_number', 'T5-A')
            ->assertJsonPath('data.capacity', 8);

        $this->withToken($this->tokenFor($cashier))
            ->deleteJson('/api/tables/'.$tableId)
            ->assertStatus(403);

        $this->withToken($token)
            ->deleteJson('/api/tables/'.$tableId)
            ->assertOk()
            ->assertJsonPath('message', 'Table deleted successfully.');

        $this->assertDatabaseMissing('tables', ['id' => $tableId]);
    }

    public function test_cashier_can_change_table_status_and_active_dine_in_order_blocks_clearing(): void
    {
        $admin = User::factory()->admin()->create();
        $cashier = User::factory()->cashier()->create();
        $table = Table::create(['table_number' => 'T7', 'capacity' => 4, 'status' => 'available']);
        $token = $this->tokenFor($cashier);

        $this->withToken($token)
            ->patchJson('/api/tables/'.$table->id.'/status', ['status' => 'reserved'])
            ->assertOk()
            ->assertJsonPath('data.status', 'reserved');

        $this->withToken($token)
            ->patchJson('/api/tables/'.$table->id.'/status', ['status' => 'occupied'])
            ->assertOk()
            ->assertJsonPath('data.status', 'occupied');

        $order = Order::create([
            'table_id' => $table->id,
            'user_id' => $cashier->id,
            'order_type' => 'dine_in',
            'status' => 'pending',
        ]);

        $this->withToken($token)
            ->patchJson('/api/tables/'.$table->id.'/status', ['status' => 'available'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        $this->withToken($this->tokenFor($admin))
            ->patchJson('/api/tables/'.$table->id, ['status' => 'reserved'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        $this->assertSame('occupied', $table->fresh()->status->value);

        $order->update(['status' => 'cancelled']);

        $this->withToken($token)
            ->patchJson('/api/tables/'.$table->id.'/status', ['status' => 'available'])
            ->assertOk()
            ->assertJsonPath('data.status', 'available');

        $this->withToken($token)
            ->patchJson('/api/tables/'.$table->id.'/status', ['status' => 'not-a-status'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        $this->withToken($this->tokenFor(User::factory()->kitchen()->create()))
            ->patchJson('/api/tables/'.$table->id.'/status', ['status' => 'reserved'])
            ->assertStatus(403);
    }
}
