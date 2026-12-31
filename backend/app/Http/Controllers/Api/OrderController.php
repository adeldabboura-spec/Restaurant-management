<?php

namespace App\Http\Controllers\Api;

use App\Enums\OrderStatus;
use App\Enums\OrderType;
use App\Enums\TableStatus;
use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Requests\Order\StoreOrderRequest;
use App\Http\Requests\Order\UpdateOrderStatusRequest;
use App\Http\Resources\OrderResource;
use App\Models\MenuItem;
use App\Models\Order;
use App\Models\Table;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

class OrderController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = Order::query()->with(['table', 'user', 'orderItems.menuItem']);

        if ($request->filled('status')) {
            $query->where('status', (string) $request->input('status'));
        }

        if ($request->filled('order_type')) {
            $query->where('order_type', (string) $request->input('order_type'));
        }

        if ($request->filled('table_id')) {
            $query->where('table_id', (int) $request->input('table_id'));
        }

        return OrderResource::collection($query->orderByDesc('created_at')->orderByDesc('id')->get());
    }

    public function show(Order $order): OrderResource
    {
        return OrderResource::make($order->load(['table', 'user', 'orderItems.menuItem']));
    }

    public function store(StoreOrderRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $actor = $request->user();
        $userId = $actor->id;

        $order = DB::transaction(function () use ($validated, $actor, $userId): Order {
            $orderType = OrderType::from($validated['order_type']);
            $table = null;

            // Consistent lock order across order transactions: table first, then order rows.
            if ($orderType === OrderType::DineIn) {
                $table = Table::query()->lockForUpdate()->findOrFail($validated['table_id']);

                // Occupied tables stay open for additional dine-in orders (open tab);
                // reserved tables (and any unknown status) are rejected.
                if (! in_array($table->status, [TableStatus::Available, TableStatus::Occupied], true)) {
                    throw ValidationException::withMessages([
                        'table_id' => ['The selected table is not available.'],
                    ]);
                }
            }

            $requestedItems = $validated['items'];
            $menuItemIds = collect($requestedItems)
                ->pluck('menu_item_id')
                ->map(static fn (mixed $id): int => (int) $id)
                ->unique()
                ->values();

            $menuItems = MenuItem::query()
                ->whereIn('id', $menuItemIds)
                ->get()
                ->keyBy('id');

            foreach ($menuItemIds as $menuItemId) {
                $menuItem = $menuItems->get($menuItemId);

                if ($menuItem === null) {
                    throw ValidationException::withMessages([
                        'items' => ["Menu item {$menuItemId} does not exist."],
                    ]);
                }

                if (! $menuItem->is_available) {
                    throw ValidationException::withMessages([
                        'items' => ["Menu item \"{$menuItem->name}\" is currently unavailable."],
                    ]);
                }
            }

            $subtotal = 0.0;
            $preparedItems = [];

            foreach ($requestedItems as $requestedItem) {
                $menuItem = $menuItems->get((int) $requestedItem['menu_item_id']);
                $quantity = (int) $requestedItem['quantity'];
                $unitPrice = (float) $menuItem->price;

                $subtotal += round($unitPrice * $quantity, 2);

                $preparedItems[] = [
                    'menu_item_id' => $menuItem->id,
                    'quantity' => $quantity,
                    'unit_price' => $menuItem->price,
                    'notes' => $requestedItem['notes'] ?? null,
                ];
            }

            $subtotal = round($subtotal, 2);
            $discount = round((float) ($validated['discount'] ?? 0), 2);

            if ($discount > $subtotal) {
                throw ValidationException::withMessages([
                    'discount' => ['Discount cannot exceed the order subtotal.'],
                ]);
            }

            $maxDiscountPercent = max(0.0, min(100.0, (float) config('pos.max_discount_percent', 50)));
            $maxDiscount = round($subtotal * ($maxDiscountPercent / 100), 2);

            if ($discount > $maxDiscount) {
                throw ValidationException::withMessages([
                    'discount' => ["Discount cannot exceed {$maxDiscountPercent}% of the order subtotal."],
                ]);
            }

            if ($discount > 0 && ! $actor->hasRole(UserRole::Admin)) {
                throw new AuthorizationException('Only administrators can apply discounts.');
            }

            $taxRate = (float) config('pos.tax_rate', 0.15);
            $tax = round(($subtotal - $discount) * $taxRate, 2);
            $totalAmount = round($subtotal - $discount + $tax, 2);

            $order = Order::create([
                'table_id' => $table?->id,
                'user_id' => $userId,
                'order_type' => $orderType,
                'status' => OrderStatus::Pending,
                'subtotal' => number_format($subtotal, 2, '.', ''),
                'tax' => number_format($tax, 2, '.', ''),
                'discount' => number_format($discount, 2, '.', ''),
                'total_amount' => number_format($totalAmount, 2, '.', ''),
                'notes' => $validated['notes'] ?? null,
            ]);

            foreach ($preparedItems as $preparedItem) {
                $order->orderItems()->create($preparedItem);
            }

            if ($table !== null) {
                $table->status = TableStatus::Occupied;
                $table->save();
            }

            return $order->load(['table', 'user', 'orderItems.menuItem']);
        });

        if ((float) $order->discount > 0) {
            $role = $actor->role instanceof UserRole ? $actor->role->value : (string) $actor->role;

            Log::info('Order discount applied.', [
                'event' => 'order.discount_applied',
                'order_id' => $order->id,
                'actor_id' => $actor->id,
                'actor_name' => $actor->name,
                'actor_email' => $actor->email,
                'actor_role' => $role,
                'discount' => number_format((float) $order->discount, 2, '.', ''),
                'subtotal' => number_format((float) $order->subtotal, 2, '.', ''),
                'table_id' => $order->table_id,
            ]);
        }

        return OrderResource::make($order)
            ->response()
            ->setStatusCode(201);
    }

    public function updateStatus(UpdateOrderStatusRequest $request, Order $order): OrderResource
    {
        $validated = $request->validated();
        $newStatus = OrderStatus::from($validated['status']);
        $tableId = $order->table_id;

        DB::transaction(function () use ($order, $newStatus, $tableId): void {
            // Consistent lock order across order/table transactions: table first,
            // then orders (ordered by id), matching TableBillController::settle().
            $lockedTable = $tableId !== null
                ? Table::query()->lockForUpdate()->find($tableId)
                : null;

            $lockedOrder = Order::query()->lockForUpdate()->findOrFail($order->id);
            $currentStatus = $lockedOrder->status;

            if (! $currentStatus->canTransitionTo($newStatus)) {
                throw ValidationException::withMessages([
                    'status' => ["Cannot transition order from {$currentStatus->value} to {$newStatus->value}."],
                ]);
            }

            $lockedOrder->status = $newStatus;
            $lockedOrder->save();

            $isFinalStatus = in_array($newStatus, [OrderStatus::Completed, OrderStatus::Cancelled], true);

            if ($isFinalStatus && $lockedOrder->order_type === OrderType::DineIn && $lockedOrder->table_id !== null) {
                $lockedTable ??= Table::query()->lockForUpdate()->find($lockedOrder->table_id);

                if ($lockedTable !== null) {
                    $hasAnotherActiveOrder = Order::query()
                        ->where('table_id', $lockedTable->id)
                        ->where('order_type', OrderType::DineIn->value)
                        ->whereIn('status', array_map(
                            static fn (OrderStatus $status): string => $status->value,
                            OrderStatus::activeCases(),
                        ))
                        ->exists();

                    if (! $hasAnotherActiveOrder) {
                        $lockedTable->status = TableStatus::Available;
                        $lockedTable->save();
                    }
                }
            }
        });

        return OrderResource::make($order->refresh()->load(['table', 'user', 'orderItems.menuItem']));
    }
}
