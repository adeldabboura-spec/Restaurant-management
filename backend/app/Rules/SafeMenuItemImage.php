<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Http\UploadedFile;

class SafeMenuItemImage implements ValidationRule
{
    /**
     * Allowed real MIME types mapped to the extension used on disk.
     *
     * @var array<string, string>
     */
    public const ALLOWED_MIME_TYPES = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
        'image/gif' => 'gif',
    ];

    public const MAX_KILOBYTES = 2048;

    public const MIN_DIMENSION = 16;

    public const MAX_DIMENSION = 4096;

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! $value instanceof UploadedFile || ! $value->isValid()) {
            $fail('The :attribute must be a valid uploaded image.');

            return;
        }

        $originalExtension = strtolower($value->getClientOriginalExtension());
        $clientMime = strtolower((string) $value->getClientMimeType());

        if ($originalExtension === 'svg' || $clientMime === 'image/svg+xml') {
            $fail('SVG images are not allowed.');

            return;
        }

        $path = $value->getRealPath();

        if ($path === false) {
            $fail('The :attribute must be a valid image file.');

            return;
        }

        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($path);

        if (! is_string($mime) || ! array_key_exists($mime, self::ALLOWED_MIME_TYPES)) {
            $fail('The :attribute must be a valid JPEG, PNG, WebP, or GIF image.');

            return;
        }

        $size = $value->getSize();

        if ($size !== false && $size > self::MAX_KILOBYTES * 1024) {
            $fail('The :attribute may not be greater than '.self::MAX_KILOBYTES.' kilobytes.');

            return;
        }

        $dimensions = @getimagesize($path);

        if ($dimensions === false) {
            $fail('The :attribute must be a valid image file.');

            return;
        }

        [$width, $height] = $dimensions;

        if ($width < self::MIN_DIMENSION || $height < self::MIN_DIMENSION) {
            $fail(sprintf(
                'The :attribute must be at least %dx%d pixels.',
                self::MIN_DIMENSION,
                self::MIN_DIMENSION,
            ));

            return;
        }

        if ($width > self::MAX_DIMENSION || $height > self::MAX_DIMENSION) {
            $fail(sprintf(
                'The :attribute may not be larger than %dx%d pixels.',
                self::MAX_DIMENSION,
                self::MAX_DIMENSION,
            ));
        }
    }
}
