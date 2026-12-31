<?php

namespace Database\Seeders;

use App\Enums\TableStatus;
use App\Enums\UserRole;
use App\Models\Category;
use App\Models\MenuItem;
use App\Models\Table;
use App\Models\User;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        DB::transaction(function (): void {
            $this->seedUsers();
            $this->seedMenu();
            $this->seedTables();
        });
    }

    /**
     * Seed the demo accounts for each role outside production.
     */
    private function seedUsers(): void
    {
        if (app()->environment('production')) {
            $this->command?->warn('Demo staff accounts are disabled in production.');

            return;
        }

        $users = [
            [
                'name' => (string) config('seeder.users.admin.name'),
                'email' => (string) config('seeder.users.admin.email'),
                'password' => (string) config('seeder.users.admin.password'),
                'role' => UserRole::Admin,
            ],
            [
                'name' => (string) config('seeder.users.cashier.name'),
                'email' => (string) config('seeder.users.cashier.email'),
                'password' => (string) config('seeder.users.cashier.password'),
                'role' => UserRole::Cashier,
            ],
            [
                'name' => (string) config('seeder.users.kitchen.name'),
                'email' => (string) config('seeder.users.kitchen.email'),
                'password' => (string) config('seeder.users.kitchen.password'),
                'role' => UserRole::Kitchen,
            ],
        ];

        foreach ($users as $user) {
            // Preserve existing accounts and their passwords on re-seed.
            User::firstOrCreate(
                ['email' => $user['email']],
                [
                    'name' => $user['name'],
                    'password' => Hash::make($user['password']),
                    'role' => $user['role'],
                    'is_active' => true,
                ],
            );
        }
    }

    /**
     * Seed demo categories and menu items.
     */
    private function seedMenu(): void
    {
        $categories = [
            'مقبلات' => [
                'sort_order' => 1,
                'items' => [
                    ['name' => 'حمص بالطحينة', 'description' => 'حمص كريمي مع زيت الزيتون والطحينة.', 'price' => '12.00'],
                    ['name' => 'سلطة فتوش', 'description' => 'خضروات طازجة مع خبز محمص ودبس الرمان.', 'price' => '15.00'],
                    ['name' => 'بطاطس مقلية', 'description' => 'أصابع بطاطس ذهبية مقرمشة.', 'price' => '10.00'],
                    ['name' => 'سمبوسة جبن', 'description' => 'أربع قطع سمبوسة محشوة بالجبن.', 'price' => '8.00'],
                ],
            ],
            'أطباق رئيسية' => [
                'sort_order' => 2,
                'items' => [
                    ['name' => 'شاورما دجاج', 'description' => 'ساندويش شاورما دجاج مع الثوم والمخللات.', 'price' => '32.00'],
                    ['name' => 'مشاوي مشكلة', 'description' => 'تشكيلة مشاوي مع أرز وخضار مشوية.', 'price' => '75.00'],
                    ['name' => 'برغر لحم', 'description' => 'قطعة لحم مشوية مع الجبن والخس والطماطم.', 'price' => '38.00'],
                    ['name' => 'بيتزا مارغريتا', 'description' => 'صلصة طماطم وموزاريلا وريحان طازج.', 'price' => '35.00'],
                    ['name' => 'كبسة دجاج', 'description' => 'أرز بسمتي مع دجاج متبل وبهارات الكبسة.', 'price' => '45.00'],
                ],
            ],
            'مشروبات' => [
                'sort_order' => 3,
                'items' => [
                    ['name' => 'عصير برتقال طازج', 'description' => 'عصير برتقال طبيعي 100%.', 'price' => '14.00'],
                    ['name' => 'ليمون بالنعناع', 'description' => 'عصير ليمون منعش مع النعناع الطازج.', 'price' => '12.00'],
                    ['name' => 'مياه معدنية', 'description' => 'قارورة مياه معدنية 500 مل.', 'price' => '3.00'],
                    ['name' => 'مشروب غازي', 'description' => 'علبة مشروب غازي 330 مل.', 'price' => '5.00'],
                ],
            ],
            'حلويات' => [
                'sort_order' => 4,
                'items' => [
                    ['name' => 'كنافة بالجبن', 'description' => 'كنافة طازجة بالجبن والقطر.', 'price' => '22.00'],
                    ['name' => 'تشيز كيك', 'description' => 'شريحة تشيز كيك بصلصة التوت.', 'price' => '18.00'],
                    ['name' => 'بقلاوة', 'description' => 'أربع قطع بقلاوة بالفستق الحلبي.', 'price' => '15.00'],
                ],
            ],
        ];

        foreach ($categories as $categoryName => $categoryData) {
            $category = Category::updateOrCreate(
                ['name' => $categoryName],
                [
                    'image' => null,
                    'is_active' => true,
                    'sort_order' => $categoryData['sort_order'],
                ],
            );

            foreach ($categoryData['items'] as $item) {
                MenuItem::updateOrCreate(
                    [
                        'category_id' => $category->id,
                        'name' => $item['name'],
                    ],
                    [
                        'description' => $item['description'],
                        'price' => $item['price'],
                        'image' => null,
                        'is_available' => true,
                    ],
                );
            }
        }
    }

    /**
     * Seed demo dining tables.
     */
    private function seedTables(): void
    {
        $tables = [
            ['table_number' => 'T1', 'capacity' => 2, 'status' => TableStatus::Available->value],
            ['table_number' => 'T2', 'capacity' => 2, 'status' => TableStatus::Available->value],
            ['table_number' => 'T3', 'capacity' => 2, 'status' => TableStatus::Available->value],
            ['table_number' => 'T4', 'capacity' => 2, 'status' => TableStatus::Available->value],
            ['table_number' => 'T5', 'capacity' => 4, 'status' => TableStatus::Available->value],
            ['table_number' => 'T6', 'capacity' => 4, 'status' => TableStatus::Available->value],
            ['table_number' => 'T7', 'capacity' => 4, 'status' => TableStatus::Available->value],
            ['table_number' => 'T8', 'capacity' => 4, 'status' => TableStatus::Available->value],
            ['table_number' => 'T9', 'capacity' => 6, 'status' => TableStatus::Available->value],
            ['table_number' => 'T10', 'capacity' => 6, 'status' => TableStatus::Reserved->value],
        ];

        foreach ($tables as $table) {
            Table::updateOrCreate(
                ['table_number' => $table['table_number']],
                [
                    'capacity' => $table['capacity'],
                    'status' => $table['status'],
                ],
            );
        }
    }
}
