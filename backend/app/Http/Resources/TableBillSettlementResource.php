<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class TableBillSettlementResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var array<string, mixed> $settlement */
        $settlement = $this->resource;

        return [
            'table' => TableResource::make($settlement['table']),
            'settled_orders_count' => $settlement['settled_orders_count'],
            'settled_total' => $settlement['settled_total'],
        ];
    }
}
