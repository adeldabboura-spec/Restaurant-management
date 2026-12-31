<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\MenuItem\StoreMenuItemRequest;
use App\Http\Requests\MenuItem\UpdateMenuItemAvailabilityRequest;
use App\Http\Requests\MenuItem\UpdateMenuItemRequest;
use App\Http\Resources\MenuItemResource;
use App\Models\MenuItem;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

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

        $menuItem = MenuItem::create([
            'category_id' => $validated['category_id'],
            'name' => $validated['name'],
            'description' => $validated['description'] ?? null,
            'price' => $validated['price'],
            'image' => $imagePath,
            'is_available' => $validated['is_available'] ?? true,
        ]);

        return MenuItemResource::make($menuItem->load('category'))
            ->response()
            ->setStatusCode(201);
    }

    public function update(UpdateMenuItemRequest $request, MenuItem $menuItem): MenuItemResource
    {
        $validated = $request->validated();

        if ($request->hasFile('image')) {
            $this->deleteImage($menuItem->image);
            $validated['image'] = $this->storeImage($request->file('image'));
        } elseif (array_key_exists('image', $validated) && $validated['image'] === null) {
            $this->deleteImage($menuItem->image);
            $validated['image'] = null;
        }

        $menuItem->update($validated);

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

        $this->deleteImage($menuItem->image);
        $menuItem->delete();

        return response()->json([
            'message' => 'Menu item deleted successfully.',
        ], 200);
    }

    private function storeImage(UploadedFile $file): string
    {
        return $file->store('menu-items', 'public');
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
