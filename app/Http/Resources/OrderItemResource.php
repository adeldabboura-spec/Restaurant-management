<?php

namespace App\Http\Resources;

use App\Models\OrderItem;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @property-read OrderItem $resource
 */
class OrderItemResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $lineTotal = number_format(
            (float) $this->resource->unit_price * (int) $this->resource->quantity,
            2,
            '.',
            '',
        );

        return [
            'id' => $this->resource->id,
            'order_id' => $this->resource->order_id,
            'menu_item_id' => $this->resource->menu_item_id,
            'quantity' => (int) $this->resource->quantity,
            'unit_price' => $this->resource->unit_price,
            'line_total' => $lineTotal,
            'notes' => $this->resource->notes,
            'menu_item' => $this->whenLoaded('menuItem', fn (): MenuItemResource => MenuItemResource::make($this->resource->menuItem)),
            'created_at' => $this->resource->created_at?->toISOString(),
            'updated_at' => $this->resource->updated_at?->toISOString(),
        ];
    }
}
