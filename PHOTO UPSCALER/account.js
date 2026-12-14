(() => {
  const config = window.ZIYA_FIREBASE_CONFIG;
  const requiredConfig = ["apiKey", "authDomain", "projectId", "messagingSenderId", "appId"];
  const configured = config
    && requiredConfig.every(key => typeof config[key] === "string"
      && config[key].length > 0
      && !config[key].startsWith("REPLACE_WITH_"));

  const authView = document.getElementById("auth-view");
  const accountView = document.getElementById("account-view");
  const setupNotice = document.getElementById("setup-notice");
  const connection = document.getElementById("connection-state");
  const authForm = document.getElementById("auth-form");
  const authStatus = document.getElementById("auth-status");
  const profileStatus = document.getElementById("profile-status");
  const backupStatus = document.getElementById("backup-status");
  const chatStatus = document.getElementById("chat-status");
  const authSubmit = document.getElementById("auth-submit");
  const modeToggle = document.getElementById("mode-toggle");
  const registerFields = document.getElementById("register-fields");
  const consentRow = document.getElementById("consent-row");
  const consent = document.getElementById("privacy-consent");
  const tabs = [...document.querySelectorAll(".tab")];
  const panels = {
    profile: document.getElementById("profile-panel"),
    chat: document.getElementById("chat-panel")
  };
  let registering = false;
  let auth;
  let db;
  let functions;
  let appCheckReady = false;
  let unsubscribeMessages;
  let confirmationResult;
  let recaptchaVerifier;

  function setStatus(element, message, error = false) {
    element.textContent = message || "";
    element.classList.toggle("error", Boolean(error));
  }

  function friendlyError(error) {
    const messages = {
      "auth/email-already-in-use": "An account already uses this email. Sign in instead.",
      "auth/invalid-email": "Enter a valid email address.",
      "auth/weak-password": "Choose a password with at least 6 characters.",
      "auth/invalid-credential": "The email or password is not correct.",
      "auth/user-disabled": "This account is disabled. Contact support.",
      "auth/too-many-requests": "Too many attempts. Wait a little and try again.",
      "auth/operation-not-allowed": "Enable Email/Password sign-in in Firebase Authentication.",
      "auth/unauthorized-domain": "Add this website's hostname to Firebase Authentication's authorized domains.",
      "auth/network-request-failed": "Network request failed. Check your connection and try again.",
      "permission-denied": "Firebase denied this request. Check Firestore rules and account permissions.",
      "functions/failed-precondition": "This online service is not configured yet. Check Firebase Functions and provider secrets.",
      "functions/unauthenticated": "Sign in again before using this service.",
      "functions/resource-exhausted": "The daily usage limit was reached. Try again later.",
      "functions/unavailable": "The online service is temporarily unavailable."
    };
    return messages[error && error.code] || (error && error.message) || "Something went wrong. Please try again.";
  }

  function setConnection(text, online = false) {
    connection.lastChild.textContent = text;
    connection.classList.toggle("online", online);
  }

  function setMode(isRegistering) {
    registering = isRegistering;
    document.getElementById("auth-kicker").textContent = registering ? "CREATE YOUR ACCOUNT" : "WELCOME BACK";
    document.getElementById("auth-title").textContent = registering ? "Create your Ziya account" : "Sign in to Ziya";
    document.getElementById("auth-subtitle").textContent = registering
      ? "Save your profile and preferences securely online."
      : "Your account keeps your assistant settings in sync.";
    authSubmit.textContent = registering ? "Create account" : "Sign in";
    modeToggle.textContent = registering ? "I already have an account" : "Create an account";
    registerFields.hidden = !registering;
    consentRow.hidden = !registering;
    document.getElementById("first-name").required = registering;
    document.getElementById("last-name").required = registering;
    document.getElementById("phone").required = registering;
    consent.required = registering;
    authSubmit.disabled = !configured || (registering && !consent.checked);
    document.getElementById("password").autocomplete = registering ? "new-password" : "current-password";
    document.getElementById("password-hint").textContent = registering ? "At least 6 characters." : "Enter your account password.";
  }

  function showTab(name) {
    tabs.forEach(tab => tab.classList.toggle("active", tab.dataset.tab === name));
    Object.entries(panels).forEach(([key, panel]) => panel.classList.toggle("active", key === name));
    if (name === "chat" && auth && auth.currentUser) startMessageListener(auth.currentUser.uid);
  }

  function profileReference(uid) {
    return db.collection("users").doc(uid);
  }

  function readProfileFields() {
    return {
      firstName: document.getElementById("profile-first-name").value.trim(),
      lastName: document.getElementById("profile-last-name").value.trim(),
      phone: document.getElementById("profile-phone").value.trim(),
      company: document.getElementById("profile-company").value.trim()
    };
  }

  function populateProfile(data, user) {
    document.getElementById("welcome-title").textContent = `Welcome${data.firstName ? `, ${data.firstName}` : ""}`;
    document.getElementById("profile-first-name").value = data.firstName || "";
    document.getElementById("profile-last-name").value = data.lastName || "";
    document.getElementById("profile-phone").value = user.phoneNumber || data.phone || "";
    document.getElementById("profile-phone").disabled = Boolean(user.phoneNumber);
    document.getElementById("profile-company").value = data.company || "";
    document.getElementById("profile-email").value = user.email || "";
    document.getElementById("avatar").textContent = (data.firstName || user.email || "Z").charAt(0).toUpperCase();
    document.getElementById("voice-select").value = data.voiceName || "en-US-Studio-O";
    document.getElementById("speak-replies").checked = data.speakReplies !== false;
    const verified = user.emailVerified;
    const emailBadge = document.getElementById("email-badge");
    emailBadge.textContent = verified ? "Email verified" : "Email not verified";
    emailBadge.classList.toggle("pending", !verified);
    document.getElementById("verification-label").textContent = verified
      ? "Your email is verified for account recovery."
      : "Check your inbox to secure account recovery.";
    document.getElementById("verify-email").hidden = verified;
    const phoneVerified = Boolean(user.phoneNumber);
    document.getElementById("phone-status").textContent = phoneVerified
      ? "This account has a verified phone number."
      : "Add a number and verify it by SMS.";
    document.getElementById("send-phone-code").hidden = phoneVerified;
    document.getElementById("phone-code").hidden = !confirmationResult;
    document.getElementById("confirm-phone-code").hidden = !confirmationResult;
  }

  async function loadProfile(user) {
    const snapshot = await profileReference(user.uid).get();
    const data = snapshot.exists ? snapshot.data() : {};
    populateProfile(data, user);
    setStatus(profileStatus, "");
  }

  async function saveProfile(user, includePreferences = false) {
    const profile = readProfileFields();
    if (!profile.firstName || !profile.lastName) {
      throw new Error("Enter your first and last name.");
    }
    if (profile.phone) {
      profile.phone = profile.phone.replace(/[\s().-]/g, "");
      if (!/^\+[1-9]\d{7,14}$/.test(profile.phone)) {
        throw new Error("Use an international phone number, for example +14155550123.");
      }
    }
    if (user.phoneNumber && profile.phone !== user.phoneNumber) {
      throw new Error("Your verified phone number cannot be changed here.");
    }
    const data = {
      ...profile,
      email: user.email || "",
      assistantName: "Ziya",
      profileUpdatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    if (includePreferences) {
      data.voiceName = document.getElementById("voice-select").value;
      data.speakReplies = document.getElementById("speak-replies").checked;
      data.backupUpdatedAt = firebase.firestore.FieldValue.serverTimestamp();
    }
    await profileReference(user.uid).set(data, { merge: true });
    return profile;
  }

  async function startMessageListener(uid) {
    if (unsubscribeMessages) unsubscribeMessages();
    const messages = document.getElementById("chat-messages");
    if (!appCheckReady) {
      document.getElementById("chat-connection").textContent = "App Check setup needed";
      messages.innerHTML = '<div class="empty-chat">Add the web reCAPTCHA v3 site key to enable protected chat.</div>';
      document.getElementById("chat-send").disabled = true;
      return;
    }
    document.getElementById("chat-send").disabled = false;
    document.getElementById("chat-connection").textContent = "Connected";
    unsubscribeMessages = db.collection("users").doc(uid).collection("supportMessages")
      .orderBy("createdAt", "asc")
      .limitToLast(100)
      .onSnapshot(snapshot => {
        messages.replaceChildren();
        if (snapshot.empty) {
          const empty = document.createElement("div");
          empty.className = "empty-chat";
          empty.textContent = "Your secure conversation with Ziya will appear here.";
          messages.append(empty);
          return;
        }
        snapshot.forEach(documentSnapshot => {
          const data = documentSnapshot.data();
          const bubble = document.createElement("div");
          bubble.className = `message ${data.role === "assistant" ? "assistant" : "user"}`;
          bubble.textContent = typeof data.text === "string" ? data.text : "";
          messages.append(bubble);
        });
        messages.scrollTop = messages.scrollHeight;
      }, error => setStatus(chatStatus, friendlyError(error), true));
  }

  async function initializeOnlineServices() {
    if (!configured || typeof firebase === "undefined") {
      setupNotice.hidden = false;
      setConnection("Firebase setup needed");
      authSubmit.disabled = true;
      setStatus(authStatus, "Add your Firebase web app settings in web/firebase-config.js before creating an online account.");
      return;
    }
    try {
      const app = firebase.initializeApp(config);
      if (config.recaptchaSiteKey && !config.recaptchaSiteKey.startsWith("REPLACE_WITH_")) {
        try {
          firebase.appCheck().activate(config.recaptchaSiteKey, true);
          appCheckReady = true;
        } catch (error) {
          appCheckReady = false;
          console.error("Firebase App Check initialization failed:", error);
        }
      }
      auth = app.auth();
      db = app.firestore();
      functions = app.functions("us-central1");
      authSubmit.disabled = false;
      setConnection("Firebase configured");
      auth.onAuthStateChanged(async user => {
        if (!user) {
          if (unsubscribeMessages) unsubscribeMessages();
          accountView.hidden = true;
          authView.hidden = false;
          setConnection("Signed out");
          return;
        }
        authView.hidden = true;
        accountView.hidden = false;
        setConnection("Online account", true);
        try {
          await loadProfile(user);
        } catch (error) {
          setStatus(profileStatus, friendlyError(error), true);
        }
        if (document.getElementById("chat-panel").classList.contains("active")) {
          startMessageListener(user.uid);
        }
      });
    } catch (error) {
      setConnection("Firebase setup error");
      authSubmit.disabled = true;
      setStatus(authStatus, `Firebase could not start: ${friendlyError(error)}`, true);
      console.error("Firebase initialization failed:", error);
    }
  }

  modeToggle.addEventListener("click", () => {
    setMode(!registering);
    setStatus(authStatus, "");
  });

  consent.addEventListener("change", () => {
    authSubmit.disabled = !configured || (registering && !consent.checked);
  });

  authForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!auth) return;
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    authSubmit.disabled = true;
    setStatus(authStatus, registering ? "Creating your secure account..." : "Signing in...");
    try {
      if (registering) {
        const phone = document.getElementById("phone").value.trim().replace(/[\s().-]/g, "");
        if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error("Use an international phone number, for example +14155550123.");
        const userCredential = await auth.createUserWithEmailAndPassword(email, password);
        const profile = {
          firstName: document.getElementById("first-name").value.trim(),
          lastName: document.getElementById("last-name").value.trim(),
          phone,
          company: document.getElementById("company").value.trim(),
          email,
          assistantName: "Ziya",
          voiceName: "en-US-Studio-O",
          speakReplies: true,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        };
        try {
          await profileReference(userCredential.user.uid).set(profile, { merge: true });
        } catch (error) {
          throw new Error(`Account created, but your profile could not sync: ${friendlyError(error)}`);
        }
        try {
          await userCredential.user.sendEmailVerification();
          setStatus(authStatus, "Account created. A verification link was sent to your email.");
        } catch (error) {
          setStatus(authStatus, `Account created, but the verification email could not be sent: ${friendlyError(error)}`, true);
        }
      } else {
        await auth.signInWithEmailAndPassword(email, password);
        setStatus(authStatus, "Signed in. Loading your online account...");
      }
    } catch (error) {
      setStatus(authStatus, friendlyError(error), true);
    } finally {
      authSubmit.disabled = registering && !consent.checked;
    }
  });

  document.getElementById("reset-password").addEventListener("click", async () => {
    if (!auth) {
      setStatus(authStatus, "Finish Firebase setup before resetting an online account password.", true);
      return;
    }
    const email = document.getElementById("email").value.trim();
    if (!email) {
      setStatus(authStatus, "Enter your email address first.");
      document.getElementById("email").focus();
      return;
    }
    try {
      await auth.sendPasswordResetEmail(email);
      setStatus(authStatus, "If an account exists for that email, Firebase will send a password reset link.");
    } catch (error) {
      setStatus(authStatus, friendlyError(error), true);
    }
  });

  document.getElementById("profile-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!auth || !auth.currentUser) return;
    try {
      await saveProfile(auth.currentUser);
      setStatus(profileStatus, "Your profile is saved online.");
      populateProfile(readProfileFields(), auth.currentUser);
    } catch (error) {
      setStatus(profileStatus, friendlyError(error), true);
    }
  });

  document.getElementById("backup-settings").addEventListener("click", async () => {
    if (!auth || !auth.currentUser) return;
    try {
      await saveProfile(auth.currentUser, true);
      setStatus(backupStatus, "Profile and assistant preferences backed up to your account.");
    } catch (error) {
      setStatus(backupStatus, friendlyError(error), true);
    }
  });

  document.getElementById("restore-settings").addEventListener("click", async () => {
    if (!auth || !auth.currentUser) return;
    try {
      const snapshot = await profileReference(auth.currentUser.uid).get();
      if (!snapshot.exists) throw new Error("No saved account settings were found.");
      populateProfile(snapshot.data(), auth.currentUser);
      setStatus(backupStatus, "Profile and preferences restored from your account.");
    } catch (error) {
      setStatus(backupStatus, friendlyError(error), true);
    }
  });

  document.getElementById("verify-email").addEventListener("click", async () => {
    if (!auth || !auth.currentUser) return;
    try {
      await auth.currentUser.sendEmailVerification();
      setStatus(profileStatus, "Verification email sent. Open its link, then sign in again.");
    } catch (error) {
      setStatus(profileStatus, friendlyError(error), true);
    }
  });

  document.getElementById("send-phone-code").addEventListener("click", async () => {
    if (!auth || !auth.currentUser) return;
    const phone = document.getElementById("profile-phone").value.trim().replace(/[\s().-]/g, "");
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
      setStatus(profileStatus, "Save an international phone number first, for example +14155550123.", true);
      return;
    }
    try {
      if (recaptchaVerifier) recaptchaVerifier.clear();
      recaptchaVerifier = new firebase.auth.RecaptchaVerifier("recaptcha-container", { size: "invisible" });
      confirmationResult = await auth.currentUser.linkWithPhoneNumber(phone, recaptchaVerifier);
      document.getElementById("phone-code").hidden = false;
      document.getElementById("confirm-phone-code").hidden = false;
      setStatus(profileStatus, "SMS code sent. Enter it here to verify this number.");
    } catch (error) {
      setStatus(profileStatus, friendlyError(error), true);
    }
  });

  document.getElementById("confirm-phone-code").addEventListener("click", async () => {
    if (!confirmationResult || !auth || !auth.currentUser) return;
    const code = document.getElementById("phone-code").value.trim();
    if (!code) {
      setStatus(profileStatus, "Enter the SMS verification code.", true);
      return;
    }
    try {
      const credential = await confirmationResult.confirm(code);
      const verifiedUser = credential.user || auth.currentUser;
      await profileReference(auth.currentUser.uid).set({
        phone: verifiedUser.phoneNumber,
        phoneVerified: true,
        phoneVerifiedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      confirmationResult = null;
      await verifiedUser.reload();
      await loadProfile(verifiedUser);
      setStatus(profileStatus, "Phone number verified and saved to your account.");
    } catch (error) {
      setStatus(profileStatus, friendlyError(error), true);
    }
  });

  document.getElementById("sign-out").addEventListener("click", async () => {
    if (auth) await auth.signOut();
  });

  tabs.forEach(tab => tab.addEventListener("click", () => showTab(tab.dataset.tab)));

  document.getElementById("chat-form").addEventListener("submit", async event => {
    event.preventDefault();
    const message = document.getElementById("chat-input").value.trim();
    if (!message || !auth || !auth.currentUser || !appCheckReady) {
      setStatus(chatStatus, "Sign in and finish App Check setup before using online chat.", true);
      return;
    }
    const send = document.getElementById("chat-send");
    send.disabled = true;
    setStatus(chatStatus, "Sending securely...");
    try {
      await functions.httpsCallable("assistantReply")({ message });
      document.getElementById("chat-input").value = "";
      setStatus(chatStatus, "");
    } catch (error) {
      setStatus(chatStatus, friendlyError(error), true);
    } finally {
      send.disabled = false;
    }
  });

  setMode(false);
  initializeOnlineServices();
})();
