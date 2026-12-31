<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ReportSummaryResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var array<string, mixed> $summary */
        $summary = $this->resource;

        return [
            'total_sales' => $summary['total_sales'],
            'orders_count_by_status' => $summary['orders_count_by_status'],
            'orders_by_type' => $summary['orders_by_type'],
            'top_selling_items' => $summary['top_selling_items'],
        ];
    }
}
