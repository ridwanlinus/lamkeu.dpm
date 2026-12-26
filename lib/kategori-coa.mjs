/**
 * Penentuan kategori cashflow mengikuti COA:
 * keterangan (description) dicocokkan dengan deskripsi akun COA di coa-akun.mjs,
 * lalu dipetakan ke nama kategori "KODE - Nama Akun" di master kategori.
 *
 * Modul ini dipakai bersama oleh:
 * - lib/store.mjs (simpan/ubah cashflow, migrasi data lama, saran kategori di form),
 * - lib/buku-kas-coa.mjs (ekspor Buku Kas COA: kolom Kode COA),
 * - tools/migrasi-kategori-cashflow.mjs (perbaiki data yang sudah ada).
 */

import { ACCOUNTS } from "./coa-akun.mjs";

export const ACCOUNT_NAMES = new Map(ACCOUNTS.map(([code, name]) => [code, name]));

/* Akun pendapatan/pendanaan yang dipakai sebagai kategori uang masuk. */
const PEMASUKAN_CODES = new Set(["3101", "4101", "4102", "4103", "7101", "7102"]);

/*
 * Akun di luar 4xxx/5xxx/6xxx/71xx/72xx yang tetap perlu jadi kategori kas,
 * mis. setoran modal (3101), pembelian barang dagang (1301), petty cash (1103),
 * kasbon karyawan (1206), peralatan (1401/1405), dan utang leasing (2202).
 */
export const EXTRA_CATEGORY_CODES = ["1103", "1206", "1301", "1401", "1405", "2202", "3101"];

/* Kategori berbasis COA: [kode, nama akun, jenis cashflow ("pemasukan" | "pengeluaran")]. */
export const CATEGORY_ACCOUNTS = ACCOUNTS.filter(
  ([code]) =>
    /^[456]/.test(code) || /^7[12]/.test(code) || EXTRA_CATEGORY_CODES.includes(code),
).map(([code, name]) => [code, name, PEMASUKAN_CODES.has(code) ? "pemasukan" : "pengeluaran"]);

export const CATEGORY_COLORS = [
  "#0E9F6E", "#57B894", "#2A3565", "#EF7424", "#1F8A70", "#D8A31A", "#3C8DBC", "#6C5CE7", "#B56137",
];

/** Kode COA dari teks kategori, mis. "5402 - Biaya Bahan Bakar & Pelumas" -> "5402". */
export function coaCodeOf(value) {
  const m = String(value ?? "").trim().match(/^(\d{4})(?:\s|-|$)/);
  return m && ACCOUNT_NAMES.has(m[1]) ? m[1] : null;
}

/** Nama kategori resmi untuk kode COA di master kategori (atau nama baku COA). */
export function categoryNameForCode(categories, code) {
  if (!code || !ACCOUNT_NAMES.has(code)) return "";
  const list = Array.isArray(categories) ? categories : [];
  const found = list.find((c) => coaCodeOf(c?.name) === code);
  if (found) return found.name;
  return `${code} - ${ACCOUNT_NAMES.get(code)}`;
}

const normText = (value) => String(value ?? "").toLowerCase().replace(/\s+/g, " ").trim();
const isOfficeProject = (projectCode) => {
  const code = String(projectCode ?? "").trim().toUpperCase();
  return !code || code === "KTR" || code === "KANTOR";
};
const kindOf = (kind) => (/^(masuk|pemasukan|in)$/i.test(String(kind ?? "")) ? "masuk" : "keluar");

/* ------------------------------------------------- aturan dari keterangan */

/* Kategori lama (teks bebas) dipakai hanya bila keterangan tidak cocok aturan mana pun. */
const LEGACY_CATEGORY_CODES = [
  [/^(atk|p3k)$|alat tulis/i, "6104"],
  [/^bbm\b|bahan bakar/i, "5402"],
  [/entertainment|^ktr$/i, "6199"],
  [/administrasi|gadai/i, "6108"],
  [/pulsa/i, "6103"],
  [/survei|survey/i, "6105"],
  [/patty|petty/i, "1103"],
  [/^upah\b/i, "5201"],
  [/^kasbon\b/i, "1206"],
  [/pembelian aset/i, "1301"],
  [/pembelian peralatan|peralatan/i, "1401"],
  [/^pinjaman|cicilan/i, "2202"],
  [/^setoran modal|modal/i, "3101"],
  [/^termin|pendapatan jasa/i, "4101"],
  [/^penerimaan lain/i, "4103"],
  [/penjualan aset/i, "7102"],
  [/^operasional kantor/i, "6199"],
  [/^transportasi/i, "5501"],
  [/^logistik/i, "5501"],
  [/^material/i, "5199"],
  [/^subkon/i, "5301"],
  [/^beban proyek/i, "5508"],
  [/^gaji|beban kantor/i, "6101"],
  [/^prive/i, "3101"],
  [/^sewa kantor/i, "6102"],
];

