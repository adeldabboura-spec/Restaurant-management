<?php

namespace App\Http\Requests\Reservation;

use Illuminate\Foundation\Http\FormRequest;

class PublicTableAvailabilityRequest extends FormRequest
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
            'reserved_for' => ['nullable', 'date', 'after:now'],
            'party_size' => ['nullable', 'integer', 'min:1', 'max:100'],
        ];
    }
}
