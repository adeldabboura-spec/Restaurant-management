<?php

namespace App\Http\Resources;

use App\Models\MenuItem;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\Storage;

/**
 * @property-read MenuItem $resource
 */
class MenuItemResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $image = $this->resource->image;

        return [
            'id' => $this->resource->id,
            'category_id' => $this->resource->category_id,
            'name' => $this->resource->name,
            'description' => $this->resource->description,
            'price' => $this->resource->price,
            'image' => $image,
            'image_url' => $image !== null ? Storage::disk('public')->url($image) : null,
            'is_available' => (bool) $this->resource->is_available,
            'category' => $this->whenLoaded('category', fn (): CategoryResource => CategoryResource::make($this->resource->category)),
            'created_at' => $this->resource->created_at?->toISOString(),
            'updated_at' => $this->resource->updated_at?->toISOString(),
        ];
    }
}