function resolveKeluarCode(d, office) {
  const project = !office;

  /* 1. Bahan bakar & pelumas (5402: solar, bensin, oli alat proyek). */
  if (/\b(bbm|bensin|solar|oli|pelumas|pertamax|pertalite|pertamina|karisma|dexlite|bio ?solar)\b/.test(d)) return "5402";

  /* 2. Transfer kas ke pemilik = prive, mengurangi 3101 Modal Disetor. */
  if (/\btransfer kas\b|\bkas dpm\b/.test(d)) return "3101";

  /* 3. Kasbon karyawan (1206). "Kasbon warung" adalah utang makan, bukan kasbon karyawan. */
  if (/\bkasbon\b/.test(d) && !/\bkasbon warung\b/.test(d)) return "1206";

  /* 4. Kebersihan & keamanan proyek (5506). */
  if (/\b(kebersihan|cleaning|security|flagman)\b/.test(d)) return "5506";

  /* 4b. Uang makan & UM (uang muka upah) masuk upah harian (5201). Kasbon
     makan sudah ditangani aturan kasbon di atas (1206). */
  if (/\buang\s+makan\b|\bum\b|\bu\.m\.?\b/.test(d)) return "5201";

  /* 4c. Ojek (transportasi proyek 5501 / kantor 6199), walau keterangannya
     menyebut makan. Dicek sebelum aturan konsumsi. */
  if (/\bojek\b/.test(d)) return project ? "5501" : "6199";

  /* 5. Konsumsi lapangan (5508) / kantor & KTR (6199). */
  if (/\b(konsumsi|konsumi|makan|rokok|cemilan|snack|kopi|beras|telur|bahan makanan|belanja dapur|minum|warung|kantin|bepi|catering|air)\b/.test(d)) {
    return project ? "5508" : "6199";
  }

  /* 6. Entertainment kantor (6199). */
  if (/\b(entertain|entertainment)\b/.test(d)) return "6199";

  /* 7. Operasional survei / tender / dokumen penawaran (6105). */
  if (/\b(survei|survey|tender|penawaran)\b/.test(d)) return "6105";

  /* 8. Pemeliharaan & perbaikan alat (5403). */
  if (/\b(servis|service|perbaikan|reparasi)\b/.test(d)) return "5403";

  /* 9. APD, alat bantu & perlengkapan proyek (5404). */
  if (/\b(apd|helm|rompi|sepatu safety|safety shoes|gerinda|bodem|pacul|pilox|kipas angin|terminal listrik|steker|stopkontak|direksi keet|perlengkapan|alat bantu)\b/.test(d)) {
    return "5404";
  }

  /* 10. Material bangunan (5101-5113) dan subkontraktor (5301). */
  if (/\b(beton|ready ?mix|readymix)\b/.test(d)) return "5101";
  if (/\b(besi|wiremesh|angkur)\b/.test(d)) return "5102";
  if (/\b(pasir|urug|urugan|base course|agregat|sirtu)\b/.test(d)) return "5103";
  if (/\b(semen|screeding|lantai kerja|mortar)\b/.test(d)) return "5104";
  if (/\b(bekisting|triplek|tripleks|kayu)\b/.test(d)) return "5105";
  if (/\b(batu kali|bronjong|talud)\b/.test(d)) return "5106";
  if (/\b(bata ringan|bata|batako|plester|aci)\b/.test(d)) return "5107";
  if (/\b(keramik|homogeneous|granit|homogen)\b/.test(d)) return "5108";
  if (/\b(cat|pengecatan)\b/.test(d)) return "5109";
  if (/\b(gypsum|gyptile|plafon|plafond|cornice)\b/.test(d)) return "5110";
  if (/\b(closet|sanitary|wastafel|urinoir|shower|cermin)\b/.test(d)) return "5111";
  if (/\b(railing|pagar|tangga besi|steel work)\b/.test(d)) return "5112";
  if (/\b(waterproof|waterproofing|waterstop)\b/.test(d)) return "5113";
  if (/\b(subkon|subkontraktor)\b/.test(d)) return "5301";

  /* 11. Sewa alat, perizinan, asuransi, jaminan, uji mutu, listrik proyek. */
  if (/\bsewa\b.*\b(excavator|breaker|dump truck|molen|scaffolding|pompa|alat berat|baby roller)\b/.test(d)) return "5401";
  if (/\b(izin|perizinan|pbg)\b/.test(d)) return "5507";
  if (/\basuransi\b/.test(d)) return "5503";
  if (/\b(jaminan|bank garansi)\b/.test(d)) return "5504";
  if (/\b(slump test|uji tanah|uji kuat tekan|quality control)\b/.test(d)) return "5505";
  if (/\b(listrik|pln)\b.*\b(proyek|site|lapangan)\b/.test(d)) return "5502";

  /* 12. Transportasi & pengiriman (5501) vs parkir/transport kantor (6199). */
  if (/\b(etol|e-toll|e toll|tol)\b/.test(d)) return "5501";
  if (/\bparkir\b/.test(d)) return "6199";
  if (/\b(ongkir|gosend|pengiriman|angkut|ekspedisi|delivery)\b/.test(d)) return "5501";
  if (/\b(grab|gojek|kereta|transportasi|transport|taksi|bluebird)\b/.test(d)) {
    return project ? "5501" : "6199";
  }

  /* 13. Sewa kantor, gudang & mess (6102). */
  if (/\b(sewa kos|sewa kantor|sewa gudang|sewa mess|sewa rumah|kost)\b/.test(d)) return "6102";

  /* 14. Listrik, air, internet, telepon, pulsa kantor (6103). */
  if (/\b(token|listrik|pln|internet|wifi|langganan|google|telepon|pulsa|pdam)\b/.test(d)) return "6103";

  /* 15. ATK, cetak, P3K & perlengkapan kantor (6104). */
  if (/\b(atk|alat tulis|kertas|bolpen|pulpen|penggaris|print|printing|cetak|stiker|jilid|blangko|styrofoam|double tip|push pin|surat jalan|p3k|obat|bodrex)\b/.test(d)) {
    return "6104";
  }

  /* 16. Pengerjaan berkas / dokumen (6105). */
  if (/\b(berkas|dokumen)\b/.test(d)) return "6105";

  /* 17. Administrasi bank & gadai (6108). */
  if (/\b(admin(istrasi)?|bank|tarik tunai|gadai|bunga|denda|pajak)\b/.test(d)) return "6108";

  /* 18. Upah harian/borongan (5201) dan mandor/pengawas (5202). */
  if (/\b(um|uang muka|lembur|upah|gaji|honor|mandor|tukang|borongan)\b/.test(d)) {
    return /\b(mandor|pengawas|site engineer)\b/.test(d) ? "5202" : "5201";
  }

  /* 19. Cicilan / leasing kendaraan (2202). */
  if (/\b(cicilan|angsuran|leasing)\b/.test(d)) return "2202";

  /* 20. Pembelian kursi/barang dagang (1301), kecuali ongkos penjualannya. */
  if (/\bkursi\b/.test(d) && !/\b(jual|ongkos|angkut|kirim)\b/.test(d)) return "1301";

  /* 21. Ongkos lain-lain (6199). */
  if (/\bongkos\b/.test(d)) return "6199";

  /* 22. Pembelian peralatan/mesin proyek (1401) dan peralatan kantor (1405). */
  if (/\b(excavator|breaker|mixer|vibrator|scaffolding|baby roller|dump truck)\b/.test(d) && /\b(beli|pembelian|belanja)\b/.test(d)) {
    return "1401";
  }
  if (/\b(komputer|laptop|printer|furniture|meja|lemari|ac|kipas)\b/.test(d) && /\b(beli|pembelian|belanja)\b/.test(d)) {
    return "1405";
  }

  return null;
}

