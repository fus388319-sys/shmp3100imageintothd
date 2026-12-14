# ShMp3100 4K / 8K Image Upscaler

A browser-based image upscaler for resizing photos to a 4K or 8K longest edge. Upload an image, compare the original with the result, and download it in JPEG, PNG, or WebP format.

## Features

- Resize JPG, PNG, WebP, or AVIF images to a 3840 px (4K) or 7680 px (8K) longest edge.
- Preview the original and processed image side by side.
- Remove an image background locally in your browser and export the transparent result as PNG.
- Download the processed image without creating an account.
- Optionally sign in with Google or email to save images to your own Firebase Storage account.
- Responsive layout with ShMp3100 branding.

## Run locally

1. Install [Node.js](https://nodejs.org/) if it is not already installed.
2. Double-click `Run Upscaler.bat`.
3. Keep the terminal window open while using the upscaler. The script starts a localhost server and opens the page.

Do not open `web/upscaler.html` directly as a file. Browsers block the background-removal Web Worker on a `file://` origin.

## Use

1. Upload or drop a JPG, PNG, WebP, or AVIF image (up to 25 MB).
2. Choose 4K or 8K and an export format.
3. Click **Resize image** to create the output. Use **Remove background** first if you need a transparent subject cutout.
4. Compare the before-and-after previews, then click **Download image**.

Images are limited to 40 megapixels for browser processing. The first background-removal run downloads the ONNX Runtime Web engine and ISNet model; the photo itself stays in the browser. Background removal requires serving the page over HTTP or HTTPS.

## Important limitation

Upscaling uses standard browser Canvas resizing. It changes pixel dimensions but is not AI super-resolution and cannot restore detail that was not present in the original image.

## Optional Firebase image storage

Local editing and downloads work without Firebase. To enable account sign-in and private cloud storage, configure the Firebase web app settings in `web/firebase-config.js`, enable Google and Email/Password sign-in, and deploy the Firebase Storage rules. Firebase Storage setup may require a billing-enabled project.

## Project files

- `web/upscaler.html` — upscaler interface
- `web/upscaler.css` — responsive styles
- `web/upscaler.js` — image processing, previews, downloads, and optional Firebase storage
- `web/background-removal-worker.js` — local background-removal model worker
- `web/local-server.js` and `Run Upscaler.bat` — localhost launcher
