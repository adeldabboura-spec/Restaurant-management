<?php

namespace App\Http\Controllers\Api;

use App\Enums\OrderStatus;
use App\Enums\TableStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\TableBillResource;
use App\Http\Resources\TableBillSettlementResource;
use App\Models\Order;
use App\Models\Table;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class TableBillController extends Controller
{
    /**
     * Consolidated bill for all open orders linked to the table.
     */
    public function show(Table $table): TableBillResource
    {
        $orders = $this->openOrdersQuery($table)
            ->with(['user', 'orderItems.menuItem'])
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();

        $items = [];
        $subtotal = 0.0;
        $discount = 0.0;
        $tax = 0.0;
        $total = 0.0;

        foreach ($orders as $order) {
            $subtotal += (float) $order->subtotal;
            $discount += (float) $order->discount;
            $tax += (float) $order->tax;
            $total += (float) $order->total_amount;

            foreach ($order->orderItems as $orderItem) {
                $unitPrice = number_format((float) $orderItem->unit_price, 2, '.', '');
                $key = $orderItem->menu_item_id.'|'.$unitPrice;

                if (! isset($items[$key])) {
                    $items[$key] = [
                        'menu_item_id' => (int) $orderItem->menu_item_id,
                        'item_name' => $orderItem->menuItem?->name ?? '#'.$orderItem->menu_item_id,
                        'total_quantity' => 0,
                        'unit_price' => $unitPrice,
                    ];
                }

                $items[$key]['total_quantity'] += (int) $orderItem->quantity;
            }
        }

        $aggregatedItems = array_map(static function (array $item): array {
            $item['line_total'] = number_format(
                round((float) $item['unit_price'] * (int) $item['total_quantity'], 2),
                2,
                '.',
                '',
            );

            return $item;
        }, array_values($items));

        usort(
            $aggregatedItems,
            static fn (array $a, array $b): int => strcmp((string) $a['item_name'], (string) $b['item_name']),
        );

        return TableBillResource::make([
            'table' => $table,
            'orders' => $orders,
            'items' => $aggregatedItems,
            'subtotal' => number_format(round($subtotal, 2), 2, '.', ''),
            'discount' => number_format(round($discount, 2), 2, '.', ''),
            'tax' => number_format(round($tax, 2), 2, '.', ''),
            'total' => number_format(round($total, 2), 2, '.', ''),
        ]);
    }

    /**
     * Close every open order on the table and free the table.
     */
    public function settle(Table $table): TableBillSettlementResource
    {
        $settlement = DB::transaction(function () use ($table): array {
            // Consistent lock order across order/table transactions: table first,
            // then open orders ordered by id, matching OrderController.
            $lockedTable = Table::query()->lockForUpdate()->findOrFail($table->id);

            $openOrders = $this->openOrdersQuery($lockedTable)
                ->lockForUpdate()
                ->orderBy('id')
                ->get();

            if ($openOrders->isEmpty()) {
                throw ValidationException::withMessages([
                    'table' => ['This table has no open orders to settle.'],
                ]);
            }

            $settledTotal = 0.0;

            foreach ($openOrders as $order) {
                $settledTotal += (float) $order->total_amount;
                $order->status = OrderStatus::Completed;
                $order->save();
            }

            $lockedTable->status = TableStatus::Available;
            $lockedTable->save();

            return [
                'table' => $lockedTable,
                'settled_orders_count' => $openOrders->count(),
                'settled_total' => number_format(round($settledTotal, 2), 2, '.', ''),
            ];
        });

        return TableBillSettlementResource::make($settlement);
    }

    /**
     * Query open (not completed or cancelled) orders linked to the table.
     *
     * @return Builder<Order>
     */
    private function openOrdersQuery(Table $table): Builder
    {
        return Order::query()
            ->where('table_id', $table->id)
            ->whereIn('status', array_map(
                static fn (OrderStatus $status): string => $status->value,
                OrderStatus::activeCases(),
            ));
    }
}
