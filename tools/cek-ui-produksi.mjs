/**
 * Cek tampilan akun admin proyek di produksi (hanya membaca).
 *
 *   node tools/cek-ui-produksi.mjs
 */

import { spawn } from "node:child_process";

const BASE = "https://lamkeudpm.vercel.app";
const AKUN = { username: "adminbpk", password: "Penabur#2026" };

const login = await fetch(`${BASE}/api/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(AKUN),
});
const body = await login.json();
console.log("login:", login.status, body.user?.role, body.user?.projectCode);
const cookie = (login.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
const value = decodeURIComponent(cookie.split("=").slice(1).join("="));

const chrome = spawn(
  "google-chrome",
  [
    "--headless=new",
    "--remote-debugging-port=9223",
    "--user-data-dir=/tmp/chrome-lk-prod",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "about:blank",
  ],
  { stdio: "ignore" },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function targetUrl() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch("http://127.0.0.1:9223/json/new?about:blank", { method: "PUT" });
      if (res.ok) return (await res.json()).webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error("Chrome DevTools tidak siap");
}

const ws = new WebSocket(await targetUrl());
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve, { once: true });
  ws.addEventListener("error", reject, { once: true });
});
let nextId = 1;
const pending = new Map();
const problems = [];
ws.addEventListener("message", (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
    return;
  }
  if (msg.method === "Runtime.exceptionThrown") {
    problems.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text);
  }
  if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
    problems.push(msg.params.entry.text);
  }
});
const send = (method, params = {}) => {
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
};

await send("Page.enable");
await send("Runtime.enable");
await send("Log.enable");
await send("Network.enable");
await send("Network.setCookie", {
  name: "lk_session",
  value,
  domain: "lamkeudpm.vercel.app",
  path: "/",
  httpOnly: true,
  secure: true,
});

const evaluate = async (expression) => {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true });
  return res.result?.result?.value;
};

async function open(hash) {
  await send("Page.navigate", { url: `${BASE}/${hash}` });
  await sleep(2500);
  const info = await evaluate(`(() => {
    const links = [...document.querySelectorAll(".nav a")];
    return JSON.stringify({
      hash: location.hash,
      heading: document.querySelector("#view h1")?.textContent?.trim() || "",
      role: document.querySelector("#user-role")?.textContent?.trim() || "",
      nav: links.map((a) => (a.hidden ? "-" : a.textContent.trim())),
      rows: [...document.querySelectorAll("#ledger-body tr")].filter((r) => r.dataset.action).length,
      newTransaction: Boolean(document.querySelector('[data-action="new-transaction"]')),
      editTransaction: Boolean(document.querySelector('[data-action="edit-selected"]')),
      deleteTransaction: Boolean(document.querySelector('[data-action="delete-selected"]')),
      newProject: Boolean(document.querySelector('[data-action="new-project"]')),
      manageUsers: Boolean(document.querySelector('[data-action="new-user"]')),
    });
  })()`);
  return JSON.parse(info || "{}");
}

console.log("\n#/cashflow (URL yang diminta), seharusnya dialihkan:");
console.log(await open("#/cashflow"));
console.log("\n#/ledger:");
console.log(await open("#/ledger"));
console.log("\n#/project:");
console.log(await open("#/project"));
console.log("\nKesalahan JavaScript:", problems.length ? problems : "tidak ada");

ws.close();
chrome.kill();
