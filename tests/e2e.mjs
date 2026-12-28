/**
 * مجموعة اختبارات التحقق الشاملة (E2E & Integrity Tests)
 * نظام إدارة مخزن المستلزمات الطبية — مستشفى أجا النموذجي
 *
 * تغطي:
 * 1. التحقق من وجود وصحة كافة الصفحات والملفات المرجعية (CSS, JS, logo.png)
 * 2. فحص الصياغة البرمجية لجميع ملفات JavaScript
 * 3. اختبار محرك البيانات والتخزين (CRUD + مزامنة الأرصدة + منع الصرف الزائد + التحليلات الكمية)
 * 4. التحقق من سمات RTL والوصول (Accessibility)
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const ROOT = process.cwd();
let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}\n      ${err.message}`);
    failed++;
  }
}

const htmlFiles = ['index.html', 'page1.html', 'page2.html', 'page3.html', 'page4.html', 'page5.html', 'admin.html', 'slides.html'];

test('جميع ملفات HTML الأساسية موجودة وتعمل باتجاه RTL عربي', () => {
  for (const f of htmlFiles) {
    const full = path.join(ROOT, f);
    assert.ok(fs.existsSync(full), `Missing file: ${f}`);
    const content = fs.readFileSync(full, 'utf8');
    assert.match(content, /<html[^>]*lang="ar"[^>]*dir="rtl"/, `${f} missing Arabic RTL attribute`);
    assert.ok(content.includes('logo.png'), `${f} missing logo.png reference`);
  }
});

test('جميع مراجع CSS و JS والصور المحلية داخل صفحات HTML موجودة فعلياً', () => {
  for (const f of htmlFiles) {
    const content = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const refs = [...content.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
    for (const ref of refs) {
      if (ref.startsWith('http') || ref.startsWith('#') || ref.startsWith('mailto:') || ref.startsWith('tel:')) continue;
      const clean = ref.split('#')[0].split('?')[0];
      if (!clean) continue;
      const target = path.join(ROOT, clean);
      assert.ok(fs.existsSync(target), `${f} references missing local asset: ${clean}`);
    }
  }
});

test('جميع ملفات JavaScript خالية من أخطاء الصياغة', () => {
  const jsFiles = [
    'js/config.js',
    'js/icons.js',
    'js/firebase-config.js',
    'js/seed-data.js',
    'js/analytics.js',
    'js/storage.js',
    'js/auth.js',
    'js/ui.js',
    'js/pages/home.js',
    'js/pages/page1-items.js',
    'js/pages/page2-inbound.js',
    'js/pages/page3-outbound.js',
    'js/pages/page4-reports.js',
    'js/pages/page5-audit.js',
    'js/pages/admin.js',
    'electron/main.js',
    'electron/preload.js',
  ];
  for (const jf of jsFiles) {
    const code = fs.readFileSync(path.join(ROOT, jf), 'utf8');
    new vm.Script(code, { filename: jf });
  }
});

test('ملف الشعار logo.png صالح وحجمه أكبر من الصفر', () => {
  const stat = fs.statSync(path.join(ROOT, 'logo.png'));
  assert.ok(stat.size > 1000, 'logo.png seems unexpectedly small');
});

test('اختبار منطق CRUD ومزامنة الأرصدة والتحليلات الكمية داخل بيئة معزولة', () => {
  const store = new Map();
  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Intl,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);

  for (const f of ['js/config.js', 'js/seed-data.js', 'js/analytics.js', 'js/storage.js', 'js/auth.js']) {
    const code = fs.readFileSync(path.join(ROOT, f), 'utf8');
    vm.runInContext(code, sandbox, { filename: f });
  }

  // Seed loaded
  const items = sandbox.StorageService.getAll('items');
  assert.ok(items.length >= 10, 'Seed items should contain at least 10 records');

  // Add item
  const created = sandbox.StorageService.add('items', {
    code: 'MED-TEST',
    name: 'صنف اختبار',
    category: 'المستلزمات الجراحية',
    unit: 'علبة',
    qty: 10,
    minQty: 5,
    unitPrice: 100,
    expiryDate: '2028-01-01',
  }, 'TST');
  assert.equal(sandbox.StorageService.getById('items', created.id).qty, 10);

  // Inbound stock increase
  const inc = sandbox.StorageService.adjustItemStock(created.id, 15);
  assert.equal(inc.ok, true);
  assert.equal(inc.item.qty, 25);

  // Outbound over-dispense blocked
  const over = sandbox.StorageService.adjustItemStock(created.id, -999);
  assert.equal(over.ok, false);

  // Valid outbound decrease
  const dec = sandbox.StorageService.adjustItemStock(created.id, -5);
  assert.equal(dec.ok, true);
  assert.equal(dec.item.qty, 20);

  // Audit stock set
  const adj = sandbox.StorageService.setItemStock(created.id, 18);
  assert.equal(adj.ok, true);
  assert.equal(sandbox.StorageService.getById('items', created.id).qty, 18);

  // Delete item
  const deleted = sandbox.StorageService.remove('items', created.id);
  assert.equal(deleted, true);
  assert.equal(sandbox.StorageService.getById('items', created.id), null);

  // Metrics & ABC analysis
  const metrics = sandbox.AnalyticsService.computeMetrics(
    sandbox.StorageService.getAll('items'),
    sandbox.StorageService.getAll('inbound'),
    sandbox.StorageService.getAll('outbound')
  );
  assert.ok(metrics.totalValue > 0, 'Total inventory value should be positive');
  assert.ok(metrics.abcItems.length === sandbox.StorageService.getAll('items').length, 'ABC matrix covers all items');
  assert.ok(metrics.healthScore >= 0 && metrics.healthScore <= 100, 'Health score within 0..100');

  // Auth login check
  const badLogin = sandbox.AuthService.login('admin', 'wrong');
  assert.equal(badLogin.ok, false);
  const goodLogin = sandbox.AuthService.login('admin', 'admin123');
  assert.equal(goodLogin.ok, true);
  assert.equal(sandbox.AuthService.hasPermission('canDelete'), true);
  const viewerLogin = sandbox.AuthService.login('viewer', 'view123');
  assert.equal(viewerLogin.ok, true);
  assert.equal(sandbox.AuthService.hasPermission('canDelete'), false);
});

test('ملفات قواعد البيانات والجاهزية السحابية و Electron مكتملة', () => {
  for (const f of ['database/schema.sql', 'database/firestore-schema.md', 'package.json', 'design-system/MASTER.md', 'README.md']) {
    const full = path.join(ROOT, f);
    assert.ok(fs.existsSync(full), `Missing supporting file: ${f}`);
  }
  const sql = fs.readFileSync(path.join(ROOT, 'database/schema.sql'), 'utf8');
  assert.match(sql, /CREATE TABLE inventory_items/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
