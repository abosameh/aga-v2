/**
 * مكتبة واجهة المستخدم المشتركة (UI Shell, Toasts, Modals, Theme, SVG Charts)
 */
(function (global) {
  'use strict';

  const { icon } = global.UI_ICONS;

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function formatNumber(n) {
    return new Intl.NumberFormat('ar-EG').format(Number(n || 0));
  }

  function formatCurrency(n) {
    const cur = (global.APP_CONFIG && global.APP_CONFIG.currency) || 'ج.م';
    return `${new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 0 }).format(Number(n || 0))} ${cur}`;
  }

  function formatDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return escapeHtml(dateStr);
    return new Intl.DateTimeFormat('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' }).format(d);
  }

  /* ==================== Theme (Light / Dark) ==================== */
  function applyTheme(theme) {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', resolved);
    global.localStorage.setItem(global.APP_CONFIG.storageKeys.theme, resolved);
    const btn = document.getElementById('themeToggleBtn');
    if (btn) {
      btn.innerHTML = resolved === 'dark' ? icon('sun') : icon('moon');
      btn.setAttribute('title', resolved === 'dark' ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي');
      btn.setAttribute('aria-label', resolved === 'dark' ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي');
    }
  }

  function initTheme() {
    const saved = global.localStorage.getItem(global.APP_CONFIG.storageKeys.theme) || 'light';
    applyTheme(saved);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }

  /* ==================== Toasts ==================== */
  function getToastContainer() {
    let el = document.getElementById('toastContainer');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toastContainer';
      el.className = 'toast-container';
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    return el;
  }

  function toast(message, type = 'success', duration = 3400) {
    const container = getToastContainer();
    const iconName = type === 'error' ? 'alert' : type === 'warning' ? 'alert' : type === 'info' ? 'info' : 'checkCircle';
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `${icon(iconName)}<span>${escapeHtml(message)}</span>`;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'all 220ms ease';
      setTimeout(() => el.remove(), 240);
    }, duration);
  }

  /* ==================== Modal Helper ==================== */
  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('open');
    document.body.style.overflow = 'hidden';
    const firstInput = el.querySelector('input:not([type="hidden"]), select, textarea');
    if (firstInput) setTimeout(() => firstInput.focus(), 120);
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('open');
    if (!document.querySelector('.modal-backdrop.open')) {
      document.body.style.overflow = '';
    }
  }

  function confirmDialog({ title = 'تأكيد الإجراء', message = 'هل أنت متأكد؟', confirmText = 'تأكيد الحذف', danger = true }) {
    return new Promise((resolve) => {
      let backdrop = document.getElementById('globalConfirmModal');
      if (backdrop) backdrop.remove();

      backdrop = document.createElement('div');
      backdrop.id = 'globalConfirmModal';
      backdrop.className = 'modal-backdrop open';
      backdrop.innerHTML = `
        <div class="modal modal-sm" role="dialog" aria-modal="true" aria-labelledby="confirmTitle">
          <div class="modal-header">
            <h3 class="modal-title" id="confirmTitle">${icon('alert')} ${escapeHtml(title)}</h3>
            <button type="button" class="btn btn-ghost btn-icon btn-sm" data-action="cancel" aria-label="إغلاق">${icon('close', 'icon-sm')}</button>
          </div>
          <div class="modal-body">
            <p class="text-secondary">${escapeHtml(message)}</p>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" data-action="cancel">إلغاء</button>
            <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-action="confirm">${escapeHtml(confirmText)}</button>
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);
      document.body.style.overflow = 'hidden';

      const cleanup = (val) => {
        backdrop.remove();
        if (!document.querySelector('.modal-backdrop.open')) document.body.style.overflow = '';
        resolve(val);
      };
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop || e.target.closest('[data-action="cancel"]')) cleanup(false);
        if (e.target.closest('[data-action="confirm"]')) cleanup(true);
      });
    });
  }

  /* ==================== Login Modal ==================== */
  function openLoginModal() {
    let modal = document.getElementById('globalLoginModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'globalLoginModal';
      modal.className = 'modal-backdrop';
      const user = global.AuthService.getCurrentUser();
      modal.innerHTML = `
        <div class="modal modal-sm" role="dialog" aria-modal="true" aria-labelledby="loginModalTitle">
          <div class="modal-header">
            <h3 class="modal-title" id="loginModalTitle">${icon('lock')} حساب المستخدم والصلاحيات</h3>
            <button type="button" class="btn btn-ghost btn-icon btn-sm" onclick="UIService.closeModal('globalLoginModal')" aria-label="إغلاق">${icon('close', 'icon-sm')}</button>
          </div>
          <div class="modal-body">
            <div style="background: var(--color-primary-soft); border: 1px solid var(--color-primary-border); border-radius: var(--radius-md); padding: 12px; margin-bottom: 16px; font-size: 0.82rem;">
              <strong>الحساب النشط:</strong> <span id="activeUserSummary">${user ? `${escapeHtml(user.name)} — ${escapeHtml(global.APP_CONFIG.roles[user.role]?.label || '')}` : 'غير مسجل'}</span>
              <div class="text-muted" style="margin-top: 4px;">جاهز للربط المباشر مع Firebase Authentication عند التفعيل.</div>
            </div>
            <form id="globalLoginForm" novalidate>
              <div class="form-group mb-4">
                <label class="form-label" for="loginUsername">اسم المستخدم</label>
                <input id="loginUsername" class="form-control mono" placeholder="اسم المستخدم" required>
              </div>
              <div class="form-group mb-4">
                <label class="form-label" for="loginPassword">كلمة المرور</label>
                <input id="loginPassword" type="password" class="form-control mono" placeholder="••••••••" required>
              </div>
              <div id="loginError" class="form-error hidden mb-4"></div>
              <div class="form-hint mb-4">
                بدون تسجيل دخول سحابي يمكنك المشاهدة فقط (قراءة). الحسابات المحلية القديمة تمنح قراءة محلية فقط.
              </div>
              <div class="flex gap-2 justify-between">
                <button type="submit" class="btn btn-primary" style="flex:1;">${icon('check', 'icon-sm')} تبديل / تسجيل الدخول</button>
                <button type="button" class="btn btn-secondary" id="logoutBtn">${icon('logout', 'icon-sm')} خروج</button>
              </div>
            </form>
          </div>
        </div>
      `;
      document.body.appendChild(modal);

      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal('globalLoginModal');
      });

      modal.querySelector('#globalLoginForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const u = modal.querySelector('#loginUsername').value;
        const p = modal.querySelector('#loginPassword').value;
        const res = await global.AuthService.login(u, p);
        const errEl = modal.querySelector('#loginError');
        if (!res.ok) {
          errEl.textContent = res.error;
          errEl.classList.remove('hidden');
          return;
        }
        errEl.classList.add('hidden');
        toast(`مرحباً ${res.user.name} (${global.APP_CONFIG.roles[res.user.role].label})`, 'success');
        closeModal('globalLoginModal');
        renderNavbar(document.body.dataset.page || 'home');
      });

      modal.querySelector('#logoutBtn').addEventListener('click', () => {
        global.AuthService.logout();
        toast('تم تسجيل الخروج بنجاح', 'info');
        closeModal('globalLoginModal');
        renderNavbar(document.body.dataset.page || 'home');
      });
    } else {
      const user = global.AuthService.getCurrentUser();
      const summary = modal.querySelector('#activeUserSummary');
      if (summary && user) {
        summary.textContent = `${user.name} — ${global.APP_CONFIG.roles[user.role]?.label || ''}`;
      }
    }
    openModal('globalLoginModal');
  }

  /* ==================== Shared Header & Footer ==================== */
  function renderNavbar(activePageId) {
    const mount = document.getElementById('appHeader');
    if (!mount) return;
    const cfg = global.APP_CONFIG;
    const user = global.AuthService.getCurrentUser();
    const initials = user ? user.name.replace(/^(د\.|أ\.|م\.)\s*/, '').trim().slice(0, 1) : 'م';
    const currentTheme = document.documentElement.getAttribute('data-theme') || 'light';

    mount.innerHTML = `
      <div class="gov-topbar">
        <div class="container">
          <div class="gov-badge">
            <span class="gov-dot"></span>
            <span>${escapeHtml(cfg.ministryName)} — ${escapeHtml(cfg.hospitalName)}</span>
          </div>
          <div class="flex items-center gap-3">
            <span>${escapeHtml(cfg.governorate)}</span>
            <span class="mono" style="opacity:0.8;">v${escapeHtml(cfg.version)}</span>
          </div>
        </div>
      </div>
      <nav class="navbar" aria-label="التنقل الرئيسي">
        <div class="container">
          <a href="index.html" class="brand">
            <img src="${cfg.logoPath}" alt="شعار ${escapeHtml(cfg.hospitalName)}" class="brand-logo">
            <div class="brand-text">
              <span class="brand-title">${escapeHtml(cfg.hospitalName)}</span>
              <span class="brand-sub">${escapeHtml(cfg.name)}</span>
            </div>
          </a>

          <div class="nav-links" id="mainNavLinks">
            ${cfg.pages.map((p) => `
              <a href="${p.href}" class="nav-link ${p.id === activePageId ? 'active' : ''}">
                ${icon(p.icon, 'icon-sm')}
                <span>${escapeHtml(p.title)}</span>
              </a>
            `).join('')}
            <a href="slides.html" class="nav-link ${activePageId === 'slides' ? 'active' : ''}">
              ${icon('slides', 'icon-sm')}
              <span>العرض</span>
            </a>
          </div>

          <div class="nav-actions">
            <button type="button" id="themeToggleBtn" class="btn btn-ghost btn-icon" aria-label="تبديل المظهر" title="تبديل المظهر">
              ${currentTheme === 'dark' ? icon('sun') : icon('moon')}
            </button>
            <button type="button" id="userAccountBtn" class="user-pill" title="إدارة الحساب والصلاحيات">
              <span class="user-avatar">${escapeHtml(initials)}</span>
              <span class="user-name">${escapeHtml(user ? user.name : 'دخول')}</span>
            </button>
            <button type="button" id="mobileMenuBtn" class="btn btn-secondary btn-icon mobile-menu-btn" aria-label="فتح القائمة" aria-expanded="false">
              ${icon('menu')}
            </button>
          </div>
        </div>
      </nav>
    `;

    mount.querySelector('#themeToggleBtn').addEventListener('click', toggleTheme);
    mount.querySelector('#userAccountBtn').addEventListener('click', openLoginModal);
    const mobileBtn = mount.querySelector('#mobileMenuBtn');
    const navLinks = mount.querySelector('#mainNavLinks');
    mobileBtn.addEventListener('click', () => {
      const isOpen = navLinks.classList.toggle('open');
      mobileBtn.setAttribute('aria-expanded', String(isOpen));
      mobileBtn.innerHTML = isOpen ? icon('close') : icon('menu');
    });
  }

  function renderFooter() {
    const mount = document.getElementById('appFooter');
    if (!mount) return;
    const cfg = global.APP_CONFIG;
    mount.innerHTML = `
      <footer class="site-footer">
        <div class="container">
          <div class="footer-grid">
            <div>
              <div class="flex items-center gap-3 mb-4">
                <img src="${cfg.logoPath}" alt="شعار ${escapeHtml(cfg.hospitalName)}" class="brand-logo" style="width:52px;height:52px;">
                <div>
                  <div class="footer-title" style="margin-bottom:2px;">${escapeHtml(cfg.hospitalName)}</div>
                  <div style="font-size:0.78rem;opacity:0.78;">${escapeHtml(cfg.ministryName)}</div>
                </div>
              </div>
              <p style="font-size:0.86rem;opacity:0.78;max-width:38ch;">
                منصة رقمية متكاملة لإدارة مخزن المستلزمات الطبية ومتابعة حركات الدخول والخروج والتقارير التحليلية ولجان الجرد الدورية بأعلى معايير الدقة والحوكمة.
              </p>
            </div>
            <div>
              <div class="footer-title">وحدات النظام</div>
              <ul class="footer-links">
                <li><a href="page1.html">دليل الأصناف والمخزون</a></li>
                <li><a href="page2.html">حركات الدخول (أذون إضافة)</a></li>
                <li><a href="page3.html">حركات الخروج (أذون صرف)</a></li>
                <li><a href="page4.html">تقارير المستلزمات والتحليلات</a></li>
                <li><a href="page5.html">الجرد الفعلي والتسويات</a></li>
              </ul>
            </div>
            <div>
              <div class="footer-title">روابط سريعة</div>
              <ul class="footer-links">
                <li><a href="index.html#services">الخدمات الرئيسية</a></li>
                <li><a href="index.html#about">عن النظام والمستشفى</a></li>
                <li><a href="index.html#contact">التواصل والدعم الفني</a></li>
                <li><a href="slides.html">العرض التنفيذي التفاعلي</a></li>
              </ul>
            </div>
            <div>
              <div class="footer-title">البيانات التقنية والجاهزية</div>
              <ul class="footer-links">
                <li>${icon('database', 'icon-sm')} جاهز لـ Firebase & PostgreSQL</li>
                <li>${icon('desktop', 'icon-sm')} متوافق مع Electron Desktop</li>
                <li>${icon('shield', 'icon-sm')} صلاحيات متعددة (RBAC)</li>
                <li>${icon('mapPin', 'icon-sm')} أجا — محافظة الدقهلية، مصر</li>
              </ul>
            </div>
          </div>
          <div class="footer-bottom">
            <span>© ${new Date().getFullYear()} ${escapeHtml(cfg.hospitalName)} — ${escapeHtml(cfg.ministryName)}. جميع الحقوق محفوظة.</span>
            <span>تطوير وفق معايير التصميم القياسية (RTL / WCAG AA / Responsive)</span>
          </div>
        </div>
      </footer>
    `;
  }

  function renderPrintHeader(docTitle) {
    const cfg = global.APP_CONFIG;
    return `
      <div class="print-header">
        <div class="flex items-center gap-3">
          <img src="${cfg.logoPath}" alt="شعار المستشفى" style="width:56px;height:56px;object-fit:contain;">
          <div>
            <div style="font-weight:800;font-size:15px;">${escapeHtml(cfg.ministryName)}</div>
            <div style="font-weight:700;font-size:14px;color:#0b6e6e;">${escapeHtml(cfg.hospitalName)}</div>
          </div>
        </div>
        <div style="text-align:left;font-size:12px;">
          <div style="font-weight:800;font-size:14px;">${escapeHtml(docTitle)}</div>
          <div>تاريخ الطباعة: ${formatDate(new Date().toISOString())}</div>
        </div>
      </div>
    `;
  }

  /* ==================== Pure Inline SVG Chart Helpers ==================== */
  function renderHorizontalBarChart(containerId, entries, options = {}) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!entries.length) {
      el.innerHTML = '<div class="empty-state" style="padding:24px;">لا توجد بيانات كافية لعرض الرسم البياني</div>';
      return;
    }
    const maxVal = Math.max(...entries.map((e) => Number(e.value || 0)), 1);
    const palette = options.colors || ['#0b6e6e', '#0f9d8a', '#2563eb', '#c89b3c', '#7c3aed', '#059669', '#d97706'];
    const formatter = options.formatter || formatNumber;

    el.innerHTML = entries.map((entry, i) => {
      const pct = Math.max(2, Math.round((Number(entry.value || 0) / maxVal) * 100));
      const color = entry.color || palette[i % palette.length];
      return `
        <div class="bar-row">
          <div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(entry.label)}">${escapeHtml(entry.label)}</div>
          <div class="bar-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
            <div class="bar-fill" style="width:${pct}%;background:${color};"></div>
          </div>
          <div style="text-align:left;font-weight:800;font-size:0.8rem;white-space:nowrap;">${escapeHtml(formatter(entry.value))}</div>
        </div>
      `;
    }).join('');
  }

  function renderDonutChart(containerId, segments, centerLabel, centerValue) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const total = segments.reduce((s, seg) => s + Number(seg.value || 0), 0) || 1;
    const radius = 64;
    const circ = 2 * Math.PI * radius;
    let offset = 0;

    const circles = segments.map((seg) => {
      const val = Number(seg.value || 0);
      const frac = val / total;
      const dash = frac * circ;
      const svgSeg = `<circle cx="90" cy="90" r="${radius}" fill="none" stroke="${seg.color}" stroke-width="22" stroke-dasharray="${dash} ${circ - dash}" stroke-dashoffset="${-offset}" transform="rotate(-90 90 90)" />`;
      offset += dash;
      return svgSeg;
    }).join('');

    const legend = segments.map((seg) => `
      <div class="flex items-center justify-between gap-3" style="font-size:0.84rem;padding:4px 0;">
        <span class="flex items-center gap-2">
          <span style="width:10px;height:10px;border-radius:3px;background:${seg.color};display:inline-block;"></span>
          <span>${escapeHtml(seg.label)}</span>
        </span>
        <strong class="mono">${formatNumber(seg.value)} (${Math.round((Number(seg.value || 0) / total) * 100)}%)</strong>
      </div>
    `).join('');

    el.innerHTML = `
      <div class="flex items-center justify-between gap-6" style="flex-wrap:wrap;justify-content:center;">
        <svg viewBox="0 0 180 180" width="180" height="180" aria-label="${escapeHtml(centerLabel)}">
          <circle cx="90" cy="90" r="${radius}" fill="none" stroke="var(--color-bg-subtle)" stroke-width="22" />
          ${circles}
          <text x="90" y="86" text-anchor="middle" fill="var(--color-text)" font-size="22" font-weight="800">${escapeHtml(centerValue)}</text>
          <text x="90" y="106" text-anchor="middle" fill="var(--color-text-muted)" font-size="11" font-weight="700">${escapeHtml(centerLabel)}</text>
        </svg>
        <div style="flex:1;min-width:190px;">${legend}</div>
      </div>
    `;
  }

  /* Global bootstrap on DOM ready */
  function initShell() {
    initTheme();
    const pageId = document.body.dataset.page || 'home';
    renderNavbar(pageId);
    renderFooter();
    if (global.FIREBASE_ADAPTER && typeof global.FIREBASE_ADAPTER.onAuthChange === 'function') {
      global.FIREBASE_ADAPTER.onAuthChange((authUser) => {
        if (!authUser && global.AuthService) {
          const current = global.AuthService.getCurrentUser();
          if (current && current.uid) {
            global.AuthService.logout();
            renderNavbar(pageId);
            setTimeout(() => openLoginModal(), 300);
          }
        }
      });
    }
    if (global.AuthService && typeof global.AuthService.validateSession === 'function') {
      global.AuthService.validateSession().then(() => {
        renderNavbar(pageId);
        if (!global.AuthService.getCurrentUser()) setTimeout(() => openLoginModal(), 300);
      });
    } else if (global.AuthService && !global.AuthService.getCurrentUser()) {
      setTimeout(() => openLoginModal(), 600);
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
        document.body.style.overflow = '';
      }
    });
  }

  document.addEventListener('DOMContentLoaded', initShell);

  global.UIService = {
    escapeHtml,
    formatNumber,
    formatCurrency,
    formatDate,
    toggleTheme,
    applyTheme,
    toast,
    openModal,
    closeModal,
    confirmDialog,
    openLoginModal,
    renderNavbar,
    renderFooter,
    renderPrintHeader,
    renderHorizontalBarChart,
    renderDonutChart,
  };
})(window);
