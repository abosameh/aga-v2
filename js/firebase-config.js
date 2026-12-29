/**
 * محول الربط السحابي مع Firebase Firestore (جاهز للنشر على GitHub Pages)
 * ---------------------------------------------------------------------
 * يدعم طريقتين للتشغيل على GitHub Pages:
 * 1. الإعداد المباشر من لوحة الإدارة (admin.html) مع الحفظ في المتصفح واختبار الاتصال والمزامنة الفورية.
 * 2. تعديل قيم config أدناه وتفعيل enabled: true ورفع الملف إلى مستودع GitHub Pages ليعمل تلقائياً لكل الأجهزة.
 */
(function (global) {
  'use strict';

  const DEFAULT_CONFIG = {
    enabled: true,
    autoSync: true,
    config: {
      apiKey: 'AIzaSyCpSzW0ouPcPa03lUXQ6FJ2e7_f_z9QTVU',
      authDomain: 'medical-inventory-aga.firebaseapp.com',
      projectId: 'medical-inventory-aga',
      storageBucket: 'medical-inventory-aga.firebasestorage.app',
      messagingSenderId: '89475791552',
      appId: '1:89475791552:web:5a48ca93e5c90914a0cb25',
    },
  };

  const COLLECTIONS = {
    items: 'inventory_items',
    inbound: 'inbound_movements',
    outbound: 'outbound_movements',
    reports: 'saved_reports',
    audits: 'inventory_audits',
    messages: 'contact_messages',
    events: 'audit_events',
    users: 'hospital_users',
    requisitions: 'disbursement_vouchers',
    invoices: 'inbound_vouchers',
  };

  let dbInstance = null;
  let sdkLoadPromise = null;

  function getCfgKey() {
    return (global.APP_CONFIG && global.APP_CONFIG.storageKeys && global.APP_CONFIG.storageKeys.firebaseCfg) || 'aga_hms_v2_firebase_cfg';
  }

  function getSettings() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(getCfgKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          enabled: Boolean(parsed.enabled),
          autoSync: parsed.autoSync !== false,
          config: { ...DEFAULT_CONFIG.config, ...(parsed.config || {}) },
        };
      }
    } catch {
      // ignore
    }
    return {
      enabled: DEFAULT_CONFIG.enabled,
      autoSync: DEFAULT_CONFIG.autoSync,
      config: { ...DEFAULT_CONFIG.config },
    };
  }

  function saveSettings(next) {
    const merged = {
      enabled: Boolean(next.enabled),
      autoSync: next.autoSync !== false,
      config: { ...DEFAULT_CONFIG.config, ...(next.config || {}) },
    };
    if (global.localStorage) {
      global.localStorage.setItem(getCfgKey(), JSON.stringify(merged));
    }
    dbInstance = null;
    dbInitPromise = null;
    return merged;
  }

  function isConfigured(cfg) {
    const c = (cfg && cfg.config) || getSettings().config;
    return Boolean(c && c.apiKey && c.projectId && !String(c.apiKey).startsWith('YOUR_'));
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (typeof document === 'undefined') {
        reject(new Error('DOM unavailable'));
        return;
      }
      const existing = Array.from(document.querySelectorAll('script')).find((s) => s.src === src);
      if (existing) {
        if (existing.dataset.loaded === '1') { resolve(); return; }
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => { s.dataset.loaded = '1'; resolve(); };
      s.onerror = () => reject(new Error(`تعذّر تحميل مكتبة Firebase: ${src}`));
      document.head.appendChild(s);
    });
  }

  let dbInitPromise = null;

  async function ensureSdkLoaded() {
    if (global.firebase && global.firebase.firestore) return global.firebase;
    if (!sdkLoadPromise) {
      sdkLoadPromise = (async () => {
        await loadScript('https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js');
        await loadScript('https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore-compat.js');
        await loadScript('https://www.gstatic.com/firebasejs/10.13.2/firebase-auth-compat.js');
        return global.firebase;
      })().catch((err) => {
        sdkLoadPromise = null;
        throw err;
      });
    }
    return sdkLoadPromise;
  }

  async function signInWithPassword(email, password) {
    try {
      const fb = await ensureSdkLoaded();
      const auth = fb.auth();
      const cred = await auth.signInWithEmailAndPassword(email, password);
      return { ok: true, uid: cred.user.uid };
    } catch (err) {
      return { ok: false, error: (err && err.code) || (err && err.message) || 'تعذّر تسجيل الدخول' };
    }
  }

  async function signOut() {
    try {
      if (global.firebase && global.firebase.auth) await global.firebase.auth().signOut();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  function currentAuthUser() {
    try {
      if (!global.firebase || !global.firebase.auth) return null;
      const user = global.firebase.auth().currentUser;
      return user ? { uid: user.uid, email: user.email || '' } : null;
    } catch (err) {
      return null;
    }
  }

  async function waitForAuthUser(timeoutMs = 4000) {
    try {
      const fb = await ensureSdkLoaded();
      return await new Promise((resolve) => {
        let done = false;
        let unsub = null;
        const finish = (u) => {
          if (done) return;
          done = true;
          try { if (unsub) unsub(); } catch (e) {}
          resolve(u ? { uid: u.uid, email: u.email || '' } : null);
        };
        unsub = fb.auth().onAuthStateChanged(finish, () => finish(null));
        setTimeout(() => {
          let current = null;
          try { current = fb.auth().currentUser; } catch (e) {}
          finish(current);
        }, timeoutMs);
      });
    } catch (err) {
      return null;
    }
  }

  async function onAuthChange(callback) {
    try {
      const fb = await ensureSdkLoaded();
      return fb.auth().onAuthStateChanged((user) => {
        callback(user ? { uid: user.uid, email: user.email || '' } : null);
      });
    } catch (err) {
      return null;
    }
  }

  async function createAuthUser(email, password) {
    try {
      const settings = getSettings();
      if (!settings.enabled || !isConfigured(settings)) return { ok: false, error: 'Firebase غير مفعّل أو غير مُعدّ' };
      const fb = await ensureSdkLoaded();
      const secondaryName = `admin-create-${Date.now()}`;
      const secondary = fb.initializeApp(settings.config, secondaryName);
      try {
        const cred = await secondary.auth().createUserWithEmailAndPassword(email, password);
        return { ok: true, uid: cred.user.uid };
      } finally {
        await secondary.delete().catch(() => {});
      }
    } catch (err) {
      return { ok: false, error: (err && err.code) || (err && err.message) || 'تعذّر إنشاء المستخدم' };
    }
  }

  async function getDocument(collectionKey, id) {
    const colName = COLLECTIONS[collectionKey] || collectionKey;
    const db = await init();
    if (!db) return null;
    const snap = await db.collection(colName).doc(String(id)).get();
    return snap.exists ? { id: snap.id, ...snap.data() } : null;
  }

  async function init() {
    const settings = getSettings();
    if (!settings.enabled || !isConfigured(settings)) return null;
    if (dbInstance) return dbInstance;
    if (dbInitPromise) return dbInitPromise;

    dbInitPromise = (async () => {
      const fb = await ensureSdkLoaded();
      let app;
      if (fb.apps && fb.apps.length) {
        const existing = fb.apps.find((a) => a.options && a.options.projectId === settings.config.projectId);
        app = existing || fb.initializeApp(settings.config, `aga-${Date.now()}`);
      } else {
        app = fb.initializeApp(settings.config);
      }
      const db = app.firestore();
      try {
        await db.enablePersistence({ synchronizeTabs: true });
      } catch (err) {
        console.warn('Firestore persistence unavailable (continuing in-memory):', err && err.message);
      }
      dbInstance = db;
      return dbInstance;
    })().catch((err) => {
      dbInitPromise = null;
      throw err;
    });
    return dbInitPromise;
  }

  function isReady() {
    const settings = getSettings();
    return Boolean(settings.enabled && settings.autoSync && isConfigured(settings) && dbInstance);
  }

  async function testConnection() {
    const settings = getSettings();
    if (!isConfigured(settings)) {
      return { ok: false, error: 'يرجى إدخال بيانات مشروع Firebase (apiKey و projectId على الأقل)' };
    }
    const started = Date.now();
    try {
      const prevEnabled = settings.enabled;
      if (!prevEnabled) saveSettings({ ...settings, enabled: true });
      const db = await init();
      await db.collection(COLLECTIONS.items).limit(1).get();
      const latencyMs = Date.now() - started;
      return { ok: true, latencyMs, projectId: settings.config.projectId };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'تعذّر الاتصال بـ Firebase Firestore' };
    }
  }

  async function listCollection(collectionKey, options = {}) {
    const colName = COLLECTIONS[collectionKey] || collectionKey;
    const db = await init();
    if (!db) throw new Error('Firebase adapter is disabled.');
    let query = db.collection(colName);
    if (options.where) {
      const [field, op, value] = options.where;
      query = query.where(field, op, value);
    }
    if (options.orderBy) query = query.orderBy(options.orderBy, options.orderDir || 'asc');
    if (options.limit) query = query.limit(options.limit);
    const snapshot = await query.get();
    return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  async function upsertDocument(collectionKey, id, payload) {
    const colName = COLLECTIONS[collectionKey] || collectionKey;
    const db = await init();
    if (!db) return null;
    const clean = JSON.parse(JSON.stringify(payload));
    await db.collection(colName).doc(String(id)).set(clean, { merge: true });
    return { id, ...clean };
  }

  async function saveDocument(collectionKey, id, payload) {
    const settings = getSettings();
    if (!settings.enabled) return { ok: false, disabled: true, error: 'خدمة Firestore غير مفعّلة في الإعدادات' };
    if (!isConfigured(settings)) return { ok: false, disabled: true, error: 'Firebase غير مُعدّ (apiKey/projectId مفقود)' };
    try {
      const result = await upsertDocument(collectionKey, id, payload);
      if (!result) return { ok: false, disabled: true, error: 'تعذّر تهيئة اتصال Firestore' };
      return { ok: true, id: result.id };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  async function removeDocument(collectionKey, id) {
    const settings = getSettings();
    if (!settings.enabled) return { ok: false, disabled: true, error: 'خدمة Firestore غير مفعّلة في الإعدادات' };
    if (!isConfigured(settings)) return { ok: false, disabled: true, error: 'Firebase غير مُعدّ (apiKey/projectId مفقود)' };
    try {
      const result = await deleteDocument(collectionKey, id);
      if (!result) return { ok: false, disabled: true, error: 'تعذّر تهيئة اتصال Firestore' };
      return { ok: true, id };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  async function saveDocumentsBatch(entries) {
    const settings = getSettings();
    if (!settings.enabled) return { ok: false, disabled: true, error: 'خدمة Firestore غير مفعّلة في الإعدادات' };
    if (!isConfigured(settings)) return { ok: false, disabled: true, error: 'Firebase غير مُعدّ (apiKey/projectId مفقود)' };
    try {
      const db = await init();
      if (!db) return { ok: false, disabled: true, error: 'تعذّر تهيئة اتصال Firestore' };
      const list = Array.isArray(entries) ? entries : [];
      for (let i = 0; i < list.length; i += 400) {
        const batch = db.batch();
        list.slice(i, i + 400).forEach((entry) => {
          const colName = COLLECTIONS[entry.collection] || entry.collection;
          batch.set(db.collection(colName).doc(String(entry.id)), JSON.parse(JSON.stringify(entry.payload)), { merge: true });
        });
        await batch.commit();
      }
      return { ok: true, count: list.length };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  async function uploadVoucherImage(path, dataUrl) {
    const settings = getSettings();
    if (!settings.enabled) return { ok: false, disabled: true, error: 'خدمة Firestore غير مفعّلة في الإعدادات' };
    if (!isConfigured(settings)) return { ok: false, disabled: true, error: 'Firebase غير مُعدّ (apiKey/projectId مفقود)' };
    try {
      const fb = await ensureSdkLoaded();
      if (!fb.storage) await loadScript('https://www.gstatic.com/firebasejs/10.13.2/firebase-storage-compat.js');
      const db = await init();
      if (!db) return { ok: false, disabled: true, error: 'تعذّر تهيئة اتصال Firebase' };
      const ref = fb.storage().ref().child(path);
      await ref.putString(dataUrl, 'data_url');
      const url = await ref.getDownloadURL();
      return { ok: true, path, url };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  async function deleteDocument(collectionKey, id) {
    const colName = COLLECTIONS[collectionKey] || collectionKey;
    const db = await init();
    if (!db) return null;
    await db.collection(colName).doc(String(id)).delete();
    return true;
  }

  async function pushAllLocalToCloud() {
    const db = await init();
    if (!db) return { ok: false, error: 'Firebase غير مفعّل' };
    const keys = ['items', 'inbound', 'outbound', 'reports', 'audits', 'events'];
    let total = 0;

    for (const k of keys) {
      const rows = global.StorageService ? global.StorageService.getAll(k) : [];
      const colName = COLLECTIONS[k];
      for (let i = 0; i < rows.length; i += 400) {
        const batch = db.batch();
        rows.slice(i, i + 400).forEach((row) => {
          const ref = db.collection(colName).doc(String(row.id));
          batch.set(ref, JSON.parse(JSON.stringify(row)), { merge: true });
          total++;
        });
        await batch.commit();
      }
    }

    // Sync users too
    if (global.APP_CONFIG && global.APP_CONFIG.storageKeys && global.localStorage) {
      const rawUsers = global.localStorage.getItem(global.APP_CONFIG.storageKeys.users || 'aga_hms_v2_users');
      const users = rawUsers ? JSON.parse(rawUsers) : [];
      if (users.length) {
        const batch = db.batch();
        users.forEach((u) => {
          batch.set(db.collection(COLLECTIONS.users).doc(String(u.id)), JSON.parse(JSON.stringify(u)), { merge: true });
          total++;
        });
        await batch.commit();
      }
    }

    return { ok: true, count: total };
  }

  async function pullAllCloudToLocal() {
    const db = await init();
    if (!db) return { ok: false, error: 'Firebase غير مفعّل' };
    const keys = ['items', 'inbound', 'outbound', 'reports', 'audits', 'events'];
    let total = 0;

    for (const k of keys) {
      const docs = await listCollection(k);
      if (docs.length && global.APP_CONFIG && global.APP_CONFIG.storageKeys[k]) {
        global.localStorage.setItem(global.APP_CONFIG.storageKeys[k], JSON.stringify(docs));
        total += docs.length;
      }
    }

    const userDocs = await listCollection('users');
    if (userDocs.length && global.APP_CONFIG && global.APP_CONFIG.storageKeys) {
      const usersKey = global.APP_CONFIG.storageKeys.users || 'aga_hms_v2_users';
      let localUsers = [];
      try { localUsers = JSON.parse(global.localStorage.getItem(usersKey) || '[]'); } catch (e) { localUsers = []; }
      const mergedUsers = userDocs.map((cloudUser) => {
        if (cloudUser.pass) return cloudUser;
        const local = localUsers.find((u) => u.id === cloudUser.id || u.username === cloudUser.username);
        return local && local.pass ? { ...cloudUser, pass: local.pass } : cloudUser;
      });
      global.localStorage.setItem(usersKey, JSON.stringify(mergedUsers));
      total += mergedUsers.length;
    }

    return { ok: true, count: total };
  }

  function generateConfigFileContent(settings) {
    const s = settings || getSettings();
    return `// انسخ هذه القيم داخل js/firebase-config.js في مستودع GitHub Pages لربط جميع الأجهزة تلقائياً:\n` +
      `const DEFAULT_CONFIG = ${JSON.stringify({ enabled: true, autoSync: s.autoSync, config: s.config }, null, 2)};\n`;
  }

  // تهيئة تلقائية في الخلفية إذا كان Firebase مفعّلاً ومعدّاً
  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
      const s = getSettings();
      if (s.enabled && isConfigured(s)) {
        init().catch((err) => console.warn('Firebase background init skipped:', err.message));
      }
    });
  }

  global.FIREBASE_ADAPTER = {
    get enabled() { return getSettings().enabled; },
    get config() { return getSettings().config; },
    collections: COLLECTIONS,
    getSettings,
    saveSettings,
    isConfigured,
    isReady,
    init,
    testConnection,
    listCollection,
    upsertDocument,
    saveDocument,
    saveDocumentsBatch,
    uploadVoucherImage,
    signInWithPassword,
    signOut,
    currentAuthUser,
    waitForAuthUser,
    onAuthChange,
    createAuthUser,
    getDocument,
    removeDocument,
    deleteDocument,
    pushAllLocalToCloud,
    pullAllCloudToLocal,
    generateConfigFileContent,
  };
})(window);
