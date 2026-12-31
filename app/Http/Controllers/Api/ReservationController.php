<?php

namespace App\Http\Controllers\Api;

use App\Enums\ReservationStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\ReservationResource;
use App\Models\Reservation;
use App\Models\Table;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ReservationController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = Reservation::query()->with('table');

        if ($request->filled('status')) {
            $status = ReservationStatus::tryFrom((string) $request->input('status'));

            if ($status !== null) {
                $query->where('status', $status->value);
            } else {
                $query->whereRaw('1 = 0');
            }
        }

        if ($request->filled('table_id')) {
            $query->where('table_id', (int) $request->input('table_id'));
        }

        return ReservationResource::collection(
            $query->orderByDesc('created_at')->orderByDesc('id')->get(),
        );
    }

    /**
     * Approve a pending reservation inside a transaction, locking the table row
     * and rejecting any overlap with another approved reservation.
     */
    public function approve(Reservation $reservation): ReservationResource
    {
        $approved = DB::transaction(function () use ($reservation): Reservation {
            $locked = Reservation::query()->lockForUpdate()->findOrFail($reservation->id);

            if ($locked->status !== ReservationStatus::Pending) {
                throw ValidationException::withMessages([
                    'status' => ['Only pending reservations can be approved.'],
                ]);
            }

            $table = $locked->table_id !== null
                ? Table::query()->lockForUpdate()->find($locked->table_id)
                : null;

            if ($table === null) {
                throw ValidationException::withMessages([
                    'table_id' => ['The table linked to this reservation no longer exists.'],
                ]);
            }

            if ((int) $locked->party_size > (int) $table->capacity) {
                throw ValidationException::withMessages([
                    'party_size' => ["Party size exceeds the table's current capacity ({$table->capacity})."],
                ]);
            }

            $start = $locked->reserved_for->copy();

            if ($start->isPast()) {
                throw ValidationException::withMessages([
                    'reserved_for' => ['Cannot approve a reservation whose time has already passed.'],
                ]);
            }

            $hasConflict = Reservation::query()
                ->where('table_id', $table->id)
                ->where('id', '!=', $locked->id)
                ->approved()
                ->overlapping($start)
                ->exists();

            if ($hasConflict) {
                throw ValidationException::withMessages([
                    'reserved_for' => ['This table already has an approved reservation overlapping the requested time.'],
                ]);
            }

            $locked->status = ReservationStatus::Approved;
            $locked->save();

            return $locked;
        });

        return ReservationResource::make($approved->refresh()->load('table'));
    }

    /**
     * Reject a pending reservation inside a transaction.
     */
    public function reject(Reservation $reservation): ReservationResource
    {
        $rejected = DB::transaction(function () use ($reservation): Reservation {
            $locked = Reservation::query()->lockForUpdate()->findOrFail($reservation->id);

            if ($locked->status !== ReservationStatus::Pending) {
                throw ValidationException::withMessages([
                    'status' => ['Only pending reservations can be rejected.'],
                ]);
            }

            $locked->status = ReservationStatus::Rejected;
            $locked->save();

            return $locked;
        });

        return ReservationResource::make($rejected->refresh()->load('table'));
    }
}
