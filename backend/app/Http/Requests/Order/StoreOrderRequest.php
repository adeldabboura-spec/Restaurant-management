<?php

namespace App\Http\Requests\Order;

use App\Enums\OrderType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            'order_type' => ['required', Rule::enum(OrderType::class)],
            'table_id' => [
                'nullable',
                'integer',
                'exists:tables,id',
                Rule::requiredIf(fn (): bool => $this->input('order_type') === OrderType::DineIn->value),
            ],
            'notes' => ['nullable', 'string', 'max:2000'],
            'discount' => ['sometimes', 'numeric', 'min:0', 'max:9999999999.99'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.menu_item_id' => ['required', 'integer', 'exists:menu_items,id'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:1000'],
            'items.*.notes' => ['nullable', 'string', 'max:500'],
        ];
    }
}
