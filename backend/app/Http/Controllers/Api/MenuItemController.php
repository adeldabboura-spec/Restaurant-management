<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\MenuItem\StoreMenuItemRequest;
use App\Http\Requests\MenuItem\UpdateMenuItemAvailabilityRequest;
use App\Http\Requests\MenuItem\UpdateMenuItemRequest;
use App\Http\Resources\MenuItemResource;
use App\Models\MenuItem;
use App\Rules\SafeMenuItemImage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;

class MenuItemController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = MenuItem::query()->with('category');

        if ($request->filled('category_id')) {
            $query->where('category_id', (int) $request->input('category_id'));
        }

        if ($request->filled('is_available')) {
            $query->where('is_available', $request->boolean('is_available'));
        }

        $search = $request->input('search');
        if (is_string($search) && trim($search) !== '') {
            $query->where('name', 'like', '%'.trim($search).'%');
        }

        return MenuItemResource::collection($query->orderBy('id')->get());
    }

    public function show(MenuItem $menuItem): MenuItemResource
    {
        return MenuItemResource::make($menuItem->load('category'));
    }

    public function store(StoreMenuItemRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $imagePath = null;

        if ($request->hasFile('image')) {
            $imagePath = $this->storeImage($request->file('image'));
        }

        try {
            $menuItem = MenuItem::create([
                'category_id' => $validated['category_id'],
                'name' => $validated['name'],
                'description' => $validated['description'] ?? null,
                'price' => $validated['price'],
                'image' => $imagePath,
                'is_available' => $validated['is_available'] ?? true,
            ]);
        } catch (\Throwable $exception) {
            if ($imagePath !== null) {
                $this->deleteImage($imagePath);
            }

            throw $exception;
        }

        return MenuItemResource::make($menuItem->load('category'))
            ->response()
            ->setStatusCode(201);
    }

    public function update(UpdateMenuItemRequest $request, MenuItem $menuItem): MenuItemResource
    {
        $validated = $request->validated();
        $oldImage = $menuItem->image;
        $newImage = null;

        if ($request->hasFile('image')) {
            $newImage = $this->storeImage($request->file('image'));
            $validated['image'] = $newImage;
        }

        try {
            $menuItem->update($validated);
        } catch (\Throwable $exception) {
            // Keep the old image intact and remove the fresh upload if the DB update fails.
            if ($newImage !== null) {
                $this->deleteImage($newImage);
            }

            throw $exception;
        }

        // Only remove the previous file after the new image and DB record are saved.
        if ($oldImage !== null && $oldImage !== $menuItem->image) {
            $this->deleteImage($oldImage);
        }

        return MenuItemResource::make($menuItem->refresh()->load('category'));
    }

    public function updateAvailability(UpdateMenuItemAvailabilityRequest $request, MenuItem $menuItem): MenuItemResource
    {
        $validated = $request->validated();

        if (array_key_exists('is_available', $validated)) {
            $menuItem->is_available = (bool) $validated['is_available'];
        } else {
            $menuItem->is_available = ! $menuItem->is_available;
        }

        $menuItem->save();

        return MenuItemResource::make($menuItem->refresh()->load('category'));
    }

    public function destroy(MenuItem $menuItem): JsonResponse
    {
        if ($menuItem->orderItems()->exists()) {
            return response()->json([
                'message' => 'Cannot delete this menu item because it is referenced by orders.',
            ], 409);
        }

        $image = $menuItem->image;
        $menuItem->delete();
        $this->deleteImage($image);

        return response()->json([
            'message' => 'Menu item deleted successfully.',
        ], 200);
    }

    private function storeImage(UploadedFile $file): string
    {
        $path = $file->getRealPath();
        $mime = $path !== false ? (new \finfo(FILEINFO_MIME_TYPE))->file($path) : false;
        $extension = is_string($mime) ? (SafeMenuItemImage::ALLOWED_MIME_TYPES[$mime] ?? null) : null;

        if ($extension === null) {
            throw ValidationException::withMessages([
                'image' => ['The image must be a valid JPEG, PNG, WebP, or GIF file.'],
            ]);
        }

        $dimensions = $path !== false ? @getimagesize($path) : false;
        $width = $dimensions !== false ? (int) $dimensions[0] : 0;
        $height = $dimensions !== false ? (int) $dimensions[1] : 0;

        if ($dimensions === false
            || $width < SafeMenuItemImage::MIN_DIMENSION
            || $height < SafeMenuItemImage::MIN_DIMENSION
            || $width > SafeMenuItemImage::MAX_DIMENSION
            || $height > SafeMenuItemImage::MAX_DIMENSION
        ) {
            throw ValidationException::withMessages([
                'image' => ['The image dimensions are not allowed.'],
            ]);
        }

        $filename = Str::random(40).'.'.$extension;
        $storedPath = $file->storeAs('menu-items', $filename, 'public');

        if ($storedPath === false) {
            throw new RuntimeException('Unable to store the menu item image.');
        }

        return $storedPath;
    }

    private function deleteImage(?string $path): void
    {
        if ($path === null || $path === '') {
            return;
        }

        if (filter_var($path, FILTER_VALIDATE_URL) !== false) {
            return;
        }

        Storage::disk('public')->delete($path);
    }
}