function resolveMasukCode(d) {
  if (/\b(setoran modal|modal disetor|tambah modal|cashin|terima dari|transfer dari)\b/.test(d)) return "3101";
  if (/\b(tambah kurang|addendum|cco)\b/.test(d)) return "4102";
  if (/\btermin\b|\bberita acara\b|\bpendapatan (usaha|kontrak|jasa|proyek)\b/.test(d)) return "4101";
  if (/\bpenjualan (aset|kursi|barang)\b|\bjual (kursi|aset|barang)\b/.test(d)) return "7102";
  if (/\b(disposal|penerimaan lain|jual tanah|jasa giro|bunga|giro|deposito)\b/.test(d)) return "4103";
  if (/\b(pinjaman|kredit bank|utang bank)\b/.test(d)) return "2201";
  return null;
}

/* --------------------------------------------------------- API publik modul */

/**
 * Kode akun COA untuk satu transaksi.
 * Urutan: kode pada kategori (bila kategori sudah berbasis COA) -> aturan
 * keterangan -> nama kategori lama -> bawaan (masuk 4103; keluar 5508 proyek
 * atau 6199 kantor).
 */
export function resolveCoaAccount({ kind, description, category, projectCode, cashCode } = {}) {
  const direct = coaCodeOf(category);
  if (direct) return direct;
  const k = kindOf(kind ?? (String(kind ?? "").length ? kind : ""));
  const d = normText(description);
  const cat = normText(category);
  void cashCode;
  let code = null;
  if (d) code = k === "masuk" ? resolveMasukCode(d) : resolveKeluarCode(d, isOfficeProject(projectCode));
  if (!code && cat) {
    if (k === "masuk") {
      if (/setoran modal|modal/.test(cat)) code = "3101";
      else if (/termin/.test(cat)) code = "4101";
      else if (/pinjaman/.test(cat)) code = "2201";
      else if (/penjualan aset/.test(cat)) code = "7102";
      else if (/penerimaan lain|lain-lain/.test(cat)) code = "4103";
    } else {
      for (const [pattern, candidate] of LEGACY_CATEGORY_CODES) {
        if (pattern.test(cat)) {
          code = candidate;
          break;
        }
      }
    }
  }
  if (!code) code = k === "masuk" ? "4103" : isOfficeProject(projectCode) ? "6199" : "5508";
  return code;
}

