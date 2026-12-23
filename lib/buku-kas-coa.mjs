/**
 * Ekspor Buku Kas Proyek ke workbook 4 sheet dengan format COA Dasar
 * PT. Diande Putra Mandiri (COA, BUKU KAS, LABA RUGI & ARUS KAS, JURNAL UMUM).
 *
 * Tanpa dependensi: memakai penulis ZIP "store" dari lib/xlsx.mjs dan
 * menulis XML spreadsheet sendiri (4 worksheet, gaya, angka rupiah, tanggal).
 * Semua nilai dihitung di server dan ditulis sebagai nilai jadi (bukan rumus),
 * supaya hasil langsung terbaca di Excel, LibreOffice, dan Google Sheets.
 */

import { Buffer } from "node:buffer";
import { zipStore } from "./xlsx.mjs";

export const COMPANY_NAME = "PT. DIANDE PUTRA MANDIRI";
const COA_TITLE = "CHART OF ACCOUNTS (COA) - JASA KONSTRUKSI & PERDAGANGAN";
const CASH_ACCOUNT = "1102";

/* ------------------------------------------------------------------ data COA */
export const ACCOUNTS = [
  ["1101", "Kas", "Aset Lancar", "Debit", "Uang tunai di kantor (kas kantor / KTR)"],
  ["1102", "Bank", "Aset Lancar", "Debit", "Rekening bank operasional DPM (termin, transfer, e-toll)"],
  ["1103", "Kas Proyek (Petty Cash)", "Aset Lancar", "Debit", "Kas operasional di lokasi proyek BPK Penabur"],
  ["1201", "Piutang Usaha", "Aset Lancar", "Debit", "Tagihan termin yang sudah diakui (mis. Total Bangun Persada)"],
  ["1202", "Piutang Retensi", "Aset Lancar", "Debit", "Retensi 5% yang ditahan pemberi kerja"],
  ["1203", "Uang Muka Pembelian", "Aset Lancar", "Debit", "DP pembelian material/sewa alat ke supplier"],
  ["1204", "PPN Masukan", "Aset Lancar", "Debit", "PPN dari pembelian material/jasa"],
  ["1205", "Biaya Dibayar Di Muka", "Aset Lancar", "Debit", "Sewa alat, asuransi, jaminan yang belum jatuh tempo"],
  ["1301", "Persediaan Material & Barang Dagang", "Aset Lancar", "Debit", "Material di gudang proyek + barang dagang (mis. kursi TRD001/TRD002)"],
  ["1302", "Pekerjaan Dalam Proses (WIP)", "Aset Lancar", "Debit", "Akumulasi biaya proyek sebelum pendapatan diakui"],
  ["1401", "Peralatan & Mesin Proyek", "Aset Tetap", "Debit", "Excavator, breaker, mixer, vibrator, scaffolding, baby roller"],
  ["1402", "Akumulasi Penyusutan Peralatan & Mesin", "Aset Tetap", "Kredit", "Akun kontra dari 1401"],
  ["1403", "Kendaraan", "Aset Tetap", "Debit", "Truk, pickup, dump truck, kendaraan operasional"],
  ["1404", "Akumulasi Penyusutan Kendaraan", "Aset Tetap", "Kredit", "Akun kontra dari 1403"],
  ["1405", "Peralatan Kantor", "Aset Tetap", "Debit", "Komputer, printer, furniture kantor, aset tradable (kursi)"],
  ["1406", "Akumulasi Penyusutan Peralatan Kantor", "Aset Tetap", "Kredit", "Akun kontra dari 1405"],
  ["2101", "Utang Usaha Supplier", "Liabilitas Jangka Pendek", "Kredit", "Utang pembelian material dan alat"],
  ["2102", "Utang Subkontraktor", "Liabilitas Jangka Pendek", "Kredit", "Utang jasa subkon (galian, bobokan, pembuangan)"],
  ["2103", "Uang Muka Proyek (DP/Termin)", "Liabilitas Jangka Pendek", "Kredit", "DP dari pemberi kerja yang belum diakui pendapatan"],
  ["2104", "Utang Retensi", "Liabilitas Jangka Pendek", "Kredit", "Retensi yang ditahan dari subkon/supplier"],
  ["2105", "Utang PPN Keluaran", "Liabilitas Jangka Pendek", "Kredit", "PPN atas tagihan penjualan"],
  ["2106", "Utang PPh Pasal 21", "Liabilitas Jangka Pendek", "Kredit", "PPh karyawan yang dipotong"],
  ["2107", "Utang PPh Pasal 23", "Liabilitas Jangka Pendek", "Kredit", "PPh atas jasa/sewa yang dipotong"],
  ["2108", "Utang PPh Final Jasa Konstruksi", "Liabilitas Jangka Pendek", "Kredit", "PPh final jasa konstruksi atas nilai kontrak"],
  ["2109", "Biaya Masih Harus Dibayar", "Liabilitas Jangka Pendek", "Kredit", "Accrual biaya proyek dan kantor"],
  ["2201", "Utang Bank", "Liabilitas Jangka Panjang", "Kredit", "Pinjaman modal kerja/investasi"],
  ["2202", "Utang Leasing", "Liabilitas Jangka Panjang", "Kredit", "Pembiayaan kendaraan/alat"],
  ["3101", "Modal Disetor", "Ekuitas", "Kredit", "Setoran modal pemilik; prive pemilik mengurangi akun ini"],
  ["3102", "Saldo Laba Ditahan", "Ekuitas", "Kredit", "Laba tahun-tahun sebelumnya"],
  ["3103", "Laba (Rugi) Tahun Berjalan", "Ekuitas", "Kredit", "Hasil periode berjalan"],
  ["4101", "Pendapatan Usaha Kontrak", "Pendapatan", "Kredit", "Nilai pekerjaan sesuai BQ/berita acara (mis. termin BPK Penabur)"],
  ["4102", "Pendapatan Addendum / Tambah Kurang", "Pendapatan", "Kredit", "Pekerjaan tambah kurang (CCO)"],
  ["4103", "Pendapatan Lain-lain", "Pendapatan Lain", "Kredit", "Di luar kontrak proyek; penjualan barang dagang/aset"],
  ["5101", "Biaya Material - Beton Ready Mix & Beton Struktur", "HPP - Material", "Debit", "Beton ready mix, beton perbaikan/pengganti struktur (BQ: Pondasi, Struktur, Bobokan)"],
  ["5102", "Biaya Material - Besi Beton & Wiremesh", "HPP - Material", "Debit", "Besi beton, wiremesh, angkur (BQ: Pondasi, Struktur, Bobokan)"],
  ["5103", "Biaya Material - Pasir Urug, Agregat & Base Course", "HPP - Material", "Debit", "Pasir urug, tanah urug, sub base, base course (BQ: Galian & Urugan)"],
  ["5104", "Biaya Material - Semen, Lantai Kerja & Screeding", "HPP - Material", "Debit", "Semen, lantai kerja t=5 cm, screeding (BQ: Pondasi, Lantai, Perbaikan)"],
  ["5105", "Biaya Material - Bekisting", "HPP - Material", "Debit", "Triplek, batako, kayu bekisting (BQ: Pondasi, Struktur, Bobokan)"],
  ["5106", "Biaya Material - Batu Kali, Bronjong & Talud", "HPP - Material", "Debit", "Batu kali, bronjong, talud/retaining (BQ: Galian & Penahan Tanah)"],
  ["5107", "Biaya Material - Bata Ringan, Plester & Aci", "HPP - Material", "Debit", "Bata ringan, plester, aci (BQ: Dinding, Perbaikan)"],
  ["5108", "Biaya Material - Keramik & Homogeneous Tile", "HPP - Material", "Debit", "Homogeneous tile, keramik, skirting (BQ: Lantai, Dinding - perbaikan)"],
  ["5109", "Biaya Material - Cat & Pengecatan", "HPP - Material", "Debit", "Cat dinding (BQ: Pengecatan - perbaikan)"],
  ["5110", "Biaya Material - Plafond & Cornice", "HPP - Material", "Debit", "Gyptile/akustik, cornice, frame (BQ: Plafond - perbaikan)"],
  ["5111", "Biaya Material - Sanitary & Accessories", "HPP - Material", "Debit", "Closet, urinoir, wastafel, shower, cermin, dll (BQ: Sanitary - perbaikan)"],
  ["5112", "Biaya Material - Steel Work", "HPP - Material", "Debit", "Railing, tangga besi, pagar BRC (BQ: Tangga & Pagar)"],
  ["5113", "Biaya Material - Waterproofing & Waterstop", "HPP - Material", "Debit", "Membrane, integral, coating, water stop (BQ: Finishing)"],
  ["5199", "Biaya Material Lain-lain", "HPP - Material", "Debit", "Material kecil/habis pakai (mata cutting, pahat, dll)"],
  ["5201", "Biaya Upah Harian / Borongan", "HPP - Upah", "Debit", "Upah tukang bobok/galian, kenek, borongan pekerjaan"],
  ["5202", "Biaya Mandor & Pengawas Proyek", "HPP - Upah", "Debit", "Gaji mandor, site engineer, pengawas lapangan"],
  ["5301", "Biaya Subkontraktor", "HPP - Subkontraktor", "Debit", "Pekerjaan yang diserahkan ke subkon (galian, bobokan, buangan)"],
  ["5401", "Biaya Sewa Peralatan Proyek", "HPP - Peralatan", "Debit", "Sewa excavator, breaker, dump truck, baby roller, scaffolding, pompa beton"],
  ["5402", "Biaya Bahan Bakar & Pelumas", "HPP - Peralatan", "Debit", "Solar, bensin, oli alat proyek"],
  ["5403", "Biaya Pemeliharaan & Perbaikan Alat", "HPP - Peralatan", "Debit", "Servis dan perbaikan peralatan proyek"],
  ["5404", "Biaya Alat Bantu & Perlengkapan Proyek", "HPP - Peralatan", "Debit", "APD (helm, rompi, safety shoes), alat tulis lapangan, alat bantu kecil"],
  ["5501", "Biaya Transportasi & Pengiriman", "HPP - Overhead Proyek", "Debit", "Angkut material, mobilisasi alat, buang puing/tanah buangan, e-toll"],
  ["5502", "Biaya Listrik & Air Proyek", "HPP - Overhead Proyek", "Debit", "Listrik dan air di lokasi proyek"],
  ["5503", "Biaya Asuransi Proyek (CAR)", "HPP - Overhead Proyek", "Debit", "Asuransi konstruksi semua risiko"],
  ["5504", "Biaya Jaminan Proyek", "HPP - Overhead Proyek", "Debit", "Bid bond, performance bond, bank garansi"],
  ["5505", "Biaya Pengujian & Quality Control", "HPP - Overhead Proyek", "Debit", "Slump test, uji kuat tekan beton, uji tanah"],
  ["5506", "Biaya Kebersihan & Keamanan Proyek", "HPP - Overhead Proyek", "Debit", "Cleaning, security, dan flagman lokasi proyek"],
  ["5507", "Biaya Perizinan Proyek", "HPP - Overhead Proyek", "Debit", "Izin galian/bongkar, izin buangan, PBG, izin lingkungan"],
  ["5508", "Biaya Overhead Proyek Lain-lain", "HPP - Overhead Proyek", "Debit", "Mess/kontrakan pekerja, konsumsi lapangan, biaya proyek lain"],
  ["6101", "Gaji & Tunjangan Kantor", "Beban Operasional", "Debit", "Gaji staf kantor dan tunjangan"],
  ["6102", "Sewa Kantor, Gudang & Mess", "Beban Operasional", "Debit", "Sewa kantor, gudang, mess pekerja"],
  ["6103", "Listrik, Air & Telepon Kantor", "Beban Operasional", "Debit", "Token listrik, air, internet, telepon, pulsa"],
  ["6104", "ATK & Perlengkapan Kantor", "Beban Operasional", "Debit", "Alat tulis, print/SPK, P3K kantor"],
  ["6105", "Biaya Tender & Marketing", "Beban Operasional", "Debit", "Biaya tender, dokumen penawaran, operasional survei tender"],
  ["6106", "Beban Penyusutan", "Beban Operasional", "Debit", "Penyusutan aset tetap dan aset tradable"],
  ["6107", "Jasa Profesional", "Beban Operasional", "Debit", "Akuntan, notaris, konsultan, pajak"],
  ["6108", "Administrasi Bank & Gadai", "Beban Operasional", "Debit", "Biaya bank, administrasi, jasa gadai"],
  ["6199", "Beban Operasional Lain-lain", "Beban Operasional", "Debit", "Konsumsi, entertainment, parkir, transport kantor, KTR, lain-lain"],
  ["7101", "Pendapatan Bunga Bank", "Pendapatan Lain", "Kredit", "Jasa giro dan bunga deposito"],
  ["7102", "Laba Penjualan Aset", "Pendapatan Lain", "Kredit", "Keuntungan penjualan aset tetap/barang dagang (mis. kursi)"],
  ["7201", "Beban Bunga Pinjaman", "Beban Lain", "Debit", "Bunga bank, leasing, pinjaman"],
  ["7202", "Beban Pajak & Denda", "Beban Lain", "Debit", "Beban pajak non-kontrak dan denda"],
  ["7299", "Beban Lain-lain", "Beban Lain", "Debit", "Beban non-operasional lainnya, kerugian penjualan aset"],
];

