import fs from "node:fs";

const BASE = "http://127.0.0.1:8090/api";
const USER = "adminbpk";
const PASS = "Penabur#2026";

const jar = (res) =>
  (res.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).filter(Boolean).join("; ");

async function login(username, password) {
  const res = await fetch(`${BASE}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  return { status: res.status, cookie: jar(res), body: await res.json().catch(() => ({})) };
}

async function call(cookie, method, pathname, body) {
  const res = await fetch(`${BASE}${pathname}`, {
    method,
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text.slice(0, 200);
  }
  return { status: res.status, body: json };
}

const owner = await login("Ridwan", "Muhammadd1");
console.log("login pemilik:", owner.status);

let created = await call(owner.cookie, "POST", "/users", {
  username: USER,
  password: PASS,
  name: "Admin Proyek BPK Penabur",
  company: "SEKOLAH BPK PENABUR",
  role: "project",
  projectId: 3,
});
if (created.status === 409) {
  const users = await call(owner.cookie, "GET", "/users");
  const found = users.body.find((u) => u.username === USER);
  const reset = await call(owner.cookie, "PUT", `/users/${found.id}`, {
    password: PASS,
    role: "project",
    projectId: 3,
    name: "Admin Proyek BPK Penabur",
  });
  console.log("akun sudah ada, diperbarui:", reset.status, reset.body.role, reset.body.projectId);
} else {
  console.log("buat akun:", created.status, created.body.role, created.body.projectId);
}

const admin = await login(USER, PASS);
console.log("login admin proyek:", admin.status, admin.body.user?.projectCode);
const data = await call(admin.cookie, "GET", "/data");
console.log("cakupan:", {
  projects: data.body.projects.map((p) => p.code),
  transactions: data.body.transactions.length,
  cashflow: data.body.cashflow.length,
  assets: data.body.assets.length,
  role: data.body.account.role,
});

const trx = await call(admin.cookie, "POST", "/transactions", {
  category_id: 1,
  kind: "pengeluaran",
  date: new Date().toISOString().slice(0, 10),
  amount: 123000,
  description: "Uji lokal admin proyek",
});
console.log("tambah transaksi:", trx.status, trx.body.ref, "project_id", trx.body.project_id);
const upd = await call(admin.cookie, "PUT", `/transactions/${trx.body.id}`, {
  amount: 124000,
  description: "Uji lokal admin proyek (diubah)",
});
console.log("ubah transaksi:", upd.status, upd.body.amount, upd.body.ref);
const del = await call(admin.cookie, "DELETE", `/transactions/${trx.body.id}`);
console.log("hapus ditolak:", del.status);
const prj = await call(admin.cookie, "POST", "/projects", { code: "X", name: "X" });
console.log("proyek ditolak:", prj.status);

const dpm = await login("DPM", "Password123");
const cleaned = await call(dpm.cookie, "DELETE", `/transactions/${trx.body.id}`);
console.log("bersihkan transaksi uji oleh DPM:", cleaned.status);

fs.writeFileSync("/tmp/lk-cookie-admin.txt", admin.cookie);
fs.writeFileSync("/tmp/lk-cookie-owner.txt", owner.cookie);
