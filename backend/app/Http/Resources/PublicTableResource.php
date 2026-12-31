<?php

namespace App\Http\Resources;

use App\Models\Table;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Public table availability payload. Intentionally exposes no personal data
 * and no operational status details.
 *
 * @property-read Table $resource
 */
class PublicTableResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->resource->id,
            'table_number' => $this->resource->table_number,
            'capacity' => (int) $this->resource->capacity,
            'is_available' => (bool) $this->resource->getAttribute('is_available'),
        ];
    }
}
