/**
 * Menyiapkan akun admin proyek di produksi (lamkeudpm.vercel.app).
 * Dijalankan setelah kode peran "project" ter-deploy.
 *
 *   node tools/siapkan-admin-produksi.mjs
 */

const BASE = "https://lamkeudpm.vercel.app/api";
const AKUN = { username: "adminbpk", password: "Penabur#2026", name: "Admin Proyek BPK Penabur" };
const PROYEK_ID = 3;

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

const health = await (await fetch(`${BASE}/health`)).json();
console.log("health:", health);

const owner = await login("Ridwan", "Muhammadd1");
console.log("login pemilik:", owner.status);

const options = await call(owner.cookie, "GET", "/projects");
console.log("endpoint /projects:", options.status, Array.isArray(options.body) ? options.body.map((p) => `${p.id}:${p.code}`) : options.body);

let dibuat = await call(owner.cookie, "POST", "/users", {
  ...AKUN,
  role: "project",
  projectId: PROYEK_ID,
});
if (dibuat.status === 409) {
  const users = await call(owner.cookie, "GET", "/users");
  const ada = users.body.find((u) => u.username.toLowerCase() === AKUN.username);
  if (!ada) throw new Error("Username terpakai tetapi tidak muncul di daftar pengguna.");
  dibuat = await call(owner.cookie, "PUT", `/users/${ada.id}`, {
    password: AKUN.password,
    name: AKUN.name,
    role: "project",
    projectId: PROYEK_ID,
  });
  console.log("akun sudah ada, diperbarui:", dibuat.status);
}
console.log("akun admin proyek:", dibuat.status, dibuat.body.role, "proyek", dibuat.body.projectId);

/* Kode referensi proyek supaya nomor baru mengikuti gaya referensi yang sudah ada. */
const dpm = await login("DPM", "Password123");
const proyek = await call(dpm.cookie, "PUT", `/projects/${PROYEK_ID}`, { ref_code: "PG-PNB" });
console.log("kode referensi proyek:", proyek.status, proyek.body.ref_code);

const admin = await login(AKUN.username, AKUN.password);
console.log("login admin proyek:", admin.status, admin.body.user?.role, admin.body.user?.projectCode);

const data = await call(admin.cookie, "GET", "/data");
console.log("cakupan admin:", {
  proyek: data.body.projects?.map((p) => `${p.code} · ${p.name}`),
  transaksi: data.body.transactions?.length,
  cashflow: data.body.cashflow?.length,
  aset: data.body.assets?.length,
  role: data.body.account?.role,
});

const tolak = await call(admin.cookie, "DELETE", "/transactions/223");
const tolakProyek = await call(admin.cookie, "POST", "/projects", { code: "X", name: "X" });
console.log("hapus transaksi ditolak:", tolak.status, "| buat proyek ditolak:", tolakProyek.status);

const dpmData = await call(dpm.cookie, "GET", "/data");
console.log("data DPM tetap:", {
  projects: dpmData.body.projects?.length,
  transactions: dpmData.body.transactions?.length,
  cashflow: dpmData.body.cashflow?.length,
  assets: dpmData.body.assets?.length,
  total: dpmData.body.transactions?.reduce((sum, t) => sum + t.amount, 0),
});
