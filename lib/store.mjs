/**
 * Penyimpanan LamanKeuangan versi web: satu berkas JSON, tanpa dependensi.
 *
 * Skema data sama dengan aplikasi desktop (projects, categories, transactions),
 * sehingga data dari SQLite bisa dipindahkan apa adanya lewat data/seed.json.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hashPassword, newSecret, verifyPassword } from "./auth.mjs";
import { ACCOUNTS } from "./buku-kas-coa.mjs";
import {
  CATEGORY_ACCOUNTS,
  CATEGORY_COLORS,
  categoryNameForCode,
  coaCodeOf,
  ensureCoaCategories,
  migrateCashflowCategories,
  resolveCoaAccount,
} from "./kategori-coa.mjs";
import { migrateCashflowParties } from "./pihak-cashflow.mjs";
import { CASH_CODE_ACCOUNTS, cashAccountForCode } from "./coa-akun.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.dirname(HERE);

export const DATA_DIR = process.env.LK_DATA_DIR
  ? path.resolve(process.env.LK_DATA_DIR)
  : path.join(WEB_DIR, "data");

const DB_FILE = path.join(DATA_DIR, "lamankeungan.json");
const SEED_FILE = path.join(DATA_DIR, "seed.json");

/*
 * Dua backend penyimpanan:
 * - "file"     : satu berkas JSON di DATA_DIR (pemakaian lokal, seperti sebelumnya).
 * - "supabase" : satu objek JSON di bucket privat Supabase Storage, karena
 *                filesystem serverless (Vercel) read-only dan memorinya tidak
 *                bertahan antar-instans. Backend ini aktif bila integrasi
 *                Supabase Vercel menyetel SUPABASE_URL beserta kunci server.
 */
const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_KEY =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const SUPABASE_BUCKET = process.env.LK_SUPABASE_BUCKET || "lamankeungan";
const SUPABASE_OBJECT = process.env.LK_SUPABASE_OBJECT || "lamankeungan.json";
const SUPABASE_ON = Boolean(SUPABASE_URL && SUPABASE_KEY);
export const STORAGE_MODE = SUPABASE_ON ? "supabase" : "file";

export const GROUPS = ["Operasional", "Investasi", "Pendanaan"];
export const KINDS = ["pengeluaran", "pemasukan"];
export const STATUSES = ["Berjalan", "Perencanaan", "Selesai", "Ditunda", "Dibatalkan"];

/*
 * Kategori bawaan mengikuti COA (lihat lib/kategori-coa.mjs): nama kategori
 * diawali kode akun COA, mis. "5402 - Biaya Bahan Bakar & Pelumas".
 */
export const DEFAULT_CATEGORIES = CATEGORY_ACCOUNTS.map(([code, name, kind], index) => [
  `${code} - ${name}`,
  "Operasional",
  kind,
  CATEGORY_COLORS[index % CATEGORY_COLORS.length],
]);

/* Master kode kas perusahaan: kode pendek + keterangan, mis. KTR = Kantor Utama. */
export const DEFAULT_CASH_CODES = [["KTR", "Kantor Utama"]];

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function defaultData() {
  return {
    rev: 0,
    projects: [],
    categories: DEFAULT_CATEGORIES.map(([name, grp, kind, color], index) => ({
      id: index + 1, name, grp, kind, color, sort: index,
    })),
    transactions: [],
    cashflow: [],
    parties: [],
    assets: [],
    journals: [],
    employees: [],
    payrolls: [],
    attendances: [],
    daily_attendances: [],
    cash_codes: DEFAULT_CASH_CODES.map(([code, name], index) => ({ id: index + 1, code, name })),
    users: [],
    secret: "",
    next: {
      projects: 1,
      categories: DEFAULT_CATEGORIES.length + 1,
      transactions: 1,
      cashflow: 1,
      parties: 1,
      assets: 1,
      journals: 1,
      employees: 1,
      payrolls: 1,
      attendances: 1,
    daily_attendances: 1,
      cash_codes: DEFAULT_CASH_CODES.length + 1,
      users: 1,
    },
  };
}

/*
 * Akun bawaan saat penyimpanan belum punya pengguna sama sekali. Pemilik (owner)
 * mengelola akun dan batas proyek; pekerjaan yang sudah ada menjadi milik akun
 * DPM agar data lama tidak hilang saat aplikasi beralih ke mode berlogin.
 */
const BOOTSTRAP_USERS = [
  {
    username: "Ridwan",
    password: "Muhammadd1",
    name: "Ridwan",
    role: "owner",
    company: "Laman Keuangan",
    maxProjects: 0,
    photo: "",
  },
  {
    username: "DPM",
    password: "Password123",
    name: "Operator DPM",
    role: "member",
    company: "PT. Diande Putra Mandiri",
    maxProjects: 5,
    /* Foto profil awal akun DPM memakai logo DPM yang sudah dipakai. */
    photo: "/assets/logo-dpm.png",
  },
];

async function ensureAuthSeed() {
  const data = load();
  let changed = false;
  if (!data.secret) {
    data.secret = newSecret();
    changed = true;
  }
  if (!data.users.length) {
    for (const seed of BOOTSTRAP_USERS) {
      data.users.push({
        id: data.next.users++,
        username: seed.username,
        name: seed.name,
        role: seed.role,
        company: seed.company,
        pass: hashPassword(seed.password),
        maxProjects: seed.maxProjects,
        photo: seed.photo || "",
        created_at: new Date().toISOString(),
      });
    }
    const dpm = data.users.find((u) => u.username.toLowerCase() === "dpm");
    for (const project of data.projects) if (!project.owner_id && dpm) project.owner_id = dpm.id;
    for (const row of data.cashflow) if (!row.owner_id && dpm) row.owner_id = dpm.id;
    for (const row of data.assets) if (!row.owner_id && dpm) row.owner_id = dpm.id;
    changed = true;
  } else {
    /* Akun yang dibuat sebelum foto profil ada: lengkapi foto bawaan DPM. */
    const dpm = data.users.find((u) => u.username.toLowerCase() === "dpm");
    if (dpm && dpm.photo === undefined) {
      dpm.photo = "/assets/logo-dpm.png";
      changed = true;
    }
  }
  if (changed) {
    await persist().catch((error) =>
      console.warn("[lamankeungan] Akun bawaan belum bisa disimpan:", error.message),
    );
  }
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function normalize(data) {
  const out = {
    /* Nomor revisi naik setiap penyimpanan; dipakai untuk mendeteksi tulisan bentrok. */
    rev: Math.max(0, Number(data?.rev) || 0),
    projects: Array.isArray(data.projects) ? data.projects : [],
    categories: Array.isArray(data.categories) ? data.categories : [],
    transactions: Array.isArray(data.transactions) ? data.transactions : [],
    // Berkas data lama belum punya cashflow; modul itu mulai dari kosong.
    cashflow: Array.isArray(data.cashflow) ? data.cashflow : [],
    // Master pihak (karyawan, vendor, penerima, PIC) untuk kolom Pihak cashflow.
    parties: Array.isArray(data.parties) ? data.parties : [],
    // Modul aset perusahaan juga ditambahkan belakangan; berkas lama mulai kosong.
    assets: Array.isArray(data.assets) ? data.assets : [],
    // Modul jurnal umum (debit/kredit akun COA); berkas lama mulai kosong.
    journals: Array.isArray(data.journals) ? data.journals : [],
    // Modul HRIS: master karyawan dan riwayat proses payroll.
    employees: Array.isArray(data.employees) ? data.employees : [],
    payrolls: Array.isArray(data.payrolls) ? data.payrolls : [],
    attendances: Array.isArray(data.attendances) ? data.attendances : [],
    daily_attendances: Array.isArray(data.daily_attendances) ? data.daily_attendances : [],
    // Master kode kas; berkas lama diisi kode kas bawaan (KTR = Kantor Utama).
    cash_codes: Array.isArray(data.cash_codes)
      ? data.cash_codes
      : DEFAULT_CASH_CODES.map(([code, name], index) => ({ id: index + 1, code, name })),
    // Akun dan rahasia sesi ditambahkan belakangan; berkas lama mulai kosong
    // lalu diisi otomatis oleh ensureAuthSeed().
    // Akun lama belum punya status; anggap sudah disetujui.
    users: (Array.isArray(data.users) ? data.users : []).map((user) => ({
      ...user,
      status: user.status === "pending" ? "pending" : "active",
    })),
    secret: typeof data.secret === "string" ? data.secret : "",
  };
  const max = (list) => list.reduce((value, row) => Math.max(value, Number(row.id) || 0), 0);
  out.next = {
    projects: Math.max(Number(data?.next?.projects) || 0, max(out.projects) + 1),
    categories: Math.max(Number(data?.next?.categories) || 0, max(out.categories) + 1),
    transactions: Math.max(Number(data?.next?.transactions) || 0, max(out.transactions) + 1),
    cashflow: Math.max(Number(data?.next?.cashflow) || 0, max(out.cashflow) + 1),
    parties: Math.max(Number(data?.next?.parties) || 0, max(out.parties) + 1),
    assets: Math.max(Number(data?.next?.assets) || 0, max(out.assets) + 1),
    journals: Math.max(Number(data?.next?.journals) || 0, max(out.journals) + 1),
    employees: Math.max(Number(data?.next?.employees) || 0, max(out.employees) + 1),
    payrolls: Math.max(Number(data?.next?.payrolls) || 0, max(out.payrolls) + 1),
    attendances: Math.max(Number(data?.next?.attendances) || 0, max(out.attendances) + 1),
    daily_attendances: Math.max(Number(data?.next?.daily_attendances) || 0, max(out.daily_attendances) + 1),
    cash_codes: Math.max(Number(data?.next?.cash_codes) || 0, max(out.cash_codes) + 1),
    users: Math.max(Number(data?.next?.users) || 0, max(out.users) + 1),
  };
  /* Migrasi satu kali: JV-102 (uang makan 7 pekerja) diubah menjadi pembayaran
     sebagian utang upah payroll 19–25 Des 2026. */
  let payrollPartialFix = 0;
  try {
    const jv = out.journals.find((j) => j.ref === "JV-102");
    const payroll = out.payrolls.find(
      (p) => p.period_from === "2026-12-19" && p.period_to === "2026-12-25",
    );
    if (jv && payroll) {
      const hasUpah = (jv.lines || []).some(
        (l) => l.account === "5201" && Number(l.debit) === 50000,
      );
      const hasKas = (jv.lines || []).some(
        (l) => l.account === "1104" && Number(l.credit) === 350000,
      );
      if (hasUpah && hasKas && (Number(payroll.paid_amount) || 0) === 0) {
        jv.description = "Pembayaran sebagian utang upah (uang makan 7 pekerja)";
        jv.lines = [
          { account: "2110", debit: 350000, credit: 0, memo: "Pelunasan sebagian utang upah payroll 19-25 Des 2026" },
          { account: "1104", debit: 0, credit: 350000, memo: "Kas DPM" },
        ];
        payroll.paid_amount = 350000;
        payroll.status = "Dibayar Sebagian";
        payroll.payment_date = jv.date || payroll.payment_date || "";
        payroll.payment_account = "1104";
        payroll.payment_ref = jv.ref;
        payroll.payment_journal_id = jv.id;
        payroll.payments = [
          {
            date: jv.date,
            amount: 350000,
            ref: jv.ref,
            journal_id: jv.id,
            cash_code: "DPM",
            note: "Uang makan 7 pekerja (Rp 50.000/orang)",
          },
        ];
        payrollPartialFix = 1;
      }
    }
  } catch (e) {
    // ignore
  }
  /* Backfill pembayaran parsial payroll (paid_amount, payments). */
  let payrollBackfilled = 0;
  for (const row of out.payrolls) {
    if (row.paid_amount === undefined || row.paid_amount === null) {
      row.paid_amount = row.status === "Dibayar" ? Number(row.total_net) || 0 : 0;
      payrollBackfilled += 1;
    } else {
      row.paid_amount = Number(row.paid_amount) || 0;
    }
    if (!Array.isArray(row.payments)) {
      row.payments = [];
      payrollBackfilled += 1;
    }
    if (row.status === "Dibayar" && row.paid_amount < (Number(row.total_net) || 0)) {
      row.paid_amount = Number(row.total_net) || 0;
      payrollBackfilled += 1;
    }
  }
  const codesFilled = migrateCashflowCodes(out);
  /* Lengkapi kategori COA (termasuk akun baru) dan petakan kategori cashflow
     lama ke kategori COA sesuai keterangan. Keduanya idempoten. */
  const categoriesAdded = ensureCoaCategories(out);
  const categoriesMoved = migrateCashflowCategories(out);
  /* Buat pihak dari nama di keterangan lalu isi pihak cashflow yang kosong. */
  const partiesFilled = migrateCashflowParties(out);
  /* Transaksi proyek lama tanpa tautan cashflow ditautkan ke baris cashflow. */
  const legacyLinked = migrateUnlinkedTransactions(out);
  /* Jurnal manual dengan akun kas menggerakkan Buku Kas (cashflow). */
  const journalCashflow = syncJournalCashflow(out);
  /* Jurnal otomatis selalu paralel dengan cashflow dan transaksi proyek. */
  const journalsSynced = reconcileJournals(out);
  migrationChanged = Boolean(
    codesFilled ||
      categoriesAdded.length ||
      categoriesMoved.length ||
      partiesFilled.added.length ||
      partiesFilled.changes.length ||
      legacyLinked ||
      journalCashflow ||
      journalsSynced ||
      payrollBackfilled ||
      payrollPartialFix,
  );
  return out;
}

/* True bila normalize() mengubah data (migrasi); openStore() lalu menyimpannya. */
let migrationChanged = false;

/*
 * Migrasi Fase 1: isi kode kas dan kode proyek yang masih kosong dari uraian
 * lama yang menulis kodenya dalam tanda kurung, mis. "... (KTR)" atau "... (KLP)".
 * Hanya mengisi baris yang kosong; kode yang tidak ada di master tidak diisi.
 * Pihak diisi terpisah oleh migrateCashflowParties() dari nama di keterangan.
 */
function migrateCashflowCodes(data) {
  const cashCodes = new Set(
    data.cash_codes.map((row) => String(row.code || "").trim().toUpperCase()).filter(Boolean),
  );
  const projectCodes = new Set();
  for (const project of data.projects) {
    const short = shortCashflowProjectCode(project);
    if (short) projectCodes.add(short);
    const full = String(project.code || "").trim().toUpperCase();
    if (full) projectCodes.add(full);
  }
  let filled = 0;
  for (const row of data.cashflow) {
    const tokens = [...String(row.description || "").matchAll(/\(([A-Za-z0-9-]{2,16})\)/g)].map((m) =>
      m[1].toUpperCase(),
    );
    if (!text(row.cash_code)) {
      const hit = tokens.find((token) => cashCodes.has(token));
      if (hit) {
        row.cash_code = hit;
        filled += 1;
      }
    }
    if (!text(row.project_code)) {
      const hit = tokens.find((token) => projectCodes.has(token));
      if (hit) {
        row.project_code = hit;
        filled += 1;
      }
    }
  }
  return filled;
}

let cache = null;

function initialData() {
  return fs.existsSync(SEED_FILE) ? normalize(readJson(SEED_FILE)) : defaultData();
}

/* ------------------------------- Supabase Storage lewat REST, tanpa dependensi */

/*
 * Kunci baru Supabase (sb_secret_…) bukan JWT: dokumen Supabase meminta kunci itu
 * hanya dikirim di header apikey, sementara sebagian endpoint Storage masih
 * mewajibkan header Authorization. Kunci lama (JWT, diawali "eyJ") diterima di
 * kedua header, jadi mode awal mengikuti bentuk kunci lalu diperbaiki bila ditolak.
 */
let bearerAuth = SUPABASE_KEY.startsWith("eyJ");

function supabaseHeaders(extra = {}) {
  const headers = { apikey: SUPABASE_KEY, ...extra };
  if (bearerAuth) headers.Authorization = `Bearer ${SUPABASE_KEY}`;
  return headers;
}

async function supabaseFetch(url, init) {
  try {
    return await fetch(url, init);
  } catch (error) {
    throw new HttpError(503, `Penyimpanan Supabase tidak bisa dihubungi: ${error.message}`);
  }
}

async function supabaseRequest(url, init = {}) {
  const send = (withBearer) => {
    const headers = { ...(init.headers || {}) };
    if (withBearer) headers.Authorization = `Bearer ${SUPABASE_KEY}`;
    return supabaseFetch(url, { ...init, headers: supabaseHeaders(headers) });
  };
  const res = await send(bearerAuth);
  if (bearerAuth || (res.status !== 400 && res.status !== 401)) return res;
  const reason = await res.clone().text().catch(() => "");
  if (!/authorization|jwt|api[- ]?key/i.test(reason)) return res;
  bearerAuth = true;
  const retry = await send(true);
  // Hanya penolakan kredensial yang membatalkan pilihan mode; 404/400 lain wajar.
  if (retry.status === 401) bearerAuth = false;
  return retry;
}

async function detailOf(res) {
  const body = await res.text().catch(() => "");
  return body.replace(/\s+/g, " ").trim().slice(0, 200) || `HTTP ${res.status}`;
}

let bucketReady = false;

/* Bucket privat dibuat sekali saat pertama dipakai; 400/409 berarti sudah ada. */
async function ensureBucket() {
  if (bucketReady) return;
  const res = await supabaseRequest(`${SUPABASE_URL}/storage/v1/bucket`, {
    method: "POST",
    headers: supabaseHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ id: SUPABASE_BUCKET, name: SUPABASE_BUCKET, public: false }),
  });
  if (!res.ok && res.status !== 400 && res.status !== 409) {
    throw new HttpError(
      502,
      `Bucket Supabase '${SUPABASE_BUCKET}' tidak bisa disiapkan: ${await detailOf(res)}`,
    );
  }
  bucketReady = true;
}

