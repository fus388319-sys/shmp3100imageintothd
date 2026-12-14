(() => {
  "use strict";

  const MAX_FILE_BYTES = 25 * 1024 * 1024;
  const MAX_SOURCE_PIXELS = 40_000_000;
  const MAX_STORED_BYTES = 100 * 1024 * 1024;
  const INPUT_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
  const EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "avif"]);
  const MIME_EXTENSIONS = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/avif": "avif"
  };
  const elements = {
    dropZone: document.querySelector("#drop-zone"),
    fileInput: document.querySelector("#file-input"),
    fileRow: document.querySelector("#file-row"),
    fileName: document.querySelector("#file-name"),
    fileMeta: document.querySelector("#file-meta"),
    resetButton: document.querySelector("#reset-button"),
    processButton: document.querySelector("#process-button"),
    formatSelect: document.querySelector("#format-select"),
    emptyState: document.querySelector("#empty-state"),
    previewGrid: document.querySelector("#preview-grid"),
    sourcePreview: document.querySelector("#source-preview"),
    sourceDimensions: document.querySelector("#source-dimensions"),
    sourceSize: document.querySelector("#source-size"),
    outputPreview: document.querySelector("#output-preview"),
    outputDimensions: document.querySelector("#output-dimensions"),
    outputSize: document.querySelector("#output-size"),
    resultPlaceholder: document.querySelector("#result-placeholder"),
    processingStatus: document.querySelector("#processing-status"),
    statusMessage: document.querySelector("#status-message"),
    statusPercent: document.querySelector("#status-percent"),
    progressBar: document.querySelector("#progress-bar"),
    resultMessage: document.querySelector("#result-message"),
    downloadButton: document.querySelector("#download-button"),
    removeBackgroundButton: document.querySelector("#remove-background-button"),
    accountButton: document.querySelector("#account-button"),
    accountModal: document.querySelector("#account-modal"),
    closeAccountModal: document.querySelector("#close-account-modal"),
    signedOutPanel: document.querySelector("#signed-out-panel"),
    signedInPanel: document.querySelector("#signed-in-panel"),
    emailAuthForm: document.querySelector("#email-auth-form"),
    emailAuthSubmit: document.querySelector("#email-auth-submit"),
    accountModeToggle: document.querySelector("#account-mode-toggle"),
    googleSignIn: document.querySelector("#google-sign-in"),
    signOutButton: document.querySelector("#sign-out-button"),
    accountEmailLabel: document.querySelector("#account-email-label"),
    accountStatus: document.querySelector("#account-status"),
    cloudStatus: document.querySelector("#cloud-status"),
    cloudGallery: document.querySelector("#cloud-gallery"),
    savedImages: document.querySelector("#saved-images"),
    refreshGallery: document.querySelector("#refresh-gallery")
  };

  let sourceImage = null;
  let sourceUrl = null;
  let outputUrl = null;
  let outputBlob = null;
  let sourceFile = null;
  let foregroundImage = null;
  let foregroundUrl = null;
  let foregroundBlob = null;
  let currentUser = null;
  let auth = null;
  let storage = null;
  let accountMode = "signin";
  let backgroundWorker = null;
  let imageSetId = 0;
  let outputVersion = 0;
  const storedAssetKeys = new Set();
  const pendingAssetSaves = new Map();
  let processing = false;
  let loadSequence = 0;

  function formatBytes(bytes) {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function setCloudMessage(message, isError = false) {
    elements.cloudStatus.textContent = message;
    elements.cloudStatus.classList.toggle("error", isError);
  }

  function setAccountMessage(message, isError = false) {
    elements.accountStatus.textContent = message;
    elements.accountStatus.classList.toggle("error", isError);
  }

  function setAccountMode(mode) {
    accountMode = mode;
    elements.emailAuthSubmit.textContent = mode === "signup" ? "Create account" : "Sign in";
    elements.accountModeToggle.textContent = mode === "signup" ? "Already have an account? Sign in" : "Create an account";
    document.querySelector("#account-password").autocomplete = mode === "signup" ? "new-password" : "current-password";
  }

  function firebaseConfigured() {
    const config = window.ZIYA_FIREBASE_CONFIG;
    const required = ["apiKey", "authDomain", "projectId", "storageBucket", "appId"];
    return typeof firebase !== "undefined" && config && required.every((key) => {
      return typeof config[key] === "string" && config[key] && !config[key].startsWith("REPLACE_WITH_");
    });
  }

  async function refreshGallery() {
    if (!storage || !currentUser) return;
    elements.cloudGallery.hidden = false;
    elements.savedImages.replaceChildren();
    const loading = document.createElement("p");
    loading.className = "cloud-status";
    loading.textContent = "Loading your saved images…";
    elements.savedImages.append(loading);
    try {
      const listing = await storage.ref(`users/${currentUser.uid}/images`).listAll();
      const images = await Promise.all(listing.items.map(async (reference) => {
        const [metadata, url] = await Promise.all([reference.getMetadata(), reference.getDownloadURL()]);
        return { reference, metadata, url };
      }));
      images.sort((a, b) => Date.parse(b.metadata.timeCreated || "") - Date.parse(a.metadata.timeCreated || ""));
      elements.savedImages.replaceChildren();
      if (!images.length) {
        const empty = document.createElement("p");
        empty.className = "cloud-status";
        empty.textContent = "No saved images yet. Sign in, then add an image.";
        elements.savedImages.append(empty);
        return;
      }
      images.forEach(({ reference, metadata, url }) => {
        const card = document.createElement("article");
        card.className = "saved-image-card";
        const image = document.createElement("img");
        image.src = url;
        image.alt = metadata.customMetadata?.originalName || "Saved image";
        image.loading = "lazy";
        const caption = document.createElement("p");
        caption.textContent = metadata.customMetadata?.kind || "image";
        const use = document.createElement("button");
        use.type = "button";
        use.className = "saved-image-use";
        use.textContent = "Use image";
        use.addEventListener("click", async () => {
          use.disabled = true;
          try {
            const response = await fetch(url);
            if (!response.ok) throw new Error(`Download returned HTTP ${response.status}`);
            const blob = await response.blob();
            const name = metadata.customMetadata?.originalName || reference.name;
            const file = new File([blob], name, { type: blob.type || metadata.contentType });
            await acceptFile(file);
            setCloudMessage(`Loaded ${name} from your account.`);
          } catch (error) {
            setCloudMessage(`Could not load saved image: ${error.message}`, true);
          } finally {
            use.disabled = false;
          }
        });
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "Delete";
        remove.setAttribute("aria-label", `Delete saved ${caption.textContent}`);
        remove.addEventListener("click", async () => {
          remove.disabled = true;
          try {
            await reference.delete();
            await refreshGallery();
            setCloudMessage("Image deleted from your account.");
          } catch (error) {
            remove.disabled = false;
            setCloudMessage(`Could not delete image: ${error.message}`, true);
          }
        });
        card.append(image, caption, use, remove);
        elements.savedImages.append(card);
      });
    } catch (error) {
      elements.savedImages.replaceChildren();
      setCloudMessage(`Could not load saved images: ${error.message}. Check Firebase Storage setup and rules.`, true);
    }
  }

  async function saveImageToAccount(blob, originalName, kind, version = imageSetId) {
    if (!blob || !storage || !currentUser) return;
    const user = currentUser;
    const key = `${user.uid}:${version}:${kind}`;
    if (storedAssetKeys.has(key)) return;
    if (pendingAssetSaves.has(key)) return pendingAssetSaves.get(key);
    if (blob.size > MAX_STORED_BYTES) {
      setCloudMessage(`${kind} is larger than the 100 MB per-file cloud limit. You can still download it.`, true);
      return;
    }
    const extension = MIME_EXTENSIONS[blob.type] || (blob.type === "image/avif" ? "avif" : "");
    if (!extension) {
      setCloudMessage(`This ${kind} format cannot be saved to your account.`, true);
      return;
    }
    const promise = (async () => {
      try {
        setCloudMessage(`Saving ${kind} to your private account…`);
        const reference = storage.ref(`users/${user.uid}/images/${Date.now()}-${version}-${kind}.${extension}`);
        await reference.put(blob, {
          contentType: blob.type,
          customMetadata: { kind, originalName: originalName.slice(0, 180) }
        });
        storedAssetKeys.add(key);
        setCloudMessage(`${kind[0].toUpperCase()}${kind.slice(1)} saved to your account.`);
        await refreshGallery();
      } catch (error) {
        setCloudMessage(`Could not save ${kind}: ${error.message}`, true);
      } finally {
        pendingAssetSaves.delete(key);
      }
    })();
    pendingAssetSaves.set(key, promise);
    return promise;
  }

  function saveActiveImages() {
    if (!currentUser) return;
    if (sourceFile) void saveImageToAccount(sourceFile, sourceFile.name, "original");
    if (foregroundBlob) void saveImageToAccount(foregroundBlob, outputFileName("foreground"), "foreground", `${imageSetId}-foreground`);
    if (outputBlob) void saveImageToAccount(outputBlob, outputFileName(), foregroundBlob ? "edited" : "resized", `${imageSetId}-output-${outputVersion}`);
  }

  function handleAuthState(user) {
    currentUser = user;
    elements.signedOutPanel.hidden = Boolean(user);
    elements.signedInPanel.hidden = !user;
    elements.accountButton.textContent = user ? "My images" : "Sign in";
    if (!user) {
      elements.cloudGallery.hidden = true;
      elements.savedImages.replaceChildren();
      setCloudMessage("Sign in to save your originals and resized images.");
      return;
    }
    elements.accountEmailLabel.textContent = user.email || "Google account";
    setCloudMessage("Your images are saved only in your Firebase account.");
    void refreshGallery();
    saveActiveImages();
  }

  function initializeAccount() {
    if (!firebaseConfigured()) {
      setAccountMessage("Add your Firebase web app settings in web/firebase-config.js, then enable Email/Password and Google sign-in.");
      setCloudMessage("Firebase is not configured. Local editing and downloads still work.");
      return;
    }
    try {
      const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(window.ZIYA_FIREBASE_CONFIG);
      const recaptchaSiteKey = window.ZIYA_FIREBASE_CONFIG.recaptchaSiteKey;
      if (recaptchaSiteKey && !recaptchaSiteKey.startsWith("REPLACE_WITH_")) {
        try {
          firebase.appCheck().activate(recaptchaSiteKey, true);
        } catch (error) {
          setCloudMessage(`Firebase App Check could not start: ${error.message}`, true);
        }
      }
      auth = app.auth();
      storage = app.storage();
      auth.onAuthStateChanged(handleAuthState, (error) => {
        setAccountMessage(`Account status error: ${error.message}`, true);
      });
    } catch (error) {
      setAccountMessage(`Firebase could not start: ${error.message}`, true);
      setCloudMessage("Firebase setup needs attention before images can be saved.", true);
    }
  }

  async function signInWithGoogle() {
    if (!auth) {
      setAccountMessage("Firebase is not configured yet. Add its web settings and enable Google sign-in.", true);
      return;
    }
    try {
      setAccountMessage("Opening Google sign-in…");
      await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
      elements.accountModal.hidden = true;
      setAccountMessage("");
    } catch (error) {
      setAccountMessage(`Google sign-in failed: ${error.message}`, true);
    }
  }

  async function submitEmailAuth(event) {
    event.preventDefault();
    if (!auth) {
      setAccountMessage("Firebase is not configured yet. Add its web settings before creating an account.", true);
      return;
    }
    const email = document.querySelector("#account-email").value.trim();
    const password = document.querySelector("#account-password").value;
    elements.emailAuthSubmit.disabled = true;
    try {
      if (accountMode === "signup") {
        await auth.createUserWithEmailAndPassword(email, password);
        setAccountMessage("Account created and signed in.");
      } else {
        await auth.signInWithEmailAndPassword(email, password);
        setAccountMessage("Signed in.");
      }
      elements.accountModal.hidden = true;
    } catch (error) {
      setAccountMessage(`Could not ${accountMode === "signup" ? "create account" : "sign in"}: ${error.message}`, true);
    } finally {
      elements.emailAuthSubmit.disabled = false;
    }
  }

  async function signOut() {
    if (!auth) return;
    try {
      await auth.signOut();
      setAccountMessage("Signed out.");
    } catch (error) {
      setAccountMessage(`Could not sign out: ${error.message}`, true);
    }
  }

  function getExtension(fileName) {
    const dot = fileName.lastIndexOf(".");
    return dot < 0 ? "" : fileName.slice(dot + 1).toLowerCase();
  }

  function outputFileName(kind = "resized") {
    const originalName = elements.fileName.textContent || "image";
    const baseName = originalName.replace(/\.[^.]+$/, "") || "image";
    if (kind === "foreground") return `${baseName}-foreground.png`;
    const longEdge = Number(document.querySelector('input[name="size"]:checked').value);
    const extension = MIME_EXTENSIONS[outputBlob?.type || elements.formatSelect.value] || "png";
    return `${baseName}-${longEdge === 3840 ? "4k" : "8k"}.${extension}`;
  }

  function setMessage(message, isError = false) {
    elements.resultMessage.textContent = message;
    elements.resultMessage.classList.toggle("error", isError);
  }

  function clearOutput() {
    if (outputUrl) URL.revokeObjectURL(outputUrl);
    outputUrl = null;
    outputBlob = null;
    elements.outputPreview.removeAttribute("src");
    elements.outputPreview.hidden = true;
    elements.resultPlaceholder.hidden = false;
    elements.outputDimensions.textContent = "Waiting";
    elements.outputSize.textContent = "Choose a size to begin";
    elements.downloadButton.disabled = true;
    elements.processingStatus.hidden = true;
  }

  function clearEditState() {
    if (foregroundUrl) URL.revokeObjectURL(foregroundUrl);
    foregroundUrl = null;
    foregroundBlob = null;
    foregroundImage = null;
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("This file could not be decoded as an image."));
      image.src = url;
    });
  }

  async function acceptFile(file) {
    if (!file || processing) return;
    const sequence = ++loadSequence;
    const extension = getExtension(file.name);
    if ((file.type && !INPUT_TYPES.has(file.type)) || (!file.type && !EXTENSIONS.has(extension))) {
      setMessage("Choose a JPG, PNG, WebP, or AVIF image.", true);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setMessage("This image is over the 25 MB upload limit.", true);
      return;
    }
    if (file.size === 0) {
      setMessage("This file is empty. Choose another image.", true);
      return;
    }

    const candidateUrl = URL.createObjectURL(file);
    try {
      const image = await loadImage(candidateUrl);
      if (sequence !== loadSequence) {
        URL.revokeObjectURL(candidateUrl);
        return;
      }
      if (image.naturalWidth * image.naturalHeight > MAX_SOURCE_PIXELS) {
        URL.revokeObjectURL(candidateUrl);
        setMessage("This image is too large to process safely in the browser (over 40 megapixels).", true);
        return;
      }
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      clearEditState();
      clearOutput();
      sourceUrl = candidateUrl;
      sourceImage = image;
      sourceFile = file;
      imageSetId += 1;
      outputVersion = 0;
      elements.fileInput.value = "";
      elements.fileName.textContent = file.name;
      elements.fileMeta.textContent = `${formatBytes(file.size)} · ${image.naturalWidth} × ${image.naturalHeight} px`;
      elements.fileRow.hidden = false;
      elements.dropZone.hidden = true;
      elements.sourcePreview.src = sourceUrl;
      elements.sourceDimensions.textContent = `${image.naturalWidth} × ${image.naturalHeight}`;
      elements.sourceSize.textContent = `${formatBytes(file.size)} · Original`;
      const previewRatio = Math.min(2.4, Math.max(0.65, image.naturalWidth / image.naturalHeight));
      elements.previewGrid.style.setProperty("--preview-ratio", previewRatio.toFixed(4));
      elements.emptyState.hidden = true;
      elements.previewGrid.hidden = false;
      elements.processButton.disabled = false;
      elements.removeBackgroundButton.disabled = false;
      setMessage("Image ready. Resize it or remove its background.");
      if (currentUser) void saveImageToAccount(file, file.name, "original", imageSetId);
    } catch (error) {
      URL.revokeObjectURL(candidateUrl);
      if (sequence !== loadSequence) return;
      setMessage(error.message, true);
    }
  }

  function setProgress(percent, message) {
    elements.statusPercent.textContent = `${percent}%`;
    elements.statusMessage.textContent = message;
    elements.progressBar.style.width = `${percent}%`;
    elements.progressBar.setAttribute("aria-valuenow", String(percent));
  }

  function getTargetDimensions(longEdge, image = sourceImage) {
    const scale = longEdge / Math.max(image.naturalWidth, image.naturalHeight);
    return {
      width: Math.max(1, Math.round(image.naturalWidth * scale)),
      height: Math.max(1, Math.round(image.naturalHeight * scale))
    };
  }

  function runBackgroundModel(inputData, onProgress) {
    if (!backgroundWorker) backgroundWorker = new Worker("background-removal-worker.js");
    const worker = backgroundWorker;
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        worker.removeEventListener("message", handleMessage);
        worker.removeEventListener("error", handleError);
      };
      const handleMessage = (event) => {
        if (event.data.type === "progress") {
          onProgress(event.data.message);
          return;
        }
        cleanup();
        if (event.data.type === "result") {
          resolve(new Float32Array(event.data.mask));
        } else {
          reject(new Error(event.data.message || "Background removal failed."));
        }
      };
      const handleError = (event) => {
        cleanup();
        backgroundWorker = null;
        worker.terminate();
        reject(new Error(event.message || "The background-removal worker stopped unexpectedly."));
      };
      worker.addEventListener("message", handleMessage);
      worker.addEventListener("error", handleError);
      worker.postMessage({ type: "run", input: inputData.buffer }, [inputData.buffer]);
    });
  }

  function createOutputCanvas(image, dimensions, mimeType) {
    const canvas = document.createElement("canvas");
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const context = canvas.getContext("2d", { alpha: true });
    if (!context) throw new Error("Your browser couldn’t start image processing.");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    if (mimeType === "image/jpeg") {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, dimensions.width, dimensions.height);
    }
    context.drawImage(image, 0, 0, dimensions.width, dimensions.height);
    return canvas;
  }

  async function removeImageBackground() {
    if (!sourceImage || processing) return;
    if (window.location.protocol === "file:") {
      setMessage("Background removal is blocked when this page is opened as a file. Run Upscaler.bat to use the local web server.", true);
      return;
    }
    processing = true;
    elements.processButton.disabled = true;
    elements.removeBackgroundButton.disabled = true;
    elements.resetButton.disabled = true;
    elements.formatSelect.disabled = true;
    document.querySelectorAll('input[name="size"]').forEach((input) => { input.disabled = true; });
    clearOutput();
    elements.processingStatus.hidden = false;
    setProgress(6, "Loading local background-removal model…");
    setMessage("");
    let maskCanvas = null;
    let foregroundCanvas = null;
    let removalSucceeded = false;
    try {
      setProgress(20, "Starting the local image engine…");
      const modelSize = 1024;
      const inputCanvas = document.createElement("canvas");
      inputCanvas.width = modelSize;
      inputCanvas.height = modelSize;
      const inputContext = inputCanvas.getContext("2d", { willReadFrequently: true });
      if (!inputContext) throw new Error("Your browser couldn’t prepare the image for background removal.");
      inputContext.drawImage(sourceImage, 0, 0, modelSize, modelSize);
      const pixels = inputContext.getImageData(0, 0, modelSize, modelSize).data;
      const planeSize = modelSize * modelSize;
      const inputData = new Float32Array(planeSize * 3);
      for (let pixel = 0, offset = 0; pixel < planeSize; pixel += 1, offset += 4) {
        inputData[pixel] = pixels[offset] / 255 - 0.5;
        inputData[planeSize + pixel] = pixels[offset + 1] / 255 - 0.5;
        inputData[planeSize * 2 + pixel] = pixels[offset + 2] / 255 - 0.5;
      }
      inputCanvas.width = 0;
      inputCanvas.height = 0;
      const maskData = await runBackgroundModel(inputData, (message) => {
        setProgress(40, message);
      });
      let minimum = Infinity;
      let maximum = -Infinity;
      for (let i = 0; i < maskData.length; i += 1) {
        minimum = Math.min(minimum, maskData[i]);
        maximum = Math.max(maximum, maskData[i]);
      }
      if (!Number.isFinite(minimum) || maximum - minimum < 0.00001) {
        throw new Error("The model could not find a clear foreground in this image.");
      }
      const maskPixels = new Uint8ClampedArray(planeSize * 4);
      const range = maximum - minimum;
      for (let i = 0; i < planeSize; i += 1) {
        const alpha = Math.round(((maskData[i] - minimum) / range) * 255);
        const offset = i * 4;
        maskPixels[offset] = 255;
        maskPixels[offset + 1] = 255;
        maskPixels[offset + 2] = 255;
        maskPixels[offset + 3] = alpha;
      }
      maskCanvas = document.createElement("canvas");
      maskCanvas.width = modelSize;
      maskCanvas.height = modelSize;
      const maskContext = maskCanvas.getContext("2d");
      if (!maskContext) throw new Error("Your browser couldn’t apply the background mask.");
      maskContext.putImageData(new ImageData(maskPixels, modelSize, modelSize), 0, 0);
      foregroundCanvas = document.createElement("canvas");
      foregroundCanvas.width = sourceImage.naturalWidth;
      foregroundCanvas.height = sourceImage.naturalHeight;
      const foregroundContext = foregroundCanvas.getContext("2d");
      if (!foregroundContext) throw new Error("Your browser couldn’t create a transparent image.");
      foregroundContext.drawImage(sourceImage, 0, 0);
      foregroundContext.globalCompositeOperation = "destination-in";
      foregroundContext.imageSmoothingEnabled = true;
      foregroundContext.imageSmoothingQuality = "high";
      foregroundContext.drawImage(maskCanvas, 0, 0, foregroundCanvas.width, foregroundCanvas.height);
      foregroundContext.globalCompositeOperation = "source-over";
      setProgress(80, "Building the transparent image…");
      const blob = await encodeCanvas(foregroundCanvas, "image/png");
      if (foregroundUrl) URL.revokeObjectURL(foregroundUrl);
      foregroundBlob = blob;
      foregroundUrl = URL.createObjectURL(blob);
      foregroundImage = await loadImage(foregroundUrl);
      elements.formatSelect.value = "image/png";
      removalSucceeded = true;
      setMessage("Background removed locally. Resize the transparent PNG or download it.");
      if (currentUser) void saveImageToAccount(blob, outputFileName("foreground"), "foreground", `${imageSetId}-foreground`);
    } catch (error) {
      elements.processingStatus.hidden = true;
      setMessage(error.message || "Background removal failed. Try another image.", true);
    } finally {
      if (maskCanvas) {
        maskCanvas.width = 0;
        maskCanvas.height = 0;
      }
      if (foregroundCanvas) {
        foregroundCanvas.width = 0;
        foregroundCanvas.height = 0;
      }
      processing = false;
      elements.processButton.disabled = !sourceImage;
      elements.removeBackgroundButton.disabled = !sourceImage;
      elements.resetButton.disabled = false;
      elements.formatSelect.disabled = false;
      document.querySelectorAll('input[name="size"]').forEach((input) => { input.disabled = false; });
    }
    if (removalSucceeded) await resizeImage();
  }

  function encodeCanvas(canvas, type) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error("Your browser couldn’t create this image. Try 4K or another export format."));
          return;
        }
        if (blob.type !== type) {
          reject(new Error("This browser doesn’t support that export format. Choose JPEG or PNG instead."));
          return;
        }
        resolve(blob);
      }, type, type === "image/png" ? undefined : 0.92);
    });
  }

  async function resizeImage() {
    if (!sourceImage || processing) return;
    processing = true;
    elements.processButton.disabled = true;
    elements.removeBackgroundButton.disabled = true;
    elements.resetButton.disabled = true;
    elements.dropZone.disabled = true;
    elements.fileInput.disabled = true;
    elements.formatSelect.disabled = true;
    document.querySelectorAll('input[name="size"]').forEach((input) => { input.disabled = true; });
    clearOutput();
    elements.downloadButton.disabled = true;
    elements.processingStatus.hidden = false;
    setProgress(8, "Preparing your image…");
    setMessage("");

    let canvas = null;
    try {
      await new Promise((resolve) => setTimeout(resolve, 30));
      const longEdge = Number(document.querySelector('input[name="size"]:checked').value);
      const imageToResize = foregroundImage || sourceImage;
      const dimensions = getTargetDimensions(longEdge, imageToResize);
      setProgress(28, "Resizing pixels…");
      canvas = createOutputCanvas(imageToResize, dimensions, elements.formatSelect.value);
      setProgress(65, "Creating your download…");
      const blob = await encodeCanvas(canvas, elements.formatSelect.value);
      if (outputUrl) URL.revokeObjectURL(outputUrl);
      outputBlob = blob;
      outputUrl = URL.createObjectURL(blob);
      elements.outputPreview.src = outputUrl;
      elements.outputPreview.hidden = false;
      elements.resultPlaceholder.hidden = true;
      elements.outputDimensions.textContent = `${dimensions.width} × ${dimensions.height}`;
      elements.outputSize.textContent = `${formatBytes(blob.size)} · Ready`;
      elements.downloadButton.disabled = false;
      outputVersion += 1;
      setProgress(100, "Your image is ready.");
      if (foregroundImage) {
        setMessage("Transparent foreground resized. Choose PNG to keep transparency.");
      } else {
        setMessage("Resized in your browser. Download when you’re ready.");
      }
      if (currentUser) {
        const kind = foregroundImage ? "edited" : "resized";
        void saveImageToAccount(blob, outputFileName(), kind, `${imageSetId}-output-${outputVersion}`);
      }
    } catch (error) {
      setMessage(error.message || "Image processing failed. Try another image or choose 4K.", true);
      elements.processingStatus.hidden = true;
    } finally {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      processing = false;
      elements.processButton.disabled = !sourceImage;
      elements.removeBackgroundButton.disabled = !sourceImage;
      elements.resetButton.disabled = false;
      elements.dropZone.disabled = false;
      elements.fileInput.disabled = false;
      elements.formatSelect.disabled = false;
      document.querySelectorAll('input[name="size"]').forEach((input) => { input.disabled = false; });
    }
  }

  function reset() {
    if (processing) return;
    loadSequence += 1;
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    sourceUrl = null;
    sourceImage = null;
    sourceFile = null;
    imageSetId += 1;
    outputVersion = 0;
    clearEditState();
    elements.fileInput.value = "";
    elements.sourcePreview.removeAttribute("src");
    elements.fileRow.hidden = true;
    elements.dropZone.hidden = false;
    elements.previewGrid.hidden = true;
    elements.emptyState.hidden = false;
    elements.sourceDimensions.textContent = "—";
    elements.sourceSize.textContent = "Ready to resize";
    elements.processButton.disabled = true;
    elements.removeBackgroundButton.disabled = true;
    elements.processingStatus.hidden = true;
    clearOutput();
    setMessage("");
  }

  function invalidateOutput() {
    if (!sourceImage || processing) return;
    clearOutput();
    setMessage("Settings changed. Resize again to create a new image.");
  }

  function downloadImage() {
    if (!outputUrl || !outputBlob) return;
    const extension = MIME_EXTENSIONS[outputBlob.type];
    if (!extension) {
      setMessage("Couldn’t determine the output file type. Please resize again.", true);
      return;
    }
    const link = document.createElement("a");
    link.href = outputUrl;
    link.download = outputFileName();
    document.body.append(link);
    link.click();
    link.remove();
  }

  elements.dropZone.addEventListener("click", () => elements.fileInput.click());
  elements.fileInput.addEventListener("change", (event) => {
    const file = event.target.files && event.target.files[0];
    elements.fileInput.value = "";
    if (file) acceptFile(file);
  });
  elements.removeBackgroundButton.addEventListener("click", removeImageBackground);
  elements.dropZone.addEventListener("dragover", (event) => {
    event.preventDefault();
    if (!processing) elements.dropZone.classList.add("drag-over");
  });
  elements.dropZone.addEventListener("dragleave", () => elements.dropZone.classList.remove("drag-over"));
  elements.dropZone.addEventListener("drop", (event) => {
    event.preventDefault();
    elements.dropZone.classList.remove("drag-over");
    if (event.dataTransfer.files && event.dataTransfer.files[0]) acceptFile(event.dataTransfer.files[0]);
  });
  elements.resetButton.addEventListener("click", reset);
  elements.processButton.addEventListener("click", resizeImage);
  elements.downloadButton.addEventListener("click", downloadImage);
  document.querySelectorAll('input[name="size"]').forEach((input) => input.addEventListener("change", invalidateOutput));
  elements.formatSelect.addEventListener("change", invalidateOutput);
  elements.accountButton.addEventListener("click", () => {
    elements.accountModal.hidden = false;
    elements.closeAccountModal.focus();
  });
  elements.closeAccountModal.addEventListener("click", () => { elements.accountModal.hidden = true; });
  elements.accountModal.addEventListener("click", (event) => {
    if (event.target === elements.accountModal) elements.accountModal.hidden = true;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !elements.accountModal.hidden) elements.accountModal.hidden = true;
  });
  elements.accountModeToggle.addEventListener("click", () => {
    setAccountMode(accountMode === "signin" ? "signup" : "signin");
    setAccountMessage("");
  });
  elements.emailAuthForm.addEventListener("submit", submitEmailAuth);
  elements.googleSignIn.addEventListener("click", signInWithGoogle);
  elements.signOutButton.addEventListener("click", signOut);
  elements.refreshGallery.addEventListener("click", () => { void refreshGallery(); });
  window.addEventListener("beforeunload", () => {
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    if (outputUrl) URL.revokeObjectURL(outputUrl);
    if (foregroundUrl) URL.revokeObjectURL(foregroundUrl);
  });
  if (window.location.protocol === "file:") {
    setMessage("Background removal needs a local web server. Double-click Run Upscaler.bat in the project folder and use the page it opens.", true);
  }
  initializeAccount();
})();
