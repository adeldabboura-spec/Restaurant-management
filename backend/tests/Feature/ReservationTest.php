<?php

namespace Tests\Feature;

use App\Enums\ReservationStatus;
use App\Models\Reservation;
use App\Models\Table;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class ReservationTest extends TestCase
{
    use RefreshDatabase;

    private function tokenFor(User $user): string
    {
        return $user->createToken('test')->plainTextToken;
    }

    private function createReservation(
        Table $table,
        Carbon $reservedFor,
        ReservationStatus $status = ReservationStatus::Pending,
        string $customerName = 'Test Customer',
    ): Reservation {
        return Reservation::create([
            'table_id' => $table->id,
            'customer_name' => $customerName,
            'customer_phone' => '+963944123456',
            'party_size' => 2,
            'reserved_for' => $reservedFor->format('Y-m-d H:i:s'),
            'status' => $status,
        ]);
    }

    private function validPayload(Table $table, Carbon $reservedFor, array $overrides = []): array
    {
        return array_merge([
            'table_id' => $table->id,
            'customer_name' => 'Sara Ali',
            'customer_phone' => '+963944123456',
            'party_size' => min(2, (int) $table->capacity),
            'reserved_for' => $reservedFor->toISOString(),
            'notes' => 'Near the window',
        ], $overrides);
    }

    public function test_public_can_view_table_availability_by_time_without_personal_data(): void
    {
        $slot = now()->addDay()->setTime(19, 0);

        $small = Table::create(['table_number' => 'T1', 'capacity' => 2, 'status' => 'available']);
        $booked = Table::create(['table_number' => 'T2', 'capacity' => 4, 'status' => 'occupied']);
        $free = Table::create(['table_number' => 'T3', 'capacity' => 6, 'status' => 'reserved']);

        $reservation = $this->createReservation(
            $booked,
            $slot,
            ReservationStatus::Approved,
            'Private Customer',
        );

        $this->assertCount(1, $booked->reservations);
        $this->assertSame($booked->id, $reservation->table->id);

        $response = $this->getJson('/api/public/tables?'.http_build_query([
            'reserved_for' => $slot->copy()->addMinutes(30)->toISOString(),
            'party_size' => 4,
        ]))
            ->assertOk()
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('meta.duration_minutes', 90);

        $rows = collect($response->json('data'))->keyBy('table_number');

        // Too small for a party of 4.
        $this->assertFalse($rows['T1']['is_available']);
        // Has an approved reservation overlapping the requested time.
        $this->assertFalse($rows['T2']['is_available']);
        // Large enough and no approved overlap.
        $this->assertTrue($rows['T3']['is_available']);

        // Public table rows never expose live status or personal data.
        $this->assertEqualsCanonicalizing(
            ['id', 'table_number', 'capacity', 'is_available'],
            array_keys($rows['T2']),
        );
        $content = $response->getContent();
        $this->assertStringNotContainsString('Private Customer', $content);
        $this->assertStringNotContainsString('+963944123456', $content);

        // A slot that starts exactly when the approved slot ends is allowed (adjacent slots do not conflict).
        $adjacent = $this->getJson('/api/public/tables?'.http_build_query([
            'reserved_for' => $slot->copy()->addMinutes(90)->toISOString(),
            'party_size' => 4,
        ]))->assertOk();

        $adjacentRows = collect($adjacent->json('data'))->keyBy('table_number');
        $this->assertTrue($adjacentRows['T2']['is_available']);
        $this->assertFalse($adjacentRows['T1']['is_available']);
        $this->assertTrue($adjacentRows['T3']['is_available']);

        // Past slots are rejected.
        $this->getJson('/api/public/tables?'.http_build_query([
            'reserved_for' => now()->subHour()->toISOString(),
        ]))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['reserved_for']);
    }

    public function test_customer_can_submit_a_pending_reservation_and_server_rules_are_enforced(): void
    {
        $table = Table::create(['table_number' => 'T5', 'capacity' => 4, 'status' => 'available']);
        $slot = now()->addDay()->setTime(19, 0);

        $response = $this->postJson('/api/public/reservations', [
            'table_id' => $table->id,
            'customer_name' => '  Sara Ali  ',
            'customer_phone' => ' +963 944 123 456 ',
            'party_size' => 4,
            'reserved_for' => $slot->toISOString(),
            'notes' => '  Near the window  ',
            // Clients cannot force a status; public bookings always start as pending.
            'status' => 'approved',
        ])
            ->assertCreated()
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.customer_name', 'Sara Ali')
            ->assertJsonPath('data.customer_phone', '+963944123456')
            ->assertJsonPath('data.party_size', 4)
            ->assertJsonPath('data.reserved_for', $slot->toISOString())
            ->assertJsonPath('data.notes', 'Near the window')
            ->assertJsonPath('data.table.table_number', 'T5');

        $reservationId = $response->json('data.id');

        $this->assertDatabaseHas('reservations', [
            'id' => $reservationId,
            'table_id' => $table->id,
            'status' => 'pending',
            'customer_name' => 'Sara Ali',
        ]);

        // Party larger than the table capacity.
        $this->postJson('/api/public/reservations', $this->validPayload($table, $slot, ['party_size' => 5]))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['party_size']);

        // Missing fields.
        $this->postJson('/api/public/reservations', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors([
                'table_id',
                'customer_name',
                'customer_phone',
                'party_size',
                'reserved_for',
            ]);

        // Past reservation time.
        $this->postJson('/api/public/reservations', $this->validPayload($table, now()->subHour()))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['reserved_for']);

        // Formatted Syrian numbers with spaces or dashes are normalized before saving.
        // This is the 5th request inside the per-minute throttle window, so it still succeeds.
        $this->postJson('/api/public/reservations', $this->validPayload($table, $slot->copy()->addDay(), [
            'customer_phone' => '+963-944-123-456',
        ]))
            ->assertCreated()
            ->assertJsonPath('data.customer_phone', '+963944123456')
            ->assertJsonPath('data.status', 'pending');

        $this->assertDatabaseCount('reservations', 2);
    }

    public function test_public_reservation_phone_must_start_with_plus_963_and_nine_digits(): void
    {
        $table = Table::create(['table_number' => 'T6', 'capacity' => 4, 'status' => 'available']);
        $slot = now()->addDay()->setTime(19, 0);

        // Exactly five requests so the public reservation throttle (5/min) is not triggered.
        $invalidPhones = [
            'abc',
            '0944123456',
            '00963944123456',
            '+966944123456',
            '+963 944 123 45',
        ];

        foreach ($invalidPhones as $invalidPhone) {
            $response = $this->postJson(
                '/api/public/reservations',
                $this->validPayload($table, $slot, ['customer_phone' => $invalidPhone]),
            )
                ->assertStatus(422)
                ->assertJsonValidationErrors(['customer_phone']);

            if ($invalidPhone === '0944123456') {
                $response->assertJsonPath(
                    'errors.customer_phone.0',
                    'Phone number must start with +963 followed by 9 digits (e.g. +963 9XX XXX XXX).',
                );
            }
        }

        $this->assertDatabaseCount('reservations', 0);
    }

    public function test_public_reservation_phone_rejects_short_and_long_digit_counts(): void
    {
        $table = Table::create(['table_number' => 'T7', 'capacity' => 4, 'status' => 'available']);
        $slot = now()->addDay()->setTime(19, 0);

        foreach (['+96312345678', '+9639441234567', '+96394412345a'] as $invalidPhone) {
            $this->postJson(
                '/api/public/reservations',
                $this->validPayload($table, $slot, ['customer_phone' => $invalidPhone]),
            )
                ->assertStatus(422)
                ->assertJsonValidationErrors(['customer_phone']);
        }

        $this->assertDatabaseCount('reservations', 0);
    }

    public function test_public_reservation_and_availability_endpoints_are_rate_limited(): void
    {
        $table = Table::create(['table_number' => 'T1', 'capacity' => 10, 'status' => 'available']);
        $slot = now()->addDays(3)->setTime(18, 0);

        for ($i = 0; $i < 5; $i++) {
            $this->postJson(
                '/api/public/reservations',
                $this->validPayload($table, $slot->copy()->addMinutes($i * 5)),
            )->assertCreated();
        }

        // The sixth submission inside the same minute is throttled.
        $this->postJson('/api/public/reservations', $this->validPayload($table, $slot->copy()->addHour()))
            ->assertStatus(429);

        $query = '?'.http_build_query([
            'reserved_for' => $slot->toISOString(),
            'party_size' => 2,
        ]);

        for ($i = 0; $i < 30; $i++) {
            $this->getJson('/api/public/tables'.$query)->assertOk();
        }

        $this->getJson('/api/public/tables'.$query)->assertStatus(429);
    }

    public function test_admin_and_cashier_can_list_and_approve_reservations_while_other_roles_are_forbidden(): void
    {
        $admin = User::factory()->admin()->create();
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();

        $tableOne = Table::create(['table_number' => 'T1', 'capacity' => 4, 'status' => 'available']);
        $tableTwo = Table::create(['table_number' => 'T2', 'capacity' => 4, 'status' => 'available']);

        $pendingOne = $this->createReservation($tableOne, now()->addDay()->setTime(19, 0), ReservationStatus::Pending, 'Pending One');
        $pendingTwo = $this->createReservation($tableTwo, now()->addDay()->setTime(20, 0), ReservationStatus::Pending, 'Pending Two');
        $alreadyApproved = $this->createReservation($tableOne, now()->addDays(2)->setTime(19, 0), ReservationStatus::Approved, 'Approved One');

        // Guests are unauthenticated.
        $this->getJson('/api/reservations')->assertStatus(401);
        $this->patchJson('/api/reservations/'.$pendingOne->id.'/approve')->assertStatus(401);

        // Kitchen staff cannot access reservation management.
        $this->withToken($this->tokenFor($kitchen))
            ->getJson('/api/reservations')
            ->assertStatus(403);

        $this->withToken($this->tokenFor($kitchen))
            ->patchJson('/api/reservations/'.$pendingOne->id.'/approve')
            ->assertStatus(403);

        $this->withToken($this->tokenFor($kitchen))
            ->patchJson('/api/reservations/'.$pendingOne->id.'/reject')
            ->assertStatus(403);

        // Cashier can list all reservations with customer and table details.
        $listResponse = $this->withToken($this->tokenFor($cashier))
            ->getJson('/api/reservations')
            ->assertOk()
            ->assertJsonCount(3, 'data');

        $pendingOneRow = collect($listResponse->json('data'))->firstWhere('id', $pendingOne->id);

        $this->assertNotNull($pendingOneRow);
        $this->assertSame('Pending One', $pendingOneRow['customer_name']);
        $this->assertSame('+963944123456', $pendingOneRow['customer_phone']);
        $this->assertSame('pending', $pendingOneRow['status']);
        $this->assertSame('T1', $pendingOneRow['table']['table_number']);

        // Status filter.
        $this->withToken($this->tokenFor($cashier))
            ->getJson('/api/reservations?status=pending')
            ->assertOk()
            ->assertJsonCount(2, 'data');

        $this->withToken($this->tokenFor($admin))
            ->getJson('/api/reservations?status=approved')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $alreadyApproved->id);

        // Cashier approves a pending reservation.
        $this->withToken($this->tokenFor($cashier))
            ->patchJson('/api/reservations/'.$pendingOne->id.'/approve')
            ->assertOk()
            ->assertJsonPath('data.id', $pendingOne->id)
            ->assertJsonPath('data.status', 'approved')
            ->assertJsonPath('data.table.table_number', 'T1');

        $this->assertDatabaseHas('reservations', ['id' => $pendingOne->id, 'status' => 'approved']);

        // Only pending reservations can be approved.
        $this->withToken($this->tokenFor($cashier))
            ->patchJson('/api/reservations/'.$pendingOne->id.'/approve')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        // Admin can also approve.
        $this->withToken($this->tokenFor($admin))
            ->patchJson('/api/reservations/'.$pendingTwo->id.'/approve')
            ->assertOk()
            ->assertJsonPath('data.status', 'approved');

        $this->assertDatabaseHas('reservations', ['id' => $pendingTwo->id, 'status' => 'approved']);
    }

    public function test_approving_a_reservation_rejects_time_conflicts_with_approved_reservations(): void
    {
        $cashier = User::factory()->cashier()->create();
        $token = $this->tokenFor($cashier);

        $tableOne = Table::create(['table_number' => 'T1', 'capacity' => 4, 'status' => 'available']);
        $tableTwo = Table::create(['table_number' => 'T2', 'capacity' => 4, 'status' => 'available']);

        $slot = now()->addDays(2)->setTime(19, 0);

        $first = $this->createReservation($tableOne, $slot, ReservationStatus::Pending, 'First');
        $conflicting = $this->createReservation($tableOne, $slot->copy()->addMinutes(30), ReservationStatus::Pending, 'Conflicting');
        $adjacent = $this->createReservation($tableOne, $slot->copy()->addMinutes(90), ReservationStatus::Pending, 'Adjacent');
        $otherTable = $this->createReservation($tableTwo, $slot, ReservationStatus::Pending, 'Other Table');
        $past = $this->createReservation($tableOne, now()->subDay()->setTime(19, 0), ReservationStatus::Pending, 'Past');

        // First pending reservation is approved.
        $this->withToken($token)
            ->patchJson('/api/reservations/'.$first->id.'/approve')
            ->assertOk()
            ->assertJsonPath('data.status', 'approved');

        // Overlapping reservation on the same table is rejected and stays pending.
        $this->withToken($token)
            ->patchJson('/api/reservations/'.$conflicting->id.'/approve')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['reserved_for']);
        $this->assertDatabaseHas('reservations', ['id' => $conflicting->id, 'status' => 'pending']);

        // Adjacent slot (starts exactly when the first one ends) is allowed.
        $this->withToken($token)
            ->patchJson('/api/reservations/'.$adjacent->id.'/approve')
            ->assertOk()
            ->assertJsonPath('data.status', 'approved');

        // Same time on another table is allowed.
        $this->withToken($token)
            ->patchJson('/api/reservations/'.$otherTable->id.'/approve')
            ->assertOk()
            ->assertJsonPath('data.status', 'approved');

        // Public booking cannot target a table that already has an approved overlapping reservation.
        $this->postJson('/api/public/reservations', $this->validPayload($tableOne, $slot->copy()->addMinutes(15)))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['reserved_for']);

        // Reservations whose time has already passed cannot be approved.
        $this->withToken($token)
            ->patchJson('/api/reservations/'.$past->id.'/approve')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['reserved_for']);
        $this->assertDatabaseHas('reservations', ['id' => $past->id, 'status' => 'pending']);

        $this->assertDatabaseHas('reservations', ['id' => $first->id, 'status' => 'approved']);
        $this->assertDatabaseHas('reservations', ['id' => $adjacent->id, 'status' => 'approved']);
        $this->assertDatabaseHas('reservations', ['id' => $otherTable->id, 'status' => 'approved']);
    }

    public function test_cashier_and_admin_can_reject_pending_reservations_and_final_requests_cannot_change(): void
    {
        $admin = User::factory()->admin()->create();
        $cashier = User::factory()->cashier()->create();
        $kitchen = User::factory()->kitchen()->create();

        $tableOne = Table::create(['table_number' => 'T1', 'capacity' => 4, 'status' => 'available']);
        $tableTwo = Table::create(['table_number' => 'T2', 'capacity' => 4, 'status' => 'available']);

        $pendingOne = $this->createReservation($tableOne, now()->addDay()->setTime(19, 0), ReservationStatus::Pending, 'Pending One');
        $pendingTwo = $this->createReservation($tableTwo, now()->addDay()->setTime(20, 0), ReservationStatus::Pending, 'Pending Two');

        // Guests and kitchen staff cannot reject.
        $this->patchJson('/api/reservations/'.$pendingOne->id.'/reject')->assertStatus(401);

        $this->withToken($this->tokenFor($kitchen))
            ->patchJson('/api/reservations/'.$pendingOne->id.'/reject')
            ->assertStatus(403);

        // Cashier rejects a pending reservation.
        $this->withToken($this->tokenFor($cashier))
            ->patchJson('/api/reservations/'.$pendingOne->id.'/reject')
            ->assertOk()
            ->assertJsonPath('data.id', $pendingOne->id)
            ->assertJsonPath('data.status', 'rejected');

        $this->assertDatabaseHas('reservations', ['id' => $pendingOne->id, 'status' => 'rejected']);

        // A rejected reservation cannot be rejected again or approved afterwards.
        $this->withToken($this->tokenFor($cashier))
            ->patchJson('/api/reservations/'.$pendingOne->id.'/reject')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        $this->withToken($this->tokenFor($cashier))
            ->patchJson('/api/reservations/'.$pendingOne->id.'/approve')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        // Admin can also reject.
        $this->withToken($this->tokenFor($admin))
            ->patchJson('/api/reservations/'.$pendingTwo->id.'/reject')
            ->assertOk()
            ->assertJsonPath('data.status', 'rejected');

        $this->assertDatabaseHas('reservations', ['id' => $pendingTwo->id, 'status' => 'rejected']);
    }
}
