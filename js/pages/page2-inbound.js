/**
 * وحدة حركات الدخول (page2.html) — أذون الإضافة والتوريد مع تحديث تلقائي لأرصدة الأصناف
 */
(function () {
  'use strict';

  const { icon } = window.UI_ICONS;
  const { escapeHtml, formatNumber, formatCurrency, formatDate, toast, openModal, closeModal, confirmDialog, renderPrintHeader } = window.UIService;

  const state = { storeDept: 'all', search: '', supplier: '' };

  function hydrateIcons() {
    document.querySelectorAll('[data-icon]').forEach((el) => {
      el.innerHTML = icon(el.dataset.icon);
    });
  }

  function getInboundDept(rec, itemsMap) {
    const item = itemsMap.get(rec.itemId);
    if (item) return window.StorageService.inferStoreDept(item);
    return window.StorageService.inferStoreDept({ name: rec.itemName, storeDept: rec.storeDept });
  }

  function renderDeptTabs(allInbound, itemsMap) {
    const container = document.getElementById('inboundDeptTabs');
    if (!container) return;
    const depts = window.APP_CONFIG.storeDepts || [];
    const counts = { all: allInbound.length };
    depts.forEach((d) => { counts[d.id] = 0; });
    allInbound.forEach((m) => {
      const dept = getInboundDept(m, itemsMap);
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

  function populateSelects() {
    const items = window.StorageService.getAll('items');
    document.getElementById('inItemField').innerHTML =
      items.map((i) => `<option value="${escapeHtml(i.id)}">[${escapeHtml(window.StorageService.inferStoreDept(i))}] صفحة ${escapeHtml(i.code)} — ${escapeHtml(i.name)} (رصيد: ${i.qty})</option>`).join('');

    const suppliers = window.APP_CONFIG.suppliers;
    document.getElementById('inSupplierField').innerHTML =
      suppliers.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');

    document.getElementById('inboundSupplierFilter').innerHTML =
      '<option value="">كل الموردين</option>' +
      suppliers.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
  }

  function getFiltered() {
    const list = window.StorageService.getAll('inbound');
    const itemsMap = new Map(window.StorageService.getAll('items').map((it) => [it.id, it]));
    const q = state.search.trim().toLowerCase();
    return list.filter((m) => {
      if (state.storeDept !== 'all' && getInboundDept(m, itemsMap) !== state.storeDept) return false;
      if (state.supplier && m.supplier !== state.supplier) return false;
      if (q) {
        const hay = `${m.voucherNo} ${m.itemName} ${m.supplier} ${m.batchNo || ''} ${m.receiver || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function render() {
    const all = window.StorageService.getAll('inbound');
    const itemsMap = new Map(window.StorageService.getAll('items').map((it) => [it.id, it]));
    renderDeptTabs(all, itemsMap);

    const deptList = state.storeDept === 'all'
      ? all
      : all.filter((m) => getInboundDept(m, itemsMap) === state.storeDept);

    const totalUnits = deptList.reduce((s, m) => s + Number(m.qty || 0), 0);
    const totalVal = deptList.reduce((s, m) => s + Number(m.qty || 0) * Number(m.unitPrice || 0), 0);
    const uniqueSuppliers = new Set(deptList.map((m) => m.supplier)).size;

    document.getElementById('kpiInCount').textContent = formatNumber(deptList.length);
    document.getElementById('kpiInUnits').textContent = formatNumber(totalUnits);
    document.getElementById('kpiInValue').textContent = formatCurrency(totalVal);
    document.getElementById('kpiInSuppliers').textContent = formatNumber(uniqueSuppliers);

    const rows = getFiltered();
    const scopeLabel = state.storeDept === 'all' ? 'جميع الدفاتر' : state.storeDept;
    document.getElementById('inboundResultCount').textContent = `${formatNumber(rows.length)} حركة • ${scopeLabel}`;

    const tbody = document.getElementById('inboundTableBody');
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="10"><div class="empty-state">${icon('arrowDown', 'icon-lg')}<div class="mt-4 fw-bold">لا توجد أذون إضافة مطابقة</div></div></td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map((m) => {
      const total = Number(m.qty || 0) * Number(m.unitPrice || 0);
      const linkedItem = itemsMap.get(m.itemId);
      const dept = getInboundDept(m, itemsMap);
      const pageCode = linkedItem && linkedItem.code ? linkedItem.code : '—';
      return `
        <tr>
          <td class="mono fw-bold text-success">${escapeHtml(m.voucherNo)}</td>
          <td>${formatDate(m.date)}</td>
          <td>
            <div class="fw-bold">${escapeHtml(m.itemName)}</div>
            <div class="text-muted" style="font-size:0.74rem;">${escapeHtml(dept)} • صفحة ${escapeHtml(pageCode)}</div>
          </td>
          <td><span class="badge badge-success">+${formatNumber(m.qty)}</span></td>
          <td>${formatCurrency(m.unitPrice)}</td>
          <td class="fw-bold">${formatCurrency(total)}</td>
          <td>${escapeHtml(m.supplier)}</td>
          <td>
            <div class="mono" style="font-size:0.76rem;">${escapeHtml(m.batchNo || '—')}</div>
            <div class="text-muted" style="font-size:0.74rem;">${formatDate(m.expiryDate)}</div>
          </td>
          <td>${escapeHtml(m.receiver)}</td>
          <td class="no-print">
            <div class="row-actions">
              <button type="button" class="btn btn-secondary btn-icon btn-sm" data-action="preview" data-id="${escapeHtml(m.id)}" title="معاينة إذن الإضافة">${icon('eye', 'icon-sm')}</button>
              <button type="button" class="btn btn-secondary btn-icon btn-sm" data-action="edit" data-id="${escapeHtml(m.id)}" title="تعديل">${icon('edit', 'icon-sm')}</button>
              <button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-action="delete" data-id="${escapeHtml(m.id)}" title="حذف">${icon('trash', 'icon-sm')}</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function openAddModal() {
    if (!window.AuthService.hasPermission('canEdit')) {
      toast('صلاحية حسابك الحالية للعرض فقط', 'warning');
      return;
    }
    if (window.InboundVoucher && typeof window.InboundVoucher.openNew === 'function') {
      window.InboundVoucher.openNew(state.storeDept === 'all' ? 'المستلزمات' : state.storeDept);
      return;
    }
    populateSelects();
    const list = window.StorageService.getAll('inbound');
    const user = window.AuthService.getCurrentUser();
    document.getElementById('inboundForm').reset();
    document.getElementById('inIdField').value = '';
    document.getElementById('inVoucherField').value = `IN-${new Date().getFullYear()}-${String(list.length + 1).padStart(3, '0')}`;
    document.getElementById('inDateField').value = new Date().toISOString().slice(0, 10);
    document.getElementById('inReceiverField').value = user ? user.name : '';
    const firstItem = window.StorageService.getAll('items')[0];
    if (firstItem) document.getElementById('inPriceField').value = firstItem.unitPrice || 0;
    document.getElementById('inboundModalTitle').innerHTML = `${icon('arrowDown')} تسجيل إذن إضافة جديد`;
    openModal('inboundModal');
  }

  function openEditModal(id) {
    if (!window.AuthService.hasPermission('canEdit')) {
      toast('صلاحية حسابك الحالية للعرض فقط', 'warning');
      return;
    }
    const rec = window.StorageService.getById('inbound', id);
    if (!rec) return;
    populateSelects();
    document.getElementById('inIdField').value = rec.id;
    document.getElementById('inVoucherField').value = rec.voucherNo;
    document.getElementById('inDateField').value = rec.date;
    document.getElementById('inItemField').value = rec.itemId;
    document.getElementById('inQtyField').value = rec.qty;
    document.getElementById('inPriceField').value = rec.unitPrice;
    document.getElementById('inSupplierField').value = rec.supplier;
    document.getElementById('inReceiverField').value = rec.receiver;
    document.getElementById('inBatchField').value = rec.batchNo || '';
    document.getElementById('inExpiryField').value = rec.expiryDate || '';
    document.getElementById('inNotesField').value = rec.notes || '';
    document.getElementById('inboundModalTitle').innerHTML = `${icon('edit')} تعديل إذن الإضافة`;
    openModal('inboundModal');
  }

  function previewVoucher(id) {
    const m = window.StorageService.getById('inbound', id);
    if (!m) return;
    const total = Number(m.qty || 0) * Number(m.unitPrice || 0);
    document.getElementById('voucherPreviewBody').innerHTML = `
      <div style="border:2px solid var(--color-primary);border-radius:var(--radius-md);padding:20px;">
        <div class="flex justify-between items-center mb-4" style="border-bottom:1px solid var(--color-border);padding-bottom:12px;">
          <div>
            <div class="fw-extrabold" style="color:var(--color-primary);font-size:1.1rem;">إذن إضافة مخزنية (وارد)</div>
            <div class="text-muted" style="font-size:0.8rem;">${escapeHtml(window.APP_CONFIG.hospitalName)} — ${escapeHtml(window.APP_CONFIG.ministryName)}</div>
          </div>
          <div style="text-align:left;">
            <div class="mono fw-bold">${escapeHtml(m.voucherNo)}</div>
            <div class="text-muted" style="font-size:0.8rem;">${formatDate(m.date)}</div>
          </div>
        </div>
        <div class="form-grid" style="font-size:0.9rem;">
          <div><strong>الصنف:</strong> ${escapeHtml(m.itemName)}</div>
          <div><strong>الكمية الواردة:</strong> ${formatNumber(m.qty)} وحدة</div>
          <div><strong>سعر الوحدة:</strong> ${formatCurrency(m.unitPrice)}</div>
          <div><strong>الإجمالي:</strong> ${formatCurrency(total)}</div>
          <div><strong>المورد:</strong> ${escapeHtml(m.supplier)}</div>
          <div><strong>المستلم:</strong> ${escapeHtml(m.receiver)}</div>
          <div><strong>رقم التشغيلة:</strong> <span class="mono">${escapeHtml(m.batchNo || '—')}</span></div>
          <div><strong>تاريخ الصلاحية:</strong> ${formatDate(m.expiryDate)}</div>
        </div>
        <div class="mt-4" style="font-size:0.86rem;"><strong>ملاحظات:</strong> ${escapeHtml(m.notes || 'لا توجد ملاحظات')}</div>
      </div>
    `;
    openModal('voucherPreviewModal');
  }

  function handleSave(e) {
    e.preventDefault();
    const id = document.getElementById('inIdField').value.trim();
    const voucherNo = document.getElementById('inVoucherField').value.trim();
    const date = document.getElementById('inDateField').value;
    const itemId = document.getElementById('inItemField').value;
    const item = window.StorageService.getById('items', itemId);
    const qty = Number(document.getElementById('inQtyField').value);
    const unitPrice = Number(document.getElementById('inPriceField').value);
    const supplier = document.getElementById('inSupplierField').value;
    const receiver = document.getElementById('inReceiverField').value.trim();
    const batchNo = document.getElementById('inBatchField').value.trim();
    const expiryDate = document.getElementById('inExpiryField').value;
    const notes = document.getElementById('inNotesField').value.trim();

    if (!voucherNo || !item || qty <= 0 || !receiver) {
      toast('يرجى استكمال الحقول المطلوبة وإدخال كمية أكبر من صفر', 'warning');
      return;
    }

    const payload = { voucherNo, date, itemId, itemName: item.name, qty, unitPrice, supplier, receiver, batchNo, expiryDate, notes };

    if (id) {
      const old = window.StorageService.getById('inbound', id);
      // عكس أثر الحركة القديمة ثم تطبيق الجديدة
      if (old) {
        if (old.itemId === itemId) {
          const delta = qty - Number(old.qty || 0);
          const adj = window.StorageService.adjustItemStock(itemId, delta, expiryDate ? { expiryDate, unitPrice } : { unitPrice });
          if (!adj.ok) { toast(adj.error, 'error'); return; }
        } else {
          const revert = window.StorageService.adjustItemStock(old.itemId, -Number(old.qty || 0));
          if (!revert.ok) { toast(revert.error, 'error'); return; }
          window.StorageService.adjustItemStock(itemId, qty, expiryDate ? { expiryDate, unitPrice } : { unitPrice });
        }
      }
      window.StorageService.update('inbound', id, payload);
      toast('تم تعديل إذن الإضافة وتحديث رصيد الصنف', 'success');
    } else {
      window.StorageService.adjustItemStock(itemId, qty, expiryDate ? { expiryDate, unitPrice } : { unitPrice });
      window.StorageService.add('inbound', { id: voucherNo, ...payload }, 'IN');
      toast(`تم حفظ إذن الإضافة وزيادة الرصيد بمقدار ${formatNumber(qty)} وحدة`, 'success');
    }

    closeModal('inboundModal');
    render();
  }

  async function handleDelete(id) {
    if (!window.AuthService.hasPermission('canDelete')) {
      toast('عملية الحذف متاحة لمدير المخزن فقط', 'warning');
      return;
    }
    const rec = window.StorageService.getById('inbound', id);
    if (!rec) return;
    const ok = await confirmDialog({
      title: 'حذف إذن إضافة',
      message: `سيتم حذف الإذن (${rec.voucherNo}) وخصم ${formatNumber(rec.qty)} وحدة من رصيد "${rec.itemName}". هل تريد المتابعة؟`,
      confirmText: 'حذف وعكس الرصيد',
      danger: true,
    });
    if (!ok) return;
    const adj = window.StorageService.adjustItemStock(rec.itemId, -Number(rec.qty || 0));
    if (!adj.ok) {
      toast('تعذّر حذف الإذن لأن الرصيد الحالي أقل من كميته (تم صرف جزء منه)', 'error');
      return;
    }
    window.StorageService.remove('inbound', id);
    toast('تم حذف إذن الإضافة وعكس أثره على الرصيد', 'info');
    render();
  }

  function exportCsv() {
    const rows = getFiltered();
    window.StorageService.exportCSV(
      `aga-hospital-inbound-${new Date().toISOString().slice(0, 10)}.csv`,
      ['رقم الإذن', 'التاريخ', 'الصنف', 'الكمية', 'سعر الوحدة', 'الإجمالي', 'المورد', 'التشغيلة', 'الصلاحية', 'المستلم'],
      rows.map((m) => [m.voucherNo, m.date, m.itemName, m.qty, m.unitPrice, Number(m.qty) * Number(m.unitPrice), m.supplier, m.batchNo || '', m.expiryDate || '', m.receiver])
    );
    toast('تم تصدير حركات الدخول بنجاح', 'success');
  }

  document.addEventListener('DOMContentLoaded', () => {
    hydrateIcons();
    document.getElementById('printHeaderMount').innerHTML = renderPrintHeader('سجل حركات الدخول (أذون الإضافة)');
    populateSelects();

    document.getElementById('inboundDeptTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-dept]');
      if (!btn) return;
      state.storeDept = btn.dataset.dept;
      render();
    });

    document.getElementById('addInboundBtn').addEventListener('click', openAddModal);
    document.getElementById('inboundForm').addEventListener('submit', handleSave);
    document.getElementById('exportInboundCsvBtn').addEventListener('click', exportCsv);

    document.getElementById('inItemField').addEventListener('change', (e) => {
      const it = window.StorageService.getById('items', e.target.value);
      if (it) document.getElementById('inPriceField').value = it.unitPrice || 0;
    });

    document.getElementById('inboundSearchInput').addEventListener('input', (e) => { state.search = e.target.value; render(); });
    document.getElementById('inboundSupplierFilter').addEventListener('change', (e) => { state.supplier = e.target.value; render(); });

    document.getElementById('inboundTableBody').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'preview') previewVoucher(btn.dataset.id);
      if (btn.dataset.action === 'edit') openEditModal(btn.dataset.id);
      if (btn.dataset.action === 'delete') handleDelete(btn.dataset.id);
    });

    ['inboundModal', 'voucherPreviewModal'].forEach((mid) => {
      document.getElementById(mid).addEventListener('click', (e) => {
        if (e.target.id === mid) closeModal(mid);
      });
    });

    window.renderInboundPage = render;
    render();
  });
})();