function objectUrl() {
  const bucket = encodeURIComponent(SUPABASE_BUCKET);
  const object = encodeURIComponent(SUPABASE_OBJECT);
  return `${SUPABASE_URL}/storage/v1/object/${bucket}/${object}`;
}

/* null berarti objek data belum ada (pemakaian pertama). */
async function readRemote() {
  // Bucket bisa belum ada pada deployment baru; siapkan sebelum membaca.
  await ensureBucket();
  const res = await supabaseRequest(objectUrl());
  const body = await res.text().catch(() => "");
  if (res.ok) return body;
  // Objek yang belum pernah disimpan dilaporkan Supabase Storage sebagai 400/404
  // dengan badan "Object not found"/NoSuchKey, bukan 404 tanpa badan.
  if (res.status === 404 || /NoSuchKey|Object not found|"not_found"/i.test(body)) return null;
  const reason = body.replace(/\s+/g, " ").trim().slice(0, 200) || `HTTP ${res.status}`;
  throw new HttpError(502, `Data Supabase tidak bisa dibaca: ${reason}`);
}

async function writeRemote(raw) {
  await ensureBucket();
  const res = await supabaseRequest(objectUrl(), {
    method: "POST",
    headers: supabaseHeaders({ "Content-Type": "application/json", "x-upsert": "true" }),
    body: raw,
  });
  if (!res.ok) {
    // Bucket bisa saja terhapus di luar aplikasi; siapkan ulang pada permintaan berikutnya.
    bucketReady = false;
    throw new HttpError(502, `Data Supabase tidak bisa disimpan: ${await detailOf(res)}`);
  }
}

/**
 * Memuat data terbaru. Pada backend berkas cukup sekali; pada backend Supabase
 * dibaca ulang tiap permintaan agar perubahan dari instans lain ikut terlihat.
 */
export async function openStore() {
  if (SUPABASE_ON) {
    const raw = await readRemote();
    if (raw) {
      cache = normalize(JSON.parse(raw));
      /* Migrasi data (kode kas, kategori COA) disimpan otomatis sekali. */
      if (migrationChanged) {
        await persist().catch((error) =>
          console.warn("[lamankeungan] Migrasi data belum bisa disimpan:", error.message),
        );
      }
    } else {
      cache = initialData();
      // Gagal menyimpan data awal tidak boleh membuat halaman tidak bisa dibuka.
      await persist().catch((error) =>
        console.warn("[lamankeungan] Data awal belum bisa disimpan:", error.message),
      );
    }
    await ensureAuthSeed();
    return cache;
  }
  if (cache) return cache;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DB_FILE)) {
    cache = normalize(readJson(DB_FILE));
    if (migrationChanged) {
      await persist().catch((error) =>
        console.warn("[lamankeungan] Migrasi data belum bisa disimpan:", error.message),
      );
    }
  } else {
    cache = initialData();
    await persist().catch((error) =>
      console.warn("[lamankeungan] Data awal belum bisa disimpan:", error.message),
    );
  }
  await ensureAuthSeed();
  return cache;
}

function load() {
  if (!cache) throw new HttpError(503, "Data belum dimuat.");
  return cache;
}

async function persist() {
  if (SUPABASE_ON) {
    /*
     * Cegah tulisan bentrok: baca revisi terbaru di Supabase; bila sudah
     * berubah sejak data dimuat permintaan ini, batalkan penyimpanan agar
     * perubahan pengguna lain tidak tertimpa.
     */
    const raw = await readRemote();
    if (raw) {
      let remoteRev = 0;
      try {
        remoteRev = Math.max(0, Number(JSON.parse(raw).rev) || 0);
      } catch {
        remoteRev = 0;
      }
      if (remoteRev !== (Number(cache.rev) || 0)) {
        throw new HttpError(
          409,
          "Data sudah diubah pengguna lain. Muat ulang halaman lalu ulangi perubahan.",
        );
      }
    }
    cache.rev = (Number(cache.rev) || 0) + 1;
    await writeRemote(JSON.stringify(cache));
    return;
  }
  cache.rev = (Number(cache.rev) || 0) + 1;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  try {
    const tmp = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 1));
    fs.renameSync(tmp, DB_FILE);
  } catch (error) {
    if (error && ["EROFS", "EACCES", "EPERM"].includes(error.code)) {
      throw new HttpError(
        503,
        "Server ini tidak bisa menulis berkas data (folder read-only). " +
          "Hubungkan integrasi Supabase agar SUPABASE_URL dan SUPABASE_SECRET_KEY terisi, " +
          "atau jalankan server di mesin dengan folder data yang bisa ditulis.",
      );
    }
    throw error;
  }
}

async function save() {
  const data = load();
  /* Jurnal manual dengan akun kas memperbarui Buku Kas lebih dulu. */
  syncJournalCashflow(data);
  /* Setiap perubahan transaksi, kode kas, atau pihak ikut memperbarui jurnal. */
  reconcileJournals(data);
  await persist();
}

/* ------------------------------------------------------------------ helpers */

const text = (value, fallback = "") =>
  value === null || value === undefined ? fallback : String(value).trim();

/** Nominal rupiah: menerima angka, "1750000", atau "1.750.000". */
const money = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? Math.trunc(value) : 0;
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits ? Number(digits) : 0;
};

function isoDate(value, fallback = null) {
  const raw = text(value).slice(0, 10);
  if (!raw) return fallback;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(raw))) {
    throw new HttpError(400, "Format tanggal harus YYYY-MM-DD.");
  }
  return raw;
}

export function dbPath() {
  return DB_FILE;
}

export function storageInfo() {
  return STORAGE_MODE === "supabase"
    ? { mode: "supabase", target: `supabase:${SUPABASE_BUCKET}/${SUPABASE_OBJECT}` }
    : { mode: "file", target: DB_FILE };
}

/* ------------------------------------------------------------------- akun */

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    company: user.company || "",
    email: user.email || "",
    google: Boolean(user.google_id),
    maxProjects: Number(user.maxProjects) || 0,
    projectId: user.role === "project" ? Number(user.project_id) || 0 : 0,
    status: user.status === "pending" ? "pending" : "active",
    photo: user.photo || "",
    created_at: user.created_at,
  };
}

const PHOTO_MAX_CHARS = 400 * 1024;

/** Foto profil milik sendiri: data URL gambar atau berkas di /assets/. */
export async function updatePhoto(actor, photo) {
  const data = load();
  const user = data.users.find((u) => u.id === actor.id);
  if (!user) throw new HttpError(404, "Pengguna tidak ditemukan.");

  const value = String(photo ?? "").trim();
  if (!value) {
    user.photo = "";
    await save();
    return publicUser(user);
  }
  const isAsset = /^\/assets\/[A-Za-z0-9._-]+$/.test(value);
  const isData = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
  if (!isAsset && !isData) {
    throw new HttpError(400, "Foto profil harus gambar PNG, JPEG, atau WebP.");
  }
  if (value.length > PHOTO_MAX_CHARS) {
    throw new HttpError(413, "Foto profil terlalu besar; pakai gambar di bawah 300 KB.");
  }
  user.photo = value;
  await save();
  return publicUser(user);
}

/** Rahasia penanda tangan cookie sesi; dibuat sekali dan ikut tersimpan. */
export function sessionSecret() {
  return load().secret;
}

export function userById(id) {
  return load().users.find((u) => u.id === Number(id)) || null;
}

export function isOwner(user) {
  return Boolean(user && user.role === "owner");
}

/**
 * Admin proyek: akun yang dipasangkan ke satu proyek. Seluruh modul proyek itu
 * bisa dibaca, tetapi satu-satunya yang boleh ditulis adalah tambah/ubah
 * transaksi — tanpa hapus, tanpa ubah proyek, kategori, cashflow, atau aset.
 */
export function isProjectAdmin(user) {
  return Boolean(user && user.role === "project");
}

/** Mencocokkan username (tanpa beda huruf besar/kecil) dan password. */
export function findUser(username, password) {
  const data = load();
  const wanted = text(username).toLowerCase();
  const user = data.users.find((u) => u.username.toLowerCase() === wanted);
  if (!user) return null;
  return verifyPassword(password, user.pass) ? user : null;
}

export function currentAccount(user) {
  const data = load();
  const used = data.projects.filter((p) => p.owner_id === user.id).length;
  const project = isProjectAdmin(user)
    ? data.projects.find((p) => p.id === Number(user.project_id)) || null
    : null;
  return {
    ...publicUser(user),
    projectsUsed: used,
    unlimited: user.role === "owner" || (Number(user.maxProjects) || 0) === 0,
    projectCode: project ? project.code : "",
    projectName: project ? project.name : "",
  };
}

export function listUsers() {
  const data = load();
  return data.users
    .map((user) => ({
      ...publicUser(user),
      projects: data.projects.filter((p) => p.owner_id === user.id).length,
      projectCode:
        user.role === "project"
          ? data.projects.find((p) => p.id === Number(user.project_id))?.code || ""
          : "",
    }))
    /* Pendaftar baru tampil paling atas agar mudah disetujui. */
    .sort(
      (a, b) =>
        (a.status === "pending" ? 0 : 1) - (b.status === "pending" ? 0 : 1) ||
        a.username.localeCompare(b.username, "id", { sensitivity: "base" }),
    );
}

/**
 * Pilihan proyek untuk memasangkan admin proyek: pemilik akun melihat semua
 * proyek (termasuk proyek milik akun lain), pengguna biasa hanya miliknya.
 */
export function listProjectOptions(actor) {
  const data = load();
  const rows = isOwner(actor)
    ? data.projects
    : data.projects.filter((p) => p.owner_id === actor.id);
  return rows
    .map((p) => ({ id: p.id, code: p.code, name: p.name }))
    .sort((a, b) => a.code.localeCompare(b.code, "id", { sensitivity: "base" }));
}

/**
 * Pendaftaran mandiri oleh pengunjung: akun dibuat dengan status "pending" dan
 * baru bisa dipakai setelah pemilik akun menyetujuinya.
 */
export async function registerUser(input = {}) {
  const data = load();
  const username = text(input.username);
  if (!USERNAME_RE.test(username)) {
    throw new HttpError(
      400,
      "Username 3–32 karakter dan hanya boleh huruf, angka, titik, garis bawah, atau strip.",
    );
  }
  if (data.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    throw new HttpError(409, `Username '${username}' sudah dipakai.`);
  }
  const password = String(input.password ?? "");
  if (password.length < 6) throw new HttpError(400, "Password minimal 6 karakter.");
  const name = text(input.name) || username;
  const user = {
    id: data.next.users++,
    username,
    name,
    role: "member",
    company: text(input.company) || name,
    pass: hashPassword(password),
    maxProjects: 5,
    status: "pending",
    created_at: new Date().toISOString(),
  };
  data.users.push(user);
  await save();
  return publicUser(user);
}

/* ------------------------------------------------------- masuk dengan Google */

