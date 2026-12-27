(function () {
  const PERMISSION_OPS = [
    { id: 'create', title: 'إنشاء (Create)' },
    { id: 'read', title: 'عرض (Read)' },
    { id: 'update', title: 'تعديل (Update)' },
    { id: 'delete', title: 'حذف (Delete)' },
    { id: 'save', title: 'حفظ (Save)' },
    { id: 'search', title: 'بحث (Search)' }
  ];

  const PERMS_COLLECTIONS = [
    { id: 'items', title: 'الأصناف' },
    { id: 'movements', title: 'الحركات' },
    { id: 'stocktakes', title: 'الجرد' },
    { id: 'invoices', title: 'الأذونات' },
    { id: 'requisitions', title: 'طلبات الصرف' }
  ];

  function buildPerms(fill) {
    const perms = {};
    PERMS_COLLECTIONS.forEach(function (col) {
      perms[col.id] = {};
      const value = (fill && fill[col.id]) || {};
      PERMISSION_OPS.forEach(function (op) {
        perms[col.id][op.id] = !!value[op.id];
      });
    });
    return perms;
  }

  function emptyPerms() { return buildPerms(null); }

  function fullPerms() {
    const fill = {};
    PERMS_COLLECTIONS.forEach(function (col) {
      fill[col.id] = { create: true, read: true, update: true, delete: true, save: true, search: true };
    });
    return buildPerms(fill);
  }

  function defaultPerms() {
    const fill = {};
    PERMS_COLLECTIONS.forEach(function (col) {
      fill[col.id] = { read: true, search: true };
    });
    return buildPerms(fill);
  }

  function usernameToEmail(username) {
    const normalized = String(username || '').trim().toLowerCase().replace(/\s+/g, '');
    if (!normalized) return '';
    const bytes = new TextEncoder().encode(normalized);
    let hex = '';
    bytes.forEach(function (b) { hex += b.toString(16).padStart(2, '0'); });
    return hex + '@hospital.local';
  }

  function firebaseEnabled() {
    return typeof firebase !== 'undefined' &&
      window.FirebaseConfig && window.FirebaseConfig.enabled &&
      typeof firebase.auth === 'function';
  }

  class Auth {
    constructor() {
      this.currentUser = null;
      this.isAuthenticated = false;
      this.demoUser = {
        id: 'ADMIN-001',
        username: 'admin',
        name: 'مدير النظام',
        role: 'admin',
        email: 'admin@aga-hospital.gov.sa'
      };

      const stored = localStorage.getItem('med_inv_user');
      if (stored) {
        try {
          this.currentUser = JSON.parse(stored);
          this.isAuthenticated = true;
        } catch (error) {
          localStorage.removeItem('med_inv_user');
        }
      }

      if (firebaseEnabled()) {
        firebase.auth().onAuthStateChanged(function (user) {
          if (user) {
            this.setCurrentUser(this.toAppUser(user));
            this.enrichFromProfile(this.currentUser);
          } else {
            this.currentUser = null;
            this.isAuthenticated = false;
            localStorage.removeItem('med_inv_user');
          }
        }.bind(this));
      }
    }

    toAppUser(firebaseUser) {
      return {
        id: firebaseUser.uid,
        username: firebaseUser.email || '',
        name: firebaseUser.displayName || (firebaseUser.email ? firebaseUser.email.split('@')[0] : 'مستخدم'),
        email: firebaseUser.email || '',
        role: 'user',
        status: 'active',
        permissions: null
      };
    }

    setCurrentUser(user) {
      this.currentUser = user;
      this.isAuthenticated = true;
      localStorage.setItem('med_inv_user', JSON.stringify(user));
      return user;
    }

    async enrichFromProfile(user) {
      if (!window.FirebaseDB || !user || !user.id) return user;
      try {
        const ref = window.FirebaseDB.collection('users').doc(user.id);
        const doc = await ref.get();
        if (doc.exists) {
          const profile = doc.data() || {};
          if (profile.name) user.name = profile.name;
          if (profile.username) user.username = profile.username;
          if (profile.email) user.email = profile.email;
          if (profile.role) user.role = profile.role;
          if (profile.status) user.status = profile.status;
          if (profile.permissions) user.permissions = profile.permissions;
          this.setCurrentUser(user);
        } else {
          const existing = await window.FirebaseDB.collection('users').limit(1).get();
          const isFirst = existing.empty;
          const profile = {
            uid: user.id,
            name: user.name,
            email: user.email,
            role: isFirst ? 'admin' : 'user',
            status: 'active',
            permissions: isFirst ? fullPerms() : defaultPerms(),
            createdAt: new Date().toISOString()
          };
          await ref.set(profile);
          user.role = profile.role;
          user.status = profile.status;
          user.permissions = profile.permissions;
          this.setCurrentUser(user);
        }
      } catch (error) {
        console.error('Profile load failed:', error);
      }
      return user;
    }

    authStateReady() {
      if (!firebaseEnabled()) return Promise.resolve(this.getCurrentUser());
      const auth = firebase.auth();
      return new Promise(function (resolve) {
        const unsubscribe = auth.onAuthStateChanged(function (firebaseUser) {
          unsubscribe();
          if (!firebaseUser) {
            resolve(null);
            return;
          }
          this.refreshProfile().then(resolve).catch(function () { resolve(null); });
        }.bind(this));
        setTimeout(function () {
          unsubscribe();
          resolve(this.getCurrentUser());
        }.bind(this), 10000);
      }.bind(this));
    }

    async refreshProfile() {
      if (!firebaseEnabled()) return this.getCurrentUser();
      const firebaseUser = firebase.auth().currentUser;
      if (!firebaseUser) return null;
      const user = this.toAppUser(firebaseUser);
      if (this.currentUser && this.currentUser.permissions) {
        user.permissions = this.currentUser.permissions;
        user.role = this.currentUser.role;
        user.name = this.currentUser.name;
      }
      this.setCurrentUser(user);
      return this.enrichFromProfile(user);
    }

    async login(username, password) {
      if (firebaseEnabled()) {
        try {
          const loginId = String(username || '').trim();
          const email = loginId.includes('@') ? loginId.toLowerCase() : usernameToEmail(loginId);
          const credential = await firebase.auth().signInWithEmailAndPassword(email, password);
          let user = this.setCurrentUser(this.toAppUser(credential.user));
          user = await this.enrichFromProfile(user);
          if (user.status === 'disabled') {
            await firebase.auth().signOut();
            this.currentUser = null;
            this.isAuthenticated = false;
            localStorage.removeItem('med_inv_user');
            return { success: false, message: 'الحساب معطل — تواصل مع مسؤول النظام' };
          }
          return { success: true, user: this.currentUser };
        } catch (error) {
          console.error('Firebase login failed:', error);
          const messages = {
            'auth/configuration-not-found': 'تسجيل الدخول بالبريد غير مفعّل — فعّل Email/Password من Firebase Console ← Authentication ← Sign-in method',
            'auth/operation-not-allowed': 'تسجيل الدخول بالبريد غير مفعّل — فعّل Email/Password من Firebase Console ← Authentication ← Sign-in method',
            'auth/invalid-email': 'البريد الإلكتروني غير صالح',
            'auth/user-disabled': 'الحساب معطل — تواصل مع مسؤول النظام',
            'auth/too-many-requests': 'محاولات كثيرة جدًا — انتظر قليلًا ثم حاول مرة أخرى',
            'auth/network-request-failed': 'فشل الاتصال بالإنترنت — تحقق من الاتصال (وافتح الصفحة عبر http://localhost وليس file://)'
          };
          return { success: false, message: messages[error.code] || 'اسم المستخدم أو كلمة المرور غير صحيحة' };
        }
      }

      if (username === 'admin' && password === 'admin123') {
        return { success: true, user: this.setCurrentUser({ ...this.demoUser }) };
      }
      return { success: false, message: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
    }

    async logout() {
      if (firebaseEnabled()) {
        try {
          await firebase.auth().signOut();
        } catch (error) {
          console.error('Firebase logout failed:', error);
        }
      }
      this.currentUser = null;
      this.isAuthenticated = false;
      localStorage.removeItem('med_inv_user');
    }

    hasPermission(collection, operation) {
      const user = this.getCurrentUser();
      if (!user) return false;
      if (!firebaseEnabled()) return true;
      if (user.role === 'admin') return true;
      if (!user.permissions) return false;
      const perms = user.permissions[collection];
      return !!(perms && perms[operation]);
    }

    getCurrentUser() {
      if (!this.currentUser) {
        const stored = localStorage.getItem('med_inv_user');
        if (stored) {
          try {
            this.currentUser = JSON.parse(stored);
            this.isAuthenticated = true;
          } catch (error) {
            localStorage.removeItem('med_inv_user');
          }
        }
      }
      return this.currentUser;
    }

    isLoggedIn() {
      return !!this.getCurrentUser();
    }

    requireAuth() {
      if (!this.isLoggedIn()) {
        window.location.href = 'login.html';
        return false;
      }
      return true;
    }
  }

  Auth.usernameToEmail = usernameToEmail;
  Auth.PERMISSIONS = PERMISSION_OPS;
  Auth.COLLECTIONS = PERMS_COLLECTIONS;
  Auth.emptyPerms = emptyPerms;
  Auth.fullPerms = fullPerms;
  Auth.defaultPerms = defaultPerms;

  const authInstance = new Auth();
  authInstance.usernameToEmail = usernameToEmail;
  authInstance.PERMISSIONS = PERMISSION_OPS;
  authInstance.COLLECTIONS = PERMS_COLLECTIONS;
  authInstance.emptyPerms = emptyPerms;
  authInstance.fullPerms = fullPerms;
  authInstance.defaultPerms = defaultPerms;
  window.Auth = authInstance;
})();
