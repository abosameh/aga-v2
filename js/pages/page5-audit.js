/**
 * وحدة الجرد الفعلي والتسويات المخزنية (page5.html)
 * إضافة / تعديل / حفظ / حذف / بحث / تسوية فورية للأرصدة
 */
(function () {
  'use strict';

  const { icon } = window.UI_ICONS;
  const { escapeHtml, formatNumber, formatCurrency, formatDate, toast, openModal, closeModal, confirmDialog, renderPrintHeader } = window.UIService;

  const state = { search: '', status: '' };

  function hydrateIcons() {
    document.querySelectorAll('[data-icon]').forEach((el) => {
      el.innerHTML = icon(el.dataset.icon);
    });
  }

  function populateItems() {
    const items = window.StorageService.getAll('items');
    document.getElementById('audItemField').innerHTML =
      items.map((i) => `<option value="${escapeHtml(i.id)}">[${escapeHtml(window.StorageService.inferStoreDept(i))}] صفحة ${escapeHtml(i.code)} — ${escapeHtml(i.name)} (دفتري: ${i.qty})</option>`).join('');
  }

  function syncSystemQty() {
    const item = window.StorageService.getById('items', document.getElementById('audItemField').value);
    const sysInput = document.getElementById('audSystemQtyField');
    sysInput.value = item ? Number(item.qty || 0) : 0;
    updateVariancePreview();
  }

  function updateVariancePreview() {
    const sys = Number(document.getElementById('audSystemQtyField').value || 0);
    const act = Number(document.getElementById('audActualQtyField').value || 0);
    const diff = act - sys;
    const el = document.getElementById('audVariancePreview');
    if (diff === 0) {
      el.value = 'مطابق (0)';
      el.style.color = 'var(--color-success-text)';
    } else if (diff < 0) {
      el.value = `عجز (${formatNumber(diff)})`;
      el.style.color = 'var(--color-danger-text)';
    } else {
      el.value = `زيادة (+${formatNumber(diff)})`;
      el.style.color = 'var(--color-info-text)';
    }
  }

  function getFiltered() {
    const list = window.StorageService.getAll('audits');
    const q = state.search.trim().toLowerCase();
    return list.filter((a) => {
      if (state.status && a.status !== state.status) return false;
      if (q) {
        const hay = `${a.sessionCode} ${a.itemName} ${a.auditor} ${a.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function render() {
    const all = window.StorageService.getAll('audits');
    const matched = all.filter((a) => Number(a.actualQty) === Number(a.systemQty)).length;
    const withDiff = all.length - matched;
    const accuracy = all.length ? Math.round((matched / all.length) * 100) : 100;
    const netDiffValue = all.reduce((s, a) => s + (Number(a.actualQty) - Number(a.systemQty)) * Number(a.unitPrice || 0), 0);

    document.getElementById('kpiAuditTotal').textContent = formatNumber(all.length);
    document.getElementById('kpiAuditAccuracy').textContent = `${formatNumber(accuracy)}%`;
    document.getElementById('kpiAuditVariance').textContent = formatNumber(withDiff);
    const valEl = document.getElementById('kpiAuditValueDiff');
    valEl.textContent = `${netDiffValue > 0 ? '+' : ''}${formatCurrency(netDiffValue)}`;
    valEl.style.color = netDiffValue < 0 ? 'var(--color-danger-text)' : netDiffValue > 0 ? 'var(--color-info-text)' : '';

    const rows = getFiltered();
    document.getElementById('auditResultCount').textContent = `${formatNumber(rows.length)} بند`;

    const tbody = document.getElementById('auditTableBody');
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="10"><div class="empty-state">${icon('audit', 'icon-lg')}<div class="mt-4 fw-bold">لا توجد بنود جرد مطابقة</div></div></td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map((a) => {
      const diff = Number(a.actualQty) - Number(a.systemQty);
      const valDiff = diff * Number(a.unitPrice || 0);
      const diffBadge = diff === 0 ? 'badge-success' : diff < 0 ? 'badge-danger' : 'badge-info';
      const statusBadge = a.status === 'مطابق' ? 'badge-success' : a.status === 'تمت التسوية' ? 'badge-info' : 'badge-warning';
      return `
        <tr>
          <td class="mono fw-bold">${escapeHtml(a.sessionCode)}</td>
          <td>${formatDate(a.date)}</td>
          <td class="fw-bold">${escapeHtml(a.itemName)}</td>
          <td>${formatNumber(a.systemQty)}</td>
          <td class="fw-bold">${formatNumber(a.actualQty)}</td>
          <td><span class="badge ${diffBadge}">${diff > 0 ? '+' : ''}${formatNumber(diff)}</span></td>
          <td class="fw-bold">${valDiff > 0 ? '+' : ''}${formatCurrency(valDiff)}</td>
          <td>${escapeHtml(a.auditor)}</td>
          <td><span class="badge ${statusBadge}">${escapeHtml(a.status)}</span></td>
          <td class="no-print">
            <div class="row-actions">
              ${a.status === 'قيد المراجعة' && diff !== 0 ? `<button type="button" class="btn btn-accent btn-sm" data-action="reconcile" data-id="${escapeHtml(a.id)}" title="اعتماد التسوية وتحديث الرصيد">تسوية</button>` : ''}
              <button type="button" class="btn btn-secondary btn-icon btn-sm" data-action="edit" data-id="${escapeHtml(a.id)}" title="تعديل">${icon('edit', 'icon-sm')}</button>
              <button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-action="delete" data-id="${escapeHtml(a.id)}" title="حذف">${icon('trash', 'icon-sm')}</button>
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
    populateItems();
    const user = window.AuthService.getCurrentUser();
    document.getElementById('auditForm').reset();
    document.getElementById('audIdField').value = '';
    document.getElementById('audSessionField').value = `INV-${new Date().getFullYear()}-${new Date().getMonth() + 1}`;
    document.getElementById('audDateField').value = new Date().toISOString().slice(0, 10);
    document.getElementById('audAuditorField').value = user ? user.name : 'لجنة الجرد';
    syncSystemQty();
    document.getElementById('audActualQtyField').value = document.getElementById('audSystemQtyField').value;
    updateVariancePreview();
    document.getElementById('auditModalTitle').innerHTML = `${icon('plus')} تسجيل بند جرد جديد`;
    openModal('auditModal');
  }

  function openEditModal(id) {
    if (!window.AuthService.hasPermission('canEdit')) {
      toast('صلاحية حسابك الحالية للعرض فقط', 'warning');
      return;
    }
    const a = window.StorageService.getById('audits', id);
    if (!a) return;
    populateItems();
    document.getElementById('audIdField').value = a.id;
    document.getElementById('audSessionField').value = a.sessionCode;
    document.getElementById('audDateField').value = a.date;
    document.getElementById('audItemField').value = a.itemId;
    document.getElementById('audSystemQtyField').value = a.systemQty;
    document.getElementById('audActualQtyField').value = a.actualQty;
    document.getElementById('audAuditorField').value = a.auditor;
    document.getElementById('audNotesField').value = a.notes || '';
    document.getElementById('audApplyNowField').checked = false;
    updateVariancePreview();
    document.getElementById('auditModalTitle').innerHTML = `${icon('edit')} تعديل بند الجرد`;
    openModal('auditModal');
  }

  function handleSave(e) {
    e.preventDefault();
    const id = document.getElementById('audIdField').value.trim();
    const sessionCode = document.getElementById('audSessionField').value.trim();
    const date = document.getElementById('audDateField').value;
    const itemId = document.getElementById('audItemField').value;
    const item = window.StorageService.getById('items', itemId);
    const systemQty = Number(document.getElementById('audSystemQtyField').value);
    const actualQty = Number(document.getElementById('audActualQtyField').value);
    const auditor = document.getElementById('audAuditorField').value.trim();
    const notes = document.getElementById('audNotesField').value.trim();
    const applyNow = document.getElementById('audApplyNowField').checked;

    if (!sessionCode || !item || actualQty < 0 || Number.isNaN(actualQty) || !auditor) {
      toast('يرجى استكمال بيانات الجرد وإدخال عدد فعلي صحيح', 'warning');
      return;
    }

    let status = actualQty === systemQty ? 'مطابق' : 'قيد المراجعة';
    if (applyNow && actualQty !== systemQty) {
      if (!window.AuthService.hasPermission('canReconcile')) {
        toast('صلاحية اعتماد التسوية متاحة لمدير المخزن أو لجنة الجرد فقط', 'warning');
        return;
      }
      window.StorageService.setItemStock(itemId, actualQty);
      status = 'تمت التسوية';
    }

    const payload = {
      sessionCode,
      date,
      itemId,
      itemName: item.name,
      systemQty,
      actualQty,
      unitPrice: Number(item.unitPrice || 0),
      auditor,
      status,
      notes,
    };

    if (id) {
      window.StorageService.update('audits', id, payload);
      toast('تم حفظ تعديلات بند الجرد', 'success');
    } else {
      window.StorageService.add('audits', payload, 'AUD');
      toast(applyNow ? 'تم تسجيل الجرد واعتماد التسوية للرصيد فوراً' : 'تم تسجيل بند الجرد بنجاح', 'success');
    }
    closeModal('auditModal');
    render();
  }

  async function handleReconcile(id) {
    if (!window.AuthService.hasPermission('canReconcile')) {
      toast('اعتماد التسوية متاح لمدير المخزن أو لجنة الجرد فقط', 'warning');
      return;
    }
    const a = window.StorageService.getById('audits', id);
    if (!a) return;
    const ok = await confirmDialog({
      title: 'اعتماد تسوية الجرد',
      message: `سيتم تحديث رصيد "${a.itemName}" في دليل الأصناف من ${formatNumber(a.systemQty)} إلى ${formatNumber(a.actualQty)}. هل تريد المتابعة؟`,
      confirmText: 'اعتماد التسوية',
      danger: false,
    });
    if (!ok) return;
    window.StorageService.setItemStock(a.itemId, Number(a.actualQty));
    window.StorageService.update('audits', id, { status: 'تمت التسوية' });
    toast('تم اعتماد التسوية وتحديث الرصيد الفعلي بنجاح', 'success');
    render();
  }

  async function handleDelete(id) {
    if (!window.AuthService.hasPermission('canDelete')) {
      toast('عملية الحذف متاحة لمدير المخزن فقط', 'warning');
      return;
    }
    const a = window.StorageService.getById('audits', id);
    if (!a) return;
    const ok = await confirmDialog({
      title: 'حذف بند جرد',
      message: `هل أنت متأكد من حذف بند الجرد للصنف "${a.itemName}"؟`,
      confirmText: 'حذف',
      danger: true,
    });
    if (!ok) return;
    window.StorageService.remove('audits', id);
    toast('تم حذف بند الجرد', 'info');
    render();
  }

  function exportCsv() {
    const rows = getFiltered();
    window.StorageService.exportCSV(
      `aga-hospital-audit-${new Date().toISOString().slice(0, 10)}.csv`,
      ['الجلسة', 'التاريخ', 'الصنف', 'الدفتري', 'الفعلي', 'الفرق', 'قيمة الفرق', 'اللجنة', 'الحالة', 'ملاحظات'],
      rows.map((a) => {
        const diff = Number(a.actualQty) - Number(a.systemQty);
        return [a.sessionCode, a.date, a.itemName, a.systemQty, a.actualQty, diff, diff * Number(a.unitPrice || 0), a.auditor, a.status, a.notes || ''];
      })
    );
    toast('تم تصدير محضر الجرد بنجاح', 'success');
  }

  document.addEventListener('DOMContentLoaded', () => {
    hydrateIcons();
    document.getElementById('printHeaderMount').innerHTML = renderPrintHeader('محضر الجرد الفعلي والتسويات المخزنية');
    populateItems();

    document.getElementById('addAuditBtn').addEventListener('click', openAddModal);
    document.getElementById('auditForm').addEventListener('submit', handleSave);
    document.getElementById('audItemField').addEventListener('change', syncSystemQty);
    document.getElementById('audActualQtyField').addEventListener('input', updateVariancePreview);
    document.getElementById('exportAuditCsvBtn').addEventListener('click', exportCsv);

    document.getElementById('auditSearchInput').addEventListener('input', (e) => { state.search = e.target.value; render(); });
    document.getElementById('auditStatusFilter').addEventListener('change', (e) => { state.status = e.target.value; render(); });

    document.getElementById('auditTableBody').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'reconcile') handleReconcile(btn.dataset.id);
      if (btn.dataset.action === 'edit') openEditModal(btn.dataset.id);
      if (btn.dataset.action === 'delete') handleDelete(btn.dataset.id);
    });

    document.getElementById('auditModal').addEventListener('click', (e) => {
      if (e.target.id === 'auditModal') closeModal('auditModal');
    });

    render();
  });
})();