/** Foto profil dari Google berupa URL https; nilai lain diabaikan. */
function googlePhoto(value) {
  const url = text(value);
  return /^https:\/\/[^\s"'<>]+$/.test(url) && url.length <= 500 ? url : "";
}

function usernameFromEmail(email) {
  const local = text(email).split("@")[0].replace(/[^A-Za-z0-9._-]/g, "").slice(0, 28);
  return local.length >= 3 ? local : "pengguna";
}

function uniqueUsername(data, base) {
  const root = (base || "pengguna").slice(0, 28) || "pengguna";
  const taken = (name) =>
    data.users.some((u) => String(u.username).toLowerCase() === name.toLowerCase());
  let candidate = root;
  for (let n = 2; taken(candidate); n += 1) candidate = `${root}${n}`;
  return candidate;
}

/** Akun yang sudah terdaftar untuk identitas Google ini, atau null. */
function findGoogleUser(data, profile = {}) {
  const googleId = text(profile.sub);
  const email = text(profile.email).toLowerCase();
  if (!googleId) throw new HttpError(400, "Google tidak mengirim identitas akun.");

  const user =
    data.users.find((u) => u.google_id === googleId) ||
    (email ? data.users.find((u) => text(u.email).toLowerCase() === email) : null) ||
    null;
  if (user && user.google_id && user.google_id !== googleId) {
    throw new HttpError(409, `Email ${email} sudah terhubung ke akun Google lain.`);
  }
  return user;
}

/** Menautkan identitas Google ke akun lama yang emailnya sama. */
async function linkGoogleAccount(user, profile = {}) {
  const email = text(profile.email).toLowerCase();
  let changed = false;
  if (!user.google_id) {
    user.google_id = text(profile.sub);
    changed = true;
  }
  if (!user.email && email) {
    user.email = email;
    changed = true;
  }
  if (changed) await save();
}

/**
 * Masuk dengan Google hanya untuk akun yang sudah terdaftar; akun baru harus
 * lewat pendaftaran (signupWithGoogle) agar perusahaan dan persetujuannya jelas.
 */
export async function loginWithGoogle(profile = {}) {
  const data = load();
  const user = findGoogleUser(data, profile);
  if (!user) {
    throw new HttpError(404, "Akun Google ini belum terdaftar. Daftar dulu lewat halaman Daftar.");
  }
  await linkGoogleAccount(user, profile);
  return user;
}

/**
 * Pendaftaran dengan Google: satu identitas Google = satu akun. Akun baru
 * langsung aktif karena emailnya sudah diverifikasi Google, memakai nama
 * perusahaan dari formulir, lalu bisa dibatasi/dihapus pemilik seperti akun lain.
 */
export async function signupWithGoogle(profile = {}, { company = "" } = {}) {
  const data = load();
  const existing = findGoogleUser(data, profile);
  if (existing) {
    await linkGoogleAccount(existing, profile);
    return existing;
  }

  const email = text(profile.email).toLowerCase();
  if (!email) throw new HttpError(400, "Akun Google tidak mengirim alamat email.");
  const username = uniqueUsername(data, usernameFromEmail(email));
  const name = text(profile.name) || username;
  const account = {
    id: data.next.users++,
    username,
    name,
    role: "member",
    company: text(company).slice(0, 120) || name,
    email,
    google_id: text(profile.sub),
    /* Tanpa password: akun ini hanya masuk lewat Google. */
    pass: "",
    maxProjects: 5,
    status: "active",
    photo: googlePhoto(profile.picture),
    created_at: new Date().toISOString(),
  };
  data.users.push(account);
  await save();
  return account;
}

function cleanLimit(value) {
  const limit = Math.trunc(Number(value));
  return Number.isFinite(limit) && limit > 0 ? limit : 0;
}

/** Proyek yang diawasi admin proyek; wajib ada di penyimpanan. */
function watchedProjectId(data, value) {
  const id = Number(value);
  if (!data.projects.some((p) => p.id === id)) {
    throw new HttpError(400, "Pilih proyek yang diawasi admin proyek ini.");
  }
  return id;
}

export async function createUser(input = {}) {
  const data = load();
  const username = text(input.username);
  if (!USERNAME_RE.test(username)) {
    throw new HttpError(
      400,
      "Username 3–32 karakter dan hanya boleh huruf, angka, titik, garis bawah, atau strip.",
    );
  }
  if (data.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    throw new HttpError(409, `Username '${username}' sudah dipakai.`);
  }
  const password = String(input.password ?? "");
  if (password.length < 6) throw new HttpError(400, "Password minimal 6 karakter.");
  const name = text(input.name) || username;
  const role = text(input.role) === "project" ? "project" : "member";
  const projectId = role === "project" ? watchedProjectId(data, input.projectId ?? input.project_id) : 0;
  const user = {
    id: data.next.users++,
    username,
    name,
    role,
    company: text(input.company) || name,
    pass: hashPassword(password),
    maxProjects: role === "project" ? 0 : cleanLimit(input.maxProjects ?? input.max_projects),
    project_id: projectId,
    /* Akun yang dibuat pemilik langsung aktif, tanpa perlu persetujuan. */
    status: "active",
    created_at: new Date().toISOString(),
  };
  data.users.push(user);
  await save();
  return { ...publicUser(user), projects: 0 };
}

export async function updateUser(id, input = {}) {
  const data = load();
  const user = data.users.find((u) => u.id === Number(id));
  if (!user) throw new HttpError(404, "Pengguna tidak ditemukan.");

  const roleWanted = input.role === undefined ? user.role : text(input.role) === "project" ? "project" : "member";
  if (user.role === "owner" && roleWanted !== "owner") {
    throw new HttpError(400, "Akun pemilik tidak bisa diubah menjadi pengguna biasa.");
  }
  if (user.role !== "owner" && roleWanted !== user.role) {
    user.role = roleWanted;
    /* Kembali ke pengguna biasa: beri batas proyek bawaan, bukan tanpa batas. */
    user.maxProjects = roleWanted === "member" ? 5 : 0;
  }
  if (user.role === "project") {
    const projectId = watchedProjectId(data, input.projectId ?? input.project_id ?? user.project_id);
    user.project_id = projectId;
  } else {
    user.project_id = 0;
  }

  if (input.maxProjects !== undefined || input.max_projects !== undefined) {
    const limit = cleanLimit(input.maxProjects ?? input.max_projects);
    const used = data.projects.filter((p) => p.owner_id === user.id).length;
    if (limit > 0 && used > limit) {
      throw new HttpError(
        400,
        `Akun ini sudah punya ${used} proyek; naikkan batas minimal ${used} atau hapus proyeknya lebih dahulu.`,
      );
    }
    user.maxProjects = limit;
  }
  if (input.status !== undefined) {
    const status = text(input.status);
    if (status !== "active" && status !== "pending") {
      throw new HttpError(400, "Status akun harus 'active' atau 'pending'.");
    }
    if (user.role === "owner" && status !== "active") {
      throw new HttpError(400, "Akun pemilik tidak bisa ditangguhkan.");
    }
    user.status = status;
  }
  if (input.name !== undefined) user.name = text(input.name) || user.username;
  if (input.company !== undefined) user.company = text(input.company) || user.name;
  if (input.password !== undefined && String(input.password) !== "") {
    if (String(input.password).length < 6) {
      throw new HttpError(400, "Password minimal 6 karakter.");
    }
    user.pass = hashPassword(String(input.password));
  }
  await save();
  return { ...publicUser(user), projects: data.projects.filter((p) => p.owner_id === user.id).length };
}

export async function deleteUser(id) {
  const data = load();
  const index = data.users.findIndex((u) => u.id === Number(id));
  if (index < 0) throw new HttpError(404, "Pengguna tidak ditemukan.");
  const user = data.users[index];
  if (user.role === "owner") throw new HttpError(400, "Akun pemilik tidak bisa dihapus.");
  const projects = data.projects.filter((p) => p.owner_id === user.id).length;
  const cashflow = data.cashflow.filter((row) => row.owner_id === user.id).length;
  const assets = data.assets.filter((row) => row.owner_id === user.id).length;
  if (projects || cashflow || assets) {
    throw new HttpError(
      400,
      `Hapus dulu ${projects} proyek, ${cashflow} transaksi cashflow, dan ${assets} aset akun ini sebelum menghapus pengguna.`,
    );
  }
  data.users.splice(index, 1);
  await save();
  return publicUser(user);
}

/* ----------------------------------------------------------------- projects */

const ownsProject = (data, actor, projectId) =>
  data.projects.some((p) => p.id === Number(projectId) && p.owner_id === actor.id);

/* Batas proyek hanya berlaku untuk akun biasa; 0 berarti tanpa batas. */
function assertProjectSlot(actor, data) {
  if (isOwner(actor)) return;
  const limit = Number(actor.maxProjects) || 0;
  if (!limit) return;
  const used = data.projects.filter((p) => p.owner_id === actor.id).length;
  if (used >= limit) {
    throw new HttpError(
      403,
      `Batas ${limit} proyek untuk akun '${actor.username}' sudah tercapai. ` +
        "Hapus proyek lama atau minta pemilik akun menaikkan batasnya.",
    );
  }
}

/* Proyek yang bisa dibaca/ditulis akun ini. */
function projectAccessible(data, actor, projectId) {
  if (isProjectAdmin(actor)) return Number(actor.project_id) === Number(projectId);
  return ownsProject(data, actor, projectId);
}

export function readAll(actor) {
  const data = load();
  /*
   * Admin proyek hanya melihat proyek yang ditugaskan beserta transaksinya.
   * Cashflow perusahaan dan aset tetap tidak termasuk karena bukan milik proyek.
   */
  const mine = isProjectAdmin(actor)
    ? data.projects.filter((p) => p.id === Number(actor.project_id))
    : data.projects.filter((p) => p.owner_id === actor.id);
  const ids = new Set(mine.map((p) => p.id));
  return {
    projects: mine,
    categories: [...data.categories],
    transactions: data.transactions.filter((t) => ids.has(t.project_id)),
    cashflow: isProjectAdmin(actor) ? [] : data.cashflow.filter((row) => row.owner_id === actor.id),
    parties: isProjectAdmin(actor) ? [] : data.parties.filter((row) => row.owner_id === actor.id),
    assets: isProjectAdmin(actor) ? [] : data.assets.filter((row) => row.owner_id === actor.id),
    journals: isProjectAdmin(actor) ? [] : data.journals.filter((row) => row.owner_id === actor.id),
    employees: isProjectAdmin(actor) ? [] : data.employees.filter((row) => row.owner_id === actor.id),
    payrolls: isProjectAdmin(actor) ? [] : data.payrolls.filter((row) => row.owner_id === actor.id),
    attendances: isProjectAdmin(actor) ? [] : data.attendances.filter((row) => row.owner_id === actor.id),
    daily_attendances: isProjectAdmin(actor) ? [] : data.daily_attendances.filter((row) => row.owner_id === actor.id),
    hr_debts: isProjectAdmin(actor) ? null : hrDebtsFor(data, actor),
    accounts: ACCOUNTS.map(([code, name, group]) => ({ code, name, group })),
    cash_codes: isProjectAdmin(actor) ? [] : [...data.cash_codes],
    account: currentAccount(actor),
    storage: { mode: STORAGE_MODE, target: storageInfo().target, dataDir: DATA_DIR },
  };
}

/** Kode pendek proyek pada nomor referensi, mis. PG-PNB. */
const cleanRefCode = (value) =>
  text(value).toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 16);

export async function createProject(actor, input = {}) {
  const data = load();
  const code = text(input.code).toUpperCase();
  const name = text(input.name);
  if (!code || !name) throw new HttpError(400, "Kode dan nama proyek wajib diisi.");
  assertProjectSlot(actor, data);
  if (data.projects.some((p) => p.owner_id === actor.id && p.code.toUpperCase() === code)) {
    throw new HttpError(409, `Kode proyek '${code}' sudah dipakai.`);
  }
  const startDate = isoDate(input.start_date);
  const endDate = isoDate(input.end_date);
  if (startDate && endDate && endDate < startDate) {
    throw new HttpError(400, "Tanggal selesai tidak boleh sebelum tanggal mulai.");
  }
  const status = STATUSES.includes(text(input.status)) ? text(input.status) : "Berjalan";
  const project = {
    id: data.next.projects++,
    owner_id: actor.id,
    code,
    ref_code: cleanRefCode(input.ref_code),
    name,
    client: text(input.client),
    location: text(input.location),
    budget: money(input.budget),
    start_date: startDate,
    end_date: endDate,
    status,
    note: text(input.note),
    daily_wage: money(input.daily_wage),
    created_at: new Date().toISOString(),
  };
  data.projects.push(project);
  await save();
  return project;
}

export async function updateProject(actor, id, input = {}) {
  const data = load();
  const project = data.projects.find((p) => p.id === Number(id) && p.owner_id === actor.id);
  if (!project) throw new HttpError(404, "Proyek tidak ditemukan.");

  const code = text(input.code ?? project.code).toUpperCase();
  const name = text(input.name ?? project.name);
  if (!code || !name) throw new HttpError(400, "Kode dan nama proyek wajib diisi.");
  if (
    data.projects.some(
      (p) => p.id !== project.id && p.owner_id === actor.id && p.code.toUpperCase() === code,
    )
  ) {
    throw new HttpError(409, `Kode proyek '${code}' sudah dipakai.`);
  }
  const startDate = isoDate(input.start_date ?? project.start_date, null);
  const endDate = isoDate(input.end_date ?? project.end_date, null);
  if (startDate && endDate && endDate < startDate) {
    throw new HttpError(400, "Tanggal selesai tidak boleh sebelum tanggal mulai.");
  }

  Object.assign(project, {
    code,
    ref_code: input.ref_code === undefined ? project.ref_code || "" : cleanRefCode(input.ref_code),
    name,
    client: text(input.client, project.client),
    location: text(input.location, project.location),
    budget: input.budget === undefined ? project.budget : money(input.budget),
    start_date: startDate,
    end_date: endDate,
    status: STATUSES.includes(text(input.status)) ? text(input.status) : project.status,
    note: text(input.note, project.note),
    daily_wage: input.daily_wage === undefined ? project.daily_wage || 0 : money(input.daily_wage),
  });
  await save();
  return project;
}

export async function deleteProject(actor, id) {
  const data = load();
  const index = data.projects.findIndex((p) => p.id === Number(id) && p.owner_id === actor.id);
  if (index < 0) throw new HttpError(404, "Proyek tidak ditemukan.");
  const [removed] = data.projects.splice(index, 1);
  const before = data.transactions.length;
  data.transactions = data.transactions.filter((t) => t.project_id !== removed.id);
  await save();
  return { removed, deletedTransactions: before - data.transactions.length };
}

/* --------------------------------------------------------------- categories */

export async function createCategory(input = {}) {
  const data = load();
  const name = text(input.name);
  if (!name) throw new HttpError(400, "Nama kategori wajib diisi.");
  if (data.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
    throw new HttpError(409, `Kategori '${name}' sudah ada.`);
  }
  const category = {
    id: data.next.categories++,
    name,
    grp: GROUPS.includes(text(input.grp)) ? text(input.grp) : "Operasional",
    kind: KINDS.includes(text(input.kind)) ? text(input.kind) : "pengeluaran",
    color: /^#[0-9a-fA-F]{6}$/.test(text(input.color)) ? text(input.color).toUpperCase() : "#2A3565",
    sort: data.categories.reduce((max, c) => Math.max(max, Number(c.sort) || 0), 0) + 1,
  };
  data.categories.push(category);
  await save();
  return category;
}

export async function updateCategory(id, input = {}) {
  const data = load();
  const category = data.categories.find((c) => c.id === Number(id));
  if (!category) throw new HttpError(404, "Kategori tidak ditemukan.");
  const name = text(input.name ?? category.name);
  if (!name) throw new HttpError(400, "Nama kategori wajib diisi.");
  if (data.categories.some((c) => c.id !== category.id && c.name.toLowerCase() === name.toLowerCase())) {
    throw new HttpError(409, `Kategori '${name}' sudah ada.`);
  }
  const kind = KINDS.includes(text(input.kind)) ? text(input.kind) : category.kind;
  const used = data.transactions.some((t) => t.category_id === category.id);
  if (used && kind !== category.kind) {
    throw new HttpError(
      400,
      `Kategori '${category.name}' sudah dipakai transaksi; jenisnya tidak bisa diubah.`,
    );
  }
  Object.assign(category, {
    name,
    grp: GROUPS.includes(text(input.grp)) ? text(input.grp) : category.grp,
    kind,
    color: /^#[0-9a-fA-F]{6}$/.test(text(input.color)) ? text(input.color).toUpperCase() : category.color,
  });
  await save();
  return category;
}

export async function deleteCategory(id) {
  const data = load();
  const index = data.categories.findIndex((c) => c.id === Number(id));
  if (index < 0) throw new HttpError(404, "Kategori tidak ditemukan.");
  const used = data.transactions.filter((t) => t.category_id === Number(id)).length;
  if (used) {
    throw new HttpError(
      400,
      `Kategori ini dipakai oleh ${used} transaksi. Pindahkan transaksi tersebut ke kategori lain sebelum menghapus.`,
    );
  }
  const [removed] = data.categories.splice(index, 1);
  await save();
  return removed;
}

/* --------------------------------------------------------------- kode kas */

const cashCodeValue = (value) => text(value).toUpperCase().replace(/\s+/g, " ").slice(0, 20);

function cashCodeUsage(data, code) {
  const key = code.toLowerCase();
  const cashflow = data.cashflow.filter((row) => String(row.cash_code || "").toLowerCase() === key).length;
  const transactions = data.transactions.filter((row) => String(row.cash_code || "").toLowerCase() === key).length;
  return { cashflow, transactions };
}

export async function createCashCode(input = {}) {
  const data = load();
  const code = cashCodeValue(input.code);
  if (!code) throw new HttpError(400, "Kode kas wajib diisi.");
  if (data.cash_codes.some((row) => String(row.code).toUpperCase() === code)) {
    throw new HttpError(409, `Kode kas '${code}' sudah ada.`);
  }
  const record = {
    id: data.next.cash_codes++,
    code,
    name: text(input.name).slice(0, 120),
    opening_balance: money(input.opening_balance ?? 0),
  };
  data.cash_codes.push(record);
  await save();
  return record;
}

