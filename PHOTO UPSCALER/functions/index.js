const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { defineSecret } = require("firebase-functions/params");
const { HttpsError, onCall } = require("firebase-functions/v2/https");

initializeApp();

const db = getFirestore();
const geminiApiKey = defineSecret("GEMINI_API_KEY");
const googleTtsApiKey = defineSecret("GOOGLE_TTS_API_KEY");

function requireAuth(request) {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign in to use Ziya services.");
  }
  return request.auth.uid;
}

function cleanText(value, maxLength) {
  if (typeof value !== "string") {
    throw new HttpsError("invalid-argument", "Text is required.");
  }
  const text = value.trim();
  if (!text || text.length > maxLength) {
    throw new HttpsError("invalid-argument", "Text is empty or too long.");
  }
  return text;
}

async function checkRateLimit(uid, operation, limitPerDay) {
  const ref = db.doc(`users/${uid}/limits/${operation}`);
  const now = Date.now();
  const day = Math.floor(now / 86_400_000);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const sameDay = snapshot.exists && snapshot.get("day") === day;
    const count = sameDay ? snapshot.get("count") || 0 : 0;
    const last = sameDay ? snapshot.get("lastAt") || 0 : 0;
    if (now - last < 1500) {
      throw new HttpsError("resource-exhausted", "Please wait before trying again.");
    }
    if (count >= limitPerDay) {
      throw new HttpsError("resource-exhausted", "Daily usage limit reached. Try again tomorrow.");
    }
    transaction.set(ref, { day, count: count + 1, lastAt: now });
  });
}

async function callGoogleTts(path, body) {
  const key = googleTtsApiKey.value();
  if (!key) {
    throw new HttpsError("failed-precondition", "Cloud voice is not configured yet.");
  }
  const response = await fetch(`https://texttospeech.googleapis.com/v1/${path}`, {
    method: path === "voices" ? "GET" : "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    throw new HttpsError("unavailable", "The voice service is temporarily unavailable.");
  }
  return response.json();
}

exports.assistantReply = onCall(
  { enforceAppCheck: true, secrets: [geminiApiKey], maxInstances: 5 },
  async (request) => {
    const uid = requireAuth(request);
    const message = cleanText(request.data && request.data.message, 2000);
    await checkRateLimit(uid, "assistant", 40);

    const key = geminiApiKey.value();
    if (!key) {
      throw new HttpsError("failed-precondition", "AI chat is not configured yet.");
    }
    const messages = db.collection(`users/${uid}/supportMessages`);
    await messages.add({
      text: message,
      role: "user",
      createdAt: FieldValue.serverTimestamp(),
    });
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: "You are Ziya, a concise and supportive in-app assistant. Help with app usage and general questions. Do not claim to answer or record phone calls. For emergencies, direct the user to local emergency services. Do not request passwords, verification codes, or sensitive personal data.",
            }],
          },
          contents: [{ role: "user", parts: [{ text: message }] }],
          generationConfig: { maxOutputTokens: 500, temperature: 0.4 },
        }),
      },
    );
    if (!response.ok) {
      throw new HttpsError("unavailable", "AI chat is temporarily unavailable.");
    }
    const result = await response.json();
    const answer = result.candidates && result.candidates[0]
      && result.candidates[0].content && result.candidates[0].content.parts
      ? result.candidates[0].content.parts.map((part) => part.text || "").join("").trim()
      : "";
    if (!answer) {
      throw new HttpsError("unavailable", "AI chat returned no reply.");
    }

    await messages.add({
      text: answer.slice(0, 2000),
      role: "assistant",
      createdAt: FieldValue.serverTimestamp(),
    });
    return { reply: answer.slice(0, 2000) };
  },
);

exports.listTtsVoices = onCall(
  { enforceAppCheck: true, secrets: [googleTtsApiKey], maxInstances: 3 },
  async (request) => {
    requireAuth(request);
    const result = await callGoogleTts("voices", null);
    return {
      voices: (result.voices || []).map((voice) => ({
        name: voice.name,
        languageCodes: voice.languageCodes || [],
        gender: voice.ssmlGender || "SSML_VOICE_GENDER_UNSPECIFIED",
        naturalSampleRateHertz: voice.naturalSampleRateHertz || 24000,
      })),
    };
  },
);

exports.synthesizeSpeech = onCall(
  { enforceAppCheck: true, secrets: [googleTtsApiKey], maxInstances: 3 },
  async (request) => {
    const uid = requireAuth(request);
    const text = cleanText(request.data && request.data.text, 1000);
    const voiceName = cleanText(request.data && request.data.voiceName, 100);
    await checkRateLimit(uid, "speech", 100);

    const voiceResult = await callGoogleTts("voices", null);
    const voice = (voiceResult.voices || []).find((item) => item.name === voiceName);
    if (!voice) {
      throw new HttpsError("invalid-argument", "Choose a voice from the available voice list.");
    }

    const result = await callGoogleTts("text:synthesize", {
      input: { text },
      voice: {
        name: voice.name,
        languageCode: (voice.languageCodes || ["en-US"])[0],
        ssmlGender: voice.ssmlGender,
      },
      audioConfig: { audioEncoding: "MP3", speakingRate: 1.0 },
    });
    if (!result.audioContent) {
      throw new HttpsError("unavailable", "The voice service returned no audio.");
    }
    return { audioContent: result.audioContent };
  },
);

exports.deleteMyData = onCall(
  { enforceAppCheck: true, maxInstances: 2 },
  async (request) => {
    const uid = requireAuth(request);
    const userRef = db.doc(`users/${uid}`);
    await db.recursiveDelete(userRef);
    return { deleted: true };
  },
);
