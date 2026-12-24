/* ==========================================================================
   Firebase Configuration Placeholder
   Replace with your actual Firebase project config from the Firebase Console.
   To enable: uncomment the initialization code and add your config object.
   ========================================================================== */

// Example config structure (replace with your own values):
// const firebaseConfig = {
//   apiKey: "YOUR_API_KEY",
//   authDomain: "your-project.firebaseapp.com",
//   projectId: "your-project",
//   storageBucket: "your-project.appspot.com",
//   messagingSenderId: "YOUR_SENDER_ID",
//   appId: "YOUR_APP_ID"
// };

// Initialize Firebase (when SDK is added via <script> tag):
// if (typeof firebase !== 'undefined') {
//   firebase.initializeApp(firebaseConfig);
//   const db = firebase.firestore();
//   window.FirebaseDB = db;
// }

// Export placeholder for future integration
window.FirebaseConfig = {
  enabled: false,
  collections: {
    items: 'items',
    movements: 'movements',
    stocktakes: 'stocktakes',
    users: 'users'
  }
};