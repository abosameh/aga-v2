/**
 * وحدة حركات الخروج (page3.html) — أذون الصرف للأقسام مع تحقق فوري من توفر الرصيد
 */
(function () {
  'use strict';

  const { icon } = window.UI_ICONS;
  const { escapeHtml, formatNumber, formatDate, toast, openModal, closeModal, confirmDialog, renderPrintHeader } = window.UIService;

  const state = { search: '', department: '' };

  function hydrateIcons() {
    document.querySelectorAll('[data-icon]').forEach((el) => {
      el.innerHTML = icon(el.dataset.icon);
    });
  }

  function populateSelects() {
    const items = window.StorageService.getAll('items');
    document.getElementById('outItemField').innerHTML =
      items.map((i) => `<option value="${escapeHtml(i.id)}">[${escapeHtml(window.StorageService.inferStoreDept(i))}] صفحة ${escapeHtml(i.code)} — ${escapeHtml(i.name)} (المتاح: ${i.qty})</option>`).join('');

    const depts = window.APP_CONFIG.departments;
    document.getElementById('outDeptField').innerHTML =
      depts.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');

    document.getElementById('outboundDeptFilter').innerHTML =
      '<option value="">كل الأقسام</option>' +
      depts.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
  }

  function updateStockHint() {
    const item = window.StorageService.getById('items', document.getElementById('outItemField').value);
    const hint = document.getElementById('outStockHint');
    if (!item) { hint.textContent = ''; return; }
    hint.textContent = `الرصيد المتاح حالياً بالمخزن: ${formatNumber(item.qty)} ${item.unit}`;
    hint.style.color = item.qty <= item.minQty ? 'var(--color-danger-text)' : 'var(--color-success-text)';
  }

  function getFiltered() {
    const list = window.StorageService.getAll('outbound');
    const q = state.search.trim().toLowerCase();
    return list.filter((m) => {
      if (state.department && m.department !== state.department) return false;
      if (q) {
        const hay = `${m.voucherNo} ${m.itemName} ${m.department} ${m.recipient} ${m.purpose || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function render() {
    const all = window.StorageService.getAll('outbound');
    const totalUnits = all.reduce((s, m) => s + Number(m.qty || 0), 0);
    const deptCounts = {};
    all.forEach((m) => { deptCounts[m.department] = (deptCounts[m.department] || 0) + Number(m.qty || 0); });
    const topDept = Object.entries(deptCounts).sort((a, b) => b[1] - a[1])[0];

    document.getElementById('kpiOutCount').textContent = formatNumber(all.length);
    document.getElementById('kpiOutUnits').textContent = formatNumber(totalUnits);
    document.getElementById('kpiOutDepts').textContent = formatNumber(Object.keys(deptCounts).length);
    document.getElementById('kpiOutTopDept').textContent = topDept ? topDept[0] : '—';

    const rows = getFiltered();
    document.getElementById('outboundResultCount').textContent = `${formatNumber(rows.length)} حركة`;

    const tbody = document.getElementById('outboundTableBody');
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state">${icon('arrowUp', 'icon-lg')}<div class="mt-4 fw-bold">لا توجد أذون صرف مطابقة</div></div></td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map((m) => `
      <tr>
        <td class="mono fw-bold" style="color:var(--color-info-text);">${escapeHtml(m.voucherNo)}</td>
        <td>${formatDate(m.date)}</td>
        <td class="fw-bold">${escapeHtml(m.itemName)}</td>
        <td><span class="badge badge-info">-${formatNumber(m.qty)}</span></td>
        <td>${escapeHtml(m.department)}</td>
        <td>${escapeHtml(m.recipient)}</td>
        <td class="text-secondary">${escapeHtml(m.purpose || '—')}</td>
        <td class="no-print">
          <div class="row-actions">
            <button type="button" class="btn btn-secondary btn-icon btn-sm" data-action="preview" data-id="${escapeHtml(m.id)}" title="معاينة إذن الصرف">${icon('eye', 'icon-sm')}</button>
            <button type="button" class="btn btn-secondary btn-icon btn-sm" data-action="edit" data-id="${escapeHtml(m.id)}" title="تعديل">${icon('edit', 'icon-sm')}</button>
            <button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-action="delete" data-id="${escapeHtml(m.id)}" title="حذف">${icon('trash', 'icon-sm')}</button>
          </div>
        </td>
      </tr>
    `).join('');
  }

  function openAddModal() {
    if (!window.AuthService.hasPermission('canEdit')) {
      toast('صلاحية حسابك الحالية للعرض فقط', 'warning');
      return;
    }
    populateSelects();
    const list = window.StorageService.getAll('outbound');
    document.getElementById('outboundForm').reset();
    document.getElementById('outIdField').value = '';
    document.getElementById('outVoucherField').value = `OUT-${new Date().getFullYear()}-${String(list.length + 1).padStart(3, '0')}`;
    document.getElementById('outDateField').value = new Date().toISOString().slice(0, 10);
    updateStockHint();
    document.getElementById('outboundModalTitle').innerHTML = `${icon('arrowUp')} تسجيل إذن صرف جديد`;
    openModal('outboundModal');
  }

  function openEditModal(id) {
    if (!window.AuthService.hasPermission('canEdit')) {
      toast('صلاحية حسابك الحالية للعرض فقط', 'warning');
      return;
    }
    const rec = window.StorageService.getById('outbound', id);
    if (!rec) return;
    populateSelects();
    document.getElementById('outIdField').value = rec.id;
    document.getElementById('outVoucherField').value = rec.voucherNo;
    document.getElementById('outDateField').value = rec.date;
    document.getElementById('outItemField').value = rec.itemId;
    document.getElementById('outQtyField').value = rec.qty;
    document.getElementById('outDeptField').value = rec.department;
    document.getElementById('outRecipientField').value = rec.recipient;
    document.getElementById('outPurposeField').value = rec.purpose || '';
    document.getElementById('outNotesField').value = rec.notes || '';
    updateStockHint();
    document.getElementById('outboundModalTitle').innerHTML = `${icon('edit')} تعديل إذن الصرف`;
    openModal('outboundModal');
  }

  function previewVoucher(id) {
    const m = window.StorageService.getById('outbound', id);
    if (!m) return;
    document.getElementById('outVoucherPreviewBody').innerHTML = `
      <div style="border:2px solid var(--color-info);border-radius:var(--radius-md);padding:20px;">
        <div class="flex justify-between items-center mb-4" style="border-bottom:1px solid var(--color-border);padding-bottom:12px;">
          <div>
            <div class="fw-extrabold" style="color:var(--color-info-text);font-size:1.1rem;">إذن صرف مخزني (منصرف للأقسام)</div>
            <div class="text-muted" style="font-size:0.8rem;">${escapeHtml(window.APP_CONFIG.hospitalName)} — ${escapeHtml(window.APP_CONFIG.ministryName)}</div>
          </div>
          <div style="text-align:left;">
            <div class="mono fw-bold">${escapeHtml(m.voucherNo)}</div>
            <div class="text-muted" style="font-size:0.8rem;">${formatDate(m.date)}</div>
          </div>
        </div>
        <div class="form-grid" style="font-size:0.9rem;">
          <div><strong>الصنف:</strong> ${escapeHtml(m.itemName)}</div>
          <div><strong>الكمية المنصرفة:</strong> ${formatNumber(m.qty)} وحدة</div>
          <div><strong>القسم المستفيد:</strong> ${escapeHtml(m.department)}</div>
          <div><strong>المستلم:</strong> ${escapeHtml(m.recipient)}</div>
          <div style="grid-column:1/-1;"><strong>الغرض:</strong> ${escapeHtml(m.purpose || '—')}</div>
        </div>
        <div class="mt-4" style="font-size:0.86rem;"><strong>ملاحظات:</strong> ${escapeHtml(m.notes || 'لا توجد ملاحظات')}</div>
      </div>
    `;
    openModal('outVoucherPreviewModal');
  }

  function handleSave(e) {
    e.preventDefault();
    const id = document.getElementById('outIdField').value.trim();
    const voucherNo = document.getElementById('outVoucherField').value.trim();
    const date = document.getElementById('outDateField').value;
    const itemId = document.getElementById('outItemField').value;
    const item = window.StorageService.getById('items', itemId);
    const qty = Number(document.getElementById('outQtyField').value);
    const department = document.getElementById('outDeptField').value;
    const recipient = document.getElementById('outRecipientField').value.trim();
    const purpose = document.getElementById('outPurposeField').value.trim();
    const notes = document.getElementById('outNotesField').value.trim();

    if (!voucherNo || !item || qty <= 0 || !recipient) {
      toast('يرجى استكمال الحقول المطلوبة وإدخال كمية أكبر من صفر', 'warning');
      return;
    }

    const payload = { voucherNo, date, itemId, itemName: item.name, qty, department, recipient, purpose, notes };

    if (id) {
      const old = window.StorageService.getById('outbound', id);
      if (old) {
        if (old.itemId === itemId) {
          const delta = Number(old.qty || 0) - qty;
          const adj = window.StorageService.adjustItemStock(itemId, delta);
          if (!adj.ok) { toast(adj.error, 'error'); return; }
        } else {
          // رد الكمية القديمة أولاً ثم خصم الجديدة
          const check = Number(item.qty || 0) - qty;
          if (check < 0) {
            toast(`الرصيد المتاح (${item.qty}) غير كافٍ للصرف`, 'error');
            return;
          }
          window.StorageService.adjustItemStock(old.itemId, Number(old.qty || 0));
          window.StorageService.adjustItemStock(itemId, -qty);
        }
      }
      window.StorageService.update('outbound', id, payload);
      toast('تم تعديل إذن الصرف وتحديث الرصيد بنجاح', 'success');
    } else {
      const adj = window.StorageService.adjustItemStock(itemId, -qty);
      if (!adj.ok) { toast(adj.error, 'error'); return; }
      window.StorageService.add('outbound', { id: voucherNo, ...payload }, 'OUT');
      toast(`تم حفظ إذن الصرف وخصم ${formatNumber(qty)} وحدة من المخزون`, 'success');
    }

    closeModal('outboundModal');
    render();
  }

  async function handleDelete(id) {
    if (!window.AuthService.hasPermission('canDelete')) {
      toast('عملية الحذف متاحة لمدير المخزن فقط', 'warning');
      return;
    }
    const rec = window.StorageService.getById('outbound', id);
    if (!rec) return;
    const ok = await confirmDialog({
      title: 'حذف إذن صرف واسترجاع الرصيد',
      message: `سيتم حذف الإذن (${rec.voucherNo}) واسترداد ${formatNumber(rec.qty)} وحدة إلى رصيد "${rec.itemName}". هل تريد المتابعة؟`,
      confirmText: 'حذف واسترداد الرصيد',
      danger: true,
    });
    if (!ok) return;
    window.StorageService.adjustItemStock(rec.itemId, Number(rec.qty || 0));
    window.StorageService.remove('outbound', id);
    toast('تم حذف إذن الصرف واسترداد الكمية إلى الرصيد', 'info');
    render();
  }

  function exportCsv() {
    const rows = getFiltered();
    window.StorageService.exportCSV(
      `aga-hospital-outbound-${new Date().toISOString().slice(0, 10)}.csv`,
      ['رقم الإذن', 'التاريخ', 'الصنف', 'الكمية', 'القسم المستفيد', 'المستلم', 'الغرض'],
      rows.map((m) => [m.voucherNo, m.date, m.itemName, m.qty, m.department, m.recipient, m.purpose || ''])
    );
    toast('تم تصدير حركات الخروج بنجاح', 'success');
  }

  document.addEventListener('DOMContentLoaded', () => {
    hydrateIcons();
    document.getElementById('printHeaderMount').innerHTML = renderPrintHeader('سجل حركات الخروج (أذون الصرف للأقسام)');
    populateSelects();

    document.getElementById('addOutboundBtn').addEventListener('click', openAddModal);
    document.getElementById('outboundForm').addEventListener('submit', handleSave);
    document.getElementById('outItemField').addEventListener('change', updateStockHint);
    document.getElementById('exportOutboundCsvBtn').addEventListener('click', exportCsv);

    document.getElementById('outboundSearchInput').addEventListener('input', (e) => { state.search = e.target.value; render(); });
    document.getElementById('outboundDeptFilter').addEventListener('change', (e) => { state.department = e.target.value; render(); });

    document.getElementById('outboundTableBody').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'preview') previewVoucher(btn.dataset.id);
      if (btn.dataset.action === 'edit') openEditModal(btn.dataset.id);
      if (btn.dataset.action === 'delete') handleDelete(btn.dataset.id);
    });

    ['outboundModal', 'outVoucherPreviewModal'].forEach((mid) => {
      document.getElementById(mid).addEventListener('click', (e) => {
        if (e.target.id === mid) closeModal(mid);
      });
    });

    render();
  });
})();
