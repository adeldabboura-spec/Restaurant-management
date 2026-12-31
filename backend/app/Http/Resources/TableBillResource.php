<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class TableBillResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var array<string, mixed> $bill */
        $bill = $this->resource;

        return [
            'table' => TableResource::make($bill['table']),
            'orders' => OrderResource::collection($bill['orders']),
            'items' => $bill['items'],
            'orders_count' => count($bill['orders']),
            'subtotal' => $bill['subtotal'],
            'discount' => $bill['discount'],
            'tax' => $bill['tax'],
            'total' => $bill['total'],
        ];
    }
}
