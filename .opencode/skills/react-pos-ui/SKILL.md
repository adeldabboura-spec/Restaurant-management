---
name: react-pos-ui
description: Enforce React + Vite POS UX, Arabic RTL / English LTR switching, Axios auth handling, and role-safe UI.
---

# React POS UI Rules

- Support Arabic (dir="rtl") and English (dir="ltr") cleanly across layouts, tables, and receipts.
- Centralize API calls and Axios interceptors (401 handling); never rely on frontend checks alone for authorization.
- Keep POS screens fast: category/search filtering, clear item notes, and print-ready receipt styles.
- Avoid // TODO stubs or placeholder components in delivered code.
