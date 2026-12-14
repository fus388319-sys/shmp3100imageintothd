"use strict";

const RUNTIME_URL = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.min.js";
const MODEL_URL = "https://huggingface.co/Ko033/isnet-general-use-onnx/resolve/5349b617911fd60c619b52f32e2b593517b78df3/onnx/model_quantized.onnx";
const ORT_VERSION = "1.22.0";
let sessionPromise = null;

function sendProgress(message) {
  self.postMessage({ type: "progress", message });
}

async function getSession() {
  if (!self.ort) {
    sendProgress("Loading the local image engine…");
    importScripts(RUNTIME_URL);
  }
  if (!self.ort) throw new Error("The background-removal runtime did not start.");
  self.ort.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
  self.ort.env.wasm.numThreads = 1;
  if (!sessionPromise) {
    sessionPromise = (async () => {
      sendProgress("Downloading the background model…");
      const response = await fetch(MODEL_URL);
      if (!response.ok) throw new Error(`Could not download the background-removal model (HTTP ${response.status}).`);
      sendProgress("Preparing the local background model…");
      const modelBytes = await response.arrayBuffer();
      return self.ort.InferenceSession.create(modelBytes, {
        executionProviders: ["wasm"],
        graphOptimizationLevel: "all"
      });
    })();
  }
  try {
    return await sessionPromise;
  } catch (error) {
    sessionPromise = null;
    throw error;
  }
}

self.onmessage = async (event) => {
  if (!event.data || event.data.type !== "run") return;
  try {
    const session = await getSession();
    sendProgress("Analyzing the foreground on this device…");
    const inputData = new Float32Array(event.data.input);
    const tensor = new self.ort.Tensor("float32", inputData, [1, 3, 1024, 1024]);
    const outputs = await session.run({ input_image: tensor });
    const mask = outputs.output_image;
    if (!mask || mask.data.length !== 1024 * 1024) {
      throw new Error("The background model returned an unexpected mask.");
    }
    const output = mask.data.slice();
    self.postMessage({ type: "result", mask: output.buffer }, [output.buffer]);
  } catch (error) {
    self.postMessage({
      type: "error",
      message: error instanceof Error ? error.message : "The background-removal model failed."
    });
  }
};
