<?php

namespace App\Http\Controllers\Api;

use App\Enums\ReservationStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Reservation\PublicTableAvailabilityRequest;
use App\Http\Requests\Reservation\StorePublicReservationRequest;
use App\Http\Resources\PublicTableResource;
use App\Http\Resources\ReservationResource;
use App\Models\Reservation;
use App\Models\Table;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PublicReservationController extends Controller
{
    /**
     * List tables with their availability for the requested date/time and party size.
     */
    public function tables(PublicTableAvailabilityRequest $request): AnonymousResourceCollection
    {
        $validated = $request->validated();
        $partySize = isset($validated['party_size']) ? (int) $validated['party_size'] : null;
        $start = isset($validated['reserved_for'])
            ? Reservation::normalizeStart($validated['reserved_for'])
            : null;

        $blockedTableIds = [];

        if ($start !== null) {
            $blockedTableIds = Reservation::query()
                ->approved()
                ->overlapping($start)
                ->whereNotNull('table_id')
                ->pluck('table_id')
                ->map(static fn (mixed $id): int => (int) $id)
                ->all();
        }

        $tables = Table::query()
            ->orderBy('capacity')
            ->orderBy('table_number')
            ->orderBy('id')
            ->get()
            ->each(function (Table $table) use ($partySize, $blockedTableIds): void {
                $fitsParty = $partySize === null || (int) $table->capacity >= $partySize;
                $table->setAttribute(
                    'is_available',
                    $fitsParty && ! in_array($table->id, $blockedTableIds, true),
                );
            });

        return PublicTableResource::collection($tables)->additional([
            'meta' => [
                'reserved_for' => $start?->toISOString(),
                'duration_minutes' => Reservation::durationMinutes(),
            ],
        ]);
    }

    /**
     * Submit a public reservation request. New reservations always start as pending.
     */
    public function store(StorePublicReservationRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $start = Reservation::normalizeStart($validated['reserved_for']);

        $reservation = DB::transaction(function () use ($validated, $start): Reservation {
            $table = Table::query()->lockForUpdate()->find((int) $validated['table_id']);

            if ($table === null) {
                throw ValidationException::withMessages([
                    'table_id' => ['The selected table no longer exists.'],
                ]);
            }

            if ((int) $validated['party_size'] > (int) $table->capacity) {
                throw ValidationException::withMessages([
                    'party_size' => ["Party size cannot exceed the selected table's capacity ({$table->capacity})."],
                ]);
            }

            $alreadyBooked = Reservation::query()
                ->where('table_id', $table->id)
                ->approved()
                ->overlapping($start)
                ->exists();

            if ($alreadyBooked) {
                throw ValidationException::withMessages([
                    'reserved_for' => ['The selected table is not available for the chosen time. Please pick another table or time slot.'],
                ]);
            }

            return Reservation::create([
                'table_id' => $table->id,
                'customer_name' => $validated['customer_name'],
                'customer_phone' => $validated['customer_phone'],
                'party_size' => $validated['party_size'],
                'reserved_for' => $start->format('Y-m-d H:i:s'),
                'status' => ReservationStatus::Pending,
                'notes' => $validated['notes'] ?? null,
            ]);
        });

        return ReservationResource::make($reservation->load('table'))
            ->response()
            ->setStatusCode(201);
    }
}
