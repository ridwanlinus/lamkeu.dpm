#!/usr/bin/env node
/**
 * Pulihkan cadangan LamanKeuangan (hasil tools/backup.mjs).
 *
 *   node tools/restore.mjs                       # latest.json -> data/lamankeungan.json
 *   node tools/restore.mjs --file backup/lamkeudpm-20261204-101500.json
 *   node tools/restore.mjs --data-dir /srv/lk --dry-run
 *   node tools/restore.mjs --to supabase         # butuh SUPABASE_URL + SUPABASE_SECRET_KEY
 *
 * Dua tujuan:
 * - file (bawaan): tulis ke <data-dir>/lamankeungan.json, yaitu berkas yang dibaca
 *   server mode berkas. Akun dan rahasia sesi yang sudah ada di berkas itu tetap
 *   dipertahankan; hanya proyek, kategori, transaksi, cashflow, dan aset diganti.
 *   Berkas lama disalin dulu ke <backup>/sebelum-pulih-<waktu>.json.
 * - supabase: ganti daftar data pada objek Supabase Storage, sementara daftar
 *   pengguna dan rahasia sesi di objek itu dibiarkan utuh. Kredensial dibaca dari
 *   lingkungan atau dari .deploy-secrets (SUPABASE_URL, SUPABASE_SECRET_KEY).
 *
 * Pakai --dry-run untuk melihat apa yang akan berubah tanpa menulis apa pun.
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

const text = (value, fallback = "") =>
  value === null || value === undefined ? fallback : String(value).trim();

/** next id untuk tiap daftar, sama seperti normalize() di lib/store.mjs. */
function nextOf(lists) {
  const max = (rows) => rows.reduce((value, row) => Math.max(value, Number(row?.id) || 0), 0);
  return Object.fromEntries(FIELDS.map((field) => [field, max(lists[field]) + 1]));
}

function readBundle(file) {
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  const bundle = {};
  for (const field of FIELDS) {
    if (!Array.isArray(raw[field])) {
      throw new Error(`Berkas cadangan tidak punya daftar '${field}': ${file}`);
    }
    bundle[field] = raw[field];
  }
  bundle._backup = raw._backup || {};
  return bundle;
}

/** Kredensial Supabase dari lingkungan, atau dari .deploy-secrets di folder web. */
function supabaseConfig() {
  const env = { ...process.env };
  if (!env.SUPABASE_URL || !(env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY)) {
    const file = path.join(WEB_DIR, ".deploy-secrets");
    if (fs.existsSync(file)) {
      for (const line of fs.readFileSync(file, "utf8").split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eq = trimmed.indexOf("=");
        if (eq < 1) continue;
        const key = trimmed.slice(0, eq).trim();
        const value = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
        if (!env[key] && value) env[key] = value;
      }
    }
  }
  const url = text(env.SUPABASE_URL).replace(/\/+$/, "");
  const key = text(env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY);
  const bucket = text(env.LK_SUPABASE_BUCKET, "lamankeungan") || "lamankeungan";
  const object = text(env.LK_SUPABASE_OBJECT, "lamankeungan.json") || "lamankeungan.json";
  return { url, key, bucket, object };
}

function supabaseHeaders(key, extra = {}) {
  const headers = { apikey: key, ...extra };
  // Kunci lama berbentuk JWT (eyJ...) juga diterima lewat Authorization.
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  return headers;
}

const rp = (value) => "Rp " + Number(value || 0).toLocaleString("id-ID");
const summarize = (lists) =>
  FIELDS.map((field) => `${field} ${lists[field].length}`).join(" · ");

