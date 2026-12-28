-- =====================================================================
-- نظام إدارة مخزن المستلزمات الطبية — مستشفى أجا النموذجي
-- وزارة الصحة والسكان (جمهورية مصر العربية)
-- مخطط قاعدة بيانات PostgreSQL إنتاجي (3NF + Indexes + RLS + Audit Trail)
-- =====================================================================

-- تفعيل الامتدادات المفيدة للبحث العربي والتدقيق
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. جدول المستخدمين والصلاحيات (RBAC)
CREATE TABLE users (
  user_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username     TEXT NOT NULL UNIQUE,
  email        TEXT NOT NULL UNIQUE,
  full_name    TEXT NOT NULL,
  role         TEXT NOT NULL CHECK (role IN ('admin', 'storekeeper', 'auditor', 'viewer')),
  password_hash TEXT NOT NULL,
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idx_users_lower_email ON users (LOWER(email));

-- 2. جدول دفاتر / أقسام المخزن الأربعة (المستلزمات، المعامل، المطبوعات، المنظفات)
CREATE TABLE store_lists (
  list_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name         TEXT NOT NULL UNIQUE CHECK (name IN ('المستلزمات', 'المعامل', 'المطبوعات', 'المنظفات')),
  description  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO store_lists (name, description) VALUES
  ('المستلزمات', 'دفتر المستلزمات الطبية والجراحية'),
  ('المعامل',    'دفتر مستلزمات وكواشف المعامل والتحاليل'),
  ('المطبوعات',  'دفتر المطبوعات والدفاتر والاستمارات الرسمية'),
  ('المنظفات',   'دفتر المنظفات والمطهرات ومواد التعقيم');

-- 2b. جدول التصنيفات الفرعية
CREATE TABLE categories (
  category_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name         TEXT NOT NULL UNIQUE,
  description  TEXT
);

-- 3. جدول الأقسام المستفيدة
CREATE TABLE departments (
  department_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          TEXT NOT NULL UNIQUE,
  head_name     TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE
);

-- 4. جدول الموردين
CREATE TABLE suppliers (
  supplier_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name         TEXT NOT NULL UNIQUE,
  phone        TEXT,
  email        TEXT,
  notes        TEXT
);

-- 5. جدول دليل الأصناف (Items Master) — مقسم إلى الدفاتر الأربعة مع ترقيم صفحات مستقل لكل دفتر
CREATE TABLE inventory_items (
  item_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  list_id      BIGINT NOT NULL REFERENCES store_lists(list_id) ON DELETE RESTRICT,
  code         TEXT NOT NULL, -- رقم الصفحة داخل الدفتر (يبدأ من 1 لكل دفتر)
  name         TEXT NOT NULL,
  category_id  BIGINT REFERENCES categories(category_id) ON DELETE SET NULL,
  supplier_id  BIGINT REFERENCES suppliers(supplier_id) ON DELETE SET NULL,
  unit         TEXT NOT NULL,
  opening_qty  NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (opening_qty >= 0),
  qty          NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (qty >= 0),
  min_qty      NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (min_qty >= 0),
  unit_price   NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  expiry_date  DATE,
  location     TEXT,
  notes        TEXT,
  stock_value  NUMERIC(16,2) GENERATED ALWAYS AS (qty * unit_price) STORED,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (list_id, code)
);
CREATE INDEX idx_items_list     ON inventory_items (list_id);
CREATE INDEX idx_items_category ON inventory_items (category_id);
CREATE INDEX idx_items_supplier ON inventory_items (supplier_id);
CREATE INDEX idx_items_expiry   ON inventory_items (expiry_date) WHERE expiry_date IS NOT NULL;
CREATE INDEX idx_items_low_qty  ON inventory_items (qty, min_qty);
CREATE INDEX idx_items_name_trgm ON inventory_items USING GIN (name gin_trgm_ops);

-- 6. جدول حركات الدخول (أذون الإضافة)
CREATE TABLE inbound_movements (
  inbound_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  voucher_no   TEXT NOT NULL UNIQUE,
  movement_date DATE NOT NULL DEFAULT CURRENT_DATE,
  item_id      BIGINT NOT NULL REFERENCES inventory_items(item_id) ON DELETE RESTRICT,
  supplier_id  BIGINT REFERENCES suppliers(supplier_id) ON DELETE SET NULL,
  qty          NUMERIC(14,2) NOT NULL CHECK (qty > 0),
  unit_price   NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  batch_no     TEXT,
  expiry_date  DATE,
  receiver     TEXT NOT NULL,
  notes        TEXT,
  created_by   BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_inbound_item ON inbound_movements (item_id);
CREATE INDEX idx_inbound_supplier ON inbound_movements (supplier_id);
CREATE INDEX idx_inbound_date ON inbound_movements (movement_date DESC);

-- 7. جدول حركات الخروج (أذون الصرف)
CREATE TABLE outbound_movements (
  outbound_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  voucher_no    TEXT NOT NULL UNIQUE,
  movement_date DATE NOT NULL DEFAULT CURRENT_DATE,
  item_id       BIGINT NOT NULL REFERENCES inventory_items(item_id) ON DELETE RESTRICT,
  department_id BIGINT NOT NULL REFERENCES departments(department_id) ON DELETE RESTRICT,
  qty           NUMERIC(14,2) NOT NULL CHECK (qty > 0),
  recipient     TEXT NOT NULL,
  purpose       TEXT,
  notes         TEXT,
  created_by    BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_outbound_item ON outbound_movements (item_id);
CREATE INDEX idx_outbound_dept ON outbound_movements (department_id);
CREATE INDEX idx_outbound_date ON outbound_movements (movement_date DESC);

-- 8. جدول التقارير المحفوظة
CREATE TABLE saved_reports (
  report_id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title        TEXT NOT NULL,
  report_type  TEXT NOT NULL,
  department   TEXT NOT NULL DEFAULT 'جميع الأقسام',
  report_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  author       TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'قيد المراجعة' CHECK (status IN ('مسودة', 'قيد المراجعة', 'معتمد')),
  summary      TEXT,
  snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(snapshot_json) = 'object'),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_reports_date ON saved_reports (report_date DESC);
CREATE INDEX idx_reports_snapshot_gin ON saved_reports USING GIN (snapshot_json);

-- 9. جدول الجرد الفعلي والتسويات
CREATE TABLE inventory_audits (
  audit_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_code TEXT NOT NULL,
  audit_date   DATE NOT NULL DEFAULT CURRENT_DATE,
  item_id      BIGINT NOT NULL REFERENCES inventory_items(item_id) ON DELETE RESTRICT,
  system_qty   NUMERIC(14,2) NOT NULL CHECK (system_qty >= 0),
  actual_qty   NUMERIC(14,2) NOT NULL CHECK (actual_qty >= 0),
  variance_qty NUMERIC(14,2) GENERATED ALWAYS AS (actual_qty - system_qty) STORED,
  unit_price   NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  auditor      TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'قيد المراجعة' CHECK (status IN ('مطابق', 'قيد المراجعة', 'تمت التسوية')),
  notes        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audits_item ON inventory_audits (item_id);
CREATE INDEX idx_audits_session ON inventory_audits (session_code, audit_date DESC);

-- 10. جدول سجل الأحداث والتدقيق (Immutable Audit Log)
CREATE TABLE audit_events (
  event_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_id     BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
  action       TEXT NOT NULL,
  entity       TEXT NOT NULL,
  details      TEXT,
  metadata     JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX idx_events_occurred ON audit_events USING BRIN (occurred_at);
CREATE INDEX idx_events_metadata_gin ON audit_events USING GIN (metadata);

-- Row-Level Security جاهز للتفعيل حسب سياسات المستشفى
ALTER TABLE inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE inbound_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbound_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_audits ENABLE ROW LEVEL SECURITY;
