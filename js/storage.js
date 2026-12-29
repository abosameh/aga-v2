/**
 * طبقة إدارة البيانات والمستودع الموحد (Repository Pattern)
 * تعمل محلياً عبر LocalStorage بسرعة فائقة مع دعم العمل بدون إنترنت،
 * وجاهزة تماماً للتحويل إلى Firebase Firestore أو REST API عبر js/firebase-config.js.
 */
(function (global) {
  'use strict';

  function getKeys() {
    return global.APP_CONFIG.storageKeys;
  }

  function readList(collectionKey) {
    const key = getKeys()[collectionKey];
    if (!key) return [];
    try {
      const raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : [];
    } catch (err) {
      console.error('Failed to parse storage key:', key, err);
      return [];
    }
  }

  function writeList(collectionKey, list) {
    const key = getKeys()[collectionKey];
    if (!key) return;
    global.localStorage.setItem(key, JSON.stringify(list));
  }

  function generateId(prefix) {
    const stamp = Date.now().toString(36).toUpperCase().slice(-5);
    const rand = Math.floor(Math.random() * 900 + 100);
    return `${prefix}-${stamp}${rand}`;
  }

  /**
   * تصنيف ذكي تلقائي للأصناف القديمة بدون حقل storeDept إلى الدفاتر الأربعة
   */
  function inferStoreDept(item) {
    const valid = new Set((global.APP_CONFIG.storeDepts || []).map((d) => d.id));
    if (item.storeDept && valid.has(item.storeDept)) return item.storeDept;
    const text = `${item.name || ''} ${item.category || ''}`;
    if (item.category === 'مستلزمات المعامل والتحاليل' || item.category === 'الأشعة والتشخيص' || /تحليل|عينات|شرائط|ميكروسكوب|كواشف|EDTA/i.test(text)) {
      return 'المعامل';
    }
    if (/مطبوع|دفتر|تذاكر|تذكرة|ملفات|روشت|استمارة|نموذج|ورق/i.test(text)) {
      return 'المطبوعات';
    }
    if (/مطهر|بيتادين|كلور|صابون|منظف|تنظيف|معقم أرض|ديتول/i.test(text)) {
      return 'المنظفات';
    }
    return 'المستلزمات';
  }

  /**
   * ترحيل أرقام الصفحات القديمة بصيغة MED-001 إلى أرقام متسلسلة تبدأ من 1
   * وتوزيع الأصناف التي لا تملك storeDept على الدفاتر الأربعة دون فقدان البيانات.
   */
  function migrateItemsSchema() {
    const items = readList('items');
    let changed = false;
    const updated = items.map((item) => {
      let next = item;
      const m = /^MED-0*(\d+)$/i.exec(String(item.code || '').trim());
      if (m) {
        changed = true;
        next = { ...next, code: String(Number(m[1])) };
      }
      if (!next.storeDept) {
        changed = true;
        next = { ...next, storeDept: inferStoreDept(next) };
      }
      return next;
    });
    if (changed) writeList('items', updated);
  }

  function initSeed(force = false) {
    const initKey = getKeys().initialized;
    if (!force && global.localStorage.getItem(initKey) === '1') {
      migrateItemsSchema();
      return;
    }
    const seed = global.SEED_DATA || {};
    writeList('items', seed.items || []);
    writeList('inbound', seed.inbound || []);
    writeList('outbound', seed.outbound || []);
    writeList('reports', seed.reports || []);
    writeList('audits', seed.audits || []);
    if (!global.localStorage.getItem(getKeys().messages)) {
      writeList('messages', []);
    }
    if (!global.localStorage.getItem(getKeys().events)) {
      writeList('events', [
        {
          id: 'EVT-INIT-1',
          timestamp: new Date().toISOString(),
          action: 'تهيئة النظام',
          entity: 'المخزن الرئيسي',
          details: 'تم تحميل بيانات الأصناف والحركات الأولية لمستشفى أجا النموذجي',
          actor: 'النظام',
        },
      ]);
    }
    global.localStorage.setItem(initKey, '1');
  }

  function getAll(collectionKey) {
    initSeed(false);
    return readList(collectionKey);
  }

  function getById(collectionKey, id) {
    return getAll(collectionKey).find((row) => String(row.id) === String(id)) || null;
  }

  function syncRecordToCloud(collectionKey, id, record) {
    const adapter = global.FIREBASE_ADAPTER;
    if (!adapter || typeof adapter.saveDocument !== 'function') return;
    const settings = adapter.getSettings ? adapter.getSettings() : null;
    if (settings && settings.autoSync === false) return;
    adapter.saveDocument(collectionKey, id, record);
  }

  function removeRecordFromCloud(collectionKey, id) {
    const adapter = global.FIREBASE_ADAPTER;
    if (!adapter || typeof adapter.removeDocument !== 'function') return;
    const settings = adapter.getSettings ? adapter.getSettings() : null;
    if (settings && settings.autoSync === false) return;
    adapter.removeDocument(collectionKey, id);
  }

  function add(collectionKey, record, prefix = 'REC') {
    const list = getAll(collectionKey);
    const newRecord = {
      id: record.id || generateId(prefix),
      ...record,
      schemaVersion: record.schemaVersion || 1,
      createdAt: record.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    list.unshift(newRecord);
    writeList(collectionKey, list);
    syncRecordToCloud(collectionKey, newRecord.id, newRecord);
    if (global.AnalyticsService) {
      global.AnalyticsService.trackEvent('إضافة', collectionKey, newRecord.name || newRecord.itemName || newRecord.title || newRecord.id);
    }
    return newRecord;
  }

  function update(collectionKey, id, patch) {
    const list = getAll(collectionKey);
    const idx = list.findIndex((row) => String(row.id) === String(id));
    if (idx === -1) return null;
    const updated = {
      ...list[idx],
      ...patch,
      id: list[idx].id,
      schemaVersion: patch.schemaVersion || list[idx].schemaVersion || 1,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    writeList(collectionKey, list);
    syncRecordToCloud(collectionKey, updated.id, updated);
    if (global.AnalyticsService) {
      global.AnalyticsService.trackEvent('تعديل', collectionKey, updated.name || updated.itemName || updated.title || updated.id);
    }
    return updated;
  }

  function remove(collectionKey, id) {
    const list = getAll(collectionKey);
    const target = list.find((row) => String(row.id) === String(id));
    const filtered = list.filter((row) => String(row.id) !== String(id));
    writeList(collectionKey, filtered);
    if (target) removeRecordFromCloud(collectionKey, id);
    if (target && global.AnalyticsService) {
      global.AnalyticsService.trackEvent('حذف', collectionKey, target.name || target.itemName || target.title || target.id);
    }
    return Boolean(target);
  }

  /**
   * تعديل رصيد صنف ذرياً (يُستخدم مع حركات الدخول والخروج وتسوية الجرد)
   */
  function adjustItemStock(itemId, delta, extraPatch = {}) {
    const item = getById('items', itemId);
    if (!item) return { ok: false, error: 'الصنف غير موجود في دليل الأصناف' };
    const nextQty = Number(item.qty || 0) + Number(delta || 0);
    if (nextQty < 0) {
      return { ok: false, error: `الرصيد المتاح (${item.qty}) غير كافٍ لإتمام هذه العملية` };
    }
    const updated = update('items', itemId, { qty: nextQty, ...extraPatch });
    return { ok: true, item: updated };
  }

  function setItemStock(itemId, newQty) {
    const item = getById('items', itemId);
    if (!item) return { ok: false, error: 'الصنف غير موجود' };
    if (Number(newQty) < 0) return { ok: false, error: 'الكمية لا يمكن أن تكون سالبة' };
    const updated = update('items', itemId, { qty: Number(newQty) });
    return { ok: true, item: updated };
  }

  function exportCSV(filename, headers, rows) {
    const escapeCell = (val) => {
      const str = String(val ?? '');
      if (/[",\n\r]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const lines = [
      headers.map(escapeCell).join(','),
      ...rows.map((r) => r.map(escapeCell).join(',')),
    ];
    // BOM UTF-8 لضمان عرض اللغة العربية بشكل سليم في Microsoft Excel
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    if (global.AnalyticsService) {
      global.AnalyticsService.trackEvent('تصدير CSV', filename, `${rows.length} سجل`);
    }
  }

  function exportBackupJSON() {
    const payload = {
      app: global.APP_CONFIG.name,
      hospital: global.APP_CONFIG.hospitalName,
      version: global.APP_CONFIG.version,
      exportedAt: new Date().toISOString(),
      data: {
        items: getAll('items'),
        inbound: getAll('inbound'),
        outbound: getAll('outbound'),
        reports: getAll('reports'),
        audits: getAll('audits'),
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aga-hospital-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function importBackupJSON(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const data = parsed.data || parsed;
          if (!Array.isArray(data.items)) {
            throw new Error('صيغة ملف النسخة الاحتياطية غير صحيحة');
          }
          ['items', 'inbound', 'outbound', 'reports', 'audits'].forEach((k) => {
            if (Array.isArray(data[k])) writeList(k, data[k]);
          });
          global.localStorage.setItem(getKeys().initialized, '1');
          if (global.FIREBASE_ADAPTER && typeof global.FIREBASE_ADAPTER.pushAllLocalToCloud === 'function') {
            global.FIREBASE_ADAPTER.pushAllLocalToCloud().catch(() => {});
          }
          resolve(true);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(new Error('تعذّر قراءة الملف'));
      reader.readAsText(file, 'utf-8');
    });
  }

  function getItemsByStoreDept(storeDept) {
    const all = getAll('items');
    if (!storeDept || storeDept === 'all') return all;
    return all.filter((item) => inferStoreDept(item) === storeDept);
  }

  function getNextPageNumber(storeDept) {
    const deptItems = getItemsByStoreDept(storeDept);
    const maxNo = deptItems.reduce((max, it) => {
      const n = parseInt(String(it.code || '').replace(/[^\d]/g, ''), 10);
      return Number.isFinite(n) && n > max ? n : max;
    }, 0);
    return String(maxNo + 1);
  }

  /**
   * تحليل ملف CSV يدعم UTF-8 (مع إزالة BOM)، علامات الاقتباس، وفواصل الأسطر المتعددة
   */
  function parseCSV(text) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') {
          cell += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cell += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(cell.trim());
          cell = '';
        } else if (ch === '\r' && next === '\n') {
          row.push(cell.trim());
          rows.push(row);
          row = [];
          cell = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          row.push(cell.trim());
          rows.push(row);
          row = [];
          cell = '';
        } else {
          cell += ch;
        }
      }
    }
    if (cell.length > 0 || row.length > 0) {
      row.push(cell.trim());
      rows.push(row);
    }
    return rows.filter((r) => r.some((c) => c !== ''));
  }

  /**
   * استيراد قائمة أصناف من نص CSV إلى دفتر محدد أو حسب عمود القسم داخل الملف
   * يعيد عدد الأصناف المضافة والمحدثة والمتجاهلة.
   */
  function importItemsFromCSV(csvText, targetStoreDept = 'المستلزمات') {
    const rows = parseCSV(csvText);
    if (rows.length < 2) {
      return { ok: false, error: 'ملف CSV فارغ أو لا يحتوي على صفوف بيانات بعد صف العناوين' };
    }

    const headerMap = {};
    rows[0].forEach((h, idx) => {
      headerMap[h.replace(/\s+/g, ' ').trim().toLowerCase()] = idx;
    });

    const pick = (r, aliases) => {
      for (const a of aliases) {
        const key = a.toLowerCase();
        if (headerMap[key] !== undefined) {
          return r[headerMap[key]] ?? '';
        }
      }
      return '';
    };

    const hasNameHeader = ['اسم الصنف', 'الصنف', 'name', 'item name', 'item'].some((a) => headerMap[a.toLowerCase()] !== undefined);
    if (!hasNameHeader) {
      return { ok: false, error: 'تعذّر العثور على عمود "اسم الصنف" في صف العناوين' };
    }

    const validDepts = new Set((global.APP_CONFIG.storeDepts || []).map((d) => d.id));
    const fallbackDept = validDepts.has(targetStoreDept) ? targetStoreDept : 'المستلزمات';
    const items = getAll('items');
    let added = 0;
    let updated = 0;
    let skipped = 0;

    const toNum = (val, def = 0) => {
      const cleaned = String(val ?? '').replace(/[^\d.-]/g, '');
      const n = Number(cleaned);
      return Number.isFinite(n) && n >= 0 ? n : def;
    };

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const name = String(pick(r, ['اسم الصنف', 'الصنف', 'name', 'item name', 'item'])).trim();
      if (!name) {
        skipped++;
        continue;
      }

      const rawDept = String(pick(r, ['القسم', 'الدفتر', 'نوع الدفتر', 'storeDept', 'store_dept', 'department', 'dept'])).trim();
      const storeDept = validDepts.has(rawDept) ? rawDept : fallbackDept;

      let code = String(pick(r, ['رقم الصفحة', 'الكود', 'كود الصنف', 'code', 'page', 'page_no'])).trim();
      const unit = String(pick(r, ['الوحدة', 'وحدة القياس', 'unit'])).trim() || (global.APP_CONFIG.units[0] || 'قطعة');
      const category = String(pick(r, ['التصنيف', 'category'])).trim() || storeDept;
      const openingRaw = pick(r, ['الرصيد الافتتاحي', 'الرصيد الافتتاخي', 'openingQty', 'opening_qty', 'opening']);
      const qtyRaw = pick(r, ['الرصيد الحالي', 'الكمية', 'الكمية الحالية', 'qty', 'quantity', 'balance']);
      const minQtyRaw = pick(r, ['الحد الأدنى', 'حد إعادة الطلب', 'minQty', 'min_qty']);
      const priceRaw = pick(r, ['سعر الوحدة', 'السعر', 'unitPrice', 'unit_price', 'price']);
      const expiryDate = String(pick(r, ['تاريخ الانتهاء', 'الصلاحية', 'expiryDate', 'expiry_date', 'expiry'])).trim();
      const location = String(pick(r, ['الموقع', 'location'])).trim();
      const supplier = String(pick(r, ['المورد', 'supplier'])).trim();
      const notes = String(pick(r, ['ملاحظات', 'notes'])).trim();

      const qty = qtyRaw !== '' ? toNum(qtyRaw, 0) : toNum(openingRaw, 0);
      const openingQty = openingRaw !== '' ? toNum(openingRaw, qty) : qty;
      const minQty = minQtyRaw !== '' ? toNum(minQtyRaw, Math.max(5, Math.round(qty * 0.2))) : Math.max(5, Math.round(qty * 0.2));
      const unitPrice = toNum(priceRaw, 0);

      if (!code) {
        const maxNo = items
          .filter((it) => inferStoreDept(it) === storeDept)
          .reduce((m, it) => {
            const n = parseInt(String(it.code || '').replace(/[^\d]/g, ''), 10);
            return Number.isFinite(n) && n > m ? n : m;
          }, 0);
        code = String(maxNo + 1);
      }

      const existingIdx = items.findIndex(
        (it) => inferStoreDept(it) === storeDept && String(it.code).trim() === code
      );

      if (existingIdx !== -1) {
        items[existingIdx] = {
          ...items[existingIdx],
          storeDept,
          code,
          name,
          unit,
          openingQty,
          qty,
          unitPrice,
          ...(minQtyRaw !== '' ? { minQty } : {}),
          ...(expiryDate ? { expiryDate } : {}),
          ...(location ? { location } : {}),
          ...(supplier ? { supplier } : {}),
          ...(notes ? { notes } : {}),
          updatedAt: new Date().toISOString(),
        };
        updated++;
      } else {
        items.unshift({
          id: generateId('ITM'),
          storeDept,
          code,
          name,
          category,
          unit,
          openingQty,
          qty,
          minQty,
          unitPrice,
          expiryDate,
          location,
          supplier,
          notes,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        added++;
      }
    }

    writeList('items', items);
    if (global.AnalyticsService) {
      global.AnalyticsService.trackEvent('استيراد CSV', fallbackDept, `إضافة: ${added}، تحديث: ${updated}`);
    }
    return { ok: true, added, updated, skipped };
  }

  /**
   * حذف قائمة كاملة (دفتر واحد أو جميع الدفاتر)
   */
  function removeItemsByStoreDept(storeDept) {
    const items = getAll('items');
    if (!storeDept || storeDept === 'all') {
      const count = items.length;
      writeList('items', []);
      if (global.AnalyticsService) {
        global.AnalyticsService.trackEvent('حذف قائمة', 'جميع الدفاتر', `تم حذف ${count} صنف`);
      }
      return count;
    }
    const kept = items.filter((item) => inferStoreDept(item) !== storeDept);
    const removedCount = items.length - kept.length;
    writeList('items', kept);
    if (global.AnalyticsService) {
      global.AnalyticsService.trackEvent('حذف قائمة', storeDept, `تم حذف ${removedCount} صنف`);
    }
    return removedCount;
  }

  function resetDemoData() {
    initSeed(true);
  }

  // تهيئة أولية فورية عند التحميل
  initSeed(false);

  global.StorageService = {
    initSeed,
    getAll,
    getById,
    add,
    update,
    remove,
    adjustItemStock,
    setItemStock,
    getItemsByStoreDept,
    getNextPageNumber,
    inferStoreDept,
    parseCSV,
    importItemsFromCSV,
    removeItemsByStoreDept,
    generateId,
    exportCSV,
    exportBackupJSON,
    importBackupJSON,
    resetDemoData,
  };
})(window);
