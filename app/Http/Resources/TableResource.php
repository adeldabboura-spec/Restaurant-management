<?php

namespace App\Http\Resources;

use App\Enums\TableStatus;
use App\Models\Table;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @property-read Table $resource
 */
class TableResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $status = $this->resource->status;

        return [
            'id' => $this->resource->id,
            'table_number' => $this->resource->table_number,
            'capacity' => (int) $this->resource->capacity,
            'status' => $status instanceof TableStatus ? $status->value : $status,
            'created_at' => $this->resource->created_at?->toISOString(),
            'updated_at' => $this->resource->updated_at?->toISOString(),
        ];
    }
}
