<?php

namespace App\Http\Resources;

use App\Enums\ReservationStatus;
use App\Models\Reservation;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @property-read Reservation $resource
 */
class ReservationResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $status = $this->resource->status;

        return [
            'id' => $this->resource->id,
            'table_id' => $this->resource->table_id,
            'customer_name' => $this->resource->customer_name,
            'customer_phone' => $this->resource->customer_phone,
            'party_size' => (int) $this->resource->party_size,
            'reserved_for' => $this->resource->reserved_for?->toISOString(),
            'status' => $status instanceof ReservationStatus ? $status->value : $status,
            'notes' => $this->resource->notes,
            'table' => $this->whenLoaded(
                'table',
                fn () => $this->resource->table !== null ? TableResource::make($this->resource->table) : null,
            ),
            'created_at' => $this->resource->created_at?->toISOString(),
            'updated_at' => $this->resource->updated_at?->toISOString(),
        ];
    }
}
