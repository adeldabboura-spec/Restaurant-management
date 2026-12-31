<?php

namespace App\Http\Controllers\Api;

use App\Enums\OrderStatus;
use App\Enums\OrderType;
use App\Enums\TableStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Table\StoreTableRequest;
use App\Http\Requests\Table\UpdateTableRequest;
use App\Http\Requests\Table\UpdateTableStatusRequest;
use App\Http\Resources\TableResource;
use App\Models\Table;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\ValidationException;

class TableController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = Table::query();

        if ($request->filled('status')) {
            $status = (string) $request->input('status');

            if (TableStatus::tryFrom($status) !== null) {
                $query->where('status', $status);
            } else {
                $query->whereRaw('1 = 0');
            }
        }

        return TableResource::collection($query->orderBy('table_number')->orderBy('id')->get());
    }

    public function store(StoreTableRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $table = Table::create([
            'table_number' => $validated['table_number'],
            'capacity' => $validated['capacity'] ?? 4,
            'status' => $validated['status'] ?? TableStatus::Available,
        ]);

        return TableResource::make($table)
            ->response()
            ->setStatusCode(201);
    }

    public function update(UpdateTableRequest $request, Table $table): TableResource
    {
        $validated = $request->validated();

        if (array_key_exists('status', $validated)) {
            $this->ensureStatusChangeIsAllowed($table, TableStatus::from($validated['status']));
        }

        $table->update($validated);

        return TableResource::make($table->refresh());
    }

    public function updateStatus(UpdateTableStatusRequest $request, Table $table): TableResource
    {
        $validated = $request->validated();
        $newStatus = TableStatus::from($validated['status']);

        $this->ensureStatusChangeIsAllowed($table, $newStatus);

        $table->status = $newStatus;
        $table->save();

        return TableResource::make($table->refresh());
    }

    public function destroy(Table $table): JsonResponse
    {
        $table->delete();

        return response()->json([
            'message' => 'Table deleted successfully.',
        ], 200);
    }

    private function ensureStatusChangeIsAllowed(Table $table, TableStatus $newStatus): void
    {
        if ($newStatus === TableStatus::Occupied) {
            return;
        }

        $hasActiveDineInOrder = $table->orders()
            ->where('order_type', OrderType::DineIn->value)
            ->whereIn('status', array_map(
                static fn (OrderStatus $status): string => $status->value,
                OrderStatus::activeCases(),
            ))
            ->exists();

        if ($hasActiveDineInOrder) {
            throw ValidationException::withMessages([
                'status' => [
                    'Cannot change the status of a table that has active dine-in orders. Complete or cancel the order first.',
                ],
            ]);
        }
    }
}
