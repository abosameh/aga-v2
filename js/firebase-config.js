(function () {
  const firebaseConfig = {
    apiKey: 'AIzaSyCpSzW0ouPcPa03lUXQ6FJ2e7_f_z9QTVU',
    authDomain: 'medical-inventory-aga.firebaseapp.com',
    projectId: 'medical-inventory-aga',
    storageBucket: 'medical-inventory-aga.firebasestorage.app',
    messagingSenderId: '89475791552',
    appId: '1:89475791552:web:5a48ca93e5c90914a0cb25'
  };

  const configured = !!(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

  window.FirebaseConfig = {
    enabled: false,
    config: firebaseConfig,
    collections: {
      items: 'items',
      movements: 'movements',
      stocktakes: 'stocktakes',
      invoices: 'invoices',
      requisitions: 'requisitions',
      users: 'users'
    }
  };

  if (!configured || typeof firebase === 'undefined') return;

  try {
    firebase.initializeApp(firebaseConfig);
    window.FirebaseDB = firebase.firestore();
    window.FirebaseConfig.enabled = true;
  } catch (error) {
    console.error('Firebase init failed:', error);
  }
})();