export const MAPPING = [
  ["5103", "Pasir urug / urugan kembali bekas galian", "m³", "HPP - Material"],
  ["5103", "Tanah urug & pemadatan dasar", "m³", "HPP - Material"],
  ["5401", "Sewa excavator untuk galian tanah", "hari", "HPP - Peralatan"],
  ["5401", "Sewa breaker / jack hammer untuk bobok beton", "hari", "HPP - Peralatan"],
  ["5401", "Sewa dump truck pembuangan puing", "rit", "HPP - Peralatan"],
  ["5401", "Mobilisasi & demobilisasi alat berat", "ls", "HPP - Peralatan"],
  ["5201", "Galian tanah manual", "m³", "HPP - Upah"],
  ["5201", "Bobokan beton / dinding", "m³", "HPP - Upah"],
  ["5201", "Pembongkaran keramik, plester, atap", "m²", "HPP - Upah"],
  ["5201", "Angkut & buang puing ke dumping", "m³", "HPP - Upah"],
  ["5201", "Bongkar pasang bekisting", "m²", "HPP - Upah"],
  ["5402", "Solar excavator & dump truck", "liter", "HPP - Peralatan"],
  ["5202", "Mandor, site engineer, pengawas lapangan", "orang/bulan", "HPP - Upah"],
  ["5301", "Subkon galian, bobokan & pembuangan", "ls", "HPP - Subkontraktor"],
  ["5404", "Helm, rompi, sepatu safety, APD", "pcs", "HPP - Peralatan"],
  ["5404", "Mata cutting, pahat, palu, alat bantu bobok", "pcs", "HPP - Peralatan"],
  ["5501", "Buang puing / tanah buangan ke dumping", "rit", "HPP - Overhead Proyek"],
  ["5501", "E-toll & transport tim ke lokasi", "ls", "HPP - Overhead Proyek"],
  ["5506", "Security & flagman", "bulan", "HPP - Overhead Proyek"],
  ["5507", "Izin galian, bongkar & buang", "ls", "HPP - Overhead Proyek"],
  ["5503", "Asuransi konstruksi (CAR)", "ls", "HPP - Overhead Proyek"],
  ["5504", "Jaminan pelaksanaan / uang muka", "ls", "HPP - Overhead Proyek"],
  ["5101", "Beton perbaikan / pengganti struktur", "m³", "HPP - Material"],
  ["5102", "Besi beton / wiremesh perbaikan", "kg", "HPP - Material"],
  ["5104", "Semen, lantai kerja, screeding", "sak / m³", "HPP - Material"],
  ["5105", "Triplek & kayu bekisting", "m²", "HPP - Material"],
  ["5508", "Mess/kontrakan pekerja & konsumsi lapangan", "bulan", "HPP - Overhead Proyek"],
  ["5403", "Servis & perbaikan alat", "ls", "HPP - Peralatan"],
  ["5505", "Uji tanah / slump test", "ls", "HPP - Overhead Proyek"],
  ["5199", "Material kecil / habis pakai", "ls", "HPP - Material"],
  ["1101", "Kas Kantor", "-", "Kategori kas DPM"],
  ["1102", "Pemasukan (umum)", "-", "Kategori kas DPM"],
  ["1103", "Patty Cash", "-", "Kategori kas DPM"],
  ["3101", "Setoran modal pemilik; Prive pemilik (mengurangi 3101)", "-", "Kategori kas DPM"],
  ["4101", "Penerimaan termin proyek", "-", "Kategori kas DPM"],
  ["4103", "Penerimaan lain-lain; Penjualan Aset (masuk)", "-", "Kategori kas DPM"],
  ["7102", "Penjualan Aset / barang dagang", "-", "Kategori kas DPM"],
  ["2201", "Penerimaan pinjaman bank; Pinjaman & cicilan", "-", "Kategori kas DPM"],
  ["1301", "Pembelian aset tradable (Kursi TRD001/TRD002)", "-", "Kategori kas DPM"],
  ["1401", "Pembelian peralatan proyek", "-", "Kategori kas DPM"],
  ["5201", "Upah", "-", "Kategori kas DPM"],
  ["5401", "BBM, perawatan & sewa alat", "-", "Kategori kas DPM"],
  ["5501", "Transportasi; Logistik; Logistik Proyek", "-", "Kategori kas DPM"],
  ["6103", "Pulsa; Operasional kantor (token listrik)", "-", "Kategori kas DPM"],
  ["6104", "ATK; P3K; Operasional kantor (print/SPK)", "-", "Kategori kas DPM"],
  ["6108", "Administrasi; Gadai", "-", "Kategori kas DPM"],
  ["6199", "Konsumsi; Entertainment; Parkir; Trans; KTR", "-", "Kategori kas DPM"],
  ["6105", "Operasional Survei", "-", "Kategori kas DPM"],
];