/**
 * Pastikan master kategori punya semua kategori COA (termasuk akun baru
 * 1103, 1206, 1301, 1401, 1405, 2202, 3101). Mengembalikan daftar kategori baru.
 */
export function ensureCoaCategories(data) {
  if (!data || typeof data !== "object") return [];
  if (!Array.isArray(data.categories)) data.categories = [];
  if (!data.next || typeof data.next !== "object") data.next = {};
  const have = new Set();
  for (const c of data.categories) {
    const code = coaCodeOf(c?.name);
    if (code) have.add(code);
  }
  let nextId = Math.max(
    Number(data.next.categories) || 0,
    data.categories.reduce((max, c) => Math.max(max, Number(c.id) || 0), 0) + 1,
  );
  const added = [];
  let sort = data.categories.reduce((max, c) => Math.max(max, Number(c.sort) || 0), 0) + 1;
  CATEGORY_ACCOUNTS.forEach(([code, name, kind], index) => {
    if (have.has(code)) return;
    const category = {
      id: nextId++,
      name: `${code} - ${name}`,
      grp: "Operasional",
      kind,
      color: CATEGORY_COLORS[index % CATEGORY_COLORS.length],
      sort: sort++,
    };
    data.categories.push(category);
    have.add(code);
    added.push(category);
  });
  data.next.categories = nextId;
  return added;
}

/**
 * Kategori cashflow lama (teks bebas) dipetakan ulang ke kategori COA
 * berdasarkan keterangan. Baris yang kategorinya sudah berbasis COA tidak
 * diubah. Mengembalikan daftar perubahan { id, from, to, description }.
 */
export function migrateCashflowCategories(data) {
  const changes = [];
  if (!data || !Array.isArray(data.cashflow) || !Array.isArray(data.categories)) return changes;
  for (const row of data.cashflow) {
    const current = String(row?.category ?? "").trim();
    const currentCode = coaCodeOf(current);
    if (currentCode) {
      const official = categoryNameForCode(data.categories, currentCode);
      if (official && official !== current) {
        changes.push({ id: row.id, from: current, to: official, description: row.description || "" });
        row.category = official;
      }
      continue;
    }
    const code = resolveCoaAccount({
      kind: row.kind,
      description: row.description,
      category: current,
      projectCode: row.project_code,
      cashCode: row.cash_code,
    });
    const name = categoryNameForCode(data.categories, code);
    if (name && name !== current) {
      changes.push({ id: row.id, from: current, to: name, description: row.description || "" });
      row.category = name;
    }
  }
  return changes;
}
