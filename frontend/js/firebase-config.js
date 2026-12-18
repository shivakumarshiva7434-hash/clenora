window.HKP_CONFIG = {
  apiKey: "AIzaSyASKzo-Cw9XNpyPtAINjxTc-QwVV9f8B28",
  authDomain: "housekeeping-635c2.firebaseapp.com",
  projectId: "housekeeping-635c2",
  storageBucket: "housekeeping-635c2.firebasestorage.app",
  messagingSenderId: "759483992528",
  appId: "1:759483992528:web:b3c55f5dec8aca6c2d11d5",
  measurementId: "G-QC29G8HEVJ"
};

if (window.firebase && window.firebase.initializeApp) {
  if (!firebase.apps.length) firebase.initializeApp(window.HKP_CONFIG);
  if (firebase.analytics) firebase.analytics();
  window.HKP_FIREBASE_READY = true;
}
