/**
 * وحدة تقارير المستلزمات والتحليلات الكمية (page4.html)
 * إدارة التقارير (إضافة / تعديل / حفظ / حذف / بحث) + الرسوم البيانية + تحليل ABC
 */
(function () {
  'use strict';

  const { icon } = window.UI_ICONS;
  const {
    escapeHtml, formatNumber, formatCurrency, formatDate, toast,
    openModal, closeModal, confirmDialog, renderPrintHeader,
    renderHorizontalBarChart, renderDonutChart,
  } = window.UIService;

  const state = { search: '', status: '', tab: 'saved', dept: 'all', from: '', to: '' };
  let lastMetrics = null;

  function hydrateIcons() {
    document.querySelectorAll('[data-icon]').forEach((el) => {
      el.innerHTML = icon(el.dataset.icon);
    });
  }

  function populateSelects() {
    document.getElementById('repDeptField').innerHTML =
      '<option value="جميع الأقسام">جميع الأقسام</option>' +
      window.APP_CONFIG.departments.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
    const scopeSel = document.getElementById('repDeptScope');
    if (scopeSel) {
      scopeSel.innerHTML = '<option value="all">جميع الدفاتر</option>' +
        (window.APP_CONFIG.storeDepts || []).map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.label)}</option>`).join('');
    }
  }

  function getFilteredData() {
    const allItems = window.StorageService.getAll('items');
    const items = state.dept === 'all'
      ? allItems
      : allItems.filter((it) => window.StorageService.inferStoreDept(it) === state.dept);
    const itemIds = new Set(items.map((i) => i.id));
    const inRange = (m) => {
      if (!state.from && !state.to) return true;
      const d = String(m.date || '');
      if (state.from && d < state.from) return false;
      if (state.to && d > state.to) return false;
      return true;
    };
    const inbound = window.StorageService.getAll('inbound').filter((m) => itemIds.has(m.itemId) && inRange(m));
    const outbound = window.StorageService.getAll('outbound').filter((m) => itemIds.has(m.itemId) && inRange(m));
    return { items, inbound, outbound };
  }

  function scopeLabel() {
    if (state.dept === 'all') return 'جميع الدفاتر';
    const dept = (window.APP_CONFIG.storeDepts || []).find((d) => d.id === state.dept);
    return dept ? dept.label : state.dept;
  }

  function buildInsightSummary(m) {
    const topDept = Object.entries(m.deptTotals).sort((a, b) => b[1] - a[1])[0];
    const lines = [
      `مؤشر سلامة المخزون ${formatNumber(m.healthScore)}٪ من ${formatNumber(m.totalItems)} صنف، بقيمة إجمالية ${formatCurrency(m.totalValue)}.`,
    ];
    if (m.alertCount) lines.push(`يوجد ${formatNumber(m.alertCount)} صنف يحتاج إجراءً (نفد: ${formatNumber(m.outOfStockCount)}، إعادة طلب: ${formatNumber(m.lowStockCount)}، قارب الانتهاء: ${formatNumber(m.expiringCount)}، منتهي: ${formatNumber(m.expiredCount)}).`);
    if (topDept) lines.push(`أعلى قسم استهلاكًا: ${topDept[0]} (${formatNumber(topDept[1])} وحدة).`);
    const topValue = m.abcItems[0];
    if (topValue) lines.push(`أعلى صنف قيمةً: ${topValue.name} بقيمة ${formatCurrency(topValue.stockValue)}.`);
    lines.push('التوصية: معالجة الأصناف المنتهية والنافدة فورًا، وتطبيق سياسة FEFO للأصناف قاربة الانتهاء.');
    return lines.join('\n');
  }

  function renderStory(m) {
    const critical = m.outOfStockCount + m.expiredCount + m.lowStockCount;
    const mainEl = document.getElementById('reportHeadlineMain');
    const subEl = document.getElementById('reportHeadlineSub');
    if (mainEl) {
      mainEl.textContent = critical > 0
        ? `سلامة المخزون ${formatNumber(m.healthScore)}٪ — لكن ${formatNumber(critical)} صنف${critical === 1 ? '' : 'ًا'} يحتاج إجراءً فوريًا`
        : `سلامة المخزون ${formatNumber(m.healthScore)}٪ — لا توجد أصناف حرجة حاليًا`;
    }
    if (subEl) {
      const parts = [
        `قيمة المخزون الحالية ${formatCurrency(m.totalValue)} عبر ${formatNumber(m.totalItems)} صنف`,
        `الوارد ${formatNumber(m.totalInboundUnits)} وحدة مقابل منصرف ${formatNumber(m.totalOutboundUnits)} وحدة`,
      ];
      if (state.dept !== 'all' || state.from || state.to) {
        parts.push(`النطاق المعروض: ${scopeLabel()}${state.from || state.to ? ` (${state.from || '…'} ← ${state.to || '…'})` : ''}`);
      }
      subEl.textContent = parts.join(' • ');
    }

    const topDept = Object.entries(m.deptTotals).sort((a, b) => b[1] - a[1])[0];
    const topValue = m.abcItems[0];
    const firstAlert = m.alerts[0];
    const cards = [];
    if (firstAlert) {
      cards.push({
        icon: 'alert', title: 'أخطر بند الآن',
        body: `${firstAlert.name} — ${firstAlert.status.label} (الرصيد ${formatNumber(firstAlert.qty)} ${escapeHtml(firstAlert.unit)}).`,
        actionTab: 'alerts', actionLabel: 'عرض قائمة الأولويات',
      });
    }
    if (topValue) {
      cards.push({
        icon: 'layers', title: 'القيمة تتركز هنا',
        body: `${topValue.name} يمثل ${formatNumber(Math.round(topValue.valueShare))}٪ من قيمة المخزون (${formatCurrency(topValue.stockValue)}) — فئة ${topValue.abcClass}.`,
        actionTab: 'abc', actionLabel: 'عرض تحليل ABC',
      });
    }
    if (topDept) {
      const share = m.totalOutboundUnits > 0 ? Math.round((topDept[1] / m.totalOutboundUnits) * 100) : 0;
      cards.push({
        icon: 'hospital', title: 'أعلى قسم استهلاكًا',
        body: `${topDept[0]} صرف ${formatNumber(topDept[1])} وحدة (${formatNumber(share)}٪ من إجمالي المنصرف) في النطاق المعروض.`,
        actionTab: 'saved', actionLabel: 'إدارة التقارير',
      });
    }
    const grid = document.getElementById('insightGrid');
    if (grid) {
      grid.innerHTML = cards.map((c) => `
        <div class="insight-card">
          <div class="insight-icon">${icon(c.icon)}</div>
          <div class="insight-title">${escapeHtml(c.title)}</div>
          <div class="insight-body">${c.body}</div>
          <div class="insight-action"><button type="button" class="btn btn-secondary btn-sm" data-goto-tab="${c.actionTab}">${escapeHtml(c.actionLabel)}</button></div>
        </div>`).join('');
    }

    const recs = [];
    if (m.expiredCount) recs.push(`عزل ${formatNumber(m.expiredCount)} صنف منتهي الصلاحية فورًا وعرضه على لجنة التكهين قبل أي صرف.`);
    if (m.outOfStockCount) recs.push(`إصدار طلب توريد عاجل للأصناف النافدة (${formatNumber(m.outOfStockCount)}) عبر هيئة الشراء الموحد.`);
    if (m.expiringCount) recs.push(`تقديم صرف الأصناف قاربة الانتهاء (${formatNumber(m.expiringCount)}) وفق سياسة FEFO وتقليل كميات طلبها القادم.`);
    if (m.lowStockCount) recs.push(`إدراج ${formatNumber(m.lowStockCount)} صنف عند حد إعادة الطلب في طلبية التعزيز القادمة.`);
    const aItem = m.abcItems.find((i) => i.abcClass === 'A');
    if (aItem) recs.push(`حماية الأصناف من فئة A — وعلى رأسها ${aItem.name} — بمخزون أمان أعلى ومراجعة أسبوعية.`);
    if (!recs.length) recs.push('لا توجد إجراءات عاجلة — حافظ على دورية الجرد والمتابعة الحالية.');
    const recEl = document.getElementById('recommendationsList');
    if (recEl) {
      recEl.innerHTML = recs.slice(0, 5).map((r, i) => `
        <div class="recommendation-item">
          <span class="recommendation-num">${formatNumber(i + 1)}</span>
          <div>${escapeHtml(r)}</div>
        </div>`).join('');
    }
  }

  function getStatusBadge(status) {
    if (status === 'معتمد') return 'badge-success';
    if (status === 'قيد المراجعة') return 'badge-warning';
    return 'badge-neutral';
  }

  function renderAnalyticsAndCharts() {
    const { items, inbound, outbound } = getFilteredData();
    const saved = window.StorageService.getAll('reports');
    const m = window.AnalyticsService.computeMetrics(items, inbound, outbound);
    lastMetrics = m;
    renderStory(m);

    document.getElementById('repHealthScore').textContent = `${formatNumber(m.healthScore)}٪`;
    document.getElementById('repTurnover').textContent = m.turnoverRate.toFixed(2);
    document.getElementById('repCriticalCount').textContent = formatNumber(m.outOfStockCount + m.expiredCount + m.lowStockCount);
    document.getElementById('repSavedCount').textContent = formatNumber(saved.length);

    // Chart 1: Value by category
    const catEntries = Object.entries(m.categoryTotals)
      .map(([label, v]) => ({ label, value: Math.round(v.value) }))
      .sort((a, b) => b.value - a.value);
    renderHorizontalBarChart('chartCategoryValue', catEntries, { formatter: formatCurrency });

    // Chart 2: Stock status donut
    const okCount = Math.max(0, m.totalItems - m.alertCount);
    renderDonutChart('chartStockStatus', [
      { label: 'متوفر وآمن', value: okCount, color: '#059669' },
      { label: 'حد إعادة الطلب', value: m.lowStockCount, color: '#d97706' },
      { label: 'قارب الانتهاء', value: m.expiringCount, color: '#f59e0b' },
      { label: 'نفد / منتهي', value: m.outOfStockCount + m.expiredCount, color: '#dc2626' },
    ], 'إجمالي الأصناف', formatNumber(m.totalItems));

    // Chart 3: Department consumption
    const deptEntries = Object.entries(m.deptTotals)
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
    renderHorizontalBarChart('chartDeptUsage', deptEntries, {
      formatter: (v) => `${formatNumber(v)} وحدة`,
      colors: ['#0b6e6e', '#0f9d8a', '#c89b3c', '#435a64', '#059669', '#d97706'],
    });

    // Tab 2: ABC table
    const abcBody = document.getElementById('abcTableBody');
    abcBody.innerHTML = m.abcItems.map((it) => {
      const clsBadge = it.abcClass === 'A' ? 'badge-danger' : it.abcClass === 'B' ? 'badge-warning' : 'badge-info';
      return `
        <tr>
          <td class="mono fw-bold">${escapeHtml(it.code)}</td>
          <td class="fw-bold">${escapeHtml(it.name)}</td>
          <td><span class="badge ${clsBadge}">فئة ${escapeHtml(it.abcClass)}</span></td>
          <td class="fw-bold">${formatCurrency(it.stockValue)}</td>
          <td>${it.valueShare.toFixed(1)}%</td>
          <td>${formatNumber(it.safetyStock)}</td>
          <td>${formatNumber(it.reorderPoint)}</td>
          <td>${it.daysOfSupply !== null ? `${formatNumber(it.daysOfSupply)} يوم` : '—'}</td>
        </tr>
      `;
    }).join('');

    // Tab 3: Alerts report
    const alertsBody = document.getElementById('alertsReportBody');
    if (!m.alerts.length) {
      alertsBody.innerHTML = `<tr><td colspan="6"><div class="empty-state">${icon('checkCircle', 'icon-lg')}<div class="mt-4 fw-bold">لا توجد نواقص أو أصناف قاربت على الانتهاء</div></div></td></tr>`;
    } else {
      alertsBody.innerHTML = m.alerts.map((it) => {
        let rec = 'متابعة اعتيادية';
        if (it.status.code === 'expired') rec = 'عزل فوري والعرض على لجنة التكهين';
        else if (it.status.code === 'out') rec = 'إصدار طلب توريد عاجل لهيئة الشراء الموحد';
        else if (it.status.code === 'expiring') rec = 'أولوية الصرف الفوري (سياسة FEFO)';
        else if (it.status.code === 'low') rec = 'إدراج في طلبية التعزيز القادمة';
        return `
          <tr>
            <td class="mono fw-bold">${escapeHtml(it.code)}</td>
            <td class="fw-bold">${escapeHtml(it.name)}</td>
            <td>${formatNumber(it.qty)} / ${formatNumber(it.minQty)} ${escapeHtml(it.unit)}</td>
            <td>${formatDate(it.expiryDate)}</td>
            <td><span class="badge ${it.status.badge}"><span class="badge-dot"></span>${escapeHtml(it.status.label)}</span></td>
            <td class="text-secondary">${escapeHtml(rec)}</td>
          </tr>
        `;
      }).join('');
    }
  }

  function renderSavedReports() {
    const all = window.StorageService.getAll('reports');
    const q = state.search.trim().toLowerCase();
    const rows = all.filter((r) => {
      if (state.status && r.status !== state.status) return false;
      if (q) {
        const hay = `${r.id} ${r.title} ${r.type} ${r.department} ${r.author} ${r.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    document.getElementById('savedReportsBadge').textContent = `${formatNumber(rows.length)} تقرير`;
    document.getElementById('repSavedCount').textContent = formatNumber(all.length);

    const tbody = document.getElementById('savedReportsBody');
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state">${icon('report', 'icon-lg')}<div class="mt-4 fw-bold">لا توجد تقارير محفوظة مطابقة</div></div></td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map((r) => `
      <tr>
        <td class="mono fw-bold">${escapeHtml(r.id)}</td>
        <td>
          <div class="fw-bold">${escapeHtml(r.title)}</div>
          <div class="text-muted" style="font-size:0.76rem;max-width:44ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(r.summary)}</div>
        </td>
        <td><span class="badge badge-info">${escapeHtml(r.type)}</span></td>
        <td>${escapeHtml(r.department)}</td>
        <td>${formatDate(r.date)}</td>
        <td>${escapeHtml(r.author)}</td>
        <td><span class="badge ${getStatusBadge(r.status)}">${escapeHtml(r.status)}</span></td>
        <td class="no-print">
          <div class="row-actions">
            <button type="button" class="btn btn-secondary btn-icon btn-sm" data-action="edit" data-id="${escapeHtml(r.id)}" title="تعديل">${icon('edit', 'icon-sm')}</button>
            <button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-action="delete" data-id="${escapeHtml(r.id)}" title="حذف">${icon('trash', 'icon-sm')}</button>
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
    const user = window.AuthService.getCurrentUser();
    document.getElementById('reportForm').reset();
    if (lastMetrics) document.getElementById('repSummaryField').value = buildInsightSummary(lastMetrics);
    document.getElementById('repIdField').value = '';
    document.getElementById('repDateField').value = new Date().toISOString().slice(0, 10);
    document.getElementById('repAuthorField').value = user ? user.name : '';
    document.getElementById('reportModalTitle').innerHTML = `${icon('plus')} إنشاء تقرير جديد`;
    openModal('reportModal');
  }

  function openEditModal(id) {
    if (!window.AuthService.hasPermission('canEdit')) {
      toast('صلاحية حسابك الحالية للعرض فقط', 'warning');
      return;
    }
    const r = window.StorageService.getById('reports', id);
    if (!r) return;
    document.getElementById('repIdField').value = r.id;
    document.getElementById('repTitleField').value = r.title;
    document.getElementById('repTypeField').value = r.type;
    document.getElementById('repDeptField').value = r.department;
    document.getElementById('repDateField').value = r.date;
    document.getElementById('repAuthorField').value = r.author;
    document.getElementById('repStatusField').value = r.status;
    document.getElementById('repSummaryField').value = r.summary;
    document.getElementById('reportModalTitle').innerHTML = `${icon('edit')} تعديل التقرير`;
    openModal('reportModal');
  }

  function handleSave(e) {
    e.preventDefault();
    const id = document.getElementById('repIdField').value.trim();
    const title = document.getElementById('repTitleField').value.trim();
    const type = document.getElementById('repTypeField').value;
    const department = document.getElementById('repDeptField').value;
    const date = document.getElementById('repDateField').value;
    const author = document.getElementById('repAuthorField').value.trim();
    const status = document.getElementById('repStatusField').value;
    const summary = document.getElementById('repSummaryField').value.trim();

    if (title.length < 4 || !author || summary.length < 5) {
      toast('يرجى إدخال عنوان التقرير واسم المُعِد والملخص', 'warning');
      return;
    }

    const payload = { title, type, department, date, author, status, summary };
    if (id) {
      window.StorageService.update('reports', id, payload);
      toast('تم حفظ تعديلات التقرير بنجاح', 'success');
    } else {
      window.StorageService.add('reports', payload, 'REP');
      toast('تم إنشاء التقرير وحفظه بنجاح', 'success');
    }
    closeModal('reportModal');
    renderSavedReports();
  }

  async function handleDelete(id) {
    if (!window.AuthService.hasPermission('canDelete')) {
      toast('عملية الحذف متاحة لمدير المخزن فقط', 'warning');
      return;
    }
    const r = window.StorageService.getById('reports', id);
    if (!r) return;
    const ok = await confirmDialog({
      title: 'حذف تقرير محفوظ',
      message: `هل أنت متأكد من حذف التقرير "${r.title}"؟`,
      confirmText: 'حذف',
      danger: true,
    });
    if (!ok) return;
    window.StorageService.remove('reports', id);
    toast('تم حذف التقرير', 'info');
    renderSavedReports();
  }

  function exportCsv() {
    const { items, inbound, outbound } = getFilteredData();
    const m = window.AnalyticsService.computeMetrics(items, inbound, outbound);
    window.StorageService.exportCSV(
      `aga-hospital-abc-analysis-${new Date().toISOString().slice(0, 10)}.csv`,
      ['الكود', 'اسم الصنف', 'فئة ABC', 'قيمة المخزون', 'النسبة %', 'مخزون الأمان', 'نقطة إعادة الطلب', 'أيام التغطية', 'الحالة'],
      m.abcItems.map((i) => [i.code, i.name, i.abcClass, i.stockValue, i.valueShare.toFixed(1), i.safetyStock, i.reorderPoint, i.daysOfSupply ?? '', i.status.label])
    );
    toast('تم تصدير تقرير التحليل الكمي بنجاح', 'success');
  }

  function switchTab(tabId) {
    state.tab = tabId;
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabId);
    });
    document.getElementById('tabSaved').classList.toggle('hidden', tabId !== 'saved');
    document.getElementById('tabAbc').classList.toggle('hidden', tabId !== 'abc');
    document.getElementById('tabAlerts').classList.toggle('hidden', tabId !== 'alerts');
  }

  document.addEventListener('DOMContentLoaded', () => {
    hydrateIcons();
    document.getElementById('printHeaderMount').innerHTML = renderPrintHeader('تقرير المستلزمات الطبية والتحليلات الكمية');
    populateSelects();

    document.getElementById('addReportBtn').addEventListener('click', openAddModal);
    document.getElementById('reportForm').addEventListener('submit', handleSave);
    document.getElementById('exportReportCsvBtn').addEventListener('click', exportCsv);

    document.getElementById('repDeptScope').addEventListener('change', (e) => { state.dept = e.target.value; renderAnalyticsAndCharts(); });
    document.getElementById('repDateFrom').addEventListener('change', (e) => { state.from = e.target.value; renderAnalyticsAndCharts(); });
    document.getElementById('repDateTo').addEventListener('change', (e) => { state.to = e.target.value; renderAnalyticsAndCharts(); });
    document.getElementById('repFilterReset').addEventListener('click', () => {
      state.dept = 'all'; state.from = ''; state.to = '';
      document.getElementById('repDeptScope').value = 'all';
      document.getElementById('repDateFrom').value = '';
      document.getElementById('repDateTo').value = '';
      renderAnalyticsAndCharts();
    });
    document.getElementById('insightGrid').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-goto-tab]');
      if (btn) switchTab(btn.dataset.gotoTab);
    });

    document.getElementById('reportSearchInput').addEventListener('input', (e) => { state.search = e.target.value; renderSavedReports(); });
    document.getElementById('reportStatusFilter').addEventListener('change', (e) => { state.status = e.target.value; renderSavedReports(); });

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.getElementById('savedReportsBody').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'edit') openEditModal(btn.dataset.id);
      if (btn.dataset.action === 'delete') handleDelete(btn.dataset.id);
    });

    document.getElementById('reportModal').addEventListener('click', (e) => {
      if (e.target.id === 'reportModal') closeModal('reportModal');
    });

    renderAnalyticsAndCharts();
    renderSavedReports();
  });
})();
