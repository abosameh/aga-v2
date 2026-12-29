/**
 * وحدة دليل الأصناف (page1.html)
 * مقسمة إلى 4 دفاتر / أقسام: المستلزمات | المعامل | المطبوعات | المنظفات
 * إدارة الجدول بالأعمدة الـ 11:
 * رقم الصفحة | اسم الصنف | الوحدة | الرصيد الافتتاحي | الوارد | المنصرف | الرصيد الحالي | سعر الوحدة | القيمة | حالة الصنف | إجراءات
 */
(function () {
  'use strict';

  const { icon } = window.UI_ICONS;
  const { escapeHtml, formatNumber, formatCurrency, toast, openModal, closeModal, confirmDialog, renderPrintHeader } = window.UIService;
  const { getItemStatus } = window.AnalyticsService;

  const state = {
    storeDept: 'المستلزمات', // 'all' | 'المستلزمات' | 'المعامل' | 'المطبوعات' | 'المنظفات'
    search: '',
    unit: '',
    status: '',
    sortBy: 'code',
    sortDir: 'asc',
    page: 1,
    perPage: 10,
  };

  function hydrateIcons() {
    document.querySelectorAll('[data-icon]').forEach((el) => {
      el.innerHTML = icon(el.dataset.icon);
    });
  }

  function populateSelects() {
    const cfg = window.APP_CONFIG;
    document.getElementById('itemStoreDeptField').innerHTML =
      cfg.storeDepts.map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.label)}</option>`).join('');

    document.getElementById('itemUnitFilter').innerHTML =
      '<option value="">كل الوحدات</option>' +
      cfg.units.map((u) => `<option value="${escapeHtml(u)}">${escapeHtml(u)}</option>`).join('');

    document.getElementById('itemCategoryField').innerHTML =
      cfg.categories.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');

    document.getElementById('itemUnitField').innerHTML =
      cfg.units.map((u) => `<option value="${escapeHtml(u)}">${escapeHtml(u)}</option>`).join('');

    document.getElementById('itemSupplierField').innerHTML =
      '<option value="">غير محدد</option>' +
      cfg.suppliers.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
  }

  function renderDeptTabs() {
    const container = document.getElementById('storeDeptTabs');
    if (!container) return;
    const allItems = window.StorageService.getAll('items');
    const depts = window.APP_CONFIG.storeDepts;

    const counts = { all: allItems.length };
    depts.forEach((d) => { counts[d.id] = 0; });
    allItems.forEach((item) => {
      const dept = window.StorageService.inferStoreDept(item);
      counts[dept] = (counts[dept] || 0) + 1;
    });

    const tabs = [
      ...depts.map((d) => ({ id: d.id, label: d.label, icon: d.icon, count: counts[d.id] || 0 })),
      { id: 'all', label: 'جميع الدفاتر', icon: 'home', count: counts.all },
    ];

    container.innerHTML = tabs.map((t) => `
      <button type="button" role="tab" aria-selected="${t.id === state.storeDept}" class="tab-btn ${t.id === state.storeDept ? 'active' : ''}" data-dept="${escapeHtml(t.id)}">
        ${icon(t.icon, 'icon-sm')}
        <span>${escapeHtml(t.label)}</span>
        <span class="badge badge-neutral" style="padding:1px 7px;font-size:0.72rem;">${formatNumber(t.count)}</span>
      </button>
    `).join('');
  }

  /**
   * تجميع إجمالي الوارد والمنصرف لكل صنف من حركات الدخول والخروج
   */
  function getMovementTotalsMap() {
    const inbound = window.StorageService.getAll('inbound');
    const outbound = window.StorageService.getAll('outbound');
    const inboundMap = {};
    const outboundMap = {};

    inbound.forEach((m) => {
      inboundMap[m.itemId] = (inboundMap[m.itemId] || 0) + Number(m.qty || 0);
    });
    outbound.forEach((m) => {
      outboundMap[m.itemId] = (outboundMap[m.itemId] || 0) + Number(m.qty || 0);
    });

    const toNum = (v) => Number(String(v ?? '')
      .replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c))
      .replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))
      .replace(/[^0-9.\-]/g, '')) || 0;
    const readLegacy = (key) => {
      try { return JSON.parse(window.localStorage.getItem(key) || '[]'); } catch (e) { return []; }
    };

    const inboundInvoiceIds = new Set(inbound.map((m) => m.invoiceId).filter(Boolean));
    readLegacy('med_inv_invoices').forEach((inv) => {
      if (!inv || inboundInvoiceIds.has(inv.id)) return;
      (inv.items || []).forEach((it) => {
        if (it.itemId) inboundMap[it.itemId] = (inboundMap[it.itemId] || 0) + toNum(it.quantity);
      });
    });

    const outboundRequisitionIds = new Set(outbound.map((m) => m.requisitionId).filter(Boolean));
    readLegacy('med_inv_requisitions').forEach((req) => {
      if (!req || outboundRequisitionIds.has(req.id)) return;
      (req.rows || []).forEach((row) => {
        if (row.itemId) outboundMap[row.itemId] = (outboundMap[row.itemId] || 0) + toNum(row.dispensed);
      });
    });

    return { inboundMap, outboundMap };
  }

  function enrichItems(items) {
    const { inboundMap, outboundMap } = getMovementTotalsMap();
    return items.map((item) => {
      const inboundQty = inboundMap[item.id] || 0;
      const outboundQty = outboundMap[item.id] || 0;
      const currentQty = Number(item.qty || 0);
      const openingQty = item.openingQty !== undefined && item.openingQty !== null && item.openingQty !== ''
        ? Number(item.openingQty)
        : currentQty - inboundQty + outboundQty;
      const unitPrice = Number(item.unitPrice || 0);
      const value = currentQty * unitPrice;

      return {
        ...item,
        storeDept: window.StorageService.inferStoreDept(item),
        openingQty,
        inboundQty,
        outboundQty,
        qty: currentQty,
        unitPrice,
        value,
      };
    });
  }

  function getDeptItems() {
    return enrichItems(window.StorageService.getItemsByStoreDept(state.storeDept));
  }

  function getFilteredItems() {
    const deptItems = getDeptItems();
    const q = state.search.trim().toLowerCase();

    const filtered = deptItems.filter((item) => {
      const st = getItemStatus(item);
      if (state.unit && item.unit !== state.unit) return false;
      if (state.status && st.code !== state.status) return false;
      if (q) {
        const hay = `${item.code} ${item.name} ${item.unit} ${item.storeDept} ${item.category || ''} ${item.location || ''} ${item.supplier || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const numericKeys = new Set(['code', 'openingQty', 'inboundQty', 'outboundQty', 'qty', 'unitPrice', 'value']);
    filtered.sort((a, b) => {
      // في تبويب "الكل"، نُبقي الترتيب مجمّعاً حسب القسم ثم رقم الصفحة
      if (state.storeDept === 'all' && state.sortBy === 'code') {
        const dCmp = a.storeDept.localeCompare(b.storeDept, 'ar');
        if (dCmp !== 0) return state.sortDir === 'asc' ? dCmp : -dCmp;
      }
      if (numericKeys.has(state.sortBy)) {
        const va = Number(String(a[state.sortBy] ?? '').replace(/[^\d.-]/g, ''));
        const vb = Number(String(b[state.sortBy] ?? '').replace(/[^\d.-]/g, ''));
        if (!Number.isNaN(va) && !Number.isNaN(vb) && (a[state.sortBy] !== '' && b[state.sortBy] !== '')) {
          return state.sortDir === 'asc' ? va - vb : vb - va;
        }
      }
      const va = String(a[state.sortBy] ?? '');
      const vb = String(b[state.sortBy] ?? '');
      return state.sortDir === 'asc'
        ? va.localeCompare(vb, 'ar', { numeric: true })
        : vb.localeCompare(va, 'ar', { numeric: true });
    });

    return filtered;
  }

  function renderKpis(items) {
    const totalUnits = items.reduce((s, i) => s + Number(i.qty || 0), 0);
    const totalValue = items.reduce((s, i) => s + Number(i.qty || 0) * Number(i.unitPrice || 0), 0);
    const alertCount = items.filter((i) => getItemStatus(i).code !== 'ok').length;

    document.getElementById('kpiTotalItems').textContent = formatNumber(items.length);
    document.getElementById('kpiTotalUnits').textContent = formatNumber(totalUnits);
    document.getElementById('kpiTotalValue').textContent = formatCurrency(totalValue);
    document.getElementById('kpiAlertItems').textContent = formatNumber(alertCount);
  }

  function updatePrintTitle() {
    const deptLabel = state.storeDept === 'all' ? 'جميع الدفاتر' : `دفتر ${state.storeDept}`;
    document.getElementById('printHeaderMount').innerHTML = renderPrintHeader(`دليل الأصناف — ${deptLabel}`);
  }

  function render() {
    renderDeptTabs();
    updatePrintTitle();

    const deptItems = getDeptItems();
    renderKpis(deptItems);

    const deleteListBtn = document.getElementById('deleteListBtn');
    if (deleteListBtn) {
      deleteListBtn.disabled = deptItems.length === 0;
      const listName = state.storeDept === 'all' ? 'جميع الدفاتر' : `دفتر ${state.storeDept}`;
      deleteListBtn.title = deptItems.length
        ? `حذف جميع الأصناف (${deptItems.length}) داخل ${listName}`
        : `${listName} فارغ حالياً`;
    }

    const filtered = getFilteredItems();
    const totalPages = Math.max(1, Math.ceil(filtered.length / state.perPage));
    if (state.page > totalPages) state.page = totalPages;

    const start = (state.page - 1) * state.perPage;
    const pageRows = filtered.slice(start, start + state.perPage);

    const scopeLabel = state.storeDept === 'all' ? 'جميع الدفاتر' : state.storeDept;
    document.getElementById('itemsResultCount').textContent = `${formatNumber(filtered.length)} صنف • ${scopeLabel}`;

    const tbody = document.getElementById('itemsTableBody');
    if (!pageRows.length) {
      tbody.innerHTML = `<tr><td colspan="11"><div class="empty-state">${icon('box', 'icon-lg')}<div class="mt-4 fw-bold">لا توجد أصناف مطابقة داخل "${escapeHtml(scopeLabel)}"</div></div></td></tr>`;
    } else {
      tbody.innerHTML = pageRows.map((item) => {
        const st = getItemStatus(item);
        const subMeta = state.storeDept === 'all'
          ? `${item.storeDept}${item.location ? ' • ' + item.location : ''}`
          : (item.location || item.storeDept);
        return `
          <tr>
            <td class="mono fw-bold">${escapeHtml(item.code)}</td>
            <td>
              <div class="fw-bold">${escapeHtml(item.name)}</div>
              <div class="text-muted" style="font-size:0.75rem;">${escapeHtml(subMeta)}</div>
            </td>
            <td>${escapeHtml(item.unit)}</td>
            <td>${formatNumber(item.openingQty)}</td>
            <td><span class="text-success fw-bold">${item.inboundQty > 0 ? `+${formatNumber(item.inboundQty)}` : formatNumber(0)}</span></td>
            <td><span class="text-danger fw-bold">${item.outboundQty > 0 ? `-${formatNumber(item.outboundQty)}` : formatNumber(0)}</span></td>
            <td class="fw-extrabold">${formatNumber(item.qty)}</td>
            <td>${formatCurrency(item.unitPrice)}</td>
            <td class="fw-bold">${formatCurrency(item.value)}</td>
            <td><span class="badge ${st.badge}"><span class="badge-dot"></span>${escapeHtml(st.label)}</span></td>
            <td class="no-print">
              <div class="row-actions">
                <button type="button" class="btn btn-secondary btn-icon btn-sm" data-action="edit" data-id="${escapeHtml(item.id)}" title="تعديل">${icon('edit', 'icon-sm')}</button>
                <button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-action="delete" data-id="${escapeHtml(item.id)}" title="حذف">${icon('trash', 'icon-sm')}</button>
                <button type="button" class="btn btn-link btn-icon btn-sm" data-action="details" data-id="${escapeHtml(item.id)}" title="عرض التفاصيل">${icon('eye', 'icon-sm')}</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }

    // Pagination
    const infoEl = document.getElementById('itemsPaginationInfo');
    infoEl.textContent = filtered.length
      ? `عرض ${formatNumber(start + 1)}–${formatNumber(Math.min(start + state.perPage, filtered.length))} من أصل ${formatNumber(filtered.length)} صنف`
      : 'لا توجد نتائج';

    const pagEl = document.getElementById('itemsPagination');
    pagEl.innerHTML = '';
    if (totalPages > 1) {
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'page-btn';
      prevBtn.textContent = 'السابق';
      prevBtn.disabled = state.page <= 1;
      prevBtn.onclick = () => { state.page--; render(); };
      pagEl.appendChild(prevBtn);

      for (let i = 1; i <= totalPages; i++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `page-btn ${i === state.page ? 'active' : ''}`;
        btn.textContent = formatNumber(i);
        btn.onclick = () => { state.page = i; render(); };
        pagEl.appendChild(btn);
      }

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'page-btn';
      nextBtn.textContent = 'التالي';
      nextBtn.disabled = state.page >= totalPages;
      nextBtn.onclick = () => { state.page++; render(); };
      pagEl.appendChild(nextBtn);
    }
  }

  let modalMovements = { inQty: 0, outQty: 0 };

  function updateModalHint() {
    const hint = document.getElementById('itemMovementHint');
    if (!hint) return;
    hint.textContent = `الوارد: +${formatNumber(modalMovements.inQty)} • المنصرف: -${formatNumber(modalMovements.outQty)}`;
  }

  function openAddModal() {
    if (!window.AuthService.hasPermission('canEdit')) {
      toast('صلاحية حسابك الحالية للعرض فقط — لا يمكنك الإضافة', 'warning');
      return;
    }
    const defaultDept = state.storeDept === 'all' ? 'المستلزمات' : state.storeDept;
    document.getElementById('itemForm').reset();
    document.getElementById('itemIdField').value = '';
    document.getElementById('itemStoreDeptField').value = defaultDept;
    document.getElementById('itemCodeField').value = window.StorageService.getNextPageNumber(defaultDept);
    document.getElementById('itemOpeningQtyField').value = 0;
    document.getElementById('itemQtyField').value = 0;
    modalMovements = { inQty: 0, outQty: 0 };
    updateModalHint();
    document.getElementById('itemModalTitle').innerHTML = `${icon('plus')} إضافة صنف جديد — دفتر ${escapeHtml(defaultDept)}`;
    openModal('itemModal');
  }

  function openEditModal(id) {
    if (!window.AuthService.hasPermission('canEdit')) {
      toast('صلاحية حسابك الحالية للعرض فقط — لا يمكنك التعديل', 'warning');
      return;
    }
    const raw = window.StorageService.getById('items', id);
    if (!raw) return;
    const item = enrichItems([raw])[0];

    document.getElementById('itemIdField').value = item.id;
    document.getElementById('itemStoreDeptField').value = item.storeDept;
    document.getElementById('itemCodeField').value = item.code || '';
    document.getElementById('itemNameField').value = item.name || '';
    document.getElementById('itemCategoryField').value = item.category || window.APP_CONFIG.categories[0];
    document.getElementById('itemUnitField').value = item.unit || window.APP_CONFIG.units[0];
    document.getElementById('itemOpeningQtyField').value = item.openingQty ?? 0;
    document.getElementById('itemQtyField').value = item.qty ?? 0;
    document.getElementById('itemMinQtyField').value = item.minQty ?? 0;
    document.getElementById('itemPriceField').value = item.unitPrice ?? 0;
    document.getElementById('itemExpiryField').value = item.expiryDate || '';
    document.getElementById('itemLocationField').value = item.location || '';
    document.getElementById('itemSupplierField').value = item.supplier || '';
    document.getElementById('itemNotesField').value = item.notes || '';
    modalMovements = { inQty: item.inboundQty, outQty: item.outboundQty };
    updateModalHint();
    document.getElementById('itemModalTitle').innerHTML = `${icon('edit')} تعديل بيانات الصنف — دفتر ${escapeHtml(item.storeDept)}`;
    openModal('itemModal');
  }

  function handleSave(e) {
    e.preventDefault();
    const id = document.getElementById('itemIdField').value.trim();
    const storeDept = document.getElementById('itemStoreDeptField').value;
    const code = document.getElementById('itemCodeField').value.trim();
    const name = document.getElementById('itemNameField').value.trim();
    const category = document.getElementById('itemCategoryField').value;
    const unit = document.getElementById('itemUnitField').value;
    const openingQty = Number(document.getElementById('itemOpeningQtyField').value);
    const qty = Number(document.getElementById('itemQtyField').value);
    const minQty = Number(document.getElementById('itemMinQtyField').value);
    const unitPrice = Number(document.getElementById('itemPriceField').value);
    const expiryDate = document.getElementById('itemExpiryField').value;
    const location = document.getElementById('itemLocationField').value.trim();
    const supplier = document.getElementById('itemSupplierField').value;
    const notes = document.getElementById('itemNotesField').value.trim();

    if (!storeDept || !code || name.length < 2) {
      toast('يرجى تحديد القسم وإدخال رقم الصفحة واسم الصنف بشكل صحيح', 'warning');
      return;
    }
    if (
      qty < 0 || openingQty < 0 || minQty < 0 || unitPrice < 0 ||
      Number.isNaN(qty) || Number.isNaN(openingQty) || Number.isNaN(minQty) || Number.isNaN(unitPrice)
    ) {
      toast('الأرصدة والأسعار يجب أن تكون أرقاماً غير سالبة', 'warning');
      return;
    }

    const payload = { storeDept, code, name, category, unit, openingQty, qty, minQty, unitPrice, expiryDate, location, supplier, notes };
    if (id) {
      window.StorageService.update('items', id, payload);
      toast(`تم حفظ تعديلات الصنف في دفتر ${storeDept}`, 'success');
    } else {
      window.StorageService.add('items', payload, 'ITM');
      toast(`تمت إضافة الصنف إلى دفتر ${storeDept} (صفحة ${code})`, 'success');
    }
    closeModal('itemModal');
    render();
  }

  async function handleDelete(id) {
    if (!window.AuthService.hasPermission('canDelete')) {
      toast('عملية الحذف متاحة لمدير المخزن فقط', 'warning');
      return;
    }
    const item = window.StorageService.getById('items', id);
    if (!item) return;
    const ok = await confirmDialog({
      title: 'حذف صنف من الدليل',
      message: `هل أنت متأكد من حذف "${item.name}" (صفحة ${item.code} — ${window.StorageService.inferStoreDept(item)}) نهائياً؟`,
      confirmText: 'حذف نهائي',
      danger: true,
    });
    if (!ok) return;
    window.StorageService.remove('items', id);
    toast('تم حذف الصنف بنجاح', 'info');
    render();
  }

  function exportCsv() {
    const rows = getFilteredItems();
    const suffix = state.storeDept === 'all' ? 'all' : state.storeDept;
    window.StorageService.exportCSV(
      `aga-hospital-items-${suffix}-${new Date().toISOString().slice(0, 10)}.csv`,
      ['رقم الصفحة', 'اسم الصنف', 'الوحدة', 'الرصيد الافتتاحي', 'الوارد', 'المنصرف', 'الرصيد الحالي', 'سعر الوحدة', 'القيمة', 'حالة الصنف', 'القسم'],
      rows.map((i) => [
        i.code,
        i.name,
        i.unit,
        i.openingQty,
        i.inboundQty,
        i.outboundQty,
        i.qty,
        i.unitPrice,
        i.value,
        getItemStatus(i).label,
        i.storeDept,
      ])
    );
    toast('تم تصدير ملف CSV بنجاح (متوافق مع Excel العربي)', 'success');
  }

  function handleImportCsv(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const targetDept = state.storeDept === 'all' ? 'المستلزمات' : state.storeDept;
      const result = window.StorageService.importItemsFromCSV(String(reader.result || ''), targetDept);
      if (!result.ok) {
        toast(result.error || 'تعذّر استيراد ملف CSV', 'error');
      } else {
        const msg = `تم الاستيراد بنجاح — تمت إضافة ${formatNumber(result.added)} وتحديث ${formatNumber(result.updated)} صنف` +
          (result.skipped ? ` (تجاهل ${formatNumber(result.skipped)} صف فارغ)` : '');
        toast(msg, 'success', 4500);
        state.page = 1;
        render();
      }
      e.target.value = '';
    };
    reader.onerror = () => {
      toast('حدث خطأ أثناء قراءة ملف CSV', 'error');
      e.target.value = '';
    };
    reader.readAsText(file, 'utf-8');
  }

  async function handleDeleteList() {
    if (!window.AuthService.hasPermission('canDelete')) {
      toast('حذف القائمة متاح لمدير المخزن فقط', 'warning');
      return;
    }
    const deptItems = getDeptItems();
    if (!deptItems.length) {
      toast('القائمة الحالية فارغة بالفعل', 'info');
      return;
    }
    const listLabel = state.storeDept === 'all' ? 'جميع الدفاتر الأربعة' : `دفتر "${state.storeDept}"`;
    const ok = await confirmDialog({
      title: `حذف ${listLabel}`,
      message: `سيتم حذف جميع الأصناف (${formatNumber(deptItems.length)} صنف) الموجودة داخل ${listLabel} نهائياً. يمكنك استيرادها أو تصدير نسخة احتياطية CSV أولاً. هل تريد المتابعة؟`,
      confirmText: 'حذف القائمة بالكامل',
      danger: true,
    });
    if (!ok) return;
    const removed = window.StorageService.removeItemsByStoreDept(state.storeDept);
    state.page = 1;
    render();
    toast(`تم حذف ${formatNumber(removed)} صنف من ${listLabel}`, 'info');
  }

  document.addEventListener('DOMContentLoaded', () => {
    hydrateIcons();
    populateSelects();

    // التنقل بين الدفاتر الأربعة (المستلزمات / المعامل / المطبوعات / المنظفات / الكل)
    document.getElementById('storeDeptTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-dept]');
      if (!btn) return;
      state.storeDept = btn.dataset.dept;
      state.page = 1;
      render();
    });

    // عند تغيير القسم أثناء إضافة صنف جديد يتم تحديث رقم الصفحة التلقائي لذاك القسم
    document.getElementById('itemStoreDeptField').addEventListener('change', (e) => {
      if (!document.getElementById('itemIdField').value) {
        document.getElementById('itemCodeField').value = window.StorageService.getNextPageNumber(e.target.value);
        document.getElementById('itemModalTitle').innerHTML = `${icon('plus')} إضافة صنف جديد — دفتر ${escapeHtml(e.target.value)}`;
      }
    });

    document.getElementById('addItemBtn').addEventListener('click', openAddModal);
    document.getElementById('itemForm').addEventListener('submit', handleSave);
    document.getElementById('exportItemsCsvBtn').addEventListener('click', exportCsv);
    document.getElementById('importItemsCsvBtn').addEventListener('click', () => {
      if (!window.AuthService.hasPermission('canEdit')) {
        toast('صلاحية حسابك الحالية للعرض فقط — لا يمكنك الاستيراد', 'warning');
        return;
      }
      document.getElementById('importItemsCsvInput').click();
    });
    document.getElementById('importItemsCsvInput').addEventListener('change', handleImportCsv);
    document.getElementById('deleteListBtn').addEventListener('click', handleDeleteList);

    // مزامنة تلقائية بين الرصيد الافتتاحي والرصيد الحالي داخل نموذج الإضافة/التعديل
    document.getElementById('itemOpeningQtyField').addEventListener('input', (e) => {
      const opening = Number(e.target.value || 0);
      if (!Number.isNaN(opening) && opening >= 0) {
        document.getElementById('itemQtyField').value = Math.max(0, opening + modalMovements.inQty - modalMovements.outQty);
      }
    });
    document.getElementById('itemQtyField').addEventListener('input', (e) => {
      const current = Number(e.target.value || 0);
      if (!Number.isNaN(current) && current >= 0) {
        document.getElementById('itemOpeningQtyField').value = Math.max(0, current - modalMovements.inQty + modalMovements.outQty);
      }
    });

    document.getElementById('itemSearchInput').addEventListener('input', (e) => {
      state.search = e.target.value;
      state.page = 1;
      render();
    });
    document.getElementById('itemUnitFilter').addEventListener('change', (e) => {
      state.unit = e.target.value;
      state.page = 1;
      render();
    });
    document.getElementById('itemStatusFilter').addEventListener('change', (e) => {
      state.status = e.target.value;
      state.page = 1;
      render();
    });

    document.querySelectorAll('#itemsTable th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (state.sortBy === key) {
          state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          state.sortBy = key;
          state.sortDir = 'asc';
        }
        render();
      });
    });

    document.getElementById('itemsTableBody').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'edit') openEditModal(btn.dataset.id);
      if (btn.dataset.action === 'delete') handleDelete(btn.dataset.id);
      if (btn.dataset.action === 'details') openItemDetails(btn.dataset.id);
    });

    document.getElementById('itemModal').addEventListener('click', (e) => {
      if (e.target.id === 'itemModal') closeModal('itemModal');
    });

    function openItemDetails(id) {
      const item = window.StorageService.getById('items', id);
      if (!item) return;
      const enriched = enrichItems([item])[0];
      const params = new URLSearchParams();
      params.set('id', enriched.id);
      params.set('name', enriched.name || '');
      params.set('code', enriched.code || '');
      params.set('dept', enriched.storeDept || '');
      params.set('unit', enriched.unit || '');
      params.set('opening', enriched.openingQty !== undefined ? String(enriched.openingQty) : '0');
      params.set('qty', enriched.qty !== undefined ? String(enriched.qty) : '0');
      params.set('price', enriched.unitPrice !== undefined ? String(enriched.unitPrice) : '0');
      window.location.href = 'item-details.html?' + params.toString();
    }

    render();
  });
})();
