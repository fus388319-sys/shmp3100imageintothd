# Ziya Call Assistant

Native Android app built with Kotlin and Jetpack Compose. It provides Firebase account setup, user-owned settings backup, an in-app AI support chat, a cloud voice picker, and opt-in Android call screening.

## What works and what requires setup

- The home, account, chat, voice-picker, call-screening, and permission flows are implemented in the app.
- Firebase accounts, phone verification, settings backup, support chat, AI responses, and cloud voice playback need a Firebase project and server configuration.
- Call screening requires Android 10+ and the user must grant Ziya the call-screening role. Contact lookup is optional and requires the contacts permission. The optional blocklist is off until the user adds numbers and enables it.
- The Android public call-screening API does not provide call audio. Recording is therefore unavailable in this implementation; it is not attempted through hidden APIs or workarounds. The app does not silently answer calls or send messages.
- The voice list comes from Google Cloud Text-to-Speech and the app reports the actual number available. It cannot guarantee 100+ voices for every language or region. Voice output and Gemini responses incur provider usage and may require a billing-enabled Google Cloud project.
- Server functions cap AI replies at 40 per account per UTC day and speech synthesis at 100 requests per account per UTC day to limit accidental or abusive costs.
- Registration sends an email verification link; phone verification is completed from the Account screen using Firebase SMS verification.

## Firebase and cloud setup

1. Create a Firebase project. Register the Android app with application ID `com.ziya.callassistant` and add its `google-services.json` to `app/`.
2. Register a **Web app** in the same Firebase project. Copy its public web configuration into `web/firebase-config.js`; replace the placeholder values and set `recaptchaSiteKey` to the reCAPTCHA v3 site key registered for Firebase App Check. These client identifiers are public, but Gemini and Text-to-Speech API keys must never be placed in this file.
3. Enable Email/Password, Google, and Phone sign-in in Firebase Authentication, add the Hosting domain to Authorized domains, configure allowed SMS regions, and enable email-enumeration protection. Create a Firestore database, initialize Cloud Storage, and enable Cloud Functions.
4. Configure Firebase App Check for Android release with Play Integrity and for the web app with reCAPTCHA v3. Register the site key/secret pair in Firebase Console. For local Android testing, use the Firebase App Check debug provider and register its debug token; do not ship a debug token.
5. Enable the Google Generative Language API and Cloud Text-to-Speech API in the Google Cloud project linked to Firebase. Use a restricted server key with only the required APIs.
6. Install the Firebase CLI, sign in, select your project, and set server-side secrets from the project root:

   ```powershell
   firebase use --add
   firebase functions:secrets:set GEMINI_API_KEY
   firebase functions:secrets:set GOOGLE_TTS_API_KEY
   ```

7. Install and deploy the online account portal, Functions, and Firestore rules:

   ```powershell
   cd functions
   npm install
   cd ..
   firebase deploy --only hosting,firestore:rules,storage,functions
   ```

   The portal and image upscaler are hosted from `web/`. Serve them over HTTPS; browser authentication and phone verification will not work from a `file://` URL. Firebase Cloud Storage requires the Blaze plan and may incur storage/download charges. The Storage rules restrict image access to the signed-in user's own path, with a 100 MB per-file limit. Cloud Functions deployment and AI/TTS usage may also require billing.

The desktop preview `ziya-desktop-preview.html` is intentionally local and non-persistent. Use the hosted `web/` portal for real online sign-in, email/password recovery, optional SMS phone verification, profile backup/restore, and configured support chat. A Firebase project, its web app configuration, reCAPTCHA App Check setup, and the Firebase CLI deployment are required before the account can be used online.

## Browser image upscaler

The image upscaler is available at `/upscaler.html` on the same hosted site. For local use, double-click `Run Upscaler.bat`; it serves the `web/` folder from localhost and opens the page. Do not open `web/upscaler.html` directly as a file, because browsers block its background-removal worker on the `file://` origin. The upscaler accepts JPG, PNG, WebP, and AVIF images up to 25 MB and 40 megapixels, then resizes them in the browser to a 4K (3840 px) or 8K (7680 px) longest edge. Sign in with Google or an email/password account to save originals and generated images to your private Firebase Storage path; saved files can be deleted from the gallery. No mailbox is created by the app: Google sign-in uses an existing Google account, while email/password creates a Firebase account for an email address.

Background removal runs locally with the ISNet general-use ONNX model and ONNX Runtime Web. The first removal downloads the runtime and a quantized model from jsDelivr and Hugging Face; the photo itself is not sent to either service. The model is Apache-2.0 licensed and ONNX Runtime Web is MIT licensed. Firebase account configuration and Cloud Storage setup are required before cloud saving works. Standard Canvas resizing is not AI super-resolution and cannot reconstruct missing image detail.

## Android build

Install JDK 17 and Android SDK 36, open this folder in Android Studio (or use the Gradle wrapper), and sync the project. For a local debug APK use `.\gradlew.bat :app:assembleDebug`; for Play Store outputs use `.\gradlew.bat :app:bundleRelease` and `.\gradlew.bat :app:assembleRelease` after configuring your own release signing key. Never commit signing keys or passwords. A successful build alone does not publish the app; complete Play Console, privacy policy, data-safety, and permission declarations separately.

## Privacy and safety

- Contact names are looked up on-device and are not sent to Firebase or AI services.
- Only the user's submitted chat text is sent to Gemini. If spoken replies are enabled, assistant reply text is also sent to Cloud Text-to-Speech.
- Firestore rules scope profile, preferences, and support messages to the signed-in user; callable functions require Firebase Authentication and App Check.
- The app does not upload call logs, phone numbers from screened calls, recordings, or contacts. Review provider terms, privacy disclosures, consent requirements, and applicable law before release.
- Account deletion requires recent email/password authentication and removes the user's Firestore profile and chat before deleting the Firebase Auth account.
