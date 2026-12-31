<?php

namespace App\Http\Controllers\Api;

use App\Enums\OrderStatus;
use App\Enums\OrderType;
use App\Http\Controllers\Controller;
use App\Http\Resources\ReportSummaryResource;
use App\Models\Order;
use Illuminate\Support\Facades\DB;

class ReportController extends Controller
{
    public function summary(): ReportSummaryResource
    {
        $totalSales = (float) Order::query()
            ->where('status', OrderStatus::Completed->value)
            ->sum('total_amount');

        $statusRows = Order::query()
            ->select('status', DB::raw('COUNT(*) as aggregate'))
            ->groupBy('status')
            ->pluck('aggregate', 'status');

        $statusCounts = [];
        foreach (OrderStatus::cases() as $status) {
            $statusCounts[$status->value] = (int) ($statusRows[$status->value] ?? 0);
        }

        $typeRows = Order::query()
            ->select('order_type', DB::raw('COUNT(*) as aggregate'))
            ->groupBy('order_type')
            ->pluck('aggregate', 'order_type');

        $typeCounts = [];
        foreach (OrderType::cases() as $type) {
            $typeCounts[$type->value] = (int) ($typeRows[$type->value] ?? 0);
        }

        $topSellingItems = DB::table('order_items')
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->join('menu_items', 'menu_items.id', '=', 'order_items.menu_item_id')
            ->where('orders.status', OrderStatus::Completed->value)
            ->select([
                'order_items.menu_item_id',
                'menu_items.name',
                DB::raw('SUM(order_items.quantity) as quantity_sold'),
                DB::raw('SUM(order_items.quantity * order_items.unit_price) as revenue'),
            ])
            ->groupBy('order_items.menu_item_id', 'menu_items.name')
            ->orderByDesc('quantity_sold')
            ->orderByDesc('revenue')
            ->limit(5)
            ->get()
            ->map(static fn (object $row): array => [
                'menu_item_id' => (int) $row->menu_item_id,
                'name' => (string) $row->name,
                'quantity_sold' => (int) $row->quantity_sold,
                'revenue' => number_format((float) $row->revenue, 2, '.', ''),
            ])
            ->all();

        return ReportSummaryResource::make([
            'total_sales' => number_format($totalSales, 2, '.', ''),
            'orders_count_by_status' => $statusCounts,
            'orders_by_type' => $typeCounts,
            'top_selling_items' => $topSellingItems,
        ]);
    }
}
