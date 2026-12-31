<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Category\StoreCategoryRequest;
use App\Http\Requests\Category\UpdateCategoryRequest;
use App\Http\Resources\CategoryResource;
use App\Models\Category;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class CategoryController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = Category::query();

        if ($request->boolean('active_only')) {
            $query->active();
        }

        return CategoryResource::collection($query->ordered()->get());
    }

    public function show(Category $category): CategoryResource
    {
        return CategoryResource::make($category);
    }

    public function store(StoreCategoryRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $category = Category::create([
            'name' => $validated['name'],
            'image' => $validated['image'] ?? null,
            'is_active' => $validated['is_active'] ?? true,
            'sort_order' => $validated['sort_order'] ?? 0,
        ]);

        return CategoryResource::make($category)
            ->response()
            ->setStatusCode(201);
    }

    public function update(UpdateCategoryRequest $request, Category $category): CategoryResource
    {
        $category->update($request->validated());
        $category->refresh();

        return CategoryResource::make($category);
    }

    public function destroy(Category $category): JsonResponse
    {
        try {
            $category->delete();
        } catch (QueryException) {
            return response()->json([
                'message' => 'Cannot delete this category because some of its menu items are referenced by orders.',
            ], 409);
        }

        return response()->json([
            'message' => 'Category deleted successfully.',
        ], 200);
    }
}
