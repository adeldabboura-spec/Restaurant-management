---
name: mysql-pos-schema
description: Guard MySQL foreign keys, order item price snapshots, and dine-in table state transitions.
---

# MySQL POS Integrity Rules

- Define explicit Eloquent relationships and foreign keys (nullOnDelete for table_id when appropriate, cascadeOnDelete for order_items).
- Snapshot unit_price inside order_items at order creation time so later menu edits never alter old invoices.
- Wrap order creation, updates, and cancellations in database transactions (DB::transaction).
- Keep tables.status synchronized with active dine_in orders (occupied while active, available after completion/cancellation).
