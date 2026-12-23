#!/usr/bin/env node
/**
 * Cadangkan data akun LamanKeuangan ke berkas JSON lokal.
 *
 *   node tools/backup.mjs
 *   node tools/backup.mjs --user DPM --out ~/cadangan-lamkeu
 *   node tools/backup.mjs --base http://localhost:8090
 *
 * Sumber bawaan adalah situs live https://lamkeudpm.vercel.app dengan akun DPM;
 * arahkan --base ke server lain (mis. localhost:8090) untuk mencadangkan versi
 * lokal. Hasilnya <out>/lamkeudpm-YYYYMMDD-HHMMSS.json beserta salinan
 * <out>/latest.json yang dipakai restore.mjs bila tanpa --file.
 *
 * Yang disimpan hanya data: proyek, kategori, transaksi, cashflow, dan aset.
 * Daftar pengguna serta rahasia sesi tidak pernah ikut ke berkas cadangan.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.dirname(HERE);
const FIELDS = ["projects", "categories", "transactions", "cashflow", "assets"];

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i];
    if (!item.startsWith("--")) continue;
    const key = item.slice(2);
    const eq = key.indexOf("=");
    if (eq >= 0) {
      args[key.slice(0, eq)] = key.slice(eq + 1);
    } else {
      const next = argv[i + 1];
      args[key] = next && !next.startsWith("--") ? (i += 1, next) : "true";
    }
  }
  return args;
}

function stamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

const rp = (value) => "Rp " + Number(value || 0).toLocaleString("id-ID");

const args = parseArgs(process.argv.slice(2));
const base = (args.base || process.env.LK_BASE || "https://lamkeudpm.vercel.app").replace(/\/+$/, "");
const username = args.user || process.env.LK_USER || "DPM";
const password = args.pass || process.env.LK_PASS || "Password123";
const outDir = path.resolve(args.out || process.env.LK_BACKUP_DIR || path.join(WEB_DIR, "backup"));
const keep = Math.max(1, Math.trunc(Number(args.keep ?? process.env.LK_KEEP ?? 30)) || 30);

/** Sisakan hanya `keep` cadangan harian terbaru; latest.json tidak dihitung. */
function prune(dir, limit) {
  const files = fs
    .readdirSync(dir)
    .filter((name) => /^lamkeudpm-\d{8}-\d{6}\.json$/.test(name))
    .sort();
  const extra = files.slice(0, Math.max(0, files.length - limit));
  for (const name of extra) fs.unlinkSync(path.join(dir, name));
  return extra.length;
}

function cookieOf(response) {
  const list = response.headers.getSetCookie?.() || [];
  const raw = list.length ? list : [response.headers.get("set-cookie") || ""];
  const pairs = raw
    .flatMap((entry) => String(entry).split(/,(?=[^;]+=)/))
    .map((entry) => entry.split(";")[0].trim())
    .filter(Boolean);
  return pairs.join("; ");
}

async function main() {
  const login = await fetch(`${base}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!login.ok) {
    const detail = await login.text().catch(() => "");
    throw new Error(`Gagal masuk sebagai ${username}: HTTP ${login.status} ${detail.slice(0, 200)}`);
  }
  const cookie = cookieOf(login);
  if (!cookie) throw new Error("Server tidak mengirim cookie sesi; tidak bisa membaca data.");

  const res = await fetch(`${base}/api/data`, { headers: { Cookie: cookie } });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Gagal membaca data: HTTP ${res.status} ${detail.slice(0, 200)}`);
  }
  const payload = await res.json();

  const now = new Date();
  const bundle = {
    _backup: {
      base,
      user: username,
      at: now.toISOString(),
      counts: Object.fromEntries(FIELDS.map((field) => [field, payload[field]?.length ?? 0])),
    },
  };
  for (const field of FIELDS) {
    if (!Array.isArray(payload[field])) throw new Error(`Jawaban server tidak punya daftar '${field}'.`);
    bundle[field] = payload[field];
  }

  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `lamkeudpm-${stamp(now)}.json`);
  const raw = JSON.stringify(bundle, null, 1);
  fs.writeFileSync(file, raw);
  fs.writeFileSync(path.join(outDir, "latest.json"), raw);
  const removed = prune(outDir, keep);

  const totalProyek = bundle.transactions.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  console.log(`Cadangan tersimpan: ${file}`);
  console.log(`  sumber        : ${base} (akun ${username})`);
  console.log(`  proyek        : ${bundle.projects.length}`);
  console.log(`  kategori      : ${bundle.categories.length}`);
  console.log(`  transaksi     : ${bundle.transactions.length} (${rp(totalProyek)})`);
  console.log(`  cashflow      : ${bundle.cashflow.length}`);
  console.log(`  aset          : ${bundle.assets.length}`);
  console.log(`  salinan tetap : ${path.join(outDir, "latest.json")}`);
  if (removed) console.log(`  retensi       : ${removed} cadangan lama dihapus (menyimpan ${keep} terbaru)`);
}

main().catch((error) => {
  console.error(`Cadangan gagal: ${error.message}`);
  process.exitCode = 1;
});
