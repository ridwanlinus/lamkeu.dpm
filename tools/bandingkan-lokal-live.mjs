import fs from "node:fs";

const LOCAL = "http://127.0.0.1:8090/api";
const LIVE = "https://lamkeudpm.vercel.app/api";
const FIELDS = ["projects", "categories", "transactions", "cashflow", "assets"];

const jar = (res) =>
  (res.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).filter(Boolean).join("; ");

async function login(base, username, password) {
  const res = await fetch(`${base}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  return { status: res.status, cookie: jar(res), body: await res.json().catch(() => ({})) };
}

async function data(base, cookie) {
  const res = await fetch(`${base}/data`, { headers: { Cookie: cookie } });
  return res.json();
}

const local = await login(LOCAL, "DPM", "Password123");
const live = await login(LIVE, "DPM", "Password123");
const liveData = await data(LIVE, live.cookie);
const localData = await data(LOCAL, local.cookie);

const canonical = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .filter((k) => k !== "ref_code")
      .sort()
      .map((k) => `${k}:${canonical(value[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
};

const hasil = FIELDS.map((field) => ({
  field,
  local: localData[field]?.length ?? -1,
  live: liveData[field]?.length ?? -1,
  sama: canonical(localData[field]) === canonical(liveData[field]),
}));
console.table(hasil);
const beda = hasil.filter((row) => !row.sama).map((row) => row.field);
console.log(beda.length ? `BEDA pada: ${beda.join(", ")}` : "Semua daftar identik (ref_code lokal dikecualikan).");

const admin = await login(LOCAL, "adminbpk", "Penabur#2026");
const adminData = await data(LOCAL, admin.cookie);
console.log("admin proyek:", {
  proyek: adminData.projects.map((p) => `${p.code} · ${p.name}`),
  transaksi: adminData.transactions.length,
  cashflow: adminData.cashflow.length,
  aset: adminData.assets.length,
  role: adminData.account.role,
  projectCode: adminData.account.projectCode,
});

fs.writeFileSync("/tmp/lk-cookie-admin.txt", admin.cookie);
