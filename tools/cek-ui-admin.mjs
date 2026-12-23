import fs from "node:fs";
import { spawn } from "node:child_process";

const URL_APP = "http://127.0.0.1:8090";
const cookie = fs.readFileSync("/tmp/lk-cookie-admin.txt", "utf8").trim();
const session = cookie.split(";").map((part) => part.trim()).find((p) => p.startsWith("lk_session="));
if (!session) throw new Error("cookie sesi admin tidak ditemukan");
const value = session.split("=").slice(1).join("=");

const chrome = spawn(
  "google-chrome",
  [
    "--headless=new",
    "--remote-debugging-port=9222",
    "--user-data-dir=/tmp/chrome-lk-ui",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "about:blank",
  ],
  { stdio: "ignore" },
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function targetUrl() {
  for (let i = 0; i < 50; i += 1) {
    try {
      const res = await fetch("http://127.0.0.1:9222/json/new?about:blank", { method: "PUT" });
      if (res.ok) return (await res.json()).webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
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

function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

await send("Page.enable");
await send("Runtime.enable");
await send("Log.enable");
await send("Network.enable");
await send("Network.setCookie", {
  name: "lk_session",
  value: decodeURIComponent(value),
  domain: "127.0.0.1",
  path: "/",
  httpOnly: true,
});

const evaluate = async (expression) => {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  return res.result?.result?.value;
};

async function open(hash) {
  await send("Page.navigate", { url: `${URL_APP}/${hash}` });
  await sleep(1800);
  const info = await evaluate(`(() => {
    const links = [...document.querySelectorAll(".nav a")];
    return JSON.stringify({
      hash: location.hash,
      heading: document.querySelector("#view h1")?.textContent?.trim() || "",
      role: document.querySelector("#user-role")?.textContent?.trim() || "",
      nav: links.map((a) => (a.hidden ? "-" : a.textContent.trim())),
      statProjects: document.querySelector("#stat-projects")?.textContent?.trim() || "",
      newTransaction: Boolean(document.querySelector('[data-action="new-transaction"]')),
      editTransaction: Boolean(document.querySelector('[data-action="edit-selected"]')),
      deleteTransaction: Boolean(document.querySelector('[data-action="delete-selected"]')),
      newProject: Boolean(document.querySelector('[data-action="new-project"]')),
      manageUsers: Boolean(document.querySelector('[data-action="new-user"]')),
      ledgerRows: document.querySelectorAll("#ledger-body tr").length,
    });
  })()`);
  return JSON.parse(info || "{}");
}

console.log("Buku kas (halaman awal admin proyek):");
console.log(await open("#/ledger"));
console.log("\nDashboard proyek:");
console.log(await open("#/project"));
console.log("\nPaksa buka halaman terlarang (#/cashflow, #/users):");
console.log(await open("#/cashflow"));
console.log(await open("#/users"));
console.log("\nForm transaksi admin proyek:");
await open("#/ledger");
console.log(
  JSON.parse(
    await evaluate(`(() => {
      document.querySelector('[data-action="new-transaction"]').click();
      const dialog = document.querySelector('#modal');
      const info = {
        open: dialog.open,
        projectSelect: Boolean(dialog.querySelector('#f-project')),
        projectLocked: dialog.querySelector('input[name="project_id"]')?.value ?? null,
        projectText: [...dialog.querySelectorAll('input[disabled]')].map((i) => i.value),
        refPlaceholder: dialog.querySelector('#f-ref')?.placeholder ?? '',
        refValue: dialog.querySelector('#f-ref')?.value ?? '',
        submitLabel: dialog.querySelector('button[type="submit"]')?.textContent?.trim() ?? '',
      };
      dialog.close();
      return JSON.stringify(info);
    })()`),
  ),
);

console.log("\nForm pengguna di akun pemilik (pembuatan admin proyek):");
const ownerCookie = fs.readFileSync("/tmp/lk-cookie-owner.txt", "utf8").trim();
const ownerSession = ownerCookie.split(";").map((p) => p.trim()).find((p) => p.startsWith("lk_session="));
await send("Network.setCookie", {
  name: "lk_session",
  value: decodeURIComponent(ownerSession.split("=").slice(1).join("=")),
  domain: "127.0.0.1",
  path: "/",
  httpOnly: true,
});
/* Muat ulang penuh supaya sesi pemilik dipakai (ganti hash saja tidak memuat ulang). */
await send("Page.navigate", { url: `${URL_APP}/?owner=${Date.now()}#/users` });
await sleep(2000);
await evaluate(`document.querySelector('[data-action="new-user"]')?.click()`);
await sleep(1200);
console.log(
  JSON.parse(
    await evaluate(`(() => {
      const dialog = document.querySelector('#modal');
      const role = dialog.querySelector('#f-role');
      const info = {
        open: dialog.open,
        roleOptions: role ? [...role.options].map((o) => o.value + ':' + o.textContent.trim()) : [],
        projectHiddenInitially: dialog.querySelector('#f-project-wrap')?.hidden ?? null,
        projectOptions: [...dialog.querySelectorAll('#f-projectId option')].map((o) => o.textContent.trim()),
      };
      if (role) {
        role.value = 'project';
        role.dispatchEvent(new Event('change', { bubbles: true }));
        info.projectVisibleAfterPick = !dialog.querySelector('#f-project-wrap').hidden;
      }
      dialog.close();
      return JSON.stringify(info);
    })()`),
  ),
);

console.log("\nKirim transaksi lewat form admin proyek:");
await send("Network.setCookie", {
  name: "lk_session",
  value: decodeURIComponent(value),
  domain: "127.0.0.1",
  path: "/",
  httpOnly: true,
});
await send("Page.navigate", { url: `${URL_APP}/?admin=${Date.now()}#/ledger` });
await sleep(2000);
await evaluate(`document.querySelector('[data-action="new-transaction"]')?.click()`);
await sleep(500);
await evaluate(`(() => {
  const dialog = document.querySelector('#modal');
  const amount = dialog.querySelector('#f-amount');
  amount.value = '123000';
  amount.dispatchEvent(new Event('input', { bubbles: true }));
  dialog.querySelector('#f-description').value = 'Uji form lokal admin proyek';
  dialog.querySelector('button[type="submit"]').click();
})()`);
await sleep(2200);
console.log(
  JSON.parse(
    await evaluate(`(() => {
      const rows = [...document.querySelectorAll('#ledger-body tr')].filter((r) => r.dataset.action);
      return JSON.stringify({
        rowCount: rows.length,
        lastRow: rows.at(-1)?.innerText.replace(/\\s+/g, ' ').trim() || '',
        toast: document.querySelector('#toast')?.textContent?.trim() || '',
      });
    })()`),
  ),
);

const api = async (pathname, options = {}) => {
  const res = await fetch(`${URL_APP}/api${pathname}`, options);
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const dpmLogin = await fetch(`${URL_APP}/api/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ username: "DPM", password: "Password123" }),
});
const dpmCookie = (dpmLogin.headers.getSetCookie?.() || [])
  .map((c) => c.split(";")[0])
  .join("; ");
const dpmData = await api("/data", { headers: { Cookie: dpmCookie } });
const uji = dpmData.body.transactions.find((t) => t.description === "Uji form lokal admin proyek");
if (uji) {
  const removed = await api(`/transactions/${uji.id}`, {
    method: "DELETE",
    headers: { Cookie: dpmCookie },
  });
  console.log(`Transaksi uji dihapus dari data lokal: HTTP ${removed.status}`);
}

console.log("\nKesalahan JavaScript:", problems.length ? problems : "tidak ada");

ws.close();
chrome.kill();