export async function updateCashCode(id, input = {}) {
  const data = load();
  const record = data.cash_codes.find((row) => row.id === Number(id));
  if (!record) throw new HttpError(404, "Kode kas tidak ditemukan.");
  const code = cashCodeValue(input.code ?? record.code);
  if (!code) throw new HttpError(400, "Kode kas wajib diisi.");
  if (data.cash_codes.some((row) => row.id !== record.id && String(row.code).toUpperCase() === code)) {
    throw new HttpError(409, `Kode kas '${code}' sudah ada.`);
  }
  const name = text(input.name ?? record.name).slice(0, 120);
  /* Transaksi lama memakai kode lama; ikut pindahkan agar tidak yatim. */
  const old = String(record.code).toLowerCase();
  if (old !== code.toLowerCase()) {
    for (const row of data.cashflow) if (String(row.cash_code || "").toLowerCase() === old) row.cash_code = code;
    for (const row of data.transactions) if (String(row.cash_code || "").toLowerCase() === old) row.cash_code = code;
  }
  Object.assign(record, {
    code,
    name,
    opening_balance:
      input.opening_balance === undefined ? Number(record.opening_balance) || 0 : money(input.opening_balance),
  });
  await save();
  return record;
}

export async function deleteCashCode(id) {
  const data = load();
  const index = data.cash_codes.findIndex((row) => row.id === Number(id));
  if (index < 0) throw new HttpError(404, "Kode kas tidak ditemukan.");
  const [record] = data.cash_codes.slice(index, index + 1);
  const used = cashCodeUsage(data, record.code);
  const total = used.cashflow + used.transactions;
  if (total) {
    throw new HttpError(
      400,
      `Kode kas '${record.code}' masih dipakai ${total} transaksi. Ganti kode kas transaksi itu sebelum menghapus.`,
    );
  }
  data.cash_codes.splice(index, 1);
  await save();
  return record;
}

/* ------------------------------------------------------------------ pihak */

/*
 * Master pihak untuk kolom Pihak di cashflow: siapa yang menerima uang
 * (penerima/vendor) atau siapa yang mengeluarkan/mengajukan (PIC).
 * Contoh: "Pak Yosep" adalah satu baris di sini; laporan per pihak menyaring
 * cashflow lewat party_id.
 */
export const PARTY_TYPES = ["Karyawan", "Vendor", "Penerima", "Lainnya"];
export const PARTY_ROLES = ["penerima", "pic"];

const partyType = (value) => {
  const raw = text(value);
  return PARTY_TYPES.includes(raw) ? raw : "Lainnya";
};

const partyRole = (value) => (text(value).toLowerCase() === "pic" ? "pic" : "penerima");

function partyName(input) {
  const name = text(input?.name).slice(0, 120);
  if (!name) throw new HttpError(400, "Nama pihak wajib diisi.");
  return name;
}

export async function createParty(actor, input = {}) {
  const data = load();
  const name = partyName(input);
  if (
    data.parties.some(
      (row) => row.owner_id === actor.id && row.name.toLowerCase() === name.toLowerCase(),
    )
  ) {
    throw new HttpError(409, `Pihak '${name}' sudah ada.`);
  }
  const record = {
    id: data.next.parties++,
    owner_id: actor.id,
    name,
    type: partyType(input.type),
    note: text(input.note).slice(0, 200),
    created_at: new Date().toISOString(),
  };
  data.parties.push(record);
  await save();
  return record;
}

export async function updateParty(actor, id, input = {}) {
  const data = load();
  const record = data.parties.find((row) => row.id === Number(id) && row.owner_id === actor.id);
  if (!record) throw new HttpError(404, "Pihak tidak ditemukan.");
  const name = input.name === undefined ? record.name : partyName(input);
  if (
    data.parties.some(
      (row) =>
        row.id !== record.id &&
        row.owner_id === actor.id &&
        row.name.toLowerCase() === name.toLowerCase(),
    )
  ) {
    throw new HttpError(409, `Pihak '${name}' sudah ada.`);
  }
  Object.assign(record, {
    name,
    type: input.type === undefined ? record.type : partyType(input.type),
    note: input.note === undefined ? record.note || "" : text(input.note).slice(0, 200),
  });
  await save();
  return record;
}

export async function deleteParty(actor, id) {
  const data = load();
  const index = data.parties.findIndex((row) => row.id === Number(id) && row.owner_id === actor.id);
  if (index < 0) throw new HttpError(404, "Pihak tidak ditemukan.");
  const record = data.parties[index];
  /* Pihak dilepas dari transaksi yang memakainya, lalu master pihak dihapus.
     Transaksi tetap tersimpan dengan kode kas, kode proyek, dan keterangannya. */
  for (const row of data.cashflow) {
    if (row.owner_id !== actor.id || Number(row.party_id) !== record.id) continue;
    row.party_id = 0;
    row.party_role = "penerima";
  }
  data.parties.splice(index, 1);
  await save();
  return record;
}

/* ------------------------------------------------------------------ jurnal */

const JOURNAL_ACCOUNTS = new Map(ACCOUNTS.map(([code, name]) => [code, name]));

function journalLines(input) {
  const raw = Array.isArray(input?.lines) ? input.lines : [];
  const lines = raw
    .map((line) => ({
      account: text(line?.account).toUpperCase().slice(0, 12),
      debit: money(line?.debit),
      credit: money(line?.credit),
      memo: text(line?.memo).slice(0, 200),
    }))
    .filter((line) => line.account || line.debit || line.credit || line.memo);
  if (lines.length < 2) throw new HttpError(400, "Jurnal minimal punya 2 baris akun.");
  let totalDebit = 0;
  let totalCredit = 0;
  lines.forEach((line, index) => {
    const no = index + 1;
    if (!JOURNAL_ACCOUNTS.has(line.account)) {
      throw new HttpError(400, `Baris ${no}: pilih akun COA yang valid.`);
    }
    if (line.debit < 0 || line.credit < 0) {
      throw new HttpError(400, `Baris ${no}: debit dan kredit tidak boleh negatif.`);
    }
    if (line.debit > 0 && line.credit > 0) {
      throw new HttpError(400, `Baris ${no}: isi debit atau kredit saja, tidak keduanya.`);
    }
    if (!line.debit && !line.credit) {
      throw new HttpError(400, `Baris ${no}: debit atau kredit wajib diisi.`);
    }
    totalDebit += line.debit;
    totalCredit += line.credit;
  });
  if (totalDebit <= 0) throw new HttpError(400, "Nominal jurnal harus lebih besar dari nol.");
  if (totalDebit !== totalCredit) {
    throw new HttpError(
      400,
      `Jurnal tidak seimbang: total debit Rp ${new Intl.NumberFormat("id-ID").format(totalDebit)} ` +
        `dan total kredit Rp ${new Intl.NumberFormat("id-ID").format(totalCredit)} harus sama.`,
    );
  }
  return lines;
}

function autoJournalRef(data, actor) {
  const last = data.journals
    .filter((row) => row.owner_id === actor.id)
    .reduce((max, row) => {
      const match = /^JV-(\d+)$/.exec(String(row.ref || ""));
      return match ? Math.max(max, Number(match[1]) || 0) : max;
    }, 0);
  return `JV-${String(last + 1).padStart(3, "0")}`;
}

/* ------------------------------------------------ jurnal otomatis paralel */

/** Kode akun COA dari nama kategori; null bila kategori bukan akun COA. */
function coaCodeForCategoryName(name) {
  const code = coaCodeOf(name);
  return code && JOURNAL_ACCOUNTS.has(code) ? code : null;
}

/** Data jurnal untuk satu transaksi cashflow; null bila tidak bisa dijurnal. */
function journalSpecForCashflow(data, row) {
  const coa = coaCodeForCategoryName(row.category);
  const amount = Math.trunc(Number(row.amount) || 0);
  if (!coa || amount <= 0) return null;
  const cashCode = text(row.cash_code).toUpperCase();
  const party = data.parties.find((p) => p.id === Number(row.party_id) && p.owner_id === row.owner_id);
  return {
    date: row.date || "",
    description: text(row.description) || row.category || "Jurnal umum",
    categoryLabel: text(row.category),
    coa,
    cashCode,
    cashAccount: cashAccountForCode(cashCode),
    kasMemo: cashCode ? `Kas ${cashCode}` : "Kas",
    partyMemo: party ? party.name : "",
    projectCode: text(row.project_code),
    direction: row.kind === "keluar" ? "keluar" : "masuk",
    amount,
  };
}

/** Data jurnal untuk satu transaksi proyek tanpa tautan cashflow. */
function journalSpecForTransaction(data, t) {
  const category = data.categories.find((c) => c.id === Number(t.category_id));
  const coa = coaCodeForCategoryName(category?.name);
  const amount = Math.trunc(Number(t.amount) || 0);
  if (!coa || amount <= 0) return null;
  const cashCode = text(t.cash_code).toUpperCase();
  return {
    date: t.date || "",
    description: text(t.description) || category?.name || "Jurnal umum",
    categoryLabel: text(category?.name),
    coa,
    cashCode,
    cashAccount: cashAccountForCode(cashCode),
    kasMemo: cashCode ? `Kas ${cashCode}` : "Kas",
    partyMemo: "",
    direction: t.kind === "pengeluaran" ? "keluar" : "masuk",
    amount,
  };
}

function journalLinesForSpec(spec) {
  const { coa, cashAccount, kasMemo, partyMemo, direction, amount } = spec;
  return direction === "keluar"
    ? [
        { account: coa, debit: amount, credit: 0, memo: partyMemo },
        { account: cashAccount, debit: 0, credit: amount, memo: kasMemo },
      ]
    : [
        { account: cashAccount, debit: amount, credit: 0, memo: kasMemo },
        { account: coa, debit: 0, credit: amount, memo: partyMemo },
      ];
}

/**
 * Gabungkan beberapa baris sumber dalam satu jurnal (satu COA per hari).
 * Belanja proyek dengan keterangan yang sama cukup jadi satu baris jurnal;
 * nominalnya dijumlahkan. Baris tanpa proyek tetap satu baris per transaksi.
 */
function mergedJournalLines(specs) {
  const base = specs[0];
  const total = specs.reduce((sum, s) => sum + s.amount, 0);
  const items = [];
  const byDesc = new Map();
  for (const s of specs) {
    const key = s.projectCode ? `${s.coa}|${s.description}` : "";
    if (key && byDesc.has(key)) {
      byDesc.get(key).amount += s.amount;
      continue;
    }
    const line = { account: s.coa, amount: s.amount, memo: s.description };
    items.push(line);
    if (key) byDesc.set(key, line);
  }
  if (base.direction === "keluar") {
    return [
      ...items.map((l) => ({ account: l.account, debit: l.amount, credit: 0, memo: l.memo })),
      { account: base.cashAccount, debit: 0, credit: total, memo: base.kasMemo },
    ];
  }
  return [
    { account: base.cashAccount, debit: total, credit: 0, memo: base.kasMemo },
    ...items.map((l) => ({ account: l.account, debit: 0, credit: l.amount, memo: l.memo })),
  ];
}

function sameJournalLines(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((l, i) => {
    const r = b[i];
    return (
      l.account === r.account &&
      (Number(l.debit) || 0) === (Number(r.debit) || 0) &&
      (Number(l.credit) || 0) === (Number(r.credit) || 0) &&
      text(l.memo) === text(r.memo)
    );
  });
}

function journalLinkKey(j) {
  if (j.src_type === "group") return j.src_key || "";
  if (j.src_type && j.src_id !== undefined) return `${j.src_type}:${j.src_id}`;
  return "";
}

/**
 * Transaksi proyek lama yang belum tertaut cashflow (mis. data impor awal)
 * ditautkan ke baris cashflow baru berisi data yang sama. Dengan begitu semua
 * transaksi cukup diinput lewat satu form dan tampil paralel di semua modul.
 */
function migrateUnlinkedTransactions(data) {
  let changed = false;
  for (const t of data.transactions) {
    if (t.cashflow_id) continue;
    const project = data.projects.find((p) => p.id === Number(t.project_id));
    if (!project) continue;
    const projectCode = shortCashflowProjectCode(project);
    const cashCode = text(t.cash_code).toUpperCase();
    if (!cashCode || !data.cash_codes.some((c) => String(c.code || "").toUpperCase() === cashCode)) continue;
    const category = data.categories.find((c) => c.id === Number(t.category_id));
    if (!coaCodeForCategoryName(category?.name)) continue;
    const party = data.parties.find(
      (p) => p.owner_id === project.owner_id && /total bangun persada/i.test(String(p.name || "")),
    );
    if (!party) continue;
    const amount = Math.trunc(Number(t.amount) || 0);
    if (amount <= 0) continue;
    const kind = t.kind === "pemasukan" ? "masuk" : "keluar";
    const record = {
      id: data.next.cashflow++,
      owner_id: project.owner_id,
      date: isoDate(t.date, new Date().toISOString().slice(0, 10)),
      kind,
      category: category.name,
      project_code: projectCode,
      cash_code: cashCode,
      party_id: party.id,
      party_role: kind === "masuk" ? "pic" : "penerima",
      description: text(t.description) || category.name,
      amount,
      ref: text(t.ref),
      created_at: t.created_at || new Date().toISOString(),
    };
    data.cashflow.push(record);
    t.cashflow_id = record.id;
    t.project_code = text(t.project_code) || projectCode;
    changed = true;
  }
  return changed;
}

/**
 * Samakan jurnal otomatis dengan semua sumbernya: setiap baris cashflow dan
 * setiap transaksi proyek tanpa tautan cashflow punya satu jurnal, kecuali
 * baris yang memenuhi MERGED_JOURNAL_RULES digabung jadi satu jurnal.
 * Nomor bukti jurnal otomatis diurutkan dari tanggal terlama ke terbaru.
 * Jurnal manual (tanpa src_type) dibiarkan. Idempoten; dipanggil saat data
 * dimuat dan sebelum setiap penyimpanan.
 */
const CASH_CODE_BY_ACCOUNT = new Map(
  Object.entries(CASH_CODE_ACCOUNTS).map(([code, account]) => [account, code]),
);

/**
 * Jurnal manual yang memakai akun kas (1101 KTR, 1104 DPM, 1105 YOS, 1106 KUR,
 * 1107 CAK) menggerakkan Buku Kas: setiap baris akun kas menjadi satu transaksi
 * cashflow (debit = uang masuk, kredit = uang keluar). Kategori diambil dari
 * akun lawan yang nominalnya terbesar. Baris hasil jurnal ditandai journal_id
 * dan journal_line, sehingga tidak dijurnal otomatis lagi. Idempoten: ubah
 * jurnal memperbarui baris yang sama, hapus jurnal menghapus barisnya.
 */
