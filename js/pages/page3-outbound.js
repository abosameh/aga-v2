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
    const itemField = document.getElementById('outItemField');
    if (itemField) {
      itemField.innerHTML = items.map((i) => `<option value="${escapeHtml(i.id)}">[${escapeHtml(window.StorageService.inferStoreDept(i))}] صفحة ${escapeHtml(i.code)} — ${escapeHtml(i.name)} (المتاح: ${i.qty})</option>`).join('');
    }

    const depts = window.APP_CONFIG.departments;
    const deptField = document.getElementById('outDeptField');
    if (deptField) {
      deptField.innerHTML = depts.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
    }

    const filter = document.getElementById('outboundDeptFilter');
    if (filter) {
      let customDepts = [];
      try { customDepts = JSON.parse(window.localStorage.getItem('aga_v2_req_custom_departments') || '[]'); } catch (e) { customDepts = []; }
      const allDepts = Array.from(new Set([
        ...(window.REQ_DEPARTMENTS || []),
        ...depts,
        ...customDepts,
      ]));
      filter.innerHTML = '<option value="">كل الأقسام</option>' +
        allDepts.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
    }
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
    if (typeof window.newRequisition === 'function') window.newRequisition();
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
    document.getElementById('exportOutboundCsvBtn').addEventListener('click', exportCsv);

    document.getElementById('outboundSearchInput').addEventListener('input', (e) => { state.search = e.target.value; render(); });
    document.getElementById('outboundDeptFilter').addEventListener('change', (e) => { state.department = e.target.value; render(); });

    document.getElementById('outboundTableBody').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'preview') previewVoucher(btn.dataset.id);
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
