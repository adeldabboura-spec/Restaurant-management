<?php

namespace App\Http\Requests\Table;

use App\Enums\TableStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateTableRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $tableNumber = $this->input('table_number');

        if (is_string($tableNumber)) {
            $this->merge(['table_number' => trim($tableNumber)]);
        }
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        $table = $this->route('table');
        $tableId = is_object($table) ? $table->getKey() : $table;

        return [
            'table_number' => [
                'sometimes',
                'required',
                'string',
                'max:50',
                Rule::unique('tables', 'table_number')->ignore($tableId),
            ],
            'capacity' => ['sometimes', 'integer', 'min:1', 'max:100'],
            'status' => ['sometimes', Rule::enum(TableStatus::class)],
        ];
    }
}