function syncJournalCashflow(data) {
  if (!Array.isArray(data.journals)) data.journals = [];
  if (!Array.isArray(data.cashflow)) data.cashflow = [];
  if (!data.next) data.next = {};
  const manual = data.journals.filter((j) => !journalLinkKey(j));
  const manualIds = new Set(manual.map((j) => Number(j.id)));
  let changed = false;

  /* Buang baris hasil jurnal manual yang jurnalnya sudah dihapus. */
  for (let i = data.cashflow.length - 1; i >= 0; i -= 1) {
    const row = data.cashflow[i];
    if (row.journal_id === undefined) continue;
    if (!manualIds.has(Number(row.journal_id))) {
      removeLinkedTransaction(data, row.id);
      data.cashflow.splice(i, 1);
      changed = true;
    }
  }

  const existing = new Map();
  for (const row of data.cashflow) {
    if (row.journal_id === undefined) continue;
    existing.set(`${row.journal_id}:${row.journal_line}`, row);
  }
  const seen = new Set();

  const fallbackCode = (kind) => (kind === "masuk" ? "4103" : "6199");
  for (const journal of manual) {
    const lines = Array.isArray(journal.lines) ? journal.lines : [];
    const date = isoDate(journal.date, new Date().toISOString().slice(0, 10));
    const projectCode = normalizeProjectCode(journal.project_code);
    const partyId = Number(journal.party_id) || 0;
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const cashCode = CASH_CODE_BY_ACCOUNT.get(text(line.account).toUpperCase());
      if (!cashCode) continue;
      const debit = Math.trunc(Number(line.debit) || 0);
      const credit = Math.trunc(Number(line.credit) || 0);
      const amount = credit || debit;
      if (amount <= 0) continue;
      const kind = credit > 0 ? "keluar" : "masuk";
      /* Akun lawan (bukan akun kas) dengan total nominal terbesar jadi kategori. */
      const counters = new Map();
      for (const other of lines) {
        if (other === line) continue;
        const code = text(other.account).toUpperCase();
        if (!JOURNAL_ACCOUNTS.has(code) || CASH_CODE_BY_ACCOUNT.has(code)) continue;
        const total = Math.trunc(Number(other.debit) || Number(other.credit) || 0);
        if (total > 0) counters.set(code, (counters.get(code) || 0) + total);
      }
      let coa = fallbackCode(kind);
      let best = 0;
      for (const [code, total] of counters) {
        if (total > best) {
          best = total;
          coa = code;
        }
      }
      const category = categoryNameForCode(data.categories, coa) || coa;
      const description = text(journal.description) || category;
      const ownerId = journal.owner_id ?? 0;
      const ref = text(journal.ref);
      const key = `${journal.id}:${index}`;
      seen.add(key);
      const row = existing.get(key);
      let target = row;
      if (row) {
        if (
          row.owner_id !== ownerId ||
          row.date !== date ||
          row.kind !== kind ||
          row.category !== category ||
          row.cash_code !== cashCode ||
          text(row.project_code) !== projectCode ||
          (Number(row.party_id) || 0) !== partyId ||
          text(row.description) !== description ||
          Number(row.amount) !== amount ||
          text(row.ref) !== ref
        ) {
          Object.assign(row, {
            owner_id: ownerId,
            date,
            kind,
            category,
            cash_code: cashCode,
            project_code: projectCode,
            party_id: partyId,
            description,
            amount,
            ref,
          });
          changed = true;
        }
      } else {
        target = {
          id: Number(data.next.cashflow++) || 1,
          owner_id: ownerId,
          date,
          kind,
          category,
          project_code: projectCode,
          cash_code: cashCode,
          party_id: partyId,
          party_role: kind === "masuk" ? "pic" : "penerima",
          description,
          amount,
          ref,
          journal_id: journal.id,
          journal_line: index,
          created_at: new Date().toISOString(),
        };
        data.cashflow.push(target);
        changed = true;
      }
      /* Baris hasil jurnal yang memakai kode proyek ikut tercatat di Buku Kas Proyek. */
      syncCashflowToTransaction(data, { id: ownerId }, target);
    }
  }

  /* Baris hasil jurnal manual yang barisnya sudah dihapus ikut dibuang. */
  for (let i = data.cashflow.length - 1; i >= 0; i -= 1) {
    const row = data.cashflow[i];
    if (row.journal_id === undefined) continue;
    if (!seen.has(`${row.journal_id}:${row.journal_line}`)) {
      removeLinkedTransaction(data, row.id);
      data.cashflow.splice(i, 1);
      changed = true;
    }
  }
  return changed;
}

function reconcileJournals(data) {
  if (!Array.isArray(data.journals)) data.journals = [];
  const journals = data.journals;
  const projectOwner = new Map(data.projects.map((p) => [p.id, p.owner_id]));

  /* Semua baris cashflow satu hari dengan akun COA, kode kas, dan arah yang
     sama digabung menjadi satu jurnal; beda tanggal atau beda kode kas tetap
     jurnal terpisah. Belanja proyek dengan keterangan yang sama dijumlahkan
     jadi satu baris (lihat mergedJournalLines). */
  const grouped = new Map();
  for (const row of data.cashflow) {
    /* Baris cashflow hasil jurnal manual sudah punya jurnalnya sendiri. */
    if (row.journal_id !== undefined) continue;
    const spec = journalSpecForCashflow(data, row);
    if (!spec) continue;
    const key = `${spec.date}|${spec.coa}|${spec.cashCode}|${spec.cashAccount}|${spec.direction}`;
    let group = grouped.get(key);
    if (!group) {
      group = { groupKey: key, ownerId: row.owner_id ?? 0, sourceIds: [], specs: [] };
      grouped.set(key, group);
    }
    group.sourceIds.push(row.id);
    group.specs.push(spec);
  }
  const units = [];
  for (const group of grouped.values()) {
    if (group.specs.length > 1) {
      units.push({
        linkType: "group",
        linkKey: `group:${group.groupKey}`,
        ownerId: group.ownerId,
        typeRank: 0,
        sortId: Math.min(...group.sourceIds),
        specs: group.specs,
        sourceIds: group.sourceIds,
      });
    } else {
      units.push({
        linkType: "cashflow",
        linkKey: `cashflow:${group.sourceIds[0]}`,
        ownerId: group.ownerId,
        typeRank: 0,
        sortId: group.sourceIds[0],
        specs: group.specs,
      });
    }
  }
  /* Transaksi proyek tanpa tautan cashflow (mis. input admin proyek) dijurnal
     satu per satu, tidak digabung. */
  for (const row of data.transactions) {
    if (row.cashflow_id) continue;
    const spec = journalSpecForTransaction(data, row);
    if (!spec) continue;
    units.push({
      linkType: "transaction",
      linkKey: `transaction:${row.id}`,
      ownerId: row.owner_id ?? projectOwner.get(row.project_id) ?? 0,
      typeRank: 1,
      sortId: row.id,
      specs: [spec],
    });
  }
  for (const unit of units) {
    if (unit.linkType === "group") {
      const base = unit.specs[0];
      unit.date = base.date;
      unit.description = base.categoryLabel || base.description;
      unit.lines = mergedJournalLines(unit.specs);
    } else {
      const spec = unit.specs[0];
      unit.date = spec.date;
      unit.description = spec.description;
      unit.lines = journalLinesForSpec(spec);
    }
  }

  const byKey = new Map();
  for (const j of journals) {
    const key = journalLinkKey(j);
    if (key) byKey.set(key, j);
  }

  let changed = false;
  const seen = new Set();
  const unitOf = new Map();
  for (const unit of units) {
    const key = unit.linkKey;
    seen.add(key);
    let j = byKey.get(key);
    if (j) {
      const srcIdsChanged =
        unit.linkType === "group" && JSON.stringify(j.src_ids || []) !== JSON.stringify(unit.sourceIds);
      if (
        j.date !== unit.date ||
        text(j.description) !== unit.description ||
        !sameJournalLines(j.lines, unit.lines) ||
        srcIdsChanged
      ) {
        j.date = unit.date;
        j.description = unit.description;
        j.lines = unit.lines;
        if (srcIdsChanged) j.src_ids = [...unit.sourceIds];
        changed = true;
      }
    } else {
      const match = journals.find(
        (m) =>
          !journalLinkKey(m) &&
          (m.owner_id === unit.ownerId || m.owner_id === undefined) &&
          m.date === unit.date &&
          text(m.description) === unit.description &&
          sameJournalLines(m.lines, unit.lines),
      );
      if (match) {
        match.src_type = unit.linkType;
        if (unit.linkType === "group") {
          match.src_key = unit.linkKey;
          match.src_ids = [...unit.sourceIds];
          delete match.src_id;
        } else {
          match.src_id = unit.sortId;
          delete match.src_ids;
        }
        j = match;
        changed = true;
      } else {
        j = {
          id: data.next.journals++,
          owner_id: unit.ownerId,
          src_type: unit.linkType,
          ...(unit.linkType === "group"
            ? { src_key: unit.linkKey, src_ids: [...unit.sourceIds] }
            : { src_id: unit.sortId }),
          date: unit.date,
          ref: "",
          description: unit.description,
          lines: unit.lines,
          created_at: new Date().toISOString(),
        };
        journals.push(j);
        changed = true;
      }
    }
    unitOf.set(j, unit);
  }
  /* Jurnal otomatis yang sumbernya sudah tidak ada ikut dihapus. */
  for (let i = journals.length - 1; i >= 0; i -= 1) {
    const key = journalLinkKey(journals[i]);
    if (key && !seen.has(key)) {
      journals.splice(i, 1);
      changed = true;
    }
  }

  /* Nomor bukti jurnal otomatis urut tanggal terlama ke terbaru, per pemilik. */
  const owners = new Set([...unitOf.values()].map((u) => u.ownerId));
  for (const ownerId of owners) {
    const manualRefs = new Set(
      journals
        .filter((j) => !journalLinkKey(j) && (j.owner_id ?? 0) === ownerId)
        .map((j) => text(j.ref))
        .filter(Boolean),
    );
    const list = journals.filter((j) => unitOf.has(j) && (j.owner_id ?? 0) === ownerId);
    list.sort((a, b) => {
      const ua = unitOf.get(a);
      const ub = unitOf.get(b);
      return (
        String(ua.date).localeCompare(String(ub.date)) ||
        ua.typeRank - ub.typeRank ||
        ua.sortId - ub.sortId
      );
    });
    let n = 1;
    for (const j of list) {
      let ref = `JV-${String(n).padStart(3, "0")}`;
      while (manualRefs.has(ref)) {
        n += 1;
        ref = `JV-${String(n).padStart(3, "0")}`;
      }
      if (j.ref !== ref) {
        j.ref = ref;
        changed = true;
      }
      n += 1;
    }
  }
  return changed;
}

/**
 * Field opsional jurnal manual: kode proyek dan pihak. Bila diisi, keduanya
 * harus ada di master milik akun ini. Nilai lama yang tidak diubah tetap sah.
 */
function journalRefs(data, actor, input, existing = {}) {
  const projectCode = normalizeProjectCode(input.project_code ?? existing.project_code ?? "");
  const keptProjectCode =
    projectCode !== "" && projectCode === normalizeProjectCode(existing.project_code ?? "");
  if (
    projectCode &&
    !keptProjectCode &&
    !data.projects.some(
      (p) =>
        p.owner_id === actor.id &&
        (shortCashflowProjectCode(p) === projectCode ||
          String(p.code || "").trim().toUpperCase() === projectCode),
    )
  ) {
    throw new HttpError(400, `Kode proyek '${projectCode}' tidak ada di Master Proyek.`);
  }
  const rawParty = input.party_id === undefined ? existing.party_id : input.party_id;
  const partyId = rawParty === null || rawParty === undefined || rawParty === "" ? 0 : Number(rawParty);
  const party = partyId ? data.parties.find((p) => p.id === partyId && p.owner_id === actor.id) : null;
  if (partyId && !party) throw new HttpError(400, "Pihak tidak ditemukan di master Pihak.");
  return { projectCode, partyId };
}

export async function createJournal(actor, input = {}) {
  const data = load();
  const lines = journalLines(input);
  const refs = journalRefs(data, actor, input);
  const record = {
    id: data.next.journals++,
    owner_id: actor.id,
    date: isoDate(input.date, new Date().toISOString().slice(0, 10)),
    ref: text(input.ref).slice(0, 60) || autoJournalRef(data, actor),
    description: text(input.description).slice(0, 200) || "Jurnal umum",
    project_code: refs.projectCode,
    party_id: refs.partyId,
    lines,
    created_at: new Date().toISOString(),
  };
  data.journals.push(record);
  await save();
  return record;
}

export async function updateJournal(actor, id, input = {}) {
  const data = load();
  const record = data.journals.find((row) => row.id === Number(id) && row.owner_id === actor.id);
  if (!record) throw new HttpError(404, "Jurnal tidak ditemukan.");
  if (record.src_type) {
    throw new HttpError(400, "Jurnal ini otomatis mengikuti transaksinya. Ubah atau hapus transaksinya, jurnal ikut berubah.");
  }
  const lines = input.lines === undefined ? record.lines : journalLines(input);
  const refs = journalRefs(data, actor, input, record);
  Object.assign(record, {
    date: isoDate(input.date ?? record.date, record.date),
    ref:
      input.ref === undefined
        ? record.ref || ""
        : text(input.ref).slice(0, 60) || autoJournalRef(data, actor),
    description:
      input.description === undefined
        ? record.description
        : text(input.description).slice(0, 200) || "Jurnal umum",
    project_code: refs.projectCode,
    party_id: refs.partyId,
    lines,
  });
  await save();
  return record;
}

export async function deleteJournal(actor, id) {
  const data = load();
  const index = data.journals.findIndex((row) => row.id === Number(id) && row.owner_id === actor.id);
  if (index < 0) throw new HttpError(404, "Jurnal tidak ditemukan.");
  if (data.journals[index].src_type) {
    throw new HttpError(400, "Jurnal ini otomatis mengikuti transaksinya. Ubah atau hapus transaksinya, jurnal ikut berubah.");
  }
  const [removed] = data.journals.splice(index, 1);
  await save();
  return removed;
}

/* ------------------------------------------------------------- transactions */

/*
 * Format nomor referensi mengikuti kebiasaan laporan pajak proyek:
 * `CO-003/PG-PNB/DPM-TOT/XII/2026` — jenis (CO pengeluaran, CI pemasukan),
 * nomor urut 3 digit per proyek per bulan, kode proyek, token perusahaan,
 * bulan romawi, dan tahun pajak. Nomor tidak mundur walau transaksi dihapus.
 */
const REF_COMPANY = process.env.LK_REF_COMPANY || "DPM-TOT";
const ROMAN_MONTHS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/** Kode pendek proyek untuk referensi: isian proyek, atau inisial kode proyek. */
function projectRefCode(project) {
  const manual = text(project.ref_code).toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (manual) return manual;
  const initials = text(project.code)
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join("");
  return (initials || "PRJ").slice(0, 4).toUpperCase();
}

function autoReference(data, project, date, kind) {
  const year = String(date || "").slice(0, 4) || String(new Date().getFullYear());
  const month = Number(String(date || "").slice(5, 7)) || new Date().getMonth() + 1;
  const roman = ROMAN_MONTHS[month - 1] || "I";
  const type = kind === "pemasukan" ? "CI" : "CO";
  const suffix = `/${roman}/${year}`;
  const last = data.transactions.reduce((max, row) => {
    if (row.project_id !== project.id || typeof row.ref !== "string") return max;
    if (!row.ref.startsWith(`${type}-`) || !row.ref.endsWith(suffix)) return max;
    const match = row.ref.match(/^(?:CO|CI)-(\d+)\//);
    return match ? Math.max(max, Number(match[1]) || 0) : max;
  }, 0);
  const serial = String(last + 1).padStart(3, "0");
  return `${type}-${serial}/${projectRefCode(project)}/${REF_COMPANY}/${roman}/${year}`;
}

/** Kode proyek bebas pada transaksi: huruf/angka/strip, huruf besar. */
function normalizeProjectCode(value) {
  return text(value).toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 60);
}

