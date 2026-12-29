/**
 * منطق الصفحة الرئيسية (index.html)
 * يعرض المؤشرات الحية، التنبيهات الحرجة، سجل النشاط، ونموذج التواصل مع التحقق من البيانات
 */
(function () {
  'use strict';

  const { icon } = window.UI_ICONS;
  const { escapeHtml, formatNumber, formatCurrency, toast, confirmDialog } = window.UIService;

  function hydrateIcons() {
    document.querySelectorAll('[data-icon]').forEach((el) => {
      el.innerHTML = icon(el.dataset.icon);
    });
    document.querySelectorAll('[data-icon-lg]').forEach((el) => {
      el.innerHTML = icon(el.dataset.iconLg, 'icon-lg');
    });
  }

  function renderDashboardMetrics() {
    const items = window.StorageService.getAll('items');
    const inbound = window.StorageService.getAll('inbound');
    const outbound = window.StorageService.getAll('outbound');
    const metrics = window.AnalyticsService.computeMetrics(items, inbound, outbound);

    document.getElementById('heroTotalItems').textContent = formatNumber(metrics.totalItems);
    document.getElementById('heroTotalUnits').textContent = formatNumber(metrics.totalUnits);
    document.getElementById('heroHealthScore').textContent = `${formatNumber(metrics.healthScore)}٪`;
    document.getElementById('heroTotalValue').textContent = formatCurrency(metrics.totalValue);
    document.getElementById('heroAlertsCount').textContent = formatNumber(metrics.alertCount);
    document.getElementById('heroInboundUnits').textContent = formatNumber(metrics.totalInboundUnits);
    document.getElementById('heroOutboundUnits').textContent = formatNumber(metrics.totalOutboundUnits);
    document.getElementById('heroProgressText').textContent = `${formatNumber(metrics.healthScore)}٪`;
    document.getElementById('heroProgressBar').style.width = `${metrics.healthScore}%`;

    // Alerts panel
    const alertsEl = document.getElementById('homeAlertsList');
    if (!metrics.alerts.length) {
      alertsEl.innerHTML = `<div class="empty-state" style="padding:28px;">${icon('checkCircle', 'icon-lg')}<div class="mt-4 fw-bold">جميع الأصناف ضمن الحدود الآمنة</div></div>`;
    } else {
      alertsEl.innerHTML = metrics.alerts.slice(0, 6).map((a) => {
        const cls = a.status.badge === 'badge-danger' ? 'danger' : 'warning';
        return `
          <div class="alert-item ${cls}">
            <div style="min-width:0;">
              <div class="fw-bold" style="font-size:0.92rem;">${escapeHtml(a.name)}</div>
              <div class="text-muted" style="font-size:0.78rem;">
                كود: <span class="mono">${escapeHtml(a.code)}</span> • الرصيد: <strong>${formatNumber(a.qty)}</strong> ${escapeHtml(a.unit)} (الحد الأدنى: ${formatNumber(a.minQty)})
              </div>
            </div>
            <span class="badge ${a.status.badge}"><span class="badge-dot"></span>${escapeHtml(a.status.label)}</span>
          </div>
        `;
      }).join('');
    }

    // Activity timeline
    const timelineEl = document.getElementById('homeTimelineList');
    const events = window.AnalyticsService.getEvents(6);
    if (!events.length) {
      timelineEl.innerHTML = '<div class="empty-state" style="padding:24px;">لا توجد عمليات مسجلة بعد</div>';
    } else {
      timelineEl.innerHTML = events.map((ev) => `
        <div class="timeline-item">
          <div class="timeline-dot" style="background:var(--color-primary-soft);color:var(--color-primary);">${icon('clock', 'icon-sm')}</div>
          <div style="min-width:0;flex:1;">
            <div class="flex items-center justify-between gap-2">
              <strong style="font-size:0.88rem;">${escapeHtml(ev.action)} — ${escapeHtml(ev.entity)}</strong>
              <span class="text-muted" style="font-size:0.72rem;white-space:nowrap;">${escapeHtml(new Date(ev.timestamp).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }))}</span>
            </div>
            <div class="text-secondary" style="font-size:0.8rem;">${escapeHtml(ev.details)} • <span class="text-muted">${escapeHtml(ev.actor)}</span></div>
          </div>
        </div>
      `).join('');
    }

    // Category distribution bars inside About section
    const catEl = document.getElementById('aboutCategoryBars');
    const catEntries = Object.entries(metrics.categoryTotals)
      .map(([name, info]) => ({ name, units: info.units }))
      .sort((a, b) => b.units - a.units)
      .slice(0, 5);
    const maxUnits = Math.max(...catEntries.map((c) => c.units), 1);
    catEl.innerHTML = catEntries.map((c) => {
      const pct = Math.max(8, Math.round((c.units / maxUnits) * 100));
      return `
        <div>
          <div class="flex justify-between" style="font-size:0.8rem;margin-bottom:4px;">
            <span>${escapeHtml(c.name)}</span>
            <strong>${formatNumber(c.units)} وحدة</strong>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${pct}%;"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  function setupAdminTools() {
    document.getElementById('backupJsonBtn').addEventListener('click', () => {
      window.StorageService.exportBackupJSON();
      toast('تم تنزيل ملف النسخة الاحتياطية بنجاح', 'success');
    });

    document.getElementById('restoreJsonInput').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        await window.StorageService.importBackupJSON(file);
        toast('تمت استعادة البيانات بنجاح', 'success');
        renderDashboardMetrics();
      } catch (err) {
        toast(err.message || 'تعذرت استعادة الملف', 'error');
      } finally {
        e.target.value = '';
      }
    });

    document.getElementById('resetDemoBtn').addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'إعادة تحميل البيانات التجريبية',
        message: 'سيتم استبدال السجلات الحالية بالبيانات الافتراضية لمستشفى أجا النموذجي. هل تريد المتابعة؟',
        confirmText: 'إعادة الضبط',
        danger: true,
      });
      if (!ok) return;
      window.StorageService.resetDemoData();
      toast('تمت إعادة تحميل البيانات التجريبية بنجاح', 'info');
      renderDashboardMetrics();
    });
  }

  function setupContactForm() {
    const deptSelect = document.getElementById('contactDept');
    deptSelect.innerHTML = '<option value="">اختر القسم...</option>' +
      window.APP_CONFIG.departments.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');

    const countEl = document.getElementById('savedMessagesCount');
    const refreshCount = () => {
      const list = window.StorageService.getAll('messages');
      countEl.textContent = list.length ? `عدد الرسائل المحفوظة محلياً: ${formatNumber(list.length)}` : 'سيتم حفظ الرسالة وإشعارك فوراً عند الإرسال';
    };
    refreshCount();

    const setError = (inputId, errId, msg) => {
      const input = document.getElementById(inputId);
      const err = document.getElementById(errId);
      if (msg) {
        input.classList.add('is-invalid');
        err.textContent = msg;
        err.classList.remove('hidden');
      } else {
        input.classList.remove('is-invalid');
        err.textContent = '';
        err.classList.add('hidden');
      }
    };

    const form = document.getElementById('contactForm');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('contactName').value.trim();
      const email = document.getElementById('contactEmail').value.trim();
      const phone = document.getElementById('contactPhone').value.trim();
      const dept = document.getElementById('contactDept').value;
      const message = document.getElementById('contactMessage').value.trim();

      let valid = true;
      if (name.length < 3) {
        setError('contactName', 'errContactName', 'يرجى إدخال الاسم الكامل (3 أحرف على الأقل)');
        valid = false;
      } else setError('contactName', 'errContactName', '');

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setError('contactEmail', 'errContactEmail', 'يرجى إدخال بريد إلكتروني صحيح');
        valid = false;
      } else setError('contactEmail', 'errContactEmail', '');

      if (!/^[0-9+\-\s]{8,15}$/.test(phone)) {
        setError('contactPhone', 'errContactPhone', 'يرجى إدخال رقم هاتف صحيح (8 إلى 15 رقماً)');
        valid = false;
      } else setError('contactPhone', 'errContactPhone', '');

      if (!dept) {
        setError('contactDept', 'errContactDept', 'يرجى اختيار القسم المعني');
        valid = false;
      } else setError('contactDept', 'errContactDept', '');

      if (message.length < 10) {
        setError('contactMessage', 'errContactMessage', 'يرجى كتابة تفاصيل الرسالة (10 أحرف على الأقل)');
        valid = false;
      } else setError('contactMessage', 'errContactMessage', '');

      if (!valid) {
        toast('يرجى مراجعة الحقول المطلوبة المميزة باللون الأحمر', 'warning');
        return;
      }

      if (!window.AuthService.getCurrentUser()) {
        toast('سجّل الدخول أولاً لإرسال الرسائل', 'warning');
        if (window.UIService && window.UIService.openLoginModal) window.UIService.openLoginModal();
        return;
      }

      window.StorageService.add('messages', { name, email, phone, department: dept, message }, 'MSG');
      form.reset();
      refreshCount();
      toast('تم إرسال رسالتك وحفظها بنجاح — سيتواصل معك فريق المخزن قريباً', 'success');
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    hydrateIcons();
    renderDashboardMetrics();
    setupAdminTools();
    setupContactForm();
  });
})();
