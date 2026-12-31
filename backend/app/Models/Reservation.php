<?php

namespace App\Models;

use App\Enums\ReservationStatus;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

#[Fillable([
    'table_id',
    'customer_name',
    'customer_phone',
    'party_size',
    'reserved_for',
    'status',
    'notes',
])]
class Reservation extends Model
{
    /**
     * The model attribute's default values.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'status' => 'pending',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'table_id' => 'integer',
            'party_size' => 'integer',
            'reserved_for' => 'datetime',
            'status' => ReservationStatus::class,
        ];
    }

    /**
     * Table this reservation belongs to.
     *
     * @return BelongsTo<Table, $this>
     */
    public function table(): BelongsTo
    {
        return $this->belongsTo(Table::class);
    }

    /**
     * How long a reservation holds its table, in minutes.
     */
    public static function durationMinutes(): int
    {
        return max(1, (int) config('pos.reservation_duration_minutes', 90));
    }

    /**
     * Parse an incoming reservation time and convert it to the application timezone.
     */
    public static function normalizeStart(mixed $value): Carbon
    {
        return Carbon::parse($value)->setTimezone((string) config('app.timezone', 'UTC'));
    }

    /**
     * Scope a query to approved reservations only.
     *
     * @param  Builder<Reservation>  $query
     * @return Builder<Reservation>
     */
    public function scopeApproved(Builder $query): Builder
    {
        return $query->where('status', ReservationStatus::Approved->value);
    }

    /**
     * Scope a query to reservations whose time slot overlaps the slot starting at the given time.
     *
     * Two reservations conflict when each one starts before the other one ends.
     * Adjacent slots (one ends exactly when the next starts) are allowed.
     *
     * @param  Builder<Reservation>  $query
     * @return Builder<Reservation>
     */
    public function scopeOverlapping(Builder $query, Carbon $start): Builder
    {
        $duration = self::durationMinutes();

        return $query
            ->where('reserved_for', '>', $start->copy()->subMinutes($duration))
            ->where('reserved_for', '<', $start->copy()->addMinutes($duration));
    }
}
