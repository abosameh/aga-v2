/**
 * خدمة إدارة المستخدمين والصلاحيات (Authentication & RBAC)
 * تدعم إضافة المستخدمين، تعديل صلاحياتهم التفصيلية، تفعيل/تعطيل الحسابات،
 * والمزامنة السحابية مع Firebase Firestore عند تفعيلها.
 */
(function (global) {
  'use strict';

  const DEFAULT_USERS = [
    { id: 'USR-ADMIN', username: 'admin', pass: 'admin123', name: 'د. محمد عبدالله', role: 'admin', title: 'مدير مخزن المستلزمات', active: true },
    { id: 'USR-STORE', username: 'store', pass: 'store123', name: 'أ. محمود عبدالرحمن', role: 'storekeeper', title: 'أمين المخزن الرئيسي', active: true },
    { id: 'USR-AUDIT', username: 'audit', pass: 'audit123', name: 'د. سارة السيد', role: 'auditor', title: 'رئيس لجنة الجرد', active: true },
    { id: 'USR-VIEWER', username: 'viewer', pass: 'view123', name: 'أ. هبة علي', role: 'viewer', title: 'متابع تقارير', active: true },
  ];

  function getSessionKey() {
    return global.APP_CONFIG.storageKeys.session;
  }

  function getUsersKey() {
    return global.APP_CONFIG.storageKeys.users || 'aga_hms_v2_users';
  }

  function defaultPermissionsForRole(role) {
    const r = (global.APP_CONFIG.roles && global.APP_CONFIG.roles[role]) || {};
    return {
      canEdit: Boolean(r.canEdit),
      canDelete: Boolean(r.canDelete),
      canReconcile: Boolean(r.canReconcile),
      canManageUsers: Boolean(r.canManageUsers),
    };
  }

  function normalizeUserRecord(u) {
    const role = (global.APP_CONFIG.roles && global.APP_CONFIG.roles[u.role]) ? u.role : 'viewer';
    return {
      id: u.id || `USR-${String(u.username || Date.now()).toUpperCase()}`,
      username: String(u.username || '').trim().toLowerCase(),
      pass: String(u.pass || ''),
      name: String(u.name || '').trim(),
      title: String(u.title || '').trim(),
      role,
      active: u.active !== false,
      permissions: {
        ...defaultPermissionsForRole(role),
        ...(u.permissions || {}),
      },
      createdAt: u.createdAt || new Date().toISOString(),
      updatedAt: u.updatedAt || new Date().toISOString(),
    };
  }

  function readStoredUsers() {
    try {
      const raw = global.localStorage.getItem(getUsersKey());
      if (!raw) {
        const seeded = DEFAULT_USERS.map(normalizeUserRecord);
        global.localStorage.setItem(getUsersKey(), JSON.stringify(seeded));
        return seeded;
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length ? parsed.map(normalizeUserRecord) : DEFAULT_USERS.map(normalizeUserRecord);
    } catch {
      return DEFAULT_USERS.map(normalizeUserRecord);
    }
  }

  function writeStoredUsers(users) {
    const normalized = users.map(normalizeUserRecord);
    global.localStorage.setItem(getUsersKey(), JSON.stringify(normalized));
    return normalized;
  }

  function getUsers() {
    return readStoredUsers().map(({ pass, ...safe }) => safe);
  }

  function getUserById(id) {
    return readStoredUsers().find((u) => u.id === id) || null;
  }

  function cloudSaveUser(record) {
    const adapter = global.FIREBASE_ADAPTER;
    if (!adapter || typeof adapter.saveDocument !== 'function') {
      return Promise.resolve({ ok: false, disabled: true, error: 'خدمة Firestore غير متاحة' });
    }
    const { pass, ...cloudRecord } = record;
    return adapter.saveDocument('users', record.id, { ...cloudRecord, hasPassword: Boolean(pass) });
  }

  function cloudDeleteUser(id) {
    const adapter = global.FIREBASE_ADAPTER;
    if (!adapter || typeof adapter.removeDocument !== 'function') {
      return Promise.resolve({ ok: false, disabled: true, error: 'خدمة Firestore غير متاحة' });
    }
    return adapter.removeDocument('users', id);
  }

  function addUser({ username, password, name, title, role, permissions, active = true }) {
    const cleanUsername = String(username || '').trim().toLowerCase();
    if (!cleanUsername || cleanUsername.length < 3) {
      return { ok: false, error: 'اسم المستخدم يجب أن يكون 3 أحرف على الأقل' };
    }
    if (!name || String(name).trim().length < 2) {
      return { ok: false, error: 'يرجى إدخال الاسم الكامل للمستخدم' };
    }
    if (!password || String(password).length < 4) {
      return { ok: false, error: 'كلمة المرور يجب أن تكون 4 أحرف على الأقل' };
    }
    const users = readStoredUsers();
    if (users.some((u) => u.username === cleanUsername)) {
      return { ok: false, error: 'اسم المستخدم مسجل بالفعل، اختر اسماً آخر' };
    }
    const adapter = global.FIREBASE_ADAPTER;
    if (adapter && typeof adapter.createAuthUser === 'function') {
      return (async () => {
        const authRes = await adapter.createAuthUser(authEmailForUsername(cleanUsername), String(password));
        if (!authRes || !authRes.ok) {
          return { ok: false, error: `تعذّر إنشاء حساب Firebase: ${(authRes && authRes.error) || 'خطأ غير معروف'}` };
        }
        const created = normalizeUserRecord({
          id: authRes.uid,
          username: cleanUsername,
          pass: String(password),
          name: String(name).trim(),
          title: String(title || '').trim(),
          role: role || 'viewer',
          active: Boolean(active),
          permissions: permissions || defaultPermissionsForRole(role || 'viewer'),
        });
        users.push(created);
        writeStoredUsers(users);
        const cloud = cloudSaveUser(created);
        if (global.AnalyticsService) {
          global.AnalyticsService.trackEvent('إضافة مستخدم', 'الإدارة', `${created.name} (${created.username})`);
        }
        const { pass, ...safe } = created;
        return { ok: true, user: safe, cloud };
      })();
    }
    const created = normalizeUserRecord({
      id: `USR-${Date.now().toString(36).toUpperCase()}`,
      username: cleanUsername,
      pass: String(password),
      name: String(name).trim(),
      title: String(title || '').trim(),
      role: role || 'viewer',
      active: Boolean(active),
      permissions: permissions || defaultPermissionsForRole(role || 'viewer'),
    });
    users.push(created);
    writeStoredUsers(users);
    const cloud = cloudSaveUser(created);
    if (global.AnalyticsService) {
      global.AnalyticsService.trackEvent('إضافة مستخدم', 'الإدارة', `${created.name} (${created.username})`);
    }
    const { pass, ...safe } = created;
    return { ok: true, user: safe, cloud };
  }

  function updateUser(id, patch) {
    const users = readStoredUsers();
    const idx = users.findIndex((u) => u.id === id);
    if (idx === -1) return { ok: false, error: 'المستخدم غير موجود' };

    const target = users[idx];
    const nextUsername = patch.username !== undefined ? String(patch.username).trim().toLowerCase() : target.username;
    if (!nextUsername || nextUsername.length < 3) {
      return { ok: false, error: 'اسم المستخدم غير صالح' };
    }
    if (users.some((u, i) => i !== idx && u.username === nextUsername)) {
      return { ok: false, error: 'اسم المستخدم مستخدم لحساب آخر' };
    }

    const updated = normalizeUserRecord({
      ...target,
      ...patch,
      id: target.id,
      username: nextUsername,
      pass: patch.password ? String(patch.password) : target.pass,
      permissions: patch.permissions ? { ...target.permissions, ...patch.permissions } : target.permissions,
      updatedAt: new Date().toISOString(),
    });
    users[idx] = updated;
    writeStoredUsers(users);

    // تحديث الجلسة الحالية إن كان المستخدم يعدّل حسابه
    const cur = getCurrentUser();
    if (cur && (cur.id === updated.id || cur.username === updated.username)) {
      const nextSession = {
        ...cur,
        id: updated.id,
        username: updated.username,
        name: updated.name,
        role: updated.role,
        title: updated.title,
        permissions: updated.permissions,
      };
      global.localStorage.setItem(getSessionKey(), JSON.stringify(nextSession));
    }

    const cloud = cloudSaveUser(updated);
    if (global.AnalyticsService) {
      global.AnalyticsService.trackEvent('تحديث صلاحيات', 'الإدارة', `${updated.name} (${updated.role})`);
    }
    const { pass, ...safe } = updated;
    return { ok: true, user: safe, cloud };
  }

  function removeUser(id) {
    const users = readStoredUsers();
    const target = users.find((u) => u.id === id);
    if (!target) return { ok: false, error: 'المستخدم غير موجود' };

    const cur = getCurrentUser();
    if (cur && (cur.id === target.id || cur.username === target.username)) {
      return { ok: false, error: 'لا يمكنك حذف الحساب المسجل الدخول به حالياً' };
    }
    const remainingAdmins = users.filter((u) => u.id !== id && u.role === 'admin' && u.active);
    if (target.role === 'admin' && remainingAdmins.length === 0) {
      return { ok: false, error: 'يجب الإبقاء على مدير نظام نشط واحد على الأقل' };
    }

    writeStoredUsers(users.filter((u) => u.id !== id));
    const cloud = cloudDeleteUser(id);
    if (global.AnalyticsService) {
      global.AnalyticsService.trackEvent('حذف مستخدم', 'الإدارة', target.name);
    }
    return { ok: true, cloud };
  }

  function authEmailForUsername(username) {
    return `${String(username || '').trim().toLowerCase()}@aga.local`;
  }

  function saveSession(session) {
    global.localStorage.setItem(getSessionKey(), JSON.stringify(session));
    if (global.AnalyticsService) {
      global.AnalyticsService.trackEvent('تسجيل دخول', 'المصادقة', `${session.name} (${session.role})`);
    }
    return { ok: true, user: session };
  }

  function getCurrentUser() {
    try {
      const raw = global.localStorage.getItem(getSessionKey());
      if (!raw) return null;
      const session = JSON.parse(raw);
      const live = readStoredUsers().find((u) => u.username === session.username);
      if (live && !session.uid) {
        return {
          ...session,
          id: live.id,
          name: live.name,
          role: live.role,
          title: live.title,
          permissions: live.permissions,
        };
      }
      return session;
    } catch {
      return null;
    }
  }

  function loginLocal(cleanUser, password, readOnly = false) {
    const match = readStoredUsers().find((u) => u.username === cleanUser && u.pass === String(password || ''));
    if (!match) {
      return { ok: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
    }
    if (match.active === false) {
      return { ok: false, error: 'هذا الحساب معطّل من قبل مدير النظام' };
    }
    return saveSession({
      id: match.id,
      username: match.username,
      name: match.name,
      role: match.role,
      title: match.title,
      permissions: match.permissions,
      localOnly: Boolean(readOnly),
      loginAt: new Date().toISOString(),
    });
  }

  function login(username, password) {
    const cleanUser = String(username || '').trim().toLowerCase();
    const adapter = global.FIREBASE_ADAPTER;
    if (adapter && typeof adapter.signInWithPassword === 'function' && typeof adapter.getDocument === 'function') {
      return (async () => {
        const fbRes = await adapter.signInWithPassword(authEmailForUsername(cleanUser), String(password || ''));
        if (fbRes && fbRes.ok) {
          let doc = null;
          try { doc = await adapter.getDocument('users', fbRes.uid); } catch (e) { doc = null; }
          if (doc && doc.active === false) {
            await adapter.signOut();
            return { ok: false, error: 'هذا الحساب معطّل من قبل مدير النظام' };
          }
          if (!doc) {
            await adapter.signOut();
            return { ok: false, error: 'حسابك غير مفعّل بعد في النظام — تواصل مع مدير المخزن' };
          }
          return saveSession({
            id: doc.id || fbRes.uid,
            uid: fbRes.uid,
            username: doc.username || cleanUser,
            name: doc.name || cleanUser,
            role: doc.role || 'viewer',
            title: doc.title || '',
            permissions: { ...defaultPermissionsForRole(doc.role || 'viewer'), ...(doc.permissions || {}) },
            loginAt: new Date().toISOString(),
          });
        }
        return loginLocal(cleanUser, password, true);
      })();
    }
    return loginLocal(cleanUser, password, false);
  }

  function logout() {
    const user = getCurrentUser();
    if (user && global.AnalyticsService) {
      global.AnalyticsService.trackEvent('تسجيل خروج', 'المصادقة', user.name);
    }
    global.localStorage.removeItem(getSessionKey());
    if (global.FIREBASE_ADAPTER && typeof global.FIREBASE_ADAPTER.signOut === 'function') {
      global.FIREBASE_ADAPTER.signOut();
    }
  }

  async function validateSession() {
    const session = getCurrentUser();
    if (!session) return null;
    const adapter = global.FIREBASE_ADAPTER;
    if (!adapter || typeof adapter.waitForAuthUser !== 'function') return session;
    const authUser = await adapter.waitForAuthUser(4000);
    if (!authUser) {
      if (!session.localOnly) global.localStorage.removeItem(getSessionKey());
      return session.localOnly ? session : null;
    }
    if (session.localOnly) return session;
    if (!session.uid || session.uid !== authUser.uid) {
      global.localStorage.removeItem(getSessionKey());
      return null;
    }
    return session;
  }

  function hasPermission(perm) {
    const user = getCurrentUser();
    if (!user || user.localOnly) return false;
    if (user.permissions && Object.prototype.hasOwnProperty.call(user.permissions, perm)) {
      return Boolean(user.permissions[perm]);
    }
    const roleCfg = global.APP_CONFIG.roles[user.role];
    return roleCfg ? Boolean(roleCfg[perm]) : false;
  }

  global.AuthService = {
    get DEMO_USERS() {
      return getUsers();
    },
    getUsers,
    getUserById,
    addUser,
    updateUser,
    removeUser,
    defaultPermissionsForRole,
    authEmailForUsername,
    getCurrentUser,
    validateSession,
    login,
    logout,
    hasPermission,
  };
})(window);
