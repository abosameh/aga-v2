(function () {
  function render() {
    const btn = document.getElementById('admin-panel-btn');
    if (!btn) return;
    const user = window.Auth && window.Auth.getCurrentUser ? window.Auth.getCurrentUser() : null;
    const label = btn.querySelector('.admin-panel-name');
    if (user && (user.name || user.username)) {
      if (label) label.textContent = user.name || user.username;
      btn.title = 'لوحة الإدارة — ' + (user.name || user.username);
    } else if (label) {
      label.textContent = 'الإدارة';
    }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    render();
    if (window.Auth && window.Auth.authStateReady) {
      try { await window.Auth.authStateReady(); } catch (e) { /* ignore */ }
      render();
    }
  });
})();
