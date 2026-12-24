/* ==========================================================================
   Authentication Placeholder
   Ready for integration with Firebase Auth or a backend API.
   Currently uses a simple in-memory demo user.
   ========================================================================== */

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
  }

  login(username, password) {
    // Demo authentication - replace with Firebase Auth or API call
    if (username === 'admin' && password === 'admin123') {
      this.currentUser = this.demoUser;
      this.isAuthenticated = true;
      localStorage.setItem('med_inv_user', JSON.stringify(this.currentUser));
      return { success: true, user: this.currentUser };
    }
    return { success: false, message: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
  }

  logout() {
    this.currentUser = null;
    this.isAuthenticated = false;
    localStorage.removeItem('med_inv_user');
  }

  getCurrentUser() {
    if (!this.currentUser) {
      const stored = localStorage.getItem('med_inv_user');
      if (stored) {
        this.currentUser = JSON.parse(stored);
        this.isAuthenticated = true;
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

window.Auth = new Auth();