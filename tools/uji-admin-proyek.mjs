import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const WEB = path.join(os.homedir(), "Desktop/DPM/LamanKeuangan/web");
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "lk-admin-"));
fs.copyFileSync(path.join(WEB, "data/seed.json"), path.join(DIR, "seed.json"));

const PORT = 8199;
const BASE = `http://127.0.0.1:${PORT}/api`;
const srv = spawn("node", ["server.mjs"], {
  cwd: WEB,
  env: { ...process.env, PORT: String(PORT), LK_DATA_DIR: DIR },
  stdio: ["ignore", "ignore", "pipe"],
});
srv.stderr.on("data", (chunk) => process.stderr.write(`[server] ${chunk}`));

const fail = (msg) => {
  throw new Error(msg);
};
const expect = (condition, msg) => (condition ? console.log(`  ok  ${msg}`) : fail(msg));

async function ready() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("server tidak siap");
}

function jar(res) {
  return (res.headers.getSetCookie?.() || [])
    .map((c) => c.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

async function login(username, password) {
  const res = await fetch(`${BASE}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, cookie: jar(res), body };
}

async function call(cookie, method, pathname, body) {
  const sendBody = method !== "GET" && method !== "HEAD" && body !== undefined;
  const res = await fetch(`${BASE}${pathname}`, {
    method,
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: sendBody ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text.slice(0, 200);
  }
  return { status: res.status, body: parsed };
}

try {
  await ready();

  console.log("\n1. Pemilik membuat akun admin proyek");
  const owner = await login("Ridwan", "Muhammadd1");
  expect(owner.status === 200, "login pemilik Ridwan");
  const created = await call(owner.cookie, "POST", "/users", {
    username: "adminbpk",
    password: "Rahasia123",
    name: "Admin BPK Penabur",
    role: "project",
    projectId: 3,
  });
  expect(created.status === 201, `buat akun admin proyek (HTTP ${created.status})`);
  expect(created.body.role === "project" && created.body.projectId === 3, "akun tersimpan dengan role project + projectId 3");
  const ownerList = await call(owner.cookie, "GET", "/users");
  expect(
    ownerList.body.some((u) => u.username === "adminbpk" && u.role === "project"),
    "akun muncul di daftar pengguna pemilik",
  );
  const options = await call(owner.cookie, "GET", "/projects");
  expect(
    options.status === 200 && options.body.some((p) => p.id === 3),
    "pemilik mendapat pilihan proyek untuk memasangkan admin",
  );
  const switched = await call(owner.cookie, "PUT", "/users/2", { role: "project", projectId: 3 });
  expect(switched.body.role === "project" && switched.body.projectId === 3, "akun lama bisa diubah menjadi admin proyek");
  const back = await call(owner.cookie, "PUT", "/users/2", { role: "member" });
  expect(back.body.role === "member" && back.body.projectId === 0, "dan bisa dikembalikan menjadi pengguna biasa");

  console.log("\n2. Admin proyek masuk dan melihat cakupan datanya");
  const admin = await login("adminbpk", "Rahasia123");
  expect(admin.status === 200, "login admin proyek");
  const data = await call(admin.cookie, "GET", "/data");
  expect(data.status === 200, "GET /data");
  expect(data.body.projects.length === 1 && data.body.projects[0].code === "SEKOLAH BPK PENABUR", "hanya proyek SEKOLAH BPK PENABUR");
  expect(data.body.transactions.length === 2, "hanya 2 transaksi proyek itu");
  expect(data.body.cashflow.length === 0 && data.body.assets.length === 0, "cashflow & aset perusahaan tidak terlihat");
  expect(data.body.account.role === "project" && data.body.account.projectCode === "SEKOLAH BPK PENABUR", "akun melaporkan role project");

  console.log("\n3. Admin proyek menambah transaksi (nomor referensi otomatis)");
  const trx1 = await call(admin.cookie, "POST", "/transactions", {
    category_id: 1,
    kind: "pengeluaran",
    date: "2026-12-04",
    amount: 155000,
    description: "Uji tambah admin proyek",
  });
  expect(trx1.status === 201, `POST transaksi (HTTP ${trx1.status})`);
  expect(trx1.body.project_id === 3, "proyek terkunci ke proyek yang diawasi");
  expect(trx1.body.ref === "CO-002/SBP/DPM-TOT/XII/2026", `referensi otomatis = ${trx1.body.ref}`);

  console.log("\n4. Admin proyek mengubah transaksi");
  const trx2 = await call(admin.cookie, "PUT", `/transactions/${trx1.body.id}`, {
    amount: 175000,
    description: "Ubah nominal oleh admin proyek",
  });
  expect(trx2.status === 200 && trx2.body.amount === 175000, "PUT transaksi berhasil");
  expect(trx2.body.ref === trx1.body.ref, "referensi tidak berubah saat transaksi diubah");

  console.log("\n5. Batas kewenangan admin proyek ditolak server");
  const forbidden = [
    ["DELETE", `/transactions/${trx1.body.id}`, "hapus transaksi"],
    ["POST", "/projects", "buat proyek"],
    ["PUT", "/projects/3", "ubah proyek"],
    ["POST", "/categories", "buat kategori"],
    ["POST", "/cashflow", "catat cashflow"],
    ["POST", "/assets", "catat aset"],
    ["GET", "/users", "kelola pengguna"],
  ];
  for (const [method, pathname, label] of forbidden) {
    const res = await call(admin.cookie, method, pathname, method === "DELETE" ? undefined : {});
    expect(res.status === 403, `${label} ditolak (HTTP ${res.status})`);
  }

  console.log("\n6. Kode referensi proyek dipakai untuk nomor berikutnya");
  /* Proyek milik akun DPM, jadi kode referensinya diisi pemilik proyek (DPM). */
  const dpm = await login("DPM", "Password123");
  const proj = await call(dpm.cookie, "PUT", "/projects/3", { ref_code: "PG-PNB" });
  expect(proj.status === 200 && proj.body.ref_code === "PG-PNB", "kode referensi proyek diisi PG-PNB");
  const trx3 = await call(admin.cookie, "POST", "/transactions", {
    category_id: 1,
    kind: "pengeluaran",
    date: "2026-12-05",
    amount: 50000,
    description: "Transaksi dengan kode referensi baru",
  });
  expect(trx3.body.ref === "CO-003/PG-PNB/DPM-TOT/XII/2026", `referensi = ${trx3.body.ref}`);
  const trx4 = await call(admin.cookie, "POST", "/transactions", {
    category_id: 8,
    kind: "pemasukan",
    date: "2026-12-05",
    amount: 90000,
    description: "Pemasukan uji",
  });
  expect(trx4.body.ref === "CI-001/PG-PNB/DPM-TOT/XII/2026", `referensi pemasukan = ${trx4.body.ref}`);

  console.log("\n7. Akun lama tidak terganggu");
  const dpmData = await call(dpm.cookie, "GET", "/data");
  expect(dpm.status === 200 && dpmData.body.projects.length === 1, "DPM tetap melihat proyeknya");
  expect(dpmData.body.transactions.length === 5, `DPM melihat 5 transaksi (HTTP ${dpmData.body.transactions.length})`);
  const memberCreated = await call(owner.cookie, "POST", "/users", {
    username: "ujimember",
    password: "Rahasia123",
    name: "Uji Member",
    maxProjects: 2,
  });
  expect(memberCreated.body.role === "member" && memberCreated.body.projectId === 0, "akun pengguna biasa tetap tanpa proyek khusus");

  console.log("\nSemua uji lulus.");
} catch (error) {
  console.error(`\nGAGAL: ${error.message}`);
  process.exitCode = 1;
} finally {
  srv.kill();
  fs.rmSync(DIR, { recursive: true, force: true });
}