export const COA_NOTES = [
  "1. Tag setiap baris BQ/RAB proyek dengan Kode COA dari bagian B, dan setiap transaksi kas aplikasi dengan kategori kas DPM, supaya biaya tercatat per item.",
  "2. Saat biaya terjadi: Debit akun 5xxx (biaya proyek) - Kredit Kas (1101/1102/1103) atau Utang Usaha (2101).",
  "3. Akumulasi biaya proyek dipindahkan ke 1302 Pekerjaan Dalam Proses (WIP) sampai pendapatan diakui.",
  "4. Saat termin/berita acara disetujui: Debit 1201 Piutang Usaha - Kredit 4101 Pendapatan Usaha Kontrak; lalu Debit 5xxx (HPP) - Kredit 1302 WIP.",
  "5. Uang muka/DP dari pemberi kerja: Debit Kas/Bank (1101/1102) - Kredit 2103 Uang Muka Proyek; diakui menjadi pendapatan saat termin.",
  "6. Retensi yang ditahan pemberi kerja: Debit 1202 Piutang Retensi; retensi yang kita tahan dari subkon: Kredit 2104 Utang Retensi.",
  "7. Pajak: PPN Masukan (1204), PPN Keluaran (2105), PPh Final Jasa Konstruksi (2108).",
  "8. Laba proyek = 4101 Pendapatan Usaha Kontrak dikurangi total seluruh akun 5xxx (HPP). Laba usaha DPM = laba proyek + laba/rugi kantor (61xx, 71xx, 72xx).",
];

export const BK_NOTES = [
  "1. Isi kolom kuning: Tanggal (B), No. Bukti (C), Uraian (D), Kode COA (E), lalu Penerimaan (G) atau Pengeluaran (H).",
  "2. Nama Akun (F), Saldo berjalan (I), dan ringkasan di atas terisi otomatis. Jangan diubah.",
  "3. Kode COA = akun lawan transaksi. Pengeluaran: pakai akun biaya 5xxx / 6xxx / utang 2xxx (contoh 5101, 5201, 5301, 2101).",
  "4. Penerimaan: pakai akun 4101 (termin), 2103 (uang muka), 3101 (modal), atau 2201 (utang bank).",
  "5. Penerimaan menambah saldo kas (debit kas); pengeluaran mengurangi saldo kas (kredit kas).",
  "6. Contoh: bayar sewa excavator Rp15.000.000 -> Kolom E=5401, kolom H=15.000.000, kolom D='Sewa excavator galian tanah'.",
  "7. Cocokkan Saldo Akhir (D8) dengan saldo buku besar akun 1101 + 1102 + 1103 tiap akhir bulan.",
];