export async function createTransaction(actor, input = {}) {
  const data = load();
  /* Admin proyek selalu mencatat ke proyeknya sendiri, apa pun isi formulir. */
  const projectId = isProjectAdmin(actor) ? Number(actor.project_id) : Number(input.project_id);
  const categoryId = Number(input.category_id);
  const project = data.projects.find((p) => p.id === projectId);
  if (!project || !projectAccessible(data, actor, project.id)) {
    throw new HttpError(400, "Pilih proyek transaksi.");
  }
  const category = data.categories.find((c) => c.id === categoryId);
  if (!category) throw new HttpError(400, "Pilih kategori transaksi.");

  const amount = money(input.amount);
  if (amount <= 0) throw new HttpError(400, "Nominal harus lebih besar dari nol.");
  const kind = KINDS.includes(text(input.kind)) ? text(input.kind) : category.kind;
  if (kind !== category.kind) {
    throw new HttpError(400, `Kategori '${category.name}' bukan kategori ${kind}.`);
  }
  const date = isoDate(input.date, new Date().toISOString().slice(0, 10));
  const transaction = {
    id: data.next.transactions++,
    project_id: projectId,
    category_id: categoryId,
    date,
    description: text(input.description) || category.name,
    cash_code: text(input.cash_code).slice(0, 60),
    project_code: normalizeProjectCode(input.project_code) || shortCashflowProjectCode(project),
    amount,
    kind,
    ref: text(input.ref) || autoReference(data, project, date, kind),
    created_at: new Date().toISOString(),
  };
  data.transactions.push(transaction);
  await save();
  return transaction;
}

export async function updateTransaction(actor, id, input = {}) {
  const data = load();
  const transaction = data.transactions.find((t) => t.id === Number(id));
  if (!transaction || !projectAccessible(data, actor, transaction.project_id)) {
    throw new HttpError(404, "Transaksi tidak ditemukan.");
  }
  if (isJournalLinkedTransaction(data, transaction)) {
    throw new HttpError(400, "Transaksi ini berasal dari jurnal. Ubah jurnalnya di menu Jurnal.");
  }

  const projectId = isProjectAdmin(actor)
    ? Number(actor.project_id)
    : input.project_id === undefined
      ? transaction.project_id
      : Number(input.project_id);
  const categoryId = input.category_id === undefined ? transaction.category_id : Number(input.category_id);
  const project = data.projects.find((p) => p.id === projectId);
  if (!project || !projectAccessible(data, actor, project.id)) {
    throw new HttpError(400, "Pilih proyek transaksi.");
  }
  const category = data.categories.find((c) => c.id === categoryId);
  if (!category) throw new HttpError(400, "Pilih kategori transaksi.");
  const amount = input.amount === undefined ? transaction.amount : money(input.amount);
  if (amount <= 0) throw new HttpError(400, "Nominal harus lebih besar dari nol.");
  const kind = KINDS.includes(text(input.kind)) ? text(input.kind) : category.kind;
  if (kind !== category.kind) {
    throw new HttpError(400, `Kategori '${category.name}' bukan kategori ${kind}.`);
  }

  const date = isoDate(input.date ?? transaction.date, transaction.date);
  Object.assign(transaction, {
    project_id: projectId,
    category_id: categoryId,
    date,
    description: input.description === undefined ? transaction.description : text(input.description) || category.name,
    cash_code: input.cash_code === undefined ? transaction.cash_code || "" : text(input.cash_code).slice(0, 60),
    project_code:
      input.project_code === undefined
        ? transaction.project_code || shortCashflowProjectCode(project)
        : normalizeProjectCode(input.project_code) || shortCashflowProjectCode(project),
    amount,
    kind,
    ref:
      input.ref === undefined
        ? transaction.ref
        : text(input.ref) || autoReference(data, project, date, kind),
  });
  /* Transaksi hasil sinkron cashflow: perubahan ikut memperbarui cashflow asal. */
  syncTransactionToCashflow(data, transaction);
  await save();
  return transaction;
}

export async function deleteTransaction(actor, id) {
  if (isProjectAdmin(actor)) {
    throw new HttpError(403, "Admin proyek hanya boleh menambah atau mengubah transaksi.");
  }
  const data = load();
  const index = data.transactions.findIndex(
    (t) => t.id === Number(id) && ownsProject(data, actor, t.project_id),
  );
  if (index < 0) throw new HttpError(404, "Transaksi tidak ditemukan.");
  if (isJournalLinkedTransaction(data, data.transactions[index])) {
    throw new HttpError(400, "Transaksi ini berasal dari jurnal. Hapus jurnalnya di menu Jurnal.");
  }
  const [removed] = data.transactions.splice(index, 1);
  /* Hapus transaksi hasil sinkron juga menghapus transaksi cashflow asalnya. */
  if (removed.cashflow_id) {
    data.cashflow = data.cashflow.filter((row) => Number(row.id) !== Number(removed.cashflow_id));
  }
  await save();
  return removed;
}

/* ------------------------------------------------------ cashflow perusahaan */

/** Arus kas internal perusahaan: terpisah dari transaksi proyek. */
export const CASHFLOW_KINDS = ["masuk", "keluar"];

export const CASHFLOW_CATEGORIES = [
  "Pendapatan jasa",
  "Termin proyek",
  "Gaji & tunjangan",
  "Operasional kantor",
  "Pajak & retribusi",
  "Pembelian aset",
  "Pinjaman & cicilan",
  "Setoran modal",
  "Lainnya",
];

const cashflowCategory = (value) => text(value).slice(0, 60) || "Lainnya";

/**
 * Kategori cashflow berbasis COA. Kategori yang sudah berupa kode COA dipakai
 * apa adanya; kategori kosong atau teks lama ditentukan dari keterangan
 * (aturan di lib/kategori-coa.mjs).
 */
function cashflowCategoryFor(data, { kind, description, category, projectCode, cashCode }) {
  const raw = text(category);
  const direct = coaCodeOf(raw);
  if (direct) return cashflowCategory(categoryNameForCode(data.categories, direct) || raw);
  const code = resolveCoaAccount({ kind, description, category: raw, projectCode, cashCode });
  const name = data.categories.some((c) => coaCodeOf(c.name) === code) ? categoryNameForCode(data.categories, code) : "";
  return cashflowCategory(name || raw);
}

/** Saran kategori COA dari keterangan untuk form cashflow (tanpa menyimpan). */
export function guessCashflowCategory(input = {}) {
  const data = load();
  const kind = /^(masuk|pemasukan|in)$/i.test(String(input.kind ?? "")) ? "masuk" : "keluar";
  const code = resolveCoaAccount({
    kind,
    description: text(input.description),
    category: "",
    projectCode: text(input.project_code),
    cashCode: text(input.cash_code),
  });
  return { code, category: categoryNameForCode(data.categories, code) };
}

function cashflowKind(value) {
  const kind = text(value).toLowerCase();
  if (!CASHFLOW_KINDS.includes(kind)) {
    throw new HttpError(400, "Jenis cashflow harus 'masuk' (cash in) atau 'keluar' (cash out).");
  }
  return kind;
}

/* ------------------------------------------------ sinkron cashflow ↔ proyek */

/*
 * Transaksi cashflow perusahaan yang punya kode proyek ikut dicatat di Buku Kas
 * Proyek proyek tersebut (field transactions.cashflow_id menautkan keduanya).
 * Arah balik: ubah/hapus transaksi proyek hasil sinkron ikut mengubah/menghapus
 * transaksi cashflow asalnya.
 */
/** Kode proyek pendek untuk kolom kode proyek cashflow, mis. PRO-BPK -> BPK. */
function shortCashflowProjectCode(project) {
  const ref = String(project?.ref_code || "").trim().replace(/^PRO-/i, "").toUpperCase();
  if (ref) return ref;
  return String(project?.code || "").trim().split(/\s+/)[0].toUpperCase();
}

/** Proyek milik akun ini yang cocok dengan kode proyek cashflow, atau null. */
function projectForCashflowCode(data, actor, projectCode) {
  const key = text(projectCode).toUpperCase();
  if (!key) return null;
  return (
    data.projects.find(
      (p) =>
        p.owner_id === actor.id &&
        (shortCashflowProjectCode(p) === key || String(p.code || "").trim().toUpperCase() === key),
    ) || null
  );
}

/** Kategori COA untuk transaksi proyek dari kategori cashflow. */
function coaCategoryForCashflow(data, categoryText, kind) {
  const wanted = kind === "pemasukan" ? "pemasukan" : "pengeluaran";
  const raw = text(categoryText);
  const byCode = (code) =>
    code
      ? data.categories.find((c) => c.kind === wanted && (coaCodeOf(c.name) === code || c.name === code))
      : null;
  const code =
    coaCodeOf(raw) ||
    resolveCoaAccount({ kind: wanted === "pemasukan" ? "masuk" : "keluar", description: "", category: raw });
  const found = byCode(code);
  if (found) return found;
  const fallback = byCode(wanted === "pemasukan" ? "4103" : "5508") || byCode("6199");
  if (fallback) return fallback;
  return data.categories.find((c) => c.kind === wanted) || data.categories[0] || null;
}

/** Buat/ubah/hapus transaksi proyek tertaut sesuai isi transaksi cashflow. */
function syncCashflowToTransaction(data, actor, record) {
  const linked = data.transactions.find((t) => Number(t.cashflow_id) === Number(record.id));
  const project = projectForCashflowCode(data, actor, record.project_code);
  if (!project) {
    /* Kode proyek kosong atau bukan proyek milik akun ini: lepas tautannya. */
    if (linked) data.transactions = data.transactions.filter((t) => t !== linked);
    return null;
  }
  const kind = record.kind === "masuk" ? "pemasukan" : "pengeluaran";
  const category = coaCategoryForCashflow(data, record.category, kind);
  if (!category || category.kind !== kind) return null;
  if (linked) {
    Object.assign(linked, {
      project_id: project.id,
      category_id: category.id,
      kind,
      date: record.date,
      amount: record.amount,
      description: record.description || linked.description || category.name,
      cash_code: record.cash_code || linked.cash_code || "",
      project_code: record.project_code || shortCashflowProjectCode(project),
      ref: record.ref || linked.ref || autoReference(data, project, record.date, kind),
    });
    return linked;
  }
  const transaction = {
    id: data.next.transactions++,
    cashflow_id: record.id,
    project_id: project.id,
    category_id: category.id,
    date: record.date,
    description: record.description || record.category || category.name,
    cash_code: record.cash_code || "",
    project_code: record.project_code || shortCashflowProjectCode(project),
    amount: record.amount,
    kind,
    ref: record.ref || autoReference(data, project, record.date, kind),
    created_at: new Date().toISOString(),
  };
  data.transactions.push(transaction);
  return transaction;
}

/** True bila transaksi proyek tertaut ke baris cashflow hasil jurnal manual. */
function isJournalLinkedTransaction(data, transaction) {
  if (!transaction || !transaction.cashflow_id) return false;
  const source = data.cashflow.find((row) => Number(row.id) === Number(transaction.cashflow_id));
  return Boolean(source && source.journal_id !== undefined);
}

/** Hapus transaksi proyek yang tertaut ke satu baris cashflow. */
function removeLinkedTransaction(data, cashflowId) {
  if (!Array.isArray(data.transactions)) return;
  data.transactions = data.transactions.filter((t) => Number(t.cashflow_id) !== Number(cashflowId));
}

/** Arah balik: transaksi proyek hasil sinkron memperbarui cashflow asalnya. */
function syncTransactionToCashflow(data, transaction) {
  if (!transaction.cashflow_id) return;
  const record = data.cashflow.find((row) => Number(row.id) === Number(transaction.cashflow_id));
  if (!record) {
    delete transaction.cashflow_id;
    return;
  }
  const project = data.projects.find((p) => p.id === transaction.project_id);
  Object.assign(record, {
    date: transaction.date,
    kind: transaction.kind === "pemasukan" ? "masuk" : "keluar",
    amount: transaction.amount,
    description: transaction.description,
    ref: transaction.ref || "",
    cash_code: transaction.cash_code || record.cash_code || "",
    project_code: shortCashflowProjectCode(project) || record.project_code || "",
  });
}

/** Sinkronkan semua transaksi cashflow milik akun ini ke Buku Kas Proyek. */
export async function syncCashflowProjects(actor) {
  const data = load();
  let synced = 0;
  let skipped = 0;
  for (const record of data.cashflow) {
    if (record.owner_id !== actor.id) continue;
    if (!text(record.project_code)) {
      if (!data.transactions.some((t) => Number(t.cashflow_id) === Number(record.id))) skipped++;
      continue;
    }
    const linked = syncCashflowToTransaction(data, actor, record);
    if (linked) synced++;
    else skipped++;
  }
  await save();
  return { ok: true, synced, skipped, transactions: data.transactions.length };
}

/**
 * Field terstruktur cashflow: kode kas wajib dari master, pihak opsional tetapi
 * harus ada di master Pihak bila diisi, kode proyek opsional tetapi harus ada
 * di Master Proyek.
 */
function cashflowRefs(data, actor, input, existing = {}) {
  const cashCode = text(input.cash_code ?? existing.cash_code).toUpperCase().slice(0, 60);
  if (!cashCode) throw new HttpError(400, "Kode kas wajib dipilih.");
  if (!data.cash_codes.some((row) => String(row.code || "").toUpperCase() === cashCode)) {
    throw new HttpError(400, `Kode kas '${cashCode}' belum ada. Tambahkan dulu di menu Kode Kas.`);
  }
  const projectCode = normalizeProjectCode(input.project_code ?? existing.project_code ?? "");
  /* Kode proyek lama yang tidak diubah (mis. KTR dari data lama) boleh tetap
     dipakai walau tidak ada di Master Proyek; kode baru tetap diperiksa. */
  const keptProjectCode =
    projectCode !== "" && projectCode === normalizeProjectCode(existing.project_code ?? "");
  if (
    projectCode &&
    !keptProjectCode &&
    !data.projects.some(
      (p) =>
        p.owner_id === actor.id &&
        (shortCashflowProjectCode(p) === projectCode ||
          String(p.code || "").trim().toUpperCase() === projectCode),
    )
  ) {
    throw new HttpError(400, `Kode proyek '${projectCode}' tidak ada di Master Proyek.`);
  }
  const rawParty = input.party_id === undefined ? existing.party_id : input.party_id;
  const partyId = rawParty === null || rawParty === undefined || rawParty === "" ? 0 : Number(rawParty);
  /* Pihak opsional: transaksi cukup dikenali dari kode proyek atau kode kas.
     Bila diisi, pihak harus ada di master Pihak. */
  const party = partyId ? data.parties.find((p) => p.id === partyId && p.owner_id === actor.id) : null;
  if (partyId && !party) throw new HttpError(400, "Pihak tidak ditemukan di master Pihak.");
  return {
    cashCode,
    projectCode,
    partyId,
    partyRole: partyRole(input.party_role === undefined ? existing.party_role : input.party_role),
  };
}

export async function createCashflow(actor, input = {}) {
  const data = load();
  const kind = cashflowKind(input.kind);
  const amount = money(input.amount);
  if (amount <= 0) throw new HttpError(400, "Nominal harus lebih besar dari nol.");
  const refs = cashflowRefs(data, actor, input);
  const description = text(input.description);
  const category = cashflowCategoryFor(data, {
    kind,
    description,
    category: input.category,
    projectCode: refs.projectCode,
    cashCode: refs.cashCode,
  });
  const record = {
    id: data.next.cashflow++,
    owner_id: actor.id,
    date: isoDate(input.date, new Date().toISOString().slice(0, 10)),
    kind,
    category,
    project_code: refs.projectCode,
    cash_code: refs.cashCode,
    party_id: refs.partyId,
    party_role: refs.partyRole,
    description: description || category,
    amount,
    ref: text(input.ref),
    created_at: new Date().toISOString(),
  };
  data.cashflow.push(record);
  syncCashflowToTransaction(data, actor, record);
  await save();
  return record;
}