async function restoreSupabase(bundle, dryRun) {
  const { url, key, bucket, object } = supabaseConfig();
  if (!url || !key) {
    throw new Error(
      "SUPABASE_URL dan SUPABASE_SECRET_KEY belum ada. Isi .deploy-secrets atau " +
        "setel variabel lingkungannya, lalu jalankan lagi.",
    );
  }
  const target = `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeURIComponent(object)}`;

  const current = await fetch(target, { headers: supabaseHeaders(key) });
  let existing = null;
  if (current.ok) {
    existing = JSON.parse(await current.text());
  } else if ([400, 404].includes(current.status)) {
    console.log("Objek Supabase belum ada; akan dibuat baru (akun bawaan dibuat server).");
  } else {
    throw new Error(`Gagal membaca objek Supabase: HTTP ${current.status} ${await current.text()}`);
  }

  const merged = existing ? { ...existing } : {};
  for (const field of FIELDS) merged[field] = bundle[field];
  merged.next = { ...(existing?.next || {}), ...nextOf(bundle) };
  if (existing) {
    merged.users = existing.users || [];
    merged.secret = existing.secret || "";
  }

  console.log(`Tujuan          : supabase:${bucket}/${object}`);
  console.log(`Data dipulihkan : ${summarize(bundle)}`);
  if (existing) {
    console.log(
      `Dipertahankan   : ${merged.users.length} pengguna, rahasia sesi, ` +
        `aset ${existing.assets?.length ?? 0} → ${merged.assets.length}`,
    );
  }
  const total = bundle.transactions.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  console.log(`Total transaksi : ${rp(total)}`);

  if (dryRun) {
    console.log("--dry-run: tidak ada yang diunggah.");
    return;
  }
  const res = await fetch(target, {
    method: "POST",
    headers: supabaseHeaders(key, {
      "Content-Type": "application/json",
      "x-upsert": "true",
    }),
    body: JSON.stringify(merged),
  });
  if (!res.ok) {
    throw new Error(`Gagal mengunggah ke Supabase: HTTP ${res.status} ${await res.text()}`);
  }
  console.log("Selesai: data Supabase sudah dipulihkan.");
}

function restoreFile(bundle, dataDir, backupDir, dryRun) {
  const target = path.join(dataDir, "lamankeungan.json");
  let existing = null;
  if (fs.existsSync(target)) {
    try {
      existing = JSON.parse(fs.readFileSync(target, "utf8"));
    } catch {
      existing = null;
    }
  }

  const merged = {};
  for (const field of FIELDS) merged[field] = bundle[field];
  merged.users = existing?.users || [];
  merged.secret = existing?.secret || "";
  merged.next = { ...(existing?.next || {}), ...nextOf(bundle) };

  console.log(`Tujuan          : ${target}`);
  console.log(`Data dipulihkan : ${summarize(bundle)}`);
  console.log(
    `Dipertahankan   : ${merged.users.length} pengguna dan rahasia sesi lokal`,
  );
  const total = bundle.transactions.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  console.log(`Total transaksi : ${rp(total)}`);

  if (dryRun) {
    console.log("--dry-run: tidak ada berkas yang ditulis.");
    return;
  }

  fs.mkdirSync(dataDir, { recursive: true });
  if (existing) {
    fs.mkdirSync(backupDir, { recursive: true });
    const before = path.join(backupDir, `sebelum-pulih-${stamp()}.json`);
    fs.copyFileSync(target, before);
    console.log(`Salinan data lama: ${before}`);
  }
  fs.writeFileSync(target, JSON.stringify(merged, null, 1));
  console.log("Selesai: data lokal sudah dipulihkan.");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const to = text(args.to, "file") || "file";
  const backupDir = path.resolve(args.out || process.env.LK_BACKUP_DIR || path.join(WEB_DIR, "backup"));
  const file = path.resolve(args.file || path.join(backupDir, "latest.json"));
  const dataDir = path.resolve(args["data-dir"] || process.env.LK_DATA_DIR || path.join(WEB_DIR, "data"));
  const dryRun = args["dry-run"] === "true";

  if (!["file", "supabase"].includes(to)) {
    throw new Error("--to harus 'file' atau 'supabase'.");
  }
  if (!fs.existsSync(file)) {
    throw new Error(`Berkas cadangan tidak ditemukan: ${file}\nJalankan dulu: node tools/backup.mjs`);
  }

  const bundle = readBundle(file);
  const meta = bundle._backup;
  console.log(`Berkas cadangan : ${file}`);
  if (meta.at) console.log(`Dibuat          : ${meta.at} dari ${meta.base || "?"} (akun ${meta.user || "?"})`);

  if (to === "supabase") await restoreSupabase(bundle, dryRun);
  else restoreFile(bundle, dataDir, backupDir, dryRun);
}

main().catch((error) => {
  console.error(`Pemulihan gagal: ${error.message}`);
  process.exitCode = 1;
});