export const LR_NOTES = [
  "1. Laporan membaca transaksi di sheet BUKU KAS berdasarkan Tanggal (bulan) dan Kode COA.",
  "2. Kelompok 51xx-55xx = biaya proyek (HPP). Kelompok 61xx = beban kantor. 71xx/72xx = pendapatan/beban lain.",
  "3. Laba kotor = total pendapatan - total biaya proyek. Laba bersih = laba kotor - beban kantor + pendapatan lain - beban lain.",
  "4. Arus kas bulanan memakai Penerimaan dan Pengeluaran BUKU KAS; saldo awal Januari diambil dari BUKU KAS!D5.",
  "5. Ubah tahun di sel D5 untuk melihat tahun lain. Pastikan tanggal di BUKU KAS tahun yang sama.",
];

export const JU_NOTES = [
  "1. Jurnal ini terisi otomatis dari sheet BUKU KAS. Satu transaksi menjadi 2 baris: kas/bank dan akun lawan.",
  "2. Pengeluaran: Debit akun lawan (misal 5101), Kredit kas/bank. Penerimaan: Debit kas/bank, Kredit akun lawan (misal 4101).",
  "3. Akun kas/bank diatur di sel D5 (default 1102 Bank). Ganti ke 1101 atau 1103 bila perlu.",
  "4. Total Debit harus sama dengan total Kredit. Baris 9 (kolom I) menunjukkan SEIMBANG atau TIDAK SEIMBANG.",
];

const ACCOUNT_NAME = new Map(ACCOUNTS.map(([code, name]) => [code, name]));