export async function updateCashflow(actor, id, input = {}) {
  const data = load();
  const record = data.cashflow.find((row) => row.id === Number(id) && row.owner_id === actor.id);
  if (!record) throw new HttpError(404, "Transaksi cashflow tidak ditemukan.");
  if (record.journal_id !== undefined) {
    throw new HttpError(400, "Transaksi ini berasal dari jurnal. Ubah jurnalnya di menu Jurnal.");
  }
  const amount = input.amount === undefined ? record.amount : money(input.amount);
  if (amount <= 0) throw new HttpError(400, "Nominal harus lebih besar dari nol.");
  const refs = cashflowRefs(data, actor, input, record);
  const kind = input.kind === undefined ? record.kind : cashflowKind(input.kind);
  const description = input.description === undefined ? record.description : text(input.description);
  const category =
    input.category === undefined && input.description === undefined
      ? record.category
      : cashflowCategoryFor(data, {
          kind,
          description,
          category: input.category === undefined ? record.category : input.category,
          projectCode: refs.projectCode,
          cashCode: refs.cashCode,
        });

  Object.assign(record, {
    date: isoDate(input.date ?? record.date, record.date),
    kind,
    category,
    project_code: refs.projectCode,
    cash_code: refs.cashCode,
    party_id: refs.partyId,
    party_role: refs.partyRole,
    description: description || category,
    amount,
    ref: input.ref === undefined ? record.ref : text(input.ref),
  });
  if (input.order !== undefined) {
    const order = Number(input.order);
    if (input.order === null || input.order === "" || !Number.isFinite(order)) delete record.order;
    else record.order = order;
  }
  syncCashflowToTransaction(data, actor, record);
  await save();
  return record;
}

export async function deleteCashflow(actor, id) {
  const data = load();
  const index = data.cashflow.findIndex((row) => row.id === Number(id) && row.owner_id === actor.id);
  if (index < 0) throw new HttpError(404, "Transaksi cashflow tidak ditemukan.");
  if (data.cashflow[index].journal_id !== undefined) {
    throw new HttpError(400, "Transaksi ini berasal dari jurnal. Hapus jurnalnya di menu Jurnal.");
  }
  const [removed] = data.cashflow.splice(index, 1);
  /* Transaksi proyek tertaut ikut dihapus. */
  data.transactions = data.transactions.filter((t) => Number(t.cashflow_id) !== Number(removed.id));
  await save();
  return removed;
}

/* ------------------------------------------------------------ aset perusahaan */

/**
 * Aset tetap perusahaan, terpisah dari kas proyek. Penyusutan tidak disimpan:
 * aplikasi menghitungnya dengan metode garis lurus dari nilai perolehan dan
 * umur ekonomis, sehingga nilai buku selalu ikut tanggal hari ini.
 */
export const ASSET_CATEGORIES = [
  "Tanah & bangunan",
  "Kendaraan",
  "Peralatan & mesin",
  "Inventaris kantor",
  "Komputer & elektronik",
  "Lainnya",
];

export const ASSET_STATUSES = ["Aktif", "Rusak", "Dijual", "Dilepas"];

const assetCategory = (value) => text(value).slice(0, 60) || "Lainnya";

function assetStatus(value, fallback = "Aktif") {
  const status = text(value);
  return ASSET_STATUSES.includes(status) ? status : fallback;
}

/** Umur ekonomis dalam bulan; 0 berarti tidak disusutkan (mis. tanah). */
function assetLife(value) {
  const months = Math.trunc(Number(value));
  if (!Number.isFinite(months) || months < 0 || months > 600) {
    throw new HttpError(400, "Umur ekonomis harus 0–600 bulan (0 = tidak disusutkan).");
  }
  return months;
}

function assetCost(value) {
  const cost = money(value);
  if (cost <= 0) throw new HttpError(400, "Nilai perolehan harus lebih besar dari nol.");
  return cost;
}

/** Jumlah barang dalam satu catatan aset; catatan lama tanpa kuantitas dihitung 1. */
function assetQuantity(value) {
  const quantity = Math.trunc(Number(value ?? 1));
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 100000) {
    throw new HttpError(400, "Kuantitas harus 1–100000.");
  }
  return quantity;
}

export async function createAsset(actor, input = {}) {
  const data = load();
  const name = text(input.name);
  if (!name) throw new HttpError(400, "Nama aset wajib diisi.");
  const record = {
    id: data.next.assets++,
    owner_id: actor.id,
    code: text(input.code).toUpperCase().slice(0, 24),
    name,
    category: assetCategory(input.category),
    location: text(input.location),
    acquired_date: isoDate(input.acquired_date, new Date().toISOString().slice(0, 10)),
    cost: assetCost(input.cost),
    quantity: assetQuantity(input.quantity ?? 1),
    life_months: assetLife(input.life_months ?? 0),
    status: assetStatus(input.status),
    note: text(input.note),
    created_at: new Date().toISOString(),
  };
  data.assets.push(record);
  await save();
  return record;
}

export async function updateAsset(actor, id, input = {}) {
  const data = load();
  const record = data.assets.find((row) => row.id === Number(id) && row.owner_id === actor.id);
  if (!record) throw new HttpError(404, "Aset tidak ditemukan.");
  const name = input.name === undefined ? record.name : text(input.name);
  if (!name) throw new HttpError(400, "Nama aset wajib diisi.");

  Object.assign(record, {
    code: input.code === undefined ? record.code : text(input.code).toUpperCase().slice(0, 24),
    name,
    category: input.category === undefined ? record.category : assetCategory(input.category),
    location: input.location === undefined ? record.location : text(input.location),
    acquired_date: isoDate(input.acquired_date ?? record.acquired_date, record.acquired_date),
    cost: input.cost === undefined ? record.cost : assetCost(input.cost),
    quantity:
      input.quantity === undefined ? record.quantity ?? 1 : assetQuantity(input.quantity),
    life_months: input.life_months === undefined ? record.life_months : assetLife(input.life_months),
    status: input.status === undefined ? record.status : assetStatus(input.status, record.status),
    note: input.note === undefined ? record.note : text(input.note),
  });
  await save();
  return record;
}

export async function deleteAsset(actor, id) {
  const data = load();
  const index = data.assets.findIndex((row) => row.id === Number(id) && row.owner_id === actor.id);
  if (index < 0) throw new HttpError(404, "Aset tidak ditemukan.");
  const [removed] = data.assets.splice(index, 1);
  await save();
  return removed;
}

/* ------------------------------------------------------------------- HRIS */

/* Modul HRIS: master karyawan dan proses payroll ke jurnal otomatis. */
export const EMPLOYEE_STATUSES = ["Aktif", "Nonaktif"];

const employeeStatus = (value, fallback = "Aktif") => {
  const raw = text(value);
  return EMPLOYEE_STATUSES.includes(raw) ? raw : fallback;
};

export async function createEmployee(actor, input = {}) {
  const data = load();
  const name = text(input.name).slice(0, 120);
  if (!name) throw new HttpError(400, "Nama karyawan wajib diisi.");
  if (data.employees.some((row) => row.owner_id === actor.id && row.name.toLowerCase() === name.toLowerCase())) {
    throw new HttpError(409, `Karyawan '${name}' sudah ada.`);
  }
  const record = {
    id: data.next.employees++,
    owner_id: actor.id,
    name,
    position: text(input.position).slice(0, 80),
    daily_wage: money(input.daily_wage),
    standby_value: money(input.standby_value),
    overtime_rate: money(input.overtime_rate),
    overtime_unit: text(input.overtime_unit).slice(0, 10) || "jam",
    status: employeeStatus(input.status),
    join_date: isoDate(input.join_date),
    phone: text(input.phone).slice(0, 40),
    note: text(input.note).slice(0, 200),
    created_at: new Date().toISOString(),
  };
  data.employees.push(record);
  await save();
  return record;
}

export async function updateEmployee(actor, id, input = {}) {
  const data = load();
  const record = data.employees.find((row) => row.id === Number(id) && row.owner_id === actor.id);
  if (!record) throw new HttpError(404, "Karyawan tidak ditemukan.");
  const name = input.name === undefined ? record.name : text(input.name).slice(0, 120);
  if (!name) throw new HttpError(400, "Nama karyawan wajib diisi.");
  if (
    data.employees.some(
      (row) =>
        row.id !== record.id &&
        row.owner_id === actor.id &&
        row.name.toLowerCase() === name.toLowerCase(),
    )
  ) {
    throw new HttpError(409, `Karyawan '${name}' sudah ada.`);
  }
  Object.assign(record, {
    name,
    position: input.position === undefined ? record.position || "" : text(input.position).slice(0, 80),
    daily_wage: input.daily_wage === undefined ? record.daily_wage || 0 : money(input.daily_wage),
    standby_value: input.standby_value === undefined ? record.standby_value || 0 : money(input.standby_value),
    overtime_rate: input.overtime_rate === undefined ? record.overtime_rate || 0 : money(input.overtime_rate),
    overtime_unit: input.overtime_unit === undefined ? record.overtime_unit || "jam" : (text(input.overtime_unit).slice(0, 10) || "jam"),
    status: input.status === undefined ? record.status || "Aktif" : employeeStatus(input.status, record.status || "Aktif"),
    join_date: input.join_date === undefined ? record.join_date || null : isoDate(input.join_date),
    phone: input.phone === undefined ? record.phone || "" : text(input.phone).slice(0, 40),
    note: input.note === undefined ? record.note || "" : text(input.note).slice(0, 200),
  });
  await save();
  return record;
}

export async function createAttendance(actor, input = {}) {
  const data = load();
  const employeeId = Number(input.employee_id);
  const employee = data.employees.find((row) => row.id === employeeId && row.owner_id === actor.id);
  if (!employee) throw new HttpError(400, "Karyawan tidak ditemukan.");
  const weekStart = isoDate(input.week_start, new Date().toISOString().slice(0, 10));
  const weekEnd = isoDate(input.week_end);
  const projectId = input.project_id ? Number(input.project_id) : null;
  const project = projectId ? data.projects.find((p) => p.id === projectId && p.owner_id === actor.id) : null;
  const hkDays = Number(input.hk_days ?? input.days_worked ?? 0);
  if (!Number.isFinite(hkDays) || hkDays < 0) throw new HttpError(400, "Hari kerja tidak boleh negatif.");
  const standbyCount = Number(input.standby_count ?? 0);
  if (!Number.isFinite(standbyCount) || standbyCount < 0) throw new HttpError(400, "Standby tidak boleh negatif.");
  const overtimeAmount = Number(input.overtime_amount ?? input.overtime_hours ?? 0);
  if (!Number.isFinite(overtimeAmount) || overtimeAmount < 0) throw new HttpError(400, "Lembur tidak boleh negatif.");
  const record = {
    id: data.next.attendances++,
    owner_id: actor.id,
    employee_id: employee.id,
    employee_name: employee.name,
    project_id: project ? project.id : null,
    project_code: project ? project.code : "",
    week_start: weekStart,
    week_end: weekEnd,
    hk_days: hkDays,
    standby_count: standbyCount,
    overtime_amount: overtimeAmount,
    days_worked: hkDays + standbyCount * 0.5,
    overtime_hours: overtimeAmount,
    note: text(input.note).slice(0, 200),
    created_at: new Date().toISOString(),
  };
  data.attendances.push(record);
  await save();
  return record;
}

export async function updateAttendance(actor, id, input = {}) {
  const data = load();
  const record = data.attendances.find((row) => row.id === Number(id) && row.owner_id === actor.id);
  if (!record) throw new HttpError(404, "Presensi tidak ditemukan.");
  if (input.employee_id !== undefined) {
    const employee = data.employees.find((row) => row.id === Number(input.employee_id) && row.owner_id === actor.id);
    if (!employee) throw new HttpError(400, "Karyawan tidak ditemukan.");
    record.employee_id = employee.id;
    record.employee_name = employee.name;
  }
  if (input.project_id !== undefined) {
    const projectId = input.project_id ? Number(input.project_id) : null;
    const project = projectId ? data.projects.find((p) => p.id === projectId && p.owner_id === actor.id) : null;
    record.project_id = project ? project.id : null;
    record.project_code = project ? project.code : "";
  }
  if (input.week_start !== undefined) record.week_start = isoDate(input.week_start, record.week_start);
  if (input.week_end !== undefined) record.week_end = isoDate(input.week_end);
  if (input.hk_days !== undefined || input.days_worked !== undefined) {
    const days = Number(input.hk_days ?? input.days_worked);
    if (!Number.isFinite(days) || days < 0) throw new HttpError(400, "Hari kerja tidak boleh negatif.");
    record.hk_days = days;
  }
  if (input.standby_count !== undefined) {
    const sc = Number(input.standby_count);
    if (!Number.isFinite(sc) || sc < 0) throw new HttpError(400, "Standby tidak boleh negatif.");
    record.standby_count = sc;
  }
  if (input.overtime_amount !== undefined || input.overtime_hours !== undefined) {
    const ot = Number(input.overtime_amount ?? input.overtime_hours);
    record.overtime_amount = Number.isFinite(ot) && ot >= 0 ? ot : 0;
  }
  record.days_worked = (Number(record.hk_days) || 0) + (Number(record.standby_count) || 0) * 0.5;
  record.overtime_hours = Number(record.overtime_amount) || 0;
  if (input.note !== undefined) record.note = text(input.note).slice(0, 200);
  await save();
  return record;
}

export async function saveDailyAttendances(actor, input = {}) {
  const data = load();
  const records = Array.isArray(input.records) ? input.records : [];
  const saved = [];
  for (const raw of records) {
    const employeeId = Number(raw?.employee_id);
    const employee = data.employees.find((row) => row.id === employeeId && row.owner_id === actor.id);
    if (!employee) continue;
    const date = isoDate(raw?.date);
    if (!date) continue;
    const code = text(raw?.code).slice(0, 10) || "OFF";
    const lembur = Number(raw?.lembur);
    const overtime = Number.isFinite(lembur) && lembur >= 0 ? lembur : 0;
    const note = text(raw?.note).slice(0, 200);
    let record = data.daily_attendances.find(
      (row) => row.owner_id === actor.id && row.employee_id === employee.id && row.date === date,
    );
    if (record) {
      record.code = code;
      record.lembur = overtime;
      record.note = note;
      record.employee_name = employee.name;
    } else {
      record = {
        id: data.next.daily_attendances++,
        owner_id: actor.id,
        employee_id: employee.id,
        employee_name: employee.name,
        date,
        code,
        lembur: overtime,
        note,
        created_at: new Date().toISOString(),
      };
      data.daily_attendances.push(record);
    }
    saved.push(record);
  }
  await save();
  return saved;
}

export async function aggregateWeeklyAttendance(actor, input = {}) {
  const data = load();
  const weekStart = isoDate(input.week_start);
  const weekEnd = isoDate(input.week_end);
  if (!weekStart || !weekEnd) throw new HttpError(400, "Periode minggu wajib diisi.");
  const byEmployee = new Map();
  for (const row of data.daily_attendances) {
    if (row.owner_id !== actor.id) continue;
    if (row.date < weekStart || row.date > weekEnd) continue;
    if (!byEmployee.has(row.employee_id)) {
      byEmployee.set(row.employee_id, { hk: 0, standby: 0, overtime: 0 });
    }
    const acc = byEmployee.get(row.employee_id);
    const code = String(row.code || "").toUpperCase();
    if (code === "1") acc.hk += 1;
    else if (code === "0.5") acc.standby += 1;
    acc.overtime += Number(row.lembur) || 0;
  }
  const saved = [];
  for (const [employeeId, acc] of byEmployee.entries()) {
    const employee = data.employees.find((row) => row.id === employeeId && row.owner_id === actor.id);
    if (!employee) continue;
    let record = data.attendances.find(
      (row) => row.owner_id === actor.id && row.employee_id === employeeId && row.week_start === weekStart && row.week_end === weekEnd,
    );
    if (record) {
      record.hk_days = acc.hk;
      record.standby_count = acc.standby;
      record.overtime_amount = acc.overtime;
      record.days_worked = acc.hk + acc.standby * 0.5;
      record.overtime_hours = acc.overtime;
    } else {
      record = {
        id: data.next.attendances++,
        owner_id: actor.id,
        employee_id: employee.id,
        employee_name: employee.name,
        project_id: null,
        project_code: "",
        week_start: weekStart,
        week_end: weekEnd,
        hk_days: acc.hk,
        standby_count: acc.standby,
        overtime_amount: acc.overtime,
        days_worked: acc.hk + acc.standby * 0.5,
        overtime_hours: acc.overtime,
        note: "Rekap dari absensi harian",
        created_at: new Date().toISOString(),
      };
      data.attendances.push(record);
    }
    saved.push(record);
  }
  await save();
  return saved;
}

