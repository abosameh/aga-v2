/**
 * وحدة لوحة الإدارة (admin.html)
 * - إدارة المستخدمين والصلاحيات التفصيلية (إضافة، تعديل، تفعيل/تعطيل، حذف)
 * - ربط ومزامنة قاعدة بيانات Firebase Firestore للنشر على GitHub Pages
 * - عرض سجل النشاط والأحداث
 */
(function () {
  'use strict';

  const { icon } = window.UI_ICONS;
  const { escapeHtml, formatNumber, formatDate, toast, openModal, closeModal, confirmDialog } = window.UIService;

  const state = {
    activeTab: 'users',
    userSearch: '',
    roleFilter: '',
    eventSearch: '',
  };

  function hydrateIcons() {
    document.querySelectorAll('[data-icon]').forEach((el) => {
      el.innerHTML = icon(el.dataset.icon);
    });
  }

  function canManage() {
    return window.AuthService.hasPermission('canManageUsers');
  }

  let savingUserToCloud = false;

  function setCloudStatus(elementId, kind, message) {
    const el = document.getElementById(elementId);
    if (!el) return;
    el.hidden = !message;
    el.className = 'admin-cloud-status' + (kind ? ' save-status-' + kind : '');
    el.textContent = message || '';
  }

  async function awaitCloudResult(res) {
    if (!res || !res.cloud || typeof res.cloud.then !== 'function') {
      return { ok: false, error: 'لم يتم بدء الحفظ السحابي' };
    }
    return res.cloud;
  }

  function reportCloudResult(okMessage, localOnlyPrefix, result) {
    if (result && result.ok) {
      setCloudStatus('admin-cloud-status', 'ok', okMessage);
      setCloudStatus('user-save-status', 'ok', okMessage);
    } else {
      setCloudStatus('admin-cloud-status', 'error', `${localOnlyPrefix}: ${(result && result.error) || 'خطأ غير معروف'}`);
      setCloudStatus('user-save-status', 'error', `${localOnlyPrefix}: ${(result && result.error) || 'خطأ غير معروف'}`);
    }
    return Boolean(result && result.ok);
  }

  function renderKpis() {
    const users = window.AuthService.getUsers();
    const active = users.filter((u) => u.active !== false).length;
    const admins = users.filter((u) => u.role === 'admin').length;
    const fb = window.FIREBASE_ADAPTER.getSettings();
    const fbConfigured = fb.enabled && window.FIREBASE_ADAPTER.isConfigured(fb);

    document.getElementById('kpiTotalUsers').textContent = formatNumber(users.length);
    document.getElementById('kpiActiveUsers').textContent = formatNumber(active);
    document.getElementById('kpiAdminsCount').textContent = formatNumber(admins);

    const statusEl = document.getElementById('kpiFirebaseStatus');
    const metaEl = document.getElementById('kpiFirebaseMeta');
    const badgeEl = document.getElementById('fbStatusBadge');
    if (fbConfigured) {
      statusEl.textContent = 'متصل بالسحابة';
      metaEl.textContent = `مشروع: ${fb.config.projectId}`;
      if (badgeEl) {
        badgeEl.className = 'badge badge-success';
        badgeEl.textContent = `متصل (${fb.config.projectId})`;
      }
    } else {
      statusEl.textContent = 'وضع محلي';
      metaEl.textContent = 'جاهز للربط عبر GitHub Pages';
      if (badgeEl) {
        badgeEl.className = 'badge badge-neutral';
        badgeEl.textContent = 'غير متصل (محلي)';
      }
    }

    const banner = document.getElementById('adminAccessBanner');
    if (banner) banner.style.display = canManage() ? 'none' : 'block';
  }

  function renderPermPills(perms) {
    const list = [
      { key: 'canEdit', label: 'تعديل' },
      { key: 'canDelete', label: 'حذف' },
      { key: 'canReconcile', label: 'جرد' },
      { key: 'canManageUsers', label: 'إدارة' },
    ];
    return list.map((p) => {
      const on = Boolean(perms && perms[p.key]);
      return `<span class="badge ${on ? 'badge-success' : 'badge-neutral'}" style="font-size:0.72rem;opacity:${on ? '1' : '0.45'};">${p.label}</span>`;
    }).join(' ');
  }

  function renderUsers() {
    const users = window.AuthService.getUsers();
    const q = state.userSearch.trim().toLowerCase();
    const filtered = users.filter((u) => {
      if (state.roleFilter && u.role !== state.roleFilter) return false;
      if (q) {
        const hay = `${u.name} ${u.username} ${u.title || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    document.getElementById('usersResultCount').textContent = `${formatNumber(filtered.length)} مستخدم`;
    const tbody = document.getElementById('usersTableBody');
    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state">${icon('user', 'icon-lg')}<div class="mt-4 fw-bold">لا توجد حسابات مطابقة للبحث</div></div></td></tr>`;
      return;
    }

    const roles = window.APP_CONFIG.roles || {};
    const cur = window.AuthService.getCurrentUser();
    tbody.innerHTML = filtered.map((u) => {
      const roleLabel = (roles[u.role] && roles[u.role].label) || u.role;
      const isSelf = cur && (cur.id === u.id || cur.username === u.username);
      return `
        <tr>
          <td>
            <div class="fw-bold">${escapeHtml(u.name)} ${isSelf ? '<span class="badge badge-info" style="font-size:0.7rem;">الحساب الحالي</span>' : ''}</div>
            <div class="text-muted" style="font-size:0.76rem;">${escapeHtml(u.title || '—')}</div>
          </td>
          <td class="mono fw-bold">${escapeHtml(u.username)}</td>
          <td><span class="badge badge-neutral">${escapeHtml(roleLabel)}</span></td>
          <td><div class="flex gap-1" style="flex-wrap:wrap;">${renderPermPills(u.permissions)}</div></td>
          <td>
            <span class="badge ${u.active !== false ? 'badge-success' : 'badge-danger'}">
              <span class="badge-dot"></span>${u.active !== false ? 'نشط' : 'معطّل'}
            </span>
          </td>
          <td class="no-print">
            <div class="row-actions">
              <button type="button" class="btn btn-secondary btn-icon btn-sm" data-action="edit-user" data-id="${escapeHtml(u.id)}" title="تعديل الصلاحيات والبيانات">${icon('edit', 'icon-sm')}</button>
              <button type="button" class="btn btn-secondary btn-icon btn-sm" data-action="toggle-user" data-id="${escapeHtml(u.id)}" title="${u.active !== false ? 'تعطيل الحساب' : 'تفعيل الحساب'}">${icon(u.active !== false ? 'lock' : 'checkCircle', 'icon-sm')}</button>
              <button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-action="delete-user" data-id="${escapeHtml(u.id)}" title="حذف المستخدم" ${isSelf ? 'disabled' : ''}>${icon('trash', 'icon-sm')}</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function renderEvents() {
    const events = window.AnalyticsService.getEvents();
    const q = state.eventSearch.trim().toLowerCase();
    const filtered = events.filter((ev) => {
      if (!q) return true;
      return `${ev.action} ${ev.entity} ${ev.details} ${ev.actor}`.toLowerCase().includes(q);
    });

    document.getElementById('eventsResultCount').textContent = `${formatNumber(filtered.length)} حدث`;
    const tbody = document.getElementById('eventsTableBody');
    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="5"><div class="empty-state">${icon('clock', 'icon-lg')}<div class="mt-4 fw-bold">لا توجد أحداث مسجلة</div></div></td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.slice(0, 120).map((ev) => `
      <tr>
        <td class="mono" style="font-size:0.78rem;">${formatDate(ev.timestamp)}</td>
        <td><span class="badge badge-info">${escapeHtml(ev.action)}</span></td>
        <td class="fw-bold">${escapeHtml(ev.entity)}</td>
        <td>${escapeHtml(ev.details)}</td>
        <td>${escapeHtml(ev.actor || 'النظام')}</td>
      </tr>
    `).join('');
  }

  function populateFirebaseForm() {
    const s = window.FIREBASE_ADAPTER.getSettings();
    const c = s.config || {};
    document.getElementById('fbApiKey').value = c.apiKey && !String(c.apiKey).startsWith('YOUR_') ? c.apiKey : '';
    document.getElementById('fbProjectId').value = c.projectId || '';
    document.getElementById('fbAuthDomain').value = c.authDomain || '';
    document.getElementById('fbStorageBucket').value = c.storageBucket || '';
    document.getElementById('fbSenderId').value = c.messagingSenderId && !String(c.messagingSenderId).startsWith('YOUR_') ? c.messagingSenderId : '';
    document.getElementById('fbAppId').value = c.appId && !String(c.appId).startsWith('YOUR_') ? c.appId : '';
    document.getElementById('fbEnabled').checked = Boolean(s.enabled);
    document.getElementById('fbAutoSync').checked = s.autoSync !== false;
  }

  function applyRolePermissionsToForm(role) {
    const perms = window.AuthService.defaultPermissionsForRole(role);
    document.getElementById('permCanEdit').checked = perms.canEdit;
    document.getElementById('permCanDelete').checked = perms.canDelete;
    document.getElementById('permCanReconcile').checked = perms.canReconcile;
    document.getElementById('permCanManageUsers').checked = perms.canManageUsers;
  }

  function openAddUserModal() {
    if (!canManage()) {
      toast('إضافة المستخدمين متاحة لمدير النظام فقط', 'warning');
      return;
    }
    document.getElementById('userForm').reset();
    setCloudStatus('user-save-status', null, '');
    document.getElementById('userIdField').value = '';
    document.getElementById('userRoleField').value = 'storekeeper';
    document.getElementById('userActiveField').checked = true;
    document.getElementById('userPassReq').style.display = '';
    document.getElementById('userPassHint').style.display = 'none';
    document.getElementById('userModalTitle').innerHTML = `${icon('plus')} إضافة مستخدم جديد`;
    applyRolePermissionsToForm('storekeeper');
    openModal('userModal');
  }

  function openEditUserModal(id) {
    if (!canManage()) {
      toast('تعديل الصلاحيات متاح لمدير النظام فقط', 'warning');
      return;
    }
    const u = window.AuthService.getUserById(id);
    if (!u) return;
    setCloudStatus('user-save-status', null, '');
    document.getElementById('userIdField').value = u.id;
    document.getElementById('userFullNameField').value = u.name;
    document.getElementById('userUsernameField').value = u.username;
    document.getElementById('userTitleField').value = u.title || '';
    document.getElementById('userPasswordField').value = '';
    document.getElementById('userRoleField').value = u.role;
    document.getElementById('userActiveField').checked = u.active !== false;
    document.getElementById('userPassReq').style.display = 'none';
    document.getElementById('userPassHint').style.display = 'block';
    document.getElementById('permCanEdit').checked = Boolean(u.permissions && u.permissions.canEdit);
    document.getElementById('permCanDelete').checked = Boolean(u.permissions && u.permissions.canDelete);
    document.getElementById('permCanReconcile').checked = Boolean(u.permissions && u.permissions.canReconcile);
    document.getElementById('permCanManageUsers').checked = Boolean(u.permissions && u.permissions.canManageUsers);
    document.getElementById('userModalTitle').innerHTML = `${icon('edit')} تعديل بيانات وصلاحيات: ${escapeHtml(u.name)}`;
    openModal('userModal');
  }

  async function handleSaveUser(e) {
    e.preventDefault();
    if (savingUserToCloud) return;
    if (!canManage()) {
      toast('صلاحية إدارة المستخدمين مطلوبة', 'warning');
      return;
    }
    const id = document.getElementById('userIdField').value.trim();
    const name = document.getElementById('userFullNameField').value.trim();
    const username = document.getElementById('userUsernameField').value.trim();
    const title = document.getElementById('userTitleField').value.trim();
    const password = document.getElementById('userPasswordField').value;
    const role = document.getElementById('userRoleField').value;
    const active = document.getElementById('userActiveField').checked;
    const permissions = {
      canEdit: document.getElementById('permCanEdit').checked,
      canDelete: document.getElementById('permCanDelete').checked,
      canReconcile: document.getElementById('permCanReconcile').checked,
      canManageUsers: document.getElementById('permCanManageUsers').checked,
    };

    const res = id
      ? window.AuthService.updateUser(id, { name, username, title, password, role, active, permissions })
      : await window.AuthService.addUser({ name, username, title, password, role, active, permissions });

    if (!res.ok) {
      toast(res.error || 'تعذّر حفظ المستخدم', 'error');
      return;
    }
    setCloudStatus('user-save-status', 'pending', 'جارٍ حفظ المستخدم في Firestore…');
    setCloudStatus('admin-cloud-status', 'pending', 'جارٍ حفظ المستخدم في Firestore…');
    savingUserToCloud = true;
    let cloudResult;
    try { cloudResult = await awaitCloudResult(res); }
    finally { savingUserToCloud = false; }
    const okMessage = id
      ? `✓ تم تحديث بيانات وصلاحيات المستخدم ${name} بنجاح في Firestore`
      : `✓ تمت إضافة المستخدم ${name} بنجاح في Firestore`;
    const cloudOk = reportCloudResult(okMessage, 'حُفظ المستخدم محليًا فقط — تعذّر الحفظ في Firestore', cloudResult);
    closeModal('userModal');
    if (cloudOk) {
      toast(id ? 'تم تحديث بيانات وصلاحيات المستخدم' : 'تمت إضافة المستخدم بنجاح', 'success');
    } else {
      toast(`حُفظ محليًا فقط — تعذّر الحفظ في Firestore: ${(cloudResult && cloudResult.error) || 'خطأ غير معروف'}`, 'error', 5000);
    }
    render();
  }

  async function handleToggleUser(id) {
    if (savingUserToCloud) return;
    if (!canManage()) {
      toast('صلاحية إدارة المستخدمين مطلوبة', 'warning');
      return;
    }
    const u = window.AuthService.getUserById(id);
    if (!u) return;
    const res = window.AuthService.updateUser(id, { active: u.active === false });
    if (!res.ok) {
      toast(res.error, 'error');
      return;
    }
    setCloudStatus('admin-cloud-status', 'pending', 'جارٍ حفظ حالة المستخدم في Firestore…');
    savingUserToCloud = true;
    let cloudResult;
    try { cloudResult = await awaitCloudResult(res); }
    finally { savingUserToCloud = false; }
    const cloudOk = reportCloudResult(
      `✓ تم ${res.user.active ? 'تفعيل' : 'تعطيل'} حساب ${res.user.name} بنجاح في Firestore`,
      'حُدّث المستخدم محليًا فقط — تعذّر الحفظ في Firestore',
      cloudResult
    );
    toast(res.user.active ? `تم تفعيل حساب ${res.user.name}` : `تم تعطيل حساب ${res.user.name}`, cloudOk ? 'info' : 'error');
    if (!cloudOk) toast(`تعذّر الحفظ في Firestore: ${(cloudResult && cloudResult.error) || 'خطأ غير معروف'}`, 'error', 5000);
    render();
  }

  async function handleDeleteUser(id) {
    if (!canManage()) {
      toast('حذف المستخدمين متاح لمدير النظام فقط', 'warning');
      return;
    }
    const u = window.AuthService.getUserById(id);
    if (!u) return;
    const ok = await confirmDialog({
      title: 'حذف حساب مستخدم',
      message: `هل أنت متأكد من حذف حساب "${u.name}" (${u.username}) نهائياً؟`,
      confirmText: 'حذف نهائي',
      danger: true,
    });
    if (!ok) return;
    if (savingUserToCloud) return;
    const res = window.AuthService.removeUser(id);
    if (!res.ok) {
      toast(res.error, 'error');
      return;
    }
    setCloudStatus('admin-cloud-status', 'pending', 'جارٍ حذف المستخدم من Firestore…');
    savingUserToCloud = true;
    let cloudResult;
    try { cloudResult = await awaitCloudResult(res); }
    finally { savingUserToCloud = false; }
    const cloudOk = reportCloudResult(
      `✓ تم حذف المستخدم ${u.name} (${u.username}) من Firestore بنجاح`,
      'حُذف المستخدم محليًا فقط — تعذّر الحذف من Firestore',
      cloudResult
    );
    toast(cloudOk ? 'تم حذف المستخدم بنجاح' : `حُذف محليًا فقط — تعذّر الحذف من Firestore: ${(cloudResult && cloudResult.error) || 'خطأ غير معروف'}`, cloudOk ? 'info' : 'error', cloudOk ? 3000 : 5000);
    render();
  }

  function readFirebaseFormValues() {
    const projectId = document.getElementById('fbProjectId').value.trim();
    return {
      enabled: document.getElementById('fbEnabled').checked,
      autoSync: document.getElementById('fbAutoSync').checked,
      config: {
        apiKey: document.getElementById('fbApiKey').value.trim(),
        projectId,
        authDomain: document.getElementById('fbAuthDomain').value.trim() || (projectId ? `${projectId}.firebaseapp.com` : ''),
        storageBucket: document.getElementById('fbStorageBucket').value.trim() || (projectId ? `${projectId}.appspot.com` : ''),
        messagingSenderId: document.getElementById('fbSenderId').value.trim(),
        appId: document.getElementById('fbAppId').value.trim(),
      },
    };
  }

  async function handleSaveFirebase(e) {
    e.preventDefault();
    if (!canManage()) {
      toast('تعديل إعدادات Firebase متاح لمدير النظام فقط', 'warning');
      return;
    }
    const settings = readFirebaseFormValues();
    window.FIREBASE_ADAPTER.saveSettings(settings);
    if (!settings.enabled) {
      toast('تم حفظ الإعدادات وإيقاف المزامنة السحابية (وضع محلي)', 'info');
      renderKpis();
      return;
    }
    toast('جاري الاتصال بـ Firebase Firestore...', 'info', 2000);
    const res = await window.FIREBASE_ADAPTER.testConnection();
    if (!res.ok) {
      toast(`فشل الاتصال: ${res.error}`, 'error', 5000);
    } else {
      toast(`تم الاتصال بنجاح بمشروع ${res.projectId} (${res.latencyMs}ms)`, 'success', 4000);
      try {
        const pushRes = await window.FIREBASE_ADAPTER.pushAllLocalToCloud();
        if (pushRes && pushRes.ok) {
          toast(`تم رفع ${formatNumber(pushRes.count)} سجل محلي إلى Firestore بنجاح`, 'success', 4500);
        }
      } catch (err) {
        toast(`تم الاتصال، لكن فشل رفع البيانات المحلية: ${err.message}`, 'warning', 5000);
      }
    }
    renderKpis();
  }

  async function handlePushToCloud() {
    if (!canManage()) { toast('متاح لمدير النظام فقط', 'warning'); return; }
    toast('جاري رفع البيانات المحلية إلى Firebase...', 'info', 2500);
    try {
      const res = await window.FIREBASE_ADAPTER.pushAllLocalToCloud();
      if (!res.ok) { toast(res.error || 'فشل الرفع', 'error'); return; }
      toast(`تم رفع ${formatNumber(res.count)} سجل إلى Firestore بنجاح`, 'success', 4500);
    } catch (err) {
      toast(`خطأ أثناء الرفع: ${err.message}`, 'error', 5000);
    }
  }

  async function handlePullFromCloud() {
    if (!canManage()) { toast('متاح لمدير النظام فقط', 'warning'); return; }
    toast('جاري جلب البيانات من Firebase...', 'info', 2500);
    try {
      const res = await window.FIREBASE_ADAPTER.pullAllCloudToLocal();
      if (!res.ok) { toast(res.error || 'فشل الجلب', 'error'); return; }
      toast(`تم جلب ${formatNumber(res.count)} سجل من Firestore وتحديث النظام`, 'success', 4500);
      render();
    } catch (err) {
      toast(`خطأ أثناء الجلب: ${err.message}`, 'error', 5000);
    }
  }

  async function handleCopyConfigSnippet() {
    const snippet = window.FIREBASE_ADAPTER.generateConfigFileContent(readFirebaseFormValues());
    try {
      await navigator.clipboard.writeText(snippet);
      toast('تم نسخ إعدادات Firebase — ألصقها في js/firebase-config.js', 'success');
    } catch {
      toast('تعذّر النسخ التلقائي — تأكد من صلاحية الحافظة', 'warning');
    }
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll('#adminTabs .tab-btn').forEach((btn) => {
      const active = btn.dataset.tab === tabId;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.getElementById('tabPanelUsers').style.display = tabId === 'users' ? '' : 'none';
    document.getElementById('tabPanelFirebase').style.display = tabId === 'firebase' ? '' : 'none';
    document.getElementById('tabPanelEvents').style.display = tabId === 'events' ? '' : 'none';
    render();
  }

  function render() {
    renderKpis();
    if (state.activeTab === 'users') renderUsers();
    if (state.activeTab === 'events') renderEvents();
  }

  document.addEventListener('DOMContentLoaded', () => {
    hydrateIcons();
    populateFirebaseForm();

    document.getElementById('adminTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tab]');
      if (btn) switchTab(btn.dataset.tab);
    });

    document.getElementById('addUserBtn').addEventListener('click', openAddUserModal);
    document.getElementById('userForm').addEventListener('submit', handleSaveUser);
    document.getElementById('userRoleField').addEventListener('change', (e) => applyRolePermissionsToForm(e.target.value));
    document.getElementById('adminBackupBtn').addEventListener('click', () => {
      window.StorageService.exportBackupJSON();
      toast('تم تصدير النسخة الاحتياطية JSON', 'success');
    });

    document.getElementById('userSearchInput').addEventListener('input', (e) => { state.userSearch = e.target.value; renderUsers(); });
    document.getElementById('userRoleFilter').addEventListener('change', (e) => { state.roleFilter = e.target.value; renderUsers(); });
    document.getElementById('eventSearchInput').addEventListener('input', (e) => { state.eventSearch = e.target.value; renderEvents(); });

    document.getElementById('usersTableBody').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'edit-user') openEditUserModal(btn.dataset.id);
      if (btn.dataset.action === 'toggle-user') handleToggleUser(btn.dataset.id);
      if (btn.dataset.action === 'delete-user') handleDeleteUser(btn.dataset.id);
    });

    document.getElementById('firebaseConfigForm').addEventListener('submit', handleSaveFirebase);
    document.getElementById('fbPushBtn').addEventListener('click', handlePushToCloud);
    document.getElementById('fbPullBtn').addEventListener('click', handlePullFromCloud);
    document.getElementById('fbCopySnippetBtn').addEventListener('click', handleCopyConfigSnippet);

    document.getElementById('userModal').addEventListener('click', (e) => {
      if (e.target.id === 'userModal') closeModal('userModal');
    });

    render();
  });
})();
