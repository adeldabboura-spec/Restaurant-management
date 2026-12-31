<?php

namespace App\Http\Requests\Reservation;

use App\Models\Table;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class StorePublicReservationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $customerName = $this->input('customer_name');
        if (is_string($customerName)) {
            $this->merge(['customer_name' => trim($customerName)]);
        }

        $customerPhone = $this->input('customer_phone');
        if (is_string($customerPhone)) {
            // Normalize formatting so "+963 9XX XXX XXX" and "+963-9XX-XXX-XXX" are accepted,
            // while the stored value stays canonical: "+963" followed by 9 digits.
            $normalizedPhone = preg_replace('/[\s\-()]+/', '', trim($customerPhone)) ?? '';
            $this->merge(['customer_phone' => $normalizedPhone]);
        }

        $notes = $this->input('notes');
        if (is_string($notes)) {
            $trimmedNotes = trim($notes);
            $this->merge(['notes' => $trimmedNotes === '' ? null : $trimmedNotes]);
        }
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            'table_id' => ['required', 'integer', 'exists:tables,id'],
            'customer_name' => ['required', 'string', 'max:120'],
            'customer_phone' => ['required', 'string', 'max:30', 'regex:/^\+963\d{9}$/'],
            'party_size' => ['required', 'integer', 'min:1', 'max:100'],
            'reserved_for' => ['required', 'date', 'after:now'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        $isArabic = app()->getLocale() === 'ar';

        return [
            'customer_phone.required' => $isArabic
                ? 'رقم الهاتف مطلوب.'
                : 'Phone number is required.',
            'customer_phone.regex' => $isArabic
                ? 'يجب أن يبدأ رقم الهاتف بـ +963 متبوعاً بـ 9 أرقام (مثال: +963 9XX XXX XXX).'
                : 'Phone number must start with +963 followed by 9 digits (e.g. +963 9XX XXX XXX).',
        ];
    }

    /**
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                if ($validator->errors()->isNotEmpty()) {
                    return;
                }

                $table = Table::find((int) $this->input('table_id'));

                if ($table !== null && (int) $this->input('party_size') > (int) $table->capacity) {
                    $validator->errors()->add(
                        'party_size',
                        "Party size cannot exceed the selected table's capacity ({$table->capacity}).",
                    );
                }
            },
        ];
    }
}