export async function deleteAttendance(actor, id) {
  const data = load();
  const index = data.attendances.findIndex((row) => row.id === Number(id) && row.owner_id === actor.id);
  if (index < 0) throw new HttpError(404, "Presensi tidak ditemukan.");
  const [removed] = data.attendances.splice(index, 1);
  await save();
  return removed;
}

export async function deleteEmployee(actor, id) {
  const data = load();
  const index = data.employees.findIndex((row) => row.id === Number(id) && row.owner_id === actor.id);
  if (index < 0) throw new HttpError(404, "Karyawan tidak ditemukan.");
  const used = data.payrolls.some(
    (row) => row.owner_id === actor.id && (row.items || []).some((item) => Number(item.employee_id) === Number(id)),
  );
  if (used) {
    throw new HttpError(
      400,
      "Karyawan ini sudah tercatat di payroll. Ubah statusnya menjadi Nonaktif agar riwayat tetap utuh.",
    );
  }
  const [removed] = data.employees.splice(index, 1);
  await save();
  return removed;
}

/**
 * Proses payroll: hitung upah tiap karyawan lalu buat satu jurnal otomatis.
 * Jurnal: debit 5201 (upah kotor), kredit 1206 (potongan kasbon, bila ada),
 * lalu kredit 2110 Utang Upah bila belum dibayar, atau kredit akun kas
 * (bawaan 1104 Kas DPM) bila langsung dibayar (pay_now).
 */
export async function createPayroll(actor, input = {}) {
  const data = load();
  const date = isoDate(input.date, new Date().toISOString().slice(0, 10));
  const periodFrom = isoDate(input.period_from);
  const periodTo = isoDate(input.period_to);
  if (periodFrom && periodTo && periodTo < periodFrom) {
    throw new HttpError(400, "Akhir periode payroll tidak boleh sebelum awal periode.");
  }
  const rawItems = Array.isArray(input.items) ? input.items : [];
  const items = [];
  const lines = [];
  for (const raw of rawItems) {
    const id = Number(raw?.employee_id);
    const employee = data.employees.find((row) => row.id === id && row.owner_id === actor.id);
    if (!employee) continue;
    const dailyWage = money(raw?.daily_wage) || Number(employee.daily_wage) || 0;
    const standbyValue = money(raw?.standby_value) || Number(employee.standby_value) || Math.round(dailyWage * 0.5);
    const overtimeRate = money(raw?.overtime_rate) || Number(employee.overtime_rate) || 0;
    const hkDays = raw?.hk_days === undefined
      ? (Number.isFinite(Number(raw?.days)) ? Number(raw?.days) : 0)
      : Number(raw?.hk_days);
    if (!Number.isFinite(hkDays) || hkDays < 0) {
      throw new HttpError(400, `${employee.name}: hari kerja tidak boleh negatif.`);
    }
    const standbyCount = Number(raw?.standby_count ?? 0);
    if (!Number.isFinite(standbyCount) || standbyCount < 0) {
      throw new HttpError(400, `${employee.name}: standby tidak boleh negatif.`);
    }
    const overtimeAmount = Number(raw?.overtime_amount ?? raw?.overtime_hours ?? 0);
    if (!Number.isFinite(overtimeAmount) || overtimeAmount < 0) {
      throw new HttpError(400, `${employee.name}: lembur tidak boleh negatif.`);
    }
    const allowance = money(raw?.allowance);
    const deduction = money(raw?.deduction);
    const basic = Math.round(hkDays * dailyWage);
    const standbyPay = Math.round(standbyCount * standbyValue);
    const overtimePay = Math.round(overtimeAmount * overtimeRate);
    const gross = basic + standbyPay + overtimePay + allowance;
    if (gross <= 0) continue;
    if (deduction > gross) {
      throw new HttpError(400, `${employee.name}: potongan melebihi upah kotor.`);
    }
    const net = gross - deduction;
    const days = hkDays + standbyCount * 0.5;
    items.push({
      employee_id: employee.id,
      name: employee.name,
      position: employee.position || "",
      days,
      hk_days: hkDays,
      standby_count: standbyCount,
      overtime_amount: overtimeAmount,
      daily_wage: dailyWage,
      standby_value: standbyValue,
      overtime_rate: overtimeRate,
      basic,
      standby_pay: standbyPay,
      overtime_pay: overtimePay,
      allowance,
      deduction,
      gross,
      net,
    });
    lines.push({
      account: "5201",
      debit: gross,
      credit: 0,
      memo: `Upah ${employee.name}: HK ${hkDays} x ${dailyWage}, standby ${standbyCount} x ${standbyValue}, lembur ${overtimeAmount} x ${overtimeRate}`.slice(0, 200),
    });
  }
  if (!items.length) throw new HttpError(400, "Tidak ada karyawan dengan upah pada payroll ini.");
  const totalGross = items.reduce((sum, row) => sum + row.gross, 0);
  const totalAllowance = items.reduce((sum, row) => sum + row.allowance, 0);
  const totalDeduction = items.reduce((sum, row) => sum + row.deduction, 0);
  const totalNet = items.reduce((sum, row) => sum + row.net, 0);
  const payNow = Boolean(input.pay_now);
  const cashCode = text(input.cash_code).toUpperCase() || "DPM";
  const cashAccount = cashAccountForCode(cashCode);
  if (totalDeduction > 0) {
    lines.push({ account: "1206", debit: 0, credit: totalDeduction, memo: "Potongan kasbon karyawan" });
  }
  if (totalNet > 0) {
    if (payNow) {
      lines.push({ account: cashAccount, debit: 0, credit: totalNet, memo: `Kas ${cashCode}` });
    } else {
      lines.push({ account: "2110", debit: 0, credit: totalNet, memo: "Utang upah belum dibayar" });
    }
  }
  const now = new Date().toISOString();
  const label =
    periodFrom && periodTo
      ? `${periodFrom} s/d ${periodTo}`
      : periodFrom
        ? periodFrom
        : periodTo
          ? periodTo
          : date;
  const description = text(input.description).slice(0, 200) || `Payroll ${label}`;
  const journal = {
    id: data.next.journals++,
    owner_id: actor.id,
    date,
    ref: text(input.ref).slice(0, 60) || autoJournalRef(data, actor),
    description,
    project_code: "",
    party_id: 0,
    lines,
    created_at: now,
  };
  data.journals.push(journal);
  const record = {
    id: data.next.payrolls++,
    owner_id: actor.id,
    date,
    period_from: periodFrom,
    period_to: periodTo,
    description,
    items,
    total_gross: totalGross,
    total_allowance: totalAllowance,
    total_deduction: totalDeduction,
    total_net: totalNet,
    status: payNow ? "Dibayar" : "Belum Dibayar",
    paid_amount: payNow ? totalNet : 0,
    payments: payNow
      ? [{ date, amount: totalNet, ref: journal.ref, journal_id: journal.id, cash_code: cashCode }]
      : [],
    payment_date: payNow ? date : "",
    payment_account: payNow ? cashAccount : "",
    payment_ref: payNow ? journal.ref : "",
    payment_journal_id: payNow ? journal.id : 0,
    journal_id: journal.id,
    journal_ref: journal.ref,
    created_at: now,
  };
  data.payrolls.push(record);
  await save();
  return record;
}

/**
 * Bayar payroll yang masih berstatus Belum Dibayar: buat jurnal pelunasan
 * debit 2110 Utang Upah, kredit akun kas, lalu tandai payroll Dibayar.
 */
export async function payPayroll(actor, id, input = {}) {
  const data = load();
  const record = data.payrolls.find((row) => row.id === Number(id) && row.owner_id === actor.id);
  if (!record) throw new HttpError(404, "Payroll tidak ditemukan.");
  const totalNet = Math.round(Number(record.total_net) || 0);
  const paidSoFar = Math.round(Number(record.paid_amount) || 0);
  const remaining = totalNet - paidSoFar;
  if (remaining <= 0) throw new HttpError(400, "Payroll ini sudah dibayar.");
  let amount = input.amount === undefined || input.amount === null || input.amount === ""
    ? remaining
    : Math.round(money(input.amount));
  if (!(amount > 0)) throw new HttpError(400, "Jumlah pembayaran harus lebih dari 0.");
  if (amount > remaining) {
    throw new HttpError(400, `Jumlah pembayaran melebihi sisa utang upah (Rp ${remaining}).`);
  }
  const date = isoDate(input.date, new Date().toISOString().slice(0, 10));
  const cashCode = text(input.cash_code).toUpperCase() || "DPM";
  const cashAccount = cashAccountForCode(cashCode);
  const now = new Date().toISOString();
  const journal = {
    id: data.next.journals++,
    owner_id: actor.id,
    date,
    ref: text(input.ref).slice(0, 60) || autoJournalRef(data, actor),
    description: `Pembayaran ${record.description || "payroll"}`.slice(0, 200),
    project_code: "",
    party_id: 0,
    lines: [
      { account: "2110", debit: amount, credit: 0, memo: `Pelunasan utang upah ${record.description || "payroll"}`.slice(0, 200) },
      { account: cashAccount, debit: 0, credit: amount, memo: `Kas ${cashCode}` },
    ],
    created_at: now,
  };
  data.journals.push(journal);
  record.paid_amount = paidSoFar + amount;
  if (!Array.isArray(record.payments)) record.payments = [];
  record.payments.push({ date, amount, ref: journal.ref, journal_id: journal.id, cash_code: cashCode });
  if (record.paid_amount >= totalNet) {
    record.status = "Dibayar";
    record.payment_date = date;
    record.payment_account = cashAccount;
    record.payment_ref = journal.ref;
    record.payment_journal_id = journal.id;
  } else {
    record.status = "Dibayar Sebagian";
    record.payment_date = date;
    record.payment_account = cashAccount;
    record.payment_ref = journal.ref;
    record.payment_journal_id = journal.id;
  }
  await save();
  return record;
}

/**
 * Catat pelunasan/cicilan kasbon karyawan: debit akun kas, kredit 1206.
 */
export async function payKasbon(actor, input = {}) {
  const data = load();
  const name = text(input.employee_name).slice(0, 120);
  if (!name) throw new HttpError(400, "Nama karyawan wajib diisi.");
  const amount = Math.round(money(input.amount));
  if (!(amount > 0)) throw new HttpError(400, "Jumlah pelunasan harus lebih dari 0.");
  const date = isoDate(input.date, new Date().toISOString().slice(0, 10));
  const cashCode = text(input.cash_code).toUpperCase() || "DPM";
  const cashAccount = cashAccountForCode(cashCode);
  const now = new Date().toISOString();
  const journal = {
    id: data.next.journals++,
    owner_id: actor.id,
    date,
    ref: text(input.ref).slice(0, 60) || autoJournalRef(data, actor),
    description: text(input.description).slice(0, 200) || `Pelunasan kasbon ${name}`,
    project_code: "",
    party_id: 0,
    lines: [
      { account: cashAccount, debit: amount, credit: 0, memo: `Kas ${cashCode}` },
      { account: "1206", debit: 0, credit: amount, memo: `Pelunasan kasbon ${name}`.slice(0, 200) },
    ],
    created_at: now,
  };
  data.journals.push(journal);
  await save();
  return journal;
}

export async function deletePayroll(actor, id) {
  const data = load();
  const index = data.payrolls.findIndex((row) => row.id === Number(id) && row.owner_id === actor.id);
  if (index < 0) throw new HttpError(404, "Payroll tidak ditemukan.");
  const [removed] = data.payrolls.splice(index, 1);
  const paymentJournalIds = (removed.payments || []).map((p) => Number(p.journal_id)).filter(Boolean);
  const journalIds = new Set(
    [removed.journal_id, removed.payment_journal_id, ...paymentJournalIds].map((value) => Number(value)).filter(Boolean),
  );
  data.journals = data.journals.filter(
    (row) => !(row.owner_id === actor.id && !row.src_type && journalIds.has(row.id)),
  );
  await save();
  return removed;
}

/**
 * Ringkasan hutang-piutang karyawan dari jurnal:
 * - kasbon: saldo akun 1206 per karyawan/pihak (debit = kasbon baru, kredit = potongan/pelunasan).
 * - utang_upah: payroll berstatus Belum Dibayar.
 */
function hrDebtsFor(data, actor) {
  const employees = data.employees.filter((row) => row.owner_id === actor.id);
  const parties = data.parties.filter((row) => row.owner_id === actor.id);
  const matchEmployee = (value) => {
    const hay = String(value || "").toLowerCase();
    let best = null;
    for (const emp of employees) {
      const name = String(emp.name || "").trim().toLowerCase();
      if (!name) continue;
      if (hay.includes(name) && (!best || name.length > best.name.length)) best = { name: emp.name }; 
    }
    return best ? best.name : "";
  };
  const buckets = new Map();
  const bucket = (name) => {
    if (!buckets.has(name)) {
      buckets.set(name, { name, debit: 0, credit: 0, balance: 0, lines: [] });
    }
    return buckets.get(name);
  };
  for (const journal of data.journals) {
    if (journal.owner_id !== actor.id) continue;
    const party = parties.find((row) => row.id === Number(journal.party_id));
    for (const line of journal.lines || []) {
      if (line.account !== "1206") continue;
      const debit = Math.round(Number(line.debit) || 0);
      const credit = Math.round(Number(line.credit) || 0);
      if (!debit && !credit) continue;
      const label =
        matchEmployee(line.memo) ||
        matchEmployee(journal.description) ||
        (party && party.name) ||
        (text(line.memo).replace(/^kasbon\s+(makan\s+)?/i, "").slice(0, 80) || "Lainnya");
      const row = bucket(label);
      row.debit += debit;
      row.credit += credit;
      row.balance = row.debit - row.credit;
      row.lines.push({
        journal_id: journal.id,
        ref: journal.ref,
        date: journal.date,
        description: journal.description,
        memo: line.memo || "",
        debit,
        credit,
      });
    }
  }
  const kasbon = [...buckets.values()]
    .map((row) => ({
      ...row,
      lines: row.lines.sort((a, b) => String(a.date).localeCompare(String(b.date))),
      last_date: row.lines.reduce((last, item) => (String(item.date) > last ? String(item.date) : last), ""),
    }))
    .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name, "id"));
  const payrolls = data.payrolls.filter((row) => row.owner_id === actor.id);
  const utangUpah = payrolls
    .map((row) => {
      const total = Number(row.total_net) || 0;
      const paid = Number(row.paid_amount) || 0;
      const remaining = Math.max(0, total - paid);
      const status = remaining <= 0 ? "Lunas" : (paid > 0 ? "Dibayar Sebagian" : "Belum Dibayar");
      return {
        id: row.id,
        date: row.date,
        period_from: row.period_from,
        period_to: row.period_to,
        description: row.description,
        total_net: total,
        paid_amount: paid,
        remaining,
        status,
        journal_id: row.journal_id,
        journal_ref: row.journal_ref,
        payment_ref: row.payment_ref || "",
      };
    })
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || (b.id || 0) - (a.id || 0));
  return {
    kasbon,
    kasbon_total: kasbon.reduce((sum, row) => sum + Math.max(0, row.balance), 0),
    utang_upah: utangUpah,
    utang_upah_total: utangUpah.reduce((sum, row) => sum + (Number(row.remaining) || 0), 0),
  };
}
