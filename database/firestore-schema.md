# هيكل قاعدة بيانات Firebase Firestore (خطة الترحيل الجاهزة)

## المجموعات (Collections)
تتوافق أسماء المجموعات مباشرة مع `js/firebase-config.js`:

| Collection | Document ID | الحقول الأساسية |
|------------|-------------|-----------------|
| `inventory_items` | `item.id` | `storeDept (المستلزمات|المعامل|المطبوعات|المنظفات), code (رقم الصفحة داخل الدفتر بدءاً من 1), name, unit, openingQty, qty, minQty, unitPrice, expiryDate, location, supplier, category, notes, updatedAt` |
| `store_lists` | `listId` | `name, description, nextPageNumber` |
| `inbound_movements` | `voucherNo` | `voucherNo, date, itemId, itemName, qty, unitPrice, supplier, batchNo, expiryDate, receiver, notes` |
| `outbound_movements` | `voucherNo` | `voucherNo, date, itemId, itemName, qty, department, recipient, purpose, notes` |
| `saved_reports` | `report.id` | `title, type, department, date, author, status, summary, updatedAt` |
| `inventory_audits` | `audit.id` | `sessionCode, date, itemId, itemName, systemQty, actualQty, unitPrice, auditor, status, notes` |
| `contact_messages` | auto-id | `name, email, phone, department, message, createdAt` |
| `audit_events` | auto-id | `timestamp, action, entity, details, actor` |
| `hospital_users` | `uid` | `name, role (admin|storekeeper|auditor|viewer), title, active` |

## قواعد الأمان المقترحة (Firestore Security Rules)
```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function role() {
      return get(/databases/$(database)/documents/hospital_users/$(request.auth.uid)).data.role;
    }
    match /inventory_items/{id} {
      allow read: if request.auth != null;
      allow create, update: if role() in ['admin', 'storekeeper', 'auditor'];
      allow delete: if role() == 'admin';
    }
    match /inbound_movements/{id} {
      allow read: if request.auth != null;
      allow create, update: if role() in ['admin', 'storekeeper'];
      allow delete: if role() == 'admin';
    }
    match /outbound_movements/{id} {
      allow read: if request.auth != null;
      allow create, update: if role() in ['admin', 'storekeeper'];
      allow delete: if role() == 'admin';
    }
    match /inventory_audits/{id} {
      allow read: if request.auth != null;
      allow create, update: if role() in ['admin', 'auditor'];
      allow delete: if role() == 'admin';
    }
    match /audit_events/{id} {
      allow read: if role() in ['admin', 'auditor'];
      allow create: if request.auth != null;
      allow update, delete: if false; // سجل تدقيق غير قابل للتعديل
    }
  }
}
```
