#!/usr/bin/env node
/**
 * Calon pihak dari uraian cashflow lama.
 *
 * Membaca berkas data (bawaan: data/lamankeungan.json, atau LK_DATA_DIR) lalu
 * mencetak nama orang/vendor yang muncul di kolom Keterangan (description),
 * dikelompokkan supaya pemilik bisa membuat master Pihak lalu memilihnya di
 * formulir cashflow. Tool ini TIDAK mengubah data.
 *
 *   node tools/calon-pihak.mjs
 *   node tools/calon-pihak.mjs --file backup/latest.json
 *   node tools/calon-pihak.mjs --json
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.dirname(HERE);

function parseArgs(argv) {
  const args = { file: null, json: false };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--json") args.json = true;
    else if (argv[i] === "--file" && argv[i + 1]) args.file = argv[++i];
  }
  return args;
}

const args = parseArgs(process.argv);
const dataDir = process.env.LK_DATA_DIR
  ? path.resolve(process.env.LK_DATA_DIR)
  : path.join(WEB_DIR, "data");
const file = path.resolve(args.file || path.join(dataDir, "lamankeungan.json"));

if (!fs.existsSync(file)) {
  console.error(`Berkas data tidak ditemukan: ${file}`);
  process.exit(1);
}

let data;
try {
  data = JSON.parse(fs.readFileSync(file, "utf8"));
} catch (error) {
  console.error(`Berkas data tidak bisa dibaca: ${error.message}`);
  process.exit(1);
}

const rows = Array.isArray(data.cashflow) ? data.cashflow : [];

/*
 * Pola nama di uraian lama:
 *   "Entertainment Pak Andi RM Alam Sari (KTR)"   -> "Pak Andi"
 *   "Kasbon pak Agus (KTR)"                       -> "pak Agus"
 *   "Uang keluar: Bang Gum (KTR)"                 -> "Bang Gum"
 *   "Jamuan Pak Joseph Siregar (Investor ...)"    -> "Pak Joseph Siregar"
 *   "Uang Bensin Bapak Diande (KLP)"              -> "Bapak Diande"
 *   "UM Manalu"                                   -> "UM Manalu"
 * Cocokkan nama utuh dari master Pihak dulu di menu Pihak; daftar ini hanya
 * petunjuk, ejaan bisa berbeda (mis. "UM edho" = "UM Edho").
 */
const PATTERNS = [
  /\b(?:Pak|Bapak|Bu|Ibu|Bang|Mas|Kak|Mbak|Om|Tante)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?/g,
  /\bUM\s+[A-Za-z]{3,}/g,
  /\ba\.n\.?\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?/gi,
];

const counts = new Map();
for (const row of rows) {
  const description = String(row.description || "");
  for (const pattern of PATTERNS) {
    for (const match of description.matchAll(pattern)) {
      const name = match[0].replace(/^a\.n\.?\s*/i, "").replace(/\s+/g, " ").trim();
      if (!name) continue;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
  }
}

const list = [...counts.entries()]
  .map(([name, count]) => ({ name, count }))
  .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "id"));

if (args.json) {
  console.log(JSON.stringify(list, null, 2));
} else {
  console.log(`Berkas: ${file}`);
  console.log(`Transaksi cashflow: ${rows.length}`);
  console.log(`Belum punya pihak (party_id kosong): ${rows.filter((row) => !row.party_id).length}`);
  if (!list.length) {
    console.log("Tidak ada calon nama di uraian.");
  } else {
    console.log(`\nCalon pihak (${list.length}):`);
    for (const item of list) console.log(`  ${String(item.count).padStart(3)}x  ${item.name}`);
  }
  console.log("\nLangkah: buka menu Pihak -> + Pihak, buat pihak yang memang ada,");
  console.log("lalu ubah transaksi cashflow lama dan pilih pihaknya.");
}
