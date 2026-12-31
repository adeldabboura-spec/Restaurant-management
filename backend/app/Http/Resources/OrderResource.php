<?php

namespace App\Http\Resources;

use App\Enums\OrderStatus;
use App\Enums\OrderType;
use App\Models\Order;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @property-read Order $resource
 */
class OrderResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $orderType = $this->resource->order_type;
        $status = $this->resource->status;

        return [
            'id' => $this->resource->id,
            'table_id' => $this->resource->table_id,
            'user_id' => $this->resource->user_id,
            'order_type' => $orderType instanceof OrderType ? $orderType->value : $orderType,
            'status' => $status instanceof OrderStatus ? $status->value : $status,
            'subtotal' => $this->resource->subtotal,
            'tax' => $this->resource->tax,
            'discount' => $this->resource->discount,
            'total_amount' => $this->resource->total_amount,
            'notes' => $this->resource->notes,
            'table' => $this->whenLoaded('table', fn (): TableResource => TableResource::make($this->resource->table)),
            'user' => $this->whenLoaded('user', fn (): UserResource => UserResource::make($this->resource->user)),
            'order_items' => $this->whenLoaded(
                'orderItems',
                fn () => OrderItemResource::collection($this->resource->orderItems),
            ),
            'created_at' => $this->resource->created_at?->toISOString(),
            'updated_at' => $this->resource->updated_at?->toISOString(),
        ];
    }
}
