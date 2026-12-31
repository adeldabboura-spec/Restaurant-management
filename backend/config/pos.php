<?php

return [

    /*
    |--------------------------------------------------------------------------
    | POS Tax Rate
    |--------------------------------------------------------------------------
    |
    | The tax rate applied server-side when calculating order totals. The value
    | is a decimal fraction (0.15 = 15%). Client-sent totals are always ignored.
    |
    */

    'tax_rate' => (float) env('POS_TAX_RATE', 0.15),

    /*
    |--------------------------------------------------------------------------
    | POS Maximum Discount Percentage
    |--------------------------------------------------------------------------
    |
    | Maximum discount allowed on an order as a percentage of the server-side
    | subtotal (0-100). Only administrators may apply a non-zero discount.
    |
    */

    'max_discount_percent' => (float) env('POS_MAX_DISCOUNT_PERCENT', 50),

    /*
    |--------------------------------------------------------------------------
    | Reservation Slot Duration (minutes)
    |--------------------------------------------------------------------------
    |
    | Each approved reservation holds its table for this many minutes. Two
    | reservations conflict when their time slots overlap; adjacent slots are
    | allowed. Used by public availability and approval conflict checks.
    |
    */

    'reservation_duration_minutes' => (int) env('POS_RESERVATION_DURATION_MINUTES', 90),

];