/* ------------------------------------------------------------------- helper */

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function esc(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function rp(value) {
  return new Intl.NumberFormat("id-ID").format(Math.round(Number(value) || 0));
}

function dateText(iso) {
  const [y, m, d] = String(iso || "").slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "";
  return `${d} ${BULAN[m - 1] || m} ${y}`;
}

function projectLine(project) {
  const p = project || {};
  const parts = [`Proyek: ${p.name || "-"}`];
  if (p.client) parts.push(`Klien: ${p.client}`);
  if (p.location) parts.push(`Lokasi: ${p.location}`);
  if (p.start_date || p.end_date) parts.push(`Periode: ${dateText(p.start_date) || "-"} - ${dateText(p.end_date) || "-"}`);
  if (Number(p.budget) > 0) parts.push(`Anggaran: Rp ${rp(p.budget)}`);
  if (p.ref_code || p.code) parts.push(`Kode: ${p.ref_code || p.code}`);
  return parts.join("  |  ");
}

/** Tanggal ISO (YYYY-MM-DD) ke nomor seri Excel. */
function serialDate(iso) {
  const text = String(iso || "").slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return null;
  const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Math.round(utc / 86400000) + 25569;
}

function colLetter(index) {
  let n = index;
  let out = "";
  while (n > 0) {
    const rest = (n - 1) % 26;
    out = String.fromCharCode(65 + rest) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/* ------------------------------------------------------------------ styles */

const FONTS = [
  { name: "Arial", sz: 10, b: true, color: "00894C" }, // 0 perusahaan
  { name: "Arial", sz: 8.5, b: true, color: "000000" }, // 1 judul
  { name: "Arial", sz: 7, b: false, color: "000000" }, // 2 isi
  { name: "Arial", sz: 8.5, b: true, color: "000000" }, // 3 bagian
  { name: "Arial", sz: 7, b: true, color: "000000" }, // 4 header/total
];

const FILLS = [null, "gray", "E2EFDA", "F2F2F2", "FFF2CC"]; // 2 hijau muda, 3 abu, 4 kuning input

// font, fill, border, numFmt, align, wrap
const XFS = [
  { font: 2 }, // 0 default
  { font: 0, align: "center" }, // 1 company
  { font: 1, align: "center" }, // 2 title
  { font: 2, align: "center", wrap: true }, // 3 meta
  { font: 3, fill: 2, border: 1, align: "left", wrap: true }, // 4 section
  { font: 4, fill: 3, border: 1, align: "center", wrap: true }, // 5 th
  { font: 4, fill: 3, border: 1, align: "left", wrap: true }, // 6 thLeft
  { font: 2, border: 1, align: "center", wrap: true }, // 7 center
  { font: 2, border: 1, align: "left", wrap: true }, // 8 left
  { font: 2, border: 1, align: "center", numFmt: 165 }, // 9 date
  { font: 2, border: 1, align: "right", numFmt: 164 }, // 10 money
  { font: 2, border: 1, align: "center", numFmt: 166 }, // 11 month
  { font: 4, fill: 2, border: 1, align: "left", wrap: true }, // 12 totalLabel
  { font: 4, fill: 2, border: 1, align: "right", numFmt: 164 }, // 13 totalMoney
  { font: 4, fill: 2, border: 1, align: "center", wrap: true }, // 14 totalCenter
  { font: 2, fill: 4, border: 1, align: "right", numFmt: 164 }, // 15 inputMoney
  { font: 2, fill: 4, border: 1, align: "center", numFmt: 167 }, // 16 inputInt
  { font: 2, align: "left", wrap: true, valign: "top" }, // 17 note
  { font: 4, border: 1, align: "left", wrap: true }, // 18 boldLeft
  { font: 4, border: 1, align: "right", numFmt: 164 }, // 19 boldMoney
];

const S = {
  company: 1, title: 2, meta: 3, section: 4, th: 5, thLeft: 6, center: 7, left: 8,
  date: 9, money: 10, month: 11, totalLabel: 12, totalMoney: 13, totalCenter: 14,
  inputMoney: 15, inputInt: 16, note: 17, boldLeft: 18, boldMoney: 19,
};

function stylesXml() {
  const fonts = FONTS.map((font) => {
    const attrs = [`<name val="${font.name}"/>`, `<sz val="${font.sz}"/>`];
    if (font.color) attrs.push(`<color rgb="FF${font.color}"/>`);
    if (font.b) attrs.push("<b/>");
    return `<font>${attrs.join("")}</font>`;
  }).join("");

  const fills = FILLS.map((fill) => {
    if (fill === null) return '<fill><patternFill patternType="none"/></fill>';
    if (fill === "gray") return '<fill><patternFill patternType="gray125"/></fill>';
    return `<fill><patternFill patternType="solid"><fgColor rgb="FF${fill}"/><bgColor indexed="64"/></patternFill></fill>`;
  }).join("");

  const borders =
    '<border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left style="thin"><color rgb="FFB7BCC8"/></left><right style="thin"><color rgb="FFB7BCC8"/></right>' +
    '<top style="thin"><color rgb="FFB7BCC8"/></top><bottom style="thin"><color rgb="FFB7BCC8"/></bottom><diagonal/></border>';

  const xfs = XFS.map((xf) => {
    const attrs = [
      `numFmtId="${xf.numFmt || 0}"`,
      `fontId="${xf.font || 0}"`,
      `fillId="${xf.fill || 0}"`,
      `borderId="${xf.border || 0}"`,
      'xfId="0"',
      'applyFont="1"',
      'applyFill="1"',
      'applyBorder="1"',
      'applyAlignment="1"',
    ];
    if (xf.numFmt) attrs.push('applyNumberFormat="1"');
    const align = [];
    if (xf.align) align.push(`horizontal="${xf.align}"`);
    align.push(`vertical="${xf.valign || "center"}"`);
    if (xf.wrap) align.push('wrapText="1"');
    return `<xf ${attrs.join(" ")}><alignment ${align.join(" ")}/></xf>`;
  }).join("");

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="4">' +
    '<numFmt numFmtId="164" formatCode="#,##0"/>' +
    '<numFmt numFmtId="165" formatCode="dd/mm/yyyy"/>' +
    '<numFmt numFmtId="166" formatCode="mmm yyyy"/>' +
    '<numFmt numFmtId="167" formatCode="0"/>' +
    "</numFmts>" +
    `<fonts count="${FONTS.length}">${fonts}</fonts>` +
    `<fills count="${FILLS.length}">${fills}</fills>` +
    '<borders count="2">' + borders + "</borders>" +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${XFS.length}">${xfs}</cellXfs>` +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    "</styleSheet>"
  );
}

/* -------------------------------------------------------------- sheet XML */

function isBlank(value) {
  return value === null || value === undefined || value === "";
}

function cellXml(ref, style, value) {
  if (isBlank(value)) return `<c r="${ref}" s="${style}"/>`;
  if (typeof value === "number" && Number.isFinite(value)) {
    return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
  }
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
}

function buildSheet({ rows, cols, merges = [], freezeRow = 0 }) {
  const rowXml = Object.keys(rows)
    .map(Number)
    .sort((a, b) => a - b)
    .map((r) => {
      const row = rows[r];
      const cells = Object.keys(row.cells || {})
        .map(Number)
        .sort((a, b) => a - b)
        .map((c) => cellXml(`${colLetter(c)}${r}`, row.cells[c][1], row.cells[c][0]))
        .join("");
      return `<row r="${r}"${row.ht ? ` ht="${row.ht}" customHeight="1"` : ""}>${cells}</row>`;
    })
    .join("");

  const colXml = cols
    .map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`)
    .join("");

  const pane = freezeRow
    ? `<pane ySplit="${freezeRow}" topLeftCell="A${freezeRow + 1}" activePane="bottomLeft" state="frozen"/>`
    : "";

  const mergeXml = merges.length
    ? `<mergeCells count="${merges.length}">${merges.map((ref) => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>`
    : "";

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
    `<sheetViews><sheetView showGridLines="0" workbookViewId="0">${pane}</sheetView></sheetViews>` +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    `<cols>${colXml}</cols>` +
    `<sheetData>${rowXml}</sheetData>` +
    mergeXml +
    '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>' +
    '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>' +
    "</worksheet>"
  );
}

function addHead(rows, merges, project, lastCol, title) {
  rows[1] = { ht: 18, cells: { 1: [COMPANY_NAME, S.company] } };
  rows[2] = { cells: { 1: [title, S.title] } };
  rows[3] = { cells: { 1: [projectLine(project), S.meta] } };
  merges.push(`A1:${lastCol}1`, `A2:${lastCol}2`, `A3:${lastCol}3`);
}

function addNotes(rows, merges, startRow, title, notes, lastCol) {
  rows[startRow] = { cells: { 1: [title, S.section] } };
  merges.push(`A${startRow}:${lastCol}${startRow}`);
  notes.forEach((note, index) => {
    const r = startRow + 1 + index;
    rows[r] = { ht: 14, cells: { 1: [note, S.note] } };
    merges.push(`A${r}:${lastCol}${r}`);
  });
}

/* -------------------------------------------------------------- transaksi */

function pickAccount({ category, description, kind }) {
  const cat = String(category || "").toLowerCase();
  const desc = String(description || "").toLowerCase();
  const all = `${cat} ${desc}`;

  /* Kategori bernama kode COA (mis. "5402 - Biaya Bahan Bakar & Pelumas"): pakai kodenya. */
  const direct = cat.match(/^(\d{4})(?:\s|-|$)/);
  if (direct && ACCOUNTS.some(([code]) => code === direct[1])) return direct[1];

  if (kind === "pemasukan") {
    if (/termin/.test(cat)) return "4101";
    if (/setoran modal|modal/.test(cat)) return "3101";
    if (/pinjaman/.test(cat)) return "2201";
    if (/penjualan aset/.test(cat)) return "4103";
    if (/penerimaan lain|lain-lain/.test(cat)) return "4103";
    if (/patty|petty/.test(cat)) return "1103";
    if (/kas kantor/.test(cat)) return "1101";
    return "4103";
  }

  if (/material/.test(cat)) {
    if (/subkon/.test(desc)) return "5301";
    if (/pasir|urug|tanah|base course|agregat/.test(desc)) return "5103";
    if (/besi|wiremesh|angkur/.test(desc)) return "5102";
    if (/beton|ready ?mix/.test(desc)) return "5101";
    if (/batu kali|bronjong|talud/.test(desc)) return "5106";
    if (/keramik|homogeneous|granit/.test(desc)) return "5108";
    if (/cat\b|pengecatan/.test(desc)) return "5109";
    if (/gypsum|gyptile|plafon|cornice/.test(desc)) return "5110";
    if (/closet|sanitary|wastafel|urinoir|shower/.test(desc)) return "5111";
    if (/railing|pagar|tangga besi|steel/.test(desc)) return "5112";
    if (/waterproof|waterstop/.test(desc)) return "5113";
    if (/semen|screeding|lantai kerja|mortar/.test(desc)) return "5104";
    if (/bekisting|triplek|kayu/.test(desc)) return "5105";
    if (/bata|batako|plester|aci/.test(desc)) return "5107";
    return /subkon/.test(cat) ? "5301" : "5199";
  }
  if (/subkon/.test(cat)) return "5301";
  if (/upah/.test(cat)) return "5201";
  if (/bbm|sewa alat|perawatan/.test(cat)) {
    if (/solar|bensin|oli|bbm/.test(desc)) return "5402";
    if (/servis|perbaikan/.test(desc)) return "5403";
    return "5401";
  }
  if (/beban proyek|\bk3\b|perizinan/.test(cat)) {
    if (/helm|rompi|sepatu|apd|safety/.test(desc)) return "5404";
    if (/izin|perizinan/.test(desc)) return "5507";
    if (/asuransi/.test(desc)) return "5503";
    if (/jaminan|bank garansi/.test(desc)) return "5504";
    if (/security|flagman|kebersihan/.test(desc)) return "5506";
    if (/uji|quality/.test(desc)) return "5505";
    return "5508";
  }
  if (/gaji|beban kantor/.test(cat)) return "6101";
  if (/pembelian peralatan|peralatan/.test(cat)) return "1401";
  if (/prive/.test(cat)) return "3101";
  if (/survei/.test(cat)) return "6105";
  if (/alat tulis|\batk\b/.test(cat)) return "6104";
  if (/patty|petty/.test(cat)) return "1103";
  if (/pulsa/.test(cat)) return "6103";
  if (/p3k/.test(cat)) return "6104";
  if (/administrasi|gadai/.test(cat)) return "6108";
  if (/operasional kantor/.test(cat)) {
    if (/token|listrik|internet|telepon|air/.test(desc)) return "6103";
    if (/print|atk|fotokopi|spk/.test(desc)) return "6104";
    return "6199";
  }
  if (/pinjaman/.test(cat)) return "2201";
  if (/kasbon/.test(cat)) return "1301";
  if (/transportasi|logistik/.test(cat)) return "5501";
  if (/ktr|konsumsi|entertainment|parkir|trans\b/.test(cat)) return "6199";
  if (/penjualan aset/.test(cat)) return "1301";
  if (/sewa kantor|mess|gudang/.test(all)) return "6102";
  if (/jasa profesional|konsultan|notaris|akuntan/.test(all)) return "6107";
  return "5508";
}

function normalizeRows(rows) {
  return (Array.isArray(rows) ? rows : [])
    .map((row) => {
      const date = String(row?.date || "").slice(0, 10);
      const kind = row?.kind === "pemasukan" ? "pemasukan" : "pengeluaran";
      const amount = Math.round(Number(row?.amount) || 0);
      const category = String(row?.category || "").trim();
      const description = String(row?.description || "").trim();
      const ref = String(row?.ref || "").trim();
      const code = pickAccount({ category, description, kind });
      const id = Number(row?.id);
      return { id: Number.isFinite(id) ? id : null, date, kind, amount, category, description, ref, code };
    })
    .filter((row) => row.amount > 0)
    .sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.id !== null && b.id !== null) return a.id - b.id;
      return 0;
    });
}

/* ----------------------------------------------------------- sheet builders */

function coaSheet(project) {
  const rows = {};
  const merges = ["A5:E5", "A84:E84"];

  rows[1] = { ht: 18, cells: { 1: [COMPANY_NAME, S.company] } };
  rows[2] = { cells: { 1: [COA_TITLE, S.title] } };
  rows[3] = { cells: { 1: [projectLine(project), S.meta] } };
  merges.push("A1:E1", "A2:E2", "A3:E3");

  rows[5] = { cells: { 1: ["A. DAFTAR AKUN (CHART OF ACCOUNTS)", S.section] } };
  ["Kode Akun", "Nama Akun", "Kelompok", "Saldo Normal", "Keterangan"].forEach((head, index) => {
    rows[6] = rows[6] || { ht: 18, cells: {} };
    rows[6].cells[index + 1] = [head, index === 1 || index === 2 || index === 4 ? S.thLeft : S.th];
  });

  ACCOUNTS.forEach((acc, index) => {
    const r = 7 + index;
    rows[r] = {
      ht: 15,
      cells: {
        1: [acc[0], S.center],
        2: [acc[1], S.left],
        3: [acc[2], S.left],
        4: [acc[3], S.center],
        5: [acc[4], S.left],
      },
    };
  });

  rows[84] = {
    cells: { 1: ["B. MAPPING ITEM PEKERJAAN BPK PENABUR & KATEGORI KAS DPM KE KODE AKUN BIAYA", S.section] },
  };
  ["Kode COA", "Nama Akun Biaya", "Item Pekerjaan BPK Penabur / Kategori Kas DPM", "Satuan / Sumber", "Jenis Biaya"].forEach(
    (head, index) => {
      rows[85] = rows[85] || { ht: 18, cells: {} };
      rows[85].cells[index + 1] = [head, index === 0 || index === 3 ? S.th : S.thLeft];
    },
  );

  MAPPING.forEach((item, index) => {
    const r = 86 + index;
    rows[r] = {
      ht: 14,
      cells: {
        1: [item[0], S.center],
        2: [ACCOUNT_NAME.get(item[0]) || "", S.left],
        3: [item[1], S.left],
        4: [item[2], S.center],
        5: [item[3], S.left],
      },
    };
  });

  addNotes(rows, merges, 135, "C. CATATAN PEMBUKUAN PROYEK (ALUR SINGKAT)", COA_NOTES, "E");

  return buildSheet({
    rows,
    cols: [12, 44, 38, 16, 60],
    merges,
    freezeRow: 6,
  });
}

function bukuKasSheet(tx, project, saldoAwal) {
  const rows = {};
  const merges = ["A5:C5", "F5:J5", "A6:C6", "A7:C7", "A8:C8", "A10:J10"];
  addHead(rows, merges, project, "J", "BUKU KAS PROYEK");

  const totalIn = tx.filter((t) => t.kind === "pemasukan").reduce((sum, t) => sum + t.amount, 0);
  const totalOut = tx.filter((t) => t.kind === "pengeluaran").reduce((sum, t) => sum + t.amount, 0);
  const saldoAkhir = saldoAwal + totalIn - totalOut;

  rows[5] = {
    cells: {
      1: ["Saldo Awal (kas + bank + kas proyek)", S.totalLabel],
      4: [saldoAwal, S.inputMoney],
      6: ["Saldo awal kas/bank proyek sebelum transaksi (bisa diubah di sel kuning D5).", S.note],
    },
  };
  rows[6] = { cells: { 1: ["Total Penerimaan", S.totalLabel], 4: [totalIn, S.totalMoney] } };
  rows[7] = { cells: { 1: ["Total Pengeluaran", S.totalLabel], 4: [totalOut, S.totalMoney] } };
  rows[8] = { cells: { 1: ["Saldo Akhir", S.totalLabel], 4: [saldoAkhir, S.totalMoney] } };
  rows[10] = { cells: { 1: ["A. MUTASI KAS & BANK HARIAN", S.section] } };

  const heads = [
    "No.", "Tanggal", "No. Bukti", "Uraian", "Kode COA", "Nama Akun",
    "Penerimaan (Debit)", "Pengeluaran (Kredit)", "Saldo", "Keterangan",
  ];
  heads.forEach((head, index) => {
    rows[11] = rows[11] || { ht: 24, cells: {} };
    rows[11].cells[index + 1] = [head, index === 3 || index === 5 || index === 9 ? S.thLeft : S.th];
  });

  const rowCount = Math.max(100, tx.length);
  let saldo = saldoAwal;
  for (let i = 0; i < rowCount; i += 1) {
    const r = 12 + i;
    const t = tx[i];
    if (!t) {
      rows[r] = {
        ht: 15,
        cells: {
          1: ["", S.center], 2: ["", S.date], 3: ["", S.center], 4: ["", S.left], 5: ["", S.center],
          6: ["", S.left], 7: ["", S.money], 8: ["", S.money], 9: ["", S.money], 10: ["", S.left],
        },
      };
      continue;
    }
    saldo += t.kind === "pemasukan" ? t.amount : -t.amount;
    const serial = serialDate(t.date);
    rows[r] = {
      ht: 15,
      cells: {
        1: [i + 1, S.center],
        2: [serial === null ? t.date : serial, serial === null ? S.center : S.date],
        3: [t.ref, S.center],
        4: [t.description, S.left],
        5: [t.code, S.center],
        6: [ACCOUNT_NAME.get(t.code) || "", S.left],
        7: [t.kind === "pemasukan" ? t.amount : null, S.money],
        8: [t.kind === "pengeluaran" ? t.amount : null, S.money],
        9: [saldo, S.money],
        10: [t.category, S.left],
      },
    };
  }

  const totalRow = 12 + rowCount;
  rows[totalRow] = {
    ht: 18,
    cells: {
      1: ["TOTAL", S.totalLabel],
      7: [totalIn, S.totalMoney],
      8: [totalOut, S.totalMoney],
      9: [saldoAkhir, S.totalMoney],
    },
  };
  merges.push(`A${totalRow}:F${totalRow}`);

  addNotes(rows, merges, totalRow + 2, "B. PETUNJUK PENGISIAN", BK_NOTES, "J");

  return { sheet: buildSheet({ rows, cols: [6, 12, 14, 42, 10, 34, 16, 16, 16, 22], merges, freezeRow: 11 }), rowCount };
}

function labaRugiSheet(tx, project, saldoAwal, jurnalRowsCount) {
  const rows = {};
  const merges = ["A5:C5", "F5:O5", "A6:C6", "A8:O8", "A28:F28", "A42:B42"];
  addHead(rows, merges, project, "O", "LAPORAN LABA (RUGI) PROYEK & ARUS KAS BULANAN");

  const years = tx.map((t) => Number(String(t.date).slice(0, 4))).filter((y) => Number.isFinite(y) && y > 0);
  const projectYear = Number(String(project?.start_date || "").slice(0, 4));
  const year = years.length ? Math.min(...years) : projectYear || new Date().getFullYear();

  rows[5] = { cells: { 1: ["Tahun Laporan", S.totalLabel], 4: [year, S.inputInt], 6: ["Tahun laporan mengikuti tanggal transaksi pertama proyek.", S.note] } };
  rows[6] = { cells: { 1: ["Saldo Kas Awal (dari BUKU KAS!D5)", S.totalLabel], 4: [saldoAwal, S.inputMoney] } };
  rows[8] = { cells: { 1: ["A. LAPORAN LABA (RUGI) PROYEK PER BULAN (dari sheet BUKU KAS)", S.section] } };

  const heads = ["Kode", "Nama Akun", "Total (Rp)", ...BULAN];
  heads.forEach((head, index) => {
    rows[9] = rows[9] || { ht: 18, cells: {} };
    rows[9].cells[index + 1] = [head, index === 1 ? S.thLeft : S.th];
  });

  const zero = () => Array(12).fill(0);
  const rev = { 4101: zero(), 4102: zero(), 4103: zero() };
  const hpp = { "51": zero(), "52": zero(), "53": zero(), "54": zero(), "55": zero() };
  const office = zero();
  const otherIn = zero();
  const otherOut = zero();
  const cashIn = zero();
  const cashOut = zero();

  for (const t of tx) {
    const y = Number(String(t.date).slice(0, 4));
    if (y !== year) continue;
    const m = Number(String(t.date).slice(5, 7)) - 1;
    if (m < 0 || m > 11) continue;
    if (t.kind === "pemasukan") {
      cashIn[m] += t.amount;
      if (rev[t.code]) rev[t.code][m] += t.amount;
      else if (/^71/.test(t.code)) otherIn[m] += t.amount;
    } else {
      cashOut[m] += t.amount;
      const prefix = t.code.slice(0, 2);
      if (hpp[prefix]) hpp[prefix][m] += t.amount;
      else if (prefix === "61") office[m] += t.amount;
      else if (prefix === "72") otherOut[m] += t.amount;
    }
  }

  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  const add = (...arrs) => arrs[0].map((_, m) => arrs.reduce((total, arr) => total + arr[m], 0));
  const sub = (a, b) => a.map((v, m) => v - b[m]);

  const writeRow = (r, code, name, values, totalStyle = false) => {
    rows[r] = {
      ht: 15,
      cells: {
        1: [code, totalStyle ? S.totalLabel : S.center],
        2: [name, totalStyle ? S.totalLabel : S.left],
        3: [sum(values), totalStyle ? S.totalMoney : S.money],
      },
    };
    values.forEach((value, m) => {
      rows[r].cells[4 + m] = [value, totalStyle ? S.totalMoney : S.money];
    });
  };

  writeRow(10, "4101", "Pendapatan Usaha Kontrak", rev["4101"]);
  writeRow(11, "4102", "Pendapatan Addendum / Tambah Kurang", rev["4102"]);
  writeRow(12, "4103", "Pendapatan Lain-lain (proyek)", rev["4103"]);

  const totalPendapatan = add(rev["4101"], rev["4102"], rev["4103"]);
  writeRow(13, "", "TOTAL PENDAPATAN", totalPendapatan, true);

  writeRow(15, "51xx", "Biaya Material (5101-5199)", hpp["51"]);
  writeRow(16, "52xx", "Biaya Upah (5201-5202)", hpp["52"]);
  writeRow(17, "53xx", "Biaya Subkontraktor (5301)", hpp["53"]);
  writeRow(18, "54xx", "Biaya Peralatan (5401-5404)", hpp["54"]);
  writeRow(19, "55xx", "Biaya Overhead Proyek (5501-5508)", hpp["55"]);

  const totalHpp = add(hpp["51"], hpp["52"], hpp["53"], hpp["54"], hpp["55"]);
  writeRow(20, "", "TOTAL BIAYA PROYEK (HPP)", totalHpp, true);

  const labaKotor = sub(totalPendapatan, totalHpp);
  writeRow(21, "", "LABA KOTOR PROYEK", labaKotor, true);

  writeRow(23, "61xx", "Beban Operasional Kantor (6101-6199)", office);
  writeRow(24, "71xx", "Pendapatan Lain-lain (7101-7102)", otherIn);
  writeRow(25, "72xx", "Beban Lain-lain (7201-7299)", otherOut);

  const labaBersih = add(sub(sub(labaKotor, office), otherOut), otherIn);
  writeRow(26, "", "LABA (RUGI) BERSIH", labaBersih, true);

  rows[28] = { cells: { 1: ["B. ARUS KAS BULANAN (dari sheet BUKU KAS)", S.section] } };
  ["Bulan", "Saldo Awal (Rp)", "Penerimaan (Rp)", "Pengeluaran (Rp)", "Arus Kas Bersih (Rp)", "Saldo Akhir (Rp)"].forEach(
    (head, index) => {
      rows[29] = rows[29] || { ht: 24, cells: {} };
      rows[29].cells[index + 1] = [head, index === 0 ? S.th : S.th];
    },
  );

  let saldoMulai = saldoAwal;
  for (let m = 0; m < 12; m += 1) {
    const r = 30 + m;
    const masuk = cashIn[m];
    const keluar = cashOut[m];
    const bersih = masuk - keluar;
    const akhir = saldoMulai + bersih;
    rows[r] = {
      ht: 15,
      cells: {
        1: [serialDate(`${year}-${String(m + 1).padStart(2, "0")}-01`), S.month],
        2: [saldoMulai, S.money],
        3: [masuk, S.money],
        4: [keluar, S.money],
        5: [bersih, S.money],
        6: [akhir, S.money],
      },
    };
    saldoMulai = akhir;
  }

  const totalKasIn = sum(cashIn);
  const totalKasOut = sum(cashOut);
  rows[42] = {
    ht: 18,
    cells: {
      1: ["TOTAL TAHUN BERJALAN", S.totalLabel],
      3: [totalKasIn, S.totalMoney],
      4: [totalKasOut, S.totalMoney],
      5: [totalKasIn - totalKasOut, S.totalMoney],
      6: [saldoMulai, S.totalMoney],
    },
  };

  addNotes(rows, merges, 44, "PETUNJUK PENGISIAN", LR_NOTES, "O");

  return buildSheet({ rows, cols: [10, 44, 18, ...Array(12).fill(14)], merges });
}

function jurnalUmumSheet(tx, project, bukuKasRowCount) {
  const rows = {};
  const merges = ["A5:C5", "F5:I5", "A8:I8"];
  addHead(rows, merges, project, "I", "JURNAL UMUM OTOMATIS (DARI BUKU KAS)");

  rows[5] = {
    cells: {
      1: ["Akun Kas / Bank (kode COA)", S.left],
      4: [CASH_ACCOUNT, S.inputInt],
      6: ["Akun kas/bank yang dipakai untuk semua transaksi (default 1102 Bank).", S.note],
    },
  };
  rows[8] = { cells: { 1: ["A. JURNAL UMUM (SETIAP TRANSAKSI BUKU KAS = 2 BARIS JURNAL)", S.section] } };

  const heads = ["No.", "Tanggal", "No. Bukti", "Uraian", "Kode Akun", "Nama Akun", "Debit (Rp)", "Kredit (Rp)", "Sumber"];
  heads.forEach((head, index) => {
    rows[9] = rows[9] || { ht: 24, cells: {} };
    rows[9].cells[index + 1] = [head, index === 3 || index === 5 || index === 8 ? S.thLeft : S.th];
  });

  let totalDebit = 0;
  let totalKredit = 0;

  tx.forEach((t, index) => {
    const r1 = 10 + index * 2;
    const r2 = r1 + 1;
    const serial = serialDate(t.date);
    const sumber = `BUKU KAS baris ${12 + index}`;
    const isIn = t.kind === "pemasukan";

    // Baris 1: akun lawan (biaya/pendapatan) — debit bila pengeluaran, kredit bila pemasukan.
    const debit1 = isIn ? null : t.amount;
    const kredit1 = isIn ? t.amount : null;
    rows[r1] = {
      ht: 15,
      cells: {
        1: [index + 1, S.center],
        2: [serial === null ? t.date : serial, serial === null ? S.center : S.date],
        3: [t.ref, S.center],
        4: [t.description, S.left],
        5: [t.code, S.center],
        6: [ACCOUNT_NAME.get(t.code) || "", S.left],
        7: [debit1, S.money],
        8: [kredit1, S.money],
        9: [sumber, S.left],
      },
    };
    totalDebit += debit1 || 0;
    totalKredit += kredit1 || 0;

    // Baris 2: kas/bank — debit bila pemasukan, kredit bila pengeluaran.
    const debit2 = isIn ? t.amount : null;
    const kredit2 = isIn ? null : t.amount;
    rows[r2] = {
      ht: 15,
      cells: {
        1: [index + 1, S.center],
        2: [serial === null ? t.date : serial, serial === null ? S.center : S.date],
        3: [t.ref, S.center],
        4: [`${t.description || "Transaksi"} - kas/bank`, S.left],
        5: [CASH_ACCOUNT, S.center],
        6: [ACCOUNT_NAME.get(CASH_ACCOUNT) || "Bank", S.left],
        7: [debit2, S.money],
        8: [kredit2, S.money],
        9: [sumber, S.left],
      },
    };
    totalDebit += debit2 || 0;
    totalKredit += kredit2 || 0;
  });

  const totalRow = 10 + tx.length * 2;
  rows[totalRow] = {
    ht: 18,
    cells: {
      1: ["TOTAL JURNAL", S.totalLabel],
      7: [totalDebit, S.totalMoney],
      8: [totalKredit, S.totalMoney],
      9: [Math.round(totalDebit - totalKredit) === 0 ? "SEIMBANG" : "TIDAK SEIMBANG", S.totalCenter],
    },
  };
  merges.push(`A${totalRow}:F${totalRow}`);

  addNotes(rows, merges, totalRow + 2, "PETUNJUK PENGISIAN", JU_NOTES, "I");

  return buildSheet({ rows, cols: [6, 12, 14, 46, 10, 34, 16, 16, 22], merges, freezeRow: 9 });
}

/* ------------------------------------------------------------------ workbook */

function workbookXml(sheetNames) {
  const sheets = sheetNames
    .map((name, index) => `<sheet name="${esc(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`)
    .join("");
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets>${sheets}</sheets>` +
    "</workbook>"
  );
}

function workbookRelsXml(sheetCount) {
  const rels = [];
  for (let i = 1; i <= sheetCount; i += 1) {
    rels.push(
      `<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i}.xml"/>`,
    );
  }
  rels.push(
    `<Relationship Id="rId${sheetCount + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
  );
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    rels.join("") +
    "</Relationships>"
  );
}

function contentTypesXml(sheetCount) {
  const overrides = [];
  for (let i = 1; i <= sheetCount; i += 1) {
    overrides.push(
      `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    );
  }
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    overrides.join("") +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    "</Types>"
  );
}

