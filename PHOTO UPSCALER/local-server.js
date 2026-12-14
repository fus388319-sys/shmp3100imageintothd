"use strict";

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { execFile } = require("node:child_process");

const HOST = "127.0.0.1";
const DEFAULT_PORT = 8766;
const ROOT = __dirname;
const CONTENT_TYPES = {
  ".avif": "image/avif",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp"
};

const server = http.createServer((request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end("Method not allowed.");
    return;
  }

  let requestPath;
  try {
    requestPath = decodeURIComponent(new URL(request.url, `http://${HOST}`).pathname);
  } catch {
    response.writeHead(400);
    response.end("Invalid request path.");
    return;
  }
  if (requestPath === "/") requestPath = "/upscaler.html";

  const filePath = path.resolve(ROOT, `.${requestPath}`);
  const relativePath = path.relative(ROOT, filePath);
  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    response.writeHead(403);
    response.end("Forbidden.");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(error.code === "ENOENT" || error.code === "EISDIR" ? 404 : 500);
      response.end(error.code === "ENOENT" || error.code === "EISDIR" ? "Not found." : "Unable to read file.");
      return;
    }

    response.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Length": content.length,
      "Content-Type": CONTENT_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff"
    });
    response.end(request.method === "HEAD" ? undefined : content);
  });
});

function openPage(url) {
  if (process.env.NO_OPEN === "1") return;
  if (process.platform === "win32") {
    execFile("cmd.exe", ["/d", "/s", "/c", "start", "", url], { windowsHide: true }, () => {});
  }
}

server.on("listening", () => {
  const address = server.address();
  const url = `http://${HOST}:${address.port}/upscaler.html`;
  console.log(`ShMp3100 upscaler is running at ${url}`);
  console.log("Keep this window open while using the site. Press Ctrl+C to stop the server.");
  openPage(url);
});

let triedFallbackPort = false;
server.on("error", (error) => {
  if (error.code === "EADDRINUSE" && !triedFallbackPort && !server.address()) {
    triedFallbackPort = true;
    console.log(`Port ${DEFAULT_PORT} is busy; choosing an available local port.`);
    server.listen(0, HOST);
    return;
  }
  console.error(`Could not start the local image server: ${error.message}`);
  process.exitCode = 1;
});

server.listen(DEFAULT_PORT, HOST);
