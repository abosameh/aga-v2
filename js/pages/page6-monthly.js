/**
 * وحدة المنصرف الشهري (page6.html) — كشف شهري دوري: رصيد أول الشهر + الوارد + المنصرف = الرصيد الحالي
 * التجميع من حركات الدخول/الخروج المحفوظة وأذون الإضافة والصرف المحفوظة (دون تكرار)
 */
(function () {
  'use strict';

  const { icon } = window.UI_ICONS;
  const { escapeHtml, formatNumber, formatDate, toast, renderPrintHeader } = window.UIService;

  const state = {
    storeDept: 'all',
    month: new Date().toISOString().slice(0, 7),
    search: '',
    activeOnly: false,
  };

  function hydrateIcons() {
    document.querySelectorAll('[data-icon]').forEach((el) => {
      el.innerHTML = icon(el.dataset.icon);
    });
  }

  function toNum(v) {
    return Number(String(v ?? '')
      .replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c))
      .replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))
      .replace(/[^0-9.\-]/g, '')) || 0;
  }

  function readLegacy(key) {
    try { return JSON.parse(window.localStorage.getItem(key) || '[]'); } catch (e) { return []; }
  }

  function inMonth(dateValue) {
    const s = String(dateValue || '');
    return s.slice(0, 7) === state.month;
  }

  function requisitionMonth(req) {
    if (req.date && req.date.year && req.date.month) {
      return `${req.date.year}-${String(req.date.month).padStart(2, '0')}`;
    }
    const m = String(req.dateDisplay || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}`;
    const d = new Date(req.createdAt || '');
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 7);
  }

  function getMonthlyTotals() {
    const inbound = window.StorageService.getAll('inbound');
    const outbound = window.StorageService.getAll('outbound');
    const inMap = {};
    const outMap = {};

    inbound.filter((m) => inMonth(m.date)).forEach((m) => {
      inMap[m.itemId] = (inMap[m.itemId] || 0) + toNum(m.qty);
    });
    outbound.filter((m) => inMonth(m.date)).forEach((m) => {
      outMap[m.itemId] = (outMap[m.itemId] || 0) + toNum(m.qty);
    });

    const inboundInvoiceIds = new Set(inbound.map((m) => m.invoiceId).filter(Boolean));
    readLegacy('med_inv_invoices').forEach((inv) => {
      if (!inv || inboundInvoiceIds.has(inv.id) || !inMonth(inv.date || inv.requestDate)) return;
      (inv.items || []).forEach((it) => {
        if (it.itemId) inMap[it.itemId] = (inMap[it.itemId] || 0) + toNum(it.quantity);
      });
    });

    const outboundRequisitionIds = new Set(outbound.map((m) => m.requisitionId).filter(Boolean));
    readLegacy('med_inv_requisitions').forEach((req) => {
      if (!req || outboundRequisitionIds.has(req.id) || requisitionMonth(req) !== state.month) return;
      (req.rows || []).forEach((row) => {
        if (row.itemId) outMap[row.itemId] = (outMap[row.itemId] || 0) + toNum(row.dispensed);
      });
    });

    return { inMap, outMap };
  }

  function renderDeptTabs() {
    const container = document.getElementById('monthlyDeptTabs');
    if (!container) return;
    const allItems = window.StorageService.getAll('items');
    const depts = window.APP_CONFIG.storeDepts || [];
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

  function monthLabel() {
    const d = new Date(`${state.month}-01T00:00:00`);
    if (Number.isNaN(d.getTime())) return state.month;
    return new Intl.DateTimeFormat('ar-EG', { month: 'long', year: 'numeric' }).format(d);
  }

  function getRows() {
    const { inMap, outMap } = getMonthlyTotals();
    let items = window.StorageService.getItemsByStoreDept(state.storeDept);
    const q = state.search.trim().toLowerCase();
    return items
      .map((item) => {
        const monthIn = inMap[item.id] || 0;
        const monthOut = outMap[item.id] || 0;
        const closing = Number(item.qty || 0);
        return {
          ...item,
          monthIn,
          monthOut,
          closing,
          opening: closing - monthIn + monthOut,
        };
      })
      .filter((r) => !state.activeOnly || r.monthIn > 0 || r.monthOut > 0)
      .filter((r) => !q || `${r.code} ${r.name}`.toLowerCase().includes(q))
      .sort((a, b) => {
        const na = parseInt(String(a.code).replace(/[^\d]/g, ''), 10);
        const nb = parseInt(String(b.code).replace(/[^\d]/g, ''), 10);
        if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
        return String(a.name).localeCompare(String(b.name), 'ar');
      });
  }

  function render() {
    const rows = getRows();
    const totalIn = rows.reduce((s, r) => s + r.monthIn, 0);
    const totalOut = rows.reduce((s, r) => s + r.monthOut, 0);
    const totalOpening = rows.reduce((s, r) => s + r.opening, 0);
    const totalClosing = rows.reduce((s, r) => s + r.closing, 0);

    document.getElementById('printHeaderMount').innerHTML =
      renderPrintHeader(`المنصرف الشهري — ${monthLabel()}`);
    const titleEl = document.getElementById('monthlyTableTitle');
    if (titleEl) titleEl.textContent = `كشف المنصرف الشهري — ${monthLabel()}`;
    document.getElementById('kpiMonthlyItems').textContent = formatNumber(rows.length);
    document.getElementById('kpiMonthlyIn').textContent = formatNumber(totalIn);
    document.getElementById('kpiMonthlyOut').textContent = formatNumber(totalOut);
    document.getElementById('kpiMonthlyClosing').textContent = formatNumber(totalClosing);
    document.getElementById('monthlyResultCount').textContent = `${formatNumber(rows.length)} صنف`;
    document.getElementById('monthlyTotalOpening').textContent = formatNumber(totalOpening);
    document.getElementById('monthlyTotalIn').textContent = formatNumber(totalIn);
    document.getElementById('monthlyTotalOut').textContent = formatNumber(totalOut);
    document.getElementById('monthlyTotalClosing').textContent = formatNumber(totalClosing);

    const tbody = document.getElementById('monthlyTableBody');
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state">${icon('report', 'icon-lg')}<div class="mt-4 fw-bold">لا توجد أصناف مطابقة في هذا النطاق</div></div></td></tr>`;
      return;
    }
    tbody.innerHTML = rows.map((r) => `
      <tr>
        <td class="mono fw-bold">${escapeHtml(r.code)}</td>
        <td class="fw-bold">${escapeHtml(r.name)}</td>
        <td>${escapeHtml(r.unit || '—')}</td>
        <td>${formatNumber(r.opening)}</td>
        <td><span class="text-success fw-bold">${r.monthIn > 0 ? `+${formatNumber(r.monthIn)}` : formatNumber(0)}</span></td>
        <td><span class="text-danger fw-bold">${r.monthOut > 0 ? `-${formatNumber(r.monthOut)}` : formatNumber(0)}</span></td>
        <td class="fw-extrabold">${formatNumber(r.closing)}</td>
      </tr>
    `).join('');
  }

  function exportCsv() {
    const rows = getRows();
    window.StorageService.exportCSV(
      `aga-hospital-monthly-statement-${state.month}.csv`,
      ['رقم الصفحة', 'اسم الصنف', 'الوحدة', 'الرصيد', 'الوارد', 'المنصرف', 'الرصيد الحالي'],
      rows.map((r) => [r.code, r.name, r.unit || '', r.opening, r.monthIn, r.monthOut, r.closing])
    );
    toast('تم تصدير كشف المنصرف الشهري بنجاح', 'success');
  }

  document.addEventListener('DOMContentLoaded', () => {
    hydrateIcons();
    const monthInput = document.getElementById('monthlyMonthInput');
    monthInput.value = state.month;
    renderDeptTabs();
    render();

    document.getElementById('monthlyDeptTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-dept]');
      if (!btn) return;
      state.storeDept = btn.dataset.dept;
      renderDeptTabs();
      render();
    });
    monthInput.addEventListener('change', (e) => {
      state.month = e.target.value || new Date().toISOString().slice(0, 7);
      render();
    });
    document.getElementById('monthlySearchInput').addEventListener('input', (e) => {
      state.search = e.target.value;
      render();
    });
    document.getElementById('monthlyActiveOnly').addEventListener('change', (e) => {
      state.activeOnly = e.target.checked;
      render();
    });
    document.getElementById('exportMonthlyCsvBtn').addEventListener('click', exportCsv);
  });
})();
