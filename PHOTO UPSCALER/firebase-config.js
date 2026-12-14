// Copy the Firebase web app settings from Firebase Console > Project settings > Your apps.
// The web API key and reCAPTCHA site key are public identifiers, not server secrets.
// Never put Gemini or Google Text-to-Speech secret keys in this file.
window.ZIYA_FIREBASE_CONFIG = {
  apiKey: "REPLACE_WITH_FIREBASE_WEB_API_KEY",
  authDomain: "REPLACE_WITH_PROJECT_ID.firebaseapp.com",
  projectId: "REPLACE_WITH_PROJECT_ID",
  storageBucket: "REPLACE_WITH_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "REPLACE_WITH_SENDER_ID",
  appId: "REPLACE_WITH_WEB_APP_ID",
  recaptchaSiteKey: "REPLACE_WITH_RECAPTCHA_V3_SITE_KEY"
};
