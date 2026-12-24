#!/usr/bin/env node
/**
 * Pihak cashflow otomatis dari keterangan:
 * 1. Buat master Pihak untuk nama orang yang dikenal di keterangan (mis. Andi,
 *    Ridwan, Kondang, Gugum) bila belum ada.
 * 2. Isi party_id/party_role cashflow yang masih kosong sesuai nama di
 *    keterangan (uang keluar → penerima, uang masuk → pic). Pihak yang sudah
 *    terisi tidak ditimpa.
 *
 *   node tools/migrasi-pihak-cashflow.mjs --file data/lamankeungan.json
 *   node tools/migrasi-pihak-cashflow.mjs --file data/lamankeungan.json --apply
 *   node tools/migrasi-pihak-cashflow.mjs --to supabase --apply
 *
 * Tanpa --apply hanya menampilkan rencana perubahan (dry-run). Kredensial
 * Supabase dibaca dari lingkungan atau dari .deploy-secrets (jangan di-commit).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrateCashflowParties } from "../lib/pihak-cashflow.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.dirname(HERE);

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
  const url = String(env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const bucket = String(env.LK_SUPABASE_BUCKET || "lamankeungan").trim() || "lamankeungan";
  const object = String(env.LK_SUPABASE_OBJECT || "lamankeungan.json").trim() || "lamankeungan.json";
  return { url, key, bucket, object };
}

function headers(key, extra = {}) {
  const out = { apikey: key, ...extra };
  if (key.startsWith("eyJ")) out.Authorization = `Bearer ${key}`;
  return out;
}

function describeChanges(data, before, args) {
  console.log(`Tujuan            : ${before.target}`);
  console.log(`Sebelum           : ${before.rowCount} cashflow · ${before.partyCount} pihak`);
  console.log(`Pihak baru        : ${before.added.length}`);
  for (const p of before.added) console.log(`  + #${p.id}  ${p.name} (${p.type})`);

  const changes = before.changes;
  console.log(`Cashflow diubah   : ${changes.length} dari ${before.rowCount}`);
  const pair = new Map();
  for (const ch of changes) {
    const key = `${ch.kind === "masuk" ? "masuk" : "keluar"} → ${ch.party}`;
    pair.set(key, (pair.get(key) || 0) + 1);
  }
  for (const [key, count] of [...pair.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    console.log(`  ${String(count).padStart(3)}x  ${key}`);
  }
  if (args.verbose === "true") {
    console.log("Rincian per baris:");
    for (const ch of changes) {
      console.log(`  #${ch.id}  ${ch.kind === "masuk" ? "masuk" : "keluar"} → ${ch.party}  | ${ch.description.slice(0, 80)}`);
    }
  }
  const stillEmpty = data.cashflow.filter((row) => !(Number(row.party_id) > 0)).length;
  console.log(`Sisa tanpa pihak  : ${stillEmpty}`);
}

function migrate(data) {
  const before = {
    rowCount: data.cashflow?.length ?? 0,
    partyCount: data.parties?.length ?? 0,
  };
  const result = migrateCashflowParties(data);
  before.added = result.added;
  before.changes = result.changes;
  return before;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const apply = args.apply === "true";
  const dryRun = !apply;

  if (args.to === "supabase") {
    const { url, key, bucket, object } = supabaseConfig();
    if (!url || !key) {
      throw new Error("SUPABASE_URL dan SUPABASE_SECRET_KEY belum ada. Isi .deploy-secrets atau lingkungan.");
    }
    const target = `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeURIComponent(object)}`;
    const res = await fetch(target, { headers: headers(key) });
    if (!res.ok) throw new Error(`Gagal membaca objek Supabase: HTTP ${res.status} ${await res.text()}`);
    const raw = await res.text();
    const data = JSON.parse(raw);
    const before = migrate(data);
    before.target = `supabase:${bucket}/${object}`;
    describeChanges(data, before, args);
    if (dryRun) {
      console.log("--dry-run: tidak ada yang diunggah. Tambah --apply untuk menerapkan.");
      return;
    }
    const backupDir = path.resolve(args.out || path.join(WEB_DIR, "backup"));
    fs.mkdirSync(backupDir, { recursive: true });
    const backupFile = path.join(backupDir, `sebelum-migrasi-pihak-${stamp()}.json`);
    fs.writeFileSync(backupFile, raw);
    console.log(`Cadangan objek lama: ${backupFile}`);
    const upload = await fetch(target, {
      method: "POST",
      headers: headers(key, { "Content-Type": "application/json", "x-upsert": "true" }),
      body: JSON.stringify(data),
    });
    if (!upload.ok) throw new Error(`Gagal mengunggah ke Supabase: HTTP ${upload.status} ${await upload.text()}`);
    console.log("Selesai: data Supabase sudah diperbarui.");
    return;
  }

  const file = path.resolve(args.file || path.join(WEB_DIR, "data", "lamankeungan.json"));
  if (!fs.existsSync(file)) throw new Error(`Berkas data tidak ditemukan: ${file}`);
  const raw = fs.readFileSync(file, "utf8");
  const data = JSON.parse(raw);
  const before = migrate(data);
  before.target = file;
  describeChanges(data, before, args);
  if (dryRun) {
    console.log("--dry-run: berkas tidak ditulis. Tambah --apply untuk menerapkan.");
    return;
  }
  const backupDir = path.resolve(args.out || path.join(WEB_DIR, "backup"));
  fs.mkdirSync(backupDir, { recursive: true });
  const backupFile = path.join(backupDir, `sebelum-migrasi-pihak-${stamp()}.json`);
  fs.writeFileSync(backupFile, raw);
  fs.writeFileSync(file, JSON.stringify(data, null, 1));
  console.log(`Cadangan berkas lama: ${backupFile}`);
  console.log("Selesai: berkas data sudah diperbarui.");
}

main().catch((error) => {
  console.error(`Migrasi gagal: ${error.message}`);
  process.exitCode = 1;
});