/**
 * Susun workbook Buku Kas Proyek (4 sheet) sesuai COA Dasar DPM - BPK Penabur.
 * @param {{ project?: object, rows?: object[] }} payload
 * @returns {Buffer}
 */
export function bukuKasCoaXlsx({ project = {}, rows = [] } = {}) {
  const tx = normalizeRows(rows);
  const saldoAwal = 0;
  const sheetNames = ["COA", "BUKU KAS", "LABA RUGI & ARUS KAS", "JURNAL UMUM"];
  const bukuKas = bukuKasSheet(tx, project, saldoAwal);
  const sheets = [
    coaSheet(project),
    bukuKas.sheet,
    labaRugiSheet(tx, project, saldoAwal),
    jurnalUmumSheet(tx, project, bukuKas.rowCount),
  ];

  const entries = [
    {
      name: "[Content_Types].xml",
      data: contentTypesXml(sheets.length),
    },
    {
      name: "_rels/.rels",
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        "</Relationships>",
    },
    { name: "xl/workbook.xml", data: workbookXml(sheetNames) },
    { name: "xl/_rels/workbook.xml.rels", data: workbookRelsXml(sheets.length) },
    { name: "xl/styles.xml", data: stylesXml() },
    ...sheets.map((xml, index) => ({ name: `xl/worksheets/sheet${index + 1}.xml`, data: xml })),
  ];

  return zipStore(entries);
}
