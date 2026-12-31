<?php

namespace App\Http\Controllers\Api;

use App\Enums\OrderStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Kitchen\UpdateKitchenOrderStatusRequest;
use App\Http\Resources\OrderResource;
use App\Models\Order;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class KitchenController extends Controller
{
    public function index(): AnonymousResourceCollection
    {
        $orders = Order::query()
            ->with(['orderItems.menuItem', 'table'])
            ->whereIn('status', [OrderStatus::Pending->value, OrderStatus::Preparing->value])
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();

        return OrderResource::collection($orders);
    }

    public function updateStatus(UpdateKitchenOrderStatusRequest $request, Order $order): OrderResource
    {
        $validated = $request->validated();
        $newStatus = OrderStatus::from($validated['status']);

        DB::transaction(function () use ($order, $newStatus): void {
            $lockedOrder = Order::query()->lockForUpdate()->findOrFail($order->id);
            $currentStatus = $lockedOrder->status;

            $allowed = ($currentStatus === OrderStatus::Pending && $newStatus === OrderStatus::Preparing)
                || ($currentStatus === OrderStatus::Preparing && $newStatus === OrderStatus::Ready);

            if (! $allowed) {
                throw ValidationException::withMessages([
                    'status' => ["Kitchen cannot transition order from {$currentStatus->value} to {$newStatus->value}."],
                ]);
            }

            $lockedOrder->status = $newStatus;
            $lockedOrder->save();
        });

        return OrderResource::make($order->refresh()->load(['orderItems.menuItem', 'table']));
    }
}
