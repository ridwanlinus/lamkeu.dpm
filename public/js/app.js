/* LamanKeuangan Web — antarmuka ERP keuangan proyek PT. Diande Putra Mandiri */

/* ------------------------------------------------------------- format angka */

const MONTHS_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const MONTHS_FULL_ID = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const RP = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
/* Palet grafik gaya Finara: merah utama, ungu, hijau, biru fokus. */
const PALETTE = ["#0490ec", "#7e238b", "#103c25", "#6845ab", "#435ee5", "#c8c8c1"];
const GROUP_ORDER = { Operasional: 0, Investasi: 1, Pendanaan: 2 };

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayIso = () => ymd(new Date());

function rp(value, prefix = true) {
  const n = Number(value) || 0;
  return `${n < 0 ? "-" : ""}${prefix ? "Rp " : ""}${RP.format(Math.abs(n))}`;
}

function shortRp(value) {
  const n = Number(value) || 0;
  const sign = n < 0 ? "-" : "";
  const v = Math.abs(n);
  const dec = (x) => (x < 10 ? x.toFixed(1).replace(".", ",") : String(Math.round(x)));
  if (v >= 1_000_000_000) return `${sign}${dec(v / 1_000_000_000)} M`;
  if (v >= 1_000_000) return `${sign}${dec(v / 1_000_000)} jt`;
  if (v >= 1_000) return `${sign}${dec(v / 1_000)} rb`;
  return `${sign}${v.toFixed(0)}`;
}

function pct(part, whole) {
  const p = Number(part) || 0;
  const w = Number(whole) || 0;
  if (w <= 0) return "—";
  return `${(p / w * 100).toFixed(1).replace(".", ",")}%`;
}

function parseIso(value) {
  const d = new Date(`${String(value || "").slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmtDate(value) {
  const d = parseIso(value);
  if (!d) return "—";
  return `${pad(d.getDate())} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`;
}

function monthLabel(ym) {
  const [y, m] = String(ym || "").split("-");
  if (!y || !m) return ym;
  return `${MONTHS_ID[Number(m) - 1]} ${y.slice(2)}`;
}

function monthRangeLabel(start, end) {
  const a = parseIso(start);
  const b = parseIso(end);
  if (!a || !b) return "—";
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    return `${MONTHS_ID[a.getMonth()]} ${a.getFullYear()}`;
  }
  if (a.getFullYear() === b.getFullYear()) {
    return `${MONTHS_ID[a.getMonth()]} – ${MONTHS_ID[b.getMonth()]} ${a.getFullYear()}`;
  }
  return `${MONTHS_ID[a.getMonth()]} ${a.getFullYear()} – ${MONTHS_ID[b.getMonth()]} ${b.getFullYear()}`;
}

function periodLabel(period) {
  const today = new Date();
  if (period === "bulan") return `${MONTHS_FULL_ID[today.getMonth()]} ${today.getFullYear()}`;
  if (period === "tahun") return `Tahun ${today.getFullYear()}`;
  if (period === "6bulan") return "6 bulan terakhir";
  return "Semua periode";
}

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const num = (value) => RP.format(Number(value) || 0);
const money = (value) => Number(String(value ?? "").replace(/[^\d]/g, "")) || 0;
const slug = (value) => String(value || "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "");

/* --------------------------------------------------------------------- data */

let db = { projects: [], categories: [], transactions: [], cashflow: [], parties: [], assets: [], journals: [], accounts: [], cash_codes: [] };
/* Akun yang sedang masuk, dari GET /api/me. */
let me = null;
const state = { users: [] };

/* Admin proyek hanya membuka modul proyek yang diawasi. */
const isProjectAdmin = () => me?.role === "project";
const PROJECT_ADMIN_VIEWS = new Set(["overview", "project", "ledger"]);

const ui = {
  view: "overview",
  period: "all",
  projectId: null,
  ledger: { projectId: null, categoryId: "", kind: "", period: "all", dateFrom: "", dateTo: "", search: "", selected: null },
  projectSelected: null,
  categorySelected: null,
  cashflow: { kinds: ["masuk", "keluar"], projectCode: "", cashCodes: null, partyId: "", period: "all", dateFrom: "", dateTo: "", search: "", selected: null, chart: 0, filterOpen: false },
  partySelected: null,
  assets: { category: "", status: "", search: "", selected: null },
  cashCodeSelected: null,
  /* Buku kas khusus satu kode kas: #/cash-code/<id>. */
  cashCodeView: { id: null, kind: "", period: "all", dateFrom: "", dateTo: "", search: "", selected: null },
  /* Laporan akuntansi: filter bersama untuk COA, jurnal efektif, GL, dan laporan. */
  acct: { from: "", to: "", search: "", account: "", group: "" },
  daily: { weekStart: "" },
};

async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) {
    location.replace("/login");
    throw new Error("Sesi Anda berakhir. Silakan masuk kembali.");
  }
  if (!res.ok) {
    let message = "Permintaan gagal diproses.";
    try {
      const payload = await res.json();
      if (payload?.error) message = payload.error;
    } catch {
      /* biarkan pesan bawaan */
    }
    throw new Error(message);
  }
  return res.json();
}

async function reload() {
  db = await api("/data");
  render();
  if (ui.view === "dailyattendance") bindDailyAttendance();
}

/* ---------------------------------------------------------------- perhitungan */

function periodBounds(period) {
  const today = new Date();
  if (period === "bulan") {
    return [ymd(new Date(today.getFullYear(), today.getMonth(), 1)), ymd(today)];
  }
  if (period === "6bulan") {
    return [ymd(new Date(today.getFullYear(), today.getMonth() - 5, 1)), ymd(today)];
  }
  if (period === "tahun") {
    return [ymd(new Date(today.getFullYear(), 0, 1)), ymd(new Date(today.getFullYear(), 11, 31))];
  }
  return null;
}

function inPeriod(date, period) {
  const bounds = periodBounds(period);
  if (!bounds) return true;
  const value = String(date || "");
  return value >= bounds[0] && value <= bounds[1];
}

const projectById = (id) => db.projects.find((p) => p.id === Number(id)) || null;

/* Kode proyek pendek untuk kolom Kode Proyek buku kas, mis. PRO-BPK -> BPK. */
function shortProjectCode(project) {
  if (!project) return "";
  const ref = String(project.ref_code || "").trim().replace(/^PRO-/i, "").toUpperCase();
  if (ref) return ref;
  return String(project.code || "").trim().split(/\s+/)[0].toUpperCase();
}
const categoryById = (id) => db.categories.find((c) => c.id === Number(id)) || null;

function projectTotals(projectId, period = "all") {
  let masuk = 0;
  let keluar = 0;
  let count = 0;
  let first = null;
  let last = null;
  for (const t of db.transactions) {
    if (t.project_id !== Number(projectId)) continue;
    if (!inPeriod(t.date, period)) continue;
    count += 1;
    if (t.kind === "pemasukan") masuk += t.amount;
    else keluar += t.amount;
    if (!first || t.date < first) first = t.date;
    if (!last || t.date > last) last = t.date;
  }
  return { masuk, keluar, net: masuk - keluar, count, first_date: first, last_date: last };
}

function allProjectsSummary(period = "all") {
  return [...db.projects]
    .sort((a, b) => a.name.localeCompare(b.name, "id", { sensitivity: "base" }))
    .map((p) => {
      const totals = projectTotals(p.id, period);
      const budget = Number(p.budget) || 0;
      return {
        id: p.id,
        code: p.code,
        name: p.name,
        status: p.status,
        client: p.client || "",
        budget,
        sisa: budget ? budget - totals.keluar : null,
        serapan: budget ? totals.keluar / budget : null,
        ...totals,
      };
    });
}

function grandTotals(period = "all") {
  const rows = allProjectsSummary(period);
  const masuk = rows.reduce((sum, p) => sum + p.masuk, 0);
  const keluar = rows.reduce((sum, p) => sum + p.keluar, 0);
  return {
    masuk,
    keluar,
    net: masuk - keluar,
    count: rows.reduce((sum, p) => sum + p.count, 0),
    projects: rows.length,
    budget: rows.reduce((sum, p) => sum + p.budget, 0),
    active: rows.filter((p) => p.status === "Berjalan").length,
    done: rows.filter((p) => p.status === "Selesai").length,
    rows,
  };
}

function categoryBreakdown(projectId = null, period = "all", kind = "pengeluaran") {
  const groups = new Map();
  for (const t of db.transactions) {
    if (projectId && t.project_id !== Number(projectId)) continue;
    if (!inPeriod(t.date, period)) continue;
    if (kind && t.kind !== kind) continue;
    const category = categoryById(t.category_id);
    if (!category) continue;
    const entry = groups.get(category.id) || {
      id: category.id,
      name: category.name,
      grp: category.grp,
      kind: category.kind,
      color: category.color,
      n: 0,
      total: 0,
    };
    entry.n += 1;
    entry.total += t.amount;
    groups.set(category.id, entry);
  }
  const rows = [...groups.values()].sort((a, b) => b.total - a.total);
  const total = rows.reduce((sum, r) => sum + (r.kind === "pengeluaran" ? r.total : 0), 0);
  for (const row of rows) {
    row.share = total && row.kind === "pengeluaran" ? row.total / total : 0;
  }
  return rows;
}

function groupBreakdown(projectId = null, period = "all") {
  const rows = new Map();
  for (const t of db.transactions) {
    if (projectId && t.project_id !== Number(projectId)) continue;
    if (!inPeriod(t.date, period)) continue;
    const category = categoryById(t.category_id);
    if (!category) continue;
    const entry = rows.get(category.grp) || { grp: category.grp, masuk: 0, keluar: 0, n: 0 };
    if (t.kind === "pemasukan") entry.masuk += t.amount;
    else entry.keluar += t.amount;
    entry.n += 1;
    rows.set(category.grp, entry);
  }
  return [...rows.values()];
}

function shiftMonth(ym, delta) {
  const [y, m] = String(ym).split("-").map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${String(Math.floor(index / 12)).padStart(4, "0")}-${pad((index % 12) + 1)}`;
}

function monthlySeries(projectId = null, period = "all", start = null, end = null) {
  const data = new Map();
  for (const t of db.transactions) {
    if (projectId && t.project_id !== Number(projectId)) continue;
    if (!inPeriod(t.date, period)) continue;
    const month = String(t.date || "").slice(0, 7);
    if (!month) continue;
    const entry = data.get(month) || { month, masuk: 0, keluar: 0 };
    if (t.kind === "pemasukan") entry.masuk += t.amount;
    else entry.keluar += t.amount;
    data.set(month, entry);
  }
  if (!data.size) return [];
  const latest = [...data.keys()].sort().at(-1);
  const [lo, hi] = start && end ? [String(start).slice(0, 7), String(end).slice(0, 7)] : [shiftMonth(latest, -11), latest];
  if (hi < lo) return [];
  const out = [];
  let cursor = lo;
  while (cursor <= hi && out.length < 36) {
    out.push(data.get(cursor) || { month: cursor, masuk: 0, keluar: 0 });
    cursor = shiftMonth(cursor, 1);
  }
  return out;
}

function filterTransactions({ projectId = null, categoryId = null, kind = null, period = "all", dateFrom = "", dateTo = "", search = "", limit = null } = {}) {
  const needle = String(search || "").trim().toLowerCase();
  let rows = db.transactions.filter((t) => {
    if (projectId && t.project_id !== Number(projectId)) return false;
    if (categoryId && t.category_id !== Number(categoryId)) return false;
    if (kind && t.kind !== kind) return false;
    if (!inPeriod(t.date, period)) return false;
    if (dateFrom && String(t.date || "") < dateFrom) return false;
    if (dateTo && String(t.date || "") > dateTo) return false;
    if (!needle) return true;
    const category = categoryById(t.category_id);
    const project = projectById(t.project_id);
    return [t.description, t.ref, category?.name, project?.name]
      .some((value) => String(value || "").toLowerCase().includes(needle));
  });
  rows = rows
    .map((t) => {
      const category = categoryById(t.category_id);
      const project = projectById(t.project_id);
      return {
        ...t,
        category: category?.name || "—",
        color: category?.color || "#2A3565",
        grp: category?.grp || "—",
        project: project?.name || "—",
        project_code: t.project_code || shortProjectCode(project),
      };
    })
    .sort((a, b) => (a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1));
  return limit ? rows.slice(0, limit) : rows;
}

/* ------------------------------------------------------ cashflow perusahaan */

const CASHFLOW_CATEGORIES = [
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

const cashflowKindLabel = (kind) => (kind === "masuk" ? "Cash In" : "Cash Out");

/* Kode kas: master di db.cash_codes; KTR = Kantor Utama sebagai cadangan. */
const KAS_CODE_LABELS = { KTR: "Kantor Utama" };
function cashCodeByName(code) {
  const key = String(code || "").trim().toUpperCase();
  if (!key) return null;
  return (db.cash_codes || []).find((row) => String(row.code || "").toUpperCase() === key) || null;
}
const kasCodeTitle = (code) => cashCodeByName(code)?.name || KAS_CODE_LABELS[String(code || "").trim().toUpperCase()] || "";

/* Pilihan datalist kode kas: master ditambah kode yang sudah dipakai data. */
function cashCodeOptionsHtml(usedCodes = []) {
  const rows = [...(db.cash_codes || [])];
  for (const code of usedCodes) {
    const key = String(code || "").trim();
    if (!key) continue;
    if (rows.some((row) => String(row.code).toUpperCase() === key.toUpperCase())) continue;
    rows.push({ code: key, name: kasCodeTitle(key) });
  }
  return rows
    .map((row) => `<option value="${esc(row.code)}">${esc(row.name || row.code)}</option>`)
    .join("");
}

const cashflowProjectCode = (row) => String(row?.project_code || "").trim().toUpperCase();

function cashflowProjectCodes() {
  const codes = new Set((db.cashflow || []).map(cashflowProjectCode).filter(Boolean));
  return [...codes].sort((a, b) => a.localeCompare(b, "id"));
}

/* Pilihan kode kas untuk filter dan form: master Kode Kas ditambah kode yang sudah dipakai. */
function cashflowCashCodes() {
  const codes = new Set();
  for (const row of db.cash_codes || []) if (row.code) codes.add(String(row.code).toUpperCase());
  for (const row of db.cashflow || []) if (row.cash_code) codes.add(String(row.cash_code).toUpperCase());
  return [...codes].sort((a, b) => a.localeCompare(b, "id"));
}

/* Pihak: master di db.parties (per akun). party_id ada di transaksi cashflow. */
const PARTY_TYPES = ["Karyawan", "Vendor", "Penerima", "Lainnya"];
const PARTY_ROLES = [
  ["penerima", "Penerima / vendor"],
  ["pic", "PIC / pemohon"],
];
const partyById = (id) => (db.parties || []).find((row) => row.id === Number(id)) || null;
const partyName = (id) => partyById(id)?.name || "—";
const partyRoleLabel = (role) => (role === "pic" ? "PIC / pemohon" : "Penerima / vendor");

function cashflowHasCustomRange() {
  return Boolean(ui.cashflow.dateFrom || ui.cashflow.dateTo);
}

function cashflowPeriodLabel() {
  const { dateFrom, dateTo } = ui.cashflow;
  if (dateFrom && dateTo) return `${fmtDate(dateFrom)} – ${fmtDate(dateTo)}`;
  if (dateFrom) return `Sejak ${fmtDate(dateFrom)}`;
  if (dateTo) return `Sampai ${fmtDate(dateTo)}`;
  return periodLabel(ui.cashflow.period);
}

function cashflowFilterPeriod() {
  return cashflowHasCustomRange() ? "all" : ui.cashflow.period;
}

function cashflowInRange(date) {
  const value = String(date || "");
  if (ui.cashflow.dateFrom && value < ui.cashflow.dateFrom) return false;
  if (ui.cashflow.dateTo && value > ui.cashflow.dateTo) return false;
  return true;
}

function cashflowRows() {
  const needle = String(ui.cashflow.search || "").trim().toLowerCase();
  return [...(db.cashflow || [])]
    .filter((row) => {
      if (!ui.cashflow.kinds.includes(row.kind)) return false;
      if (ui.cashflow.projectCode && cashflowProjectCode(row) !== ui.cashflow.projectCode) return false;
      if (Array.isArray(ui.cashflow.cashCodes) && !ui.cashflow.cashCodes.includes(String(row.cash_code || "").toUpperCase())) return false;
      if (ui.cashflow.partyId && Number(row.party_id) !== Number(ui.cashflow.partyId)) return false;
      if (!inPeriod(row.date, cashflowFilterPeriod())) return false;
      if (!cashflowInRange(row.date)) return false;
      if (!needle) return true;
      return [row.category, row.project_code, row.cash_code, row.description, row.ref, partyById(row.party_id)?.name]
        .some((value) => String(value || "").toLowerCase().includes(needle));
    })
    .sort((a, b) =>
      a.date === b.date
        ? Number(b.order ?? b.id) - Number(a.order ?? a.id)
        : a.date < b.date
          ? 1
          : -1,
    );
}

/* Semua ringkasan cashflow dihitung dari baris yang sudah difilter (KPI, grafik, tabel, ekspor). */
function cashflowTotals(rows = cashflowRows()) {
  let masuk = 0;
  let keluar = 0;
  let count = 0;
  let first = null;
  let last = null;
  for (const row of rows) {
    count += 1;
    if (row.kind === "masuk") masuk += Number(row.amount) || 0;
    else keluar += Number(row.amount) || 0;
    if (!first || row.date < first) first = row.date;
    if (!last || row.date > last) last = row.date;
  }
  return { masuk, keluar, net: masuk - keluar, count, first_date: first, last_date: last };
}

function cashflowMonthly(rows = cashflowRows()) {
  const data = new Map();
  for (const row of rows) {
    const month = String(row.date || "").slice(0, 7);
    if (!month) continue;
    const entry = data.get(month) || { month, masuk: 0, keluar: 0 };
    if (row.kind === "masuk") entry.masuk += Number(row.amount) || 0;
    else entry.keluar += Number(row.amount) || 0;
    data.set(month, entry);
  }
  if (!data.size) return [];
  const latest = [...data.keys()].sort().at(-1);
  const out = [];
  let cursor = shiftMonth(latest, -11);
  while (cursor <= latest && out.length < 12) {
    out.push(data.get(cursor) || { month: cursor, masuk: 0, keluar: 0 });
    cursor = shiftMonth(cursor, 1);
  }
  return out;
}

function cashflowCategoryBreakdown(kind, rows = cashflowRows()) {
  const groups = new Map();
  for (const row of rows) {
    if (row.kind !== kind) continue;
    const name = row.category || "Lainnya";
    const entry = groups.get(name) || { name, value: 0, n: 0 };
    entry.value += row.amount;
    entry.n += 1;
    groups.set(name, entry);
  }
  return [...groups.values()]
    .sort((a, b) => b.value - a.value)
    .map((row, index) => ({ ...row, color: PALETTE[index % PALETTE.length] }));
}

function cashflowRowsHtml() {
  const rows = cashflowRows();
  if (!rows.length) {
    return `<tr><td colspan="10"><p class="empty">Belum ada transaksi cashflow yang cocok. Catat cash in atau cash out lewat tombol + Transaksi.</p></td></tr>`;
  }
  return rows
    .map(
      (row) => `<tr class="clickable${ui.cashflow.selected === row.id ? " selected" : ""}" data-action="select-cashflow" data-id="${row.id}">
        <td>${fmtDate(row.date)}</td>
        <td${row.cash_code ? ` title="${esc(kasCodeTitle(row.cash_code))}"` : ""}>${esc(row.cash_code || "—")}</td>
        <td>${esc(row.project_code || "—")}</td>
        <td>${esc(row.category || "Lainnya")}</td>
        <td>${esc(row.description || "—")}</td>
        <td${partyById(row.party_id) ? ` title="${esc(partyRoleLabel(row.party_role))}"` : ""}>${esc(partyName(row.party_id))}</td>
        <td><span class="chip ${row.kind === "masuk" ? "green" : "red"}">${cashflowKindLabel(row.kind)}</span></td>
        <td class="num amount ${row.kind === "masuk" ? "pos" : "neg"}">${rp(row.kind === "masuk" ? row.amount : -row.amount)}</td>
        <td>${esc(row.ref || "—")}</td>
        <td class="num">${row.journal_id !== undefined ? `<button type="button" class="btn small" data-action="view-journal" data-id="${row.journal_id}" title="Transaksi dari jurnal — ubah lewat menu Jurnal">Jurnal</button>` : `<button type="button" class="btn small" data-action="cashflow-edit" data-id="${row.id}" title="Ubah transaksi cashflow">Ubah</button>`}</td>
      </tr>`,
    )
    .join("");
}

function cashflowSummaryText() {
  const rows = cashflowRows();
  const masuk = rows.filter((row) => row.kind === "masuk").reduce((sum, row) => sum + row.amount, 0);
  const keluar = rows.filter((row) => row.kind === "keluar").reduce((sum, row) => sum + row.amount, 0);
  return `${rows.length} transaksi · Cash in ${rp(masuk)} · Cash out ${rp(keluar)} · Saldo ${rp(masuk - keluar)} (${cashflowPeriodLabel()})`;
}

/* ----------------------------------------------------------- aset perusahaan */

const ASSET_CATEGORIES = [
  "Tanah & bangunan",
  "Kendaraan",
  "Peralatan & mesin",
  "Inventaris kantor",
  "Komputer & elektronik",
  "Lainnya",
];

const ASSET_STATUSES = ["Aktif", "Rusak", "Dijual", "Dilepas"];

function assetStatusChip(status) {
  const tone = { Aktif: "green", Rusak: "amber", Dijual: "gray", Dilepas: "red" }[status] ?? "";
  return `<span class="chip ${tone}">${esc(status || "Aktif")}</span>`;
}

/** Umur aset dalam bulan penuh sejak tanggal perolehan. */
function assetAge(row) {
  const start = parseIso(row?.acquired_date);
  if (!start) return 0;
  const now = new Date();
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) months -= 1;
  return Math.max(0, months);
}

/** Garis lurus: penyusutan per bulan = nilai perolehan ÷ umur ekonomis (bulan). */
function assetValues(row) {
  const cost = Number(row?.cost) || 0;
  const quantity = Math.max(1, Math.trunc(Number(row?.quantity)) || 1);
  const life = Number(row?.life_months) || 0;
  const age = assetAge(row);
  const monthly = life > 0 ? cost / life : 0;
  const accumulated = Math.min(cost, monthly * age);
  return { cost, quantity, life, age, monthly, accumulated, book: cost - accumulated };
}

function assetRows() {
  const needle = String(ui.assets.search || "").trim().toLowerCase();
  return [...(db.assets || [])]
    .filter((row) => {
      if (ui.assets.category && row.category !== ui.assets.category) return false;
      if (ui.assets.status && row.status !== ui.assets.status) return false;
      if (!needle) return true;
      return [row.code, row.name, row.category, row.location, row.note]
        .some((value) => String(value || "").toLowerCase().includes(needle));
    })
    .sort((a, b) => {
      const left = a.acquired_date || "";
      const right = b.acquired_date || "";
      return left === right ? a.name.localeCompare(b.name, "id") : left < right ? 1 : -1;
    });
}

function assetTotals(rows = db.assets || []) {
  return rows.reduce(
    (sum, row) => {
      const values = assetValues(row);
      sum.cost += values.cost;
      sum.accumulated += values.accumulated;
      sum.book += values.book;
      sum.monthly += values.monthly;
      sum.units += values.quantity;
      if ((row.status || "Aktif") === "Aktif") sum.active += 1;
      return sum;
    },
    { cost: 0, accumulated: 0, book: 0, monthly: 0, active: 0, units: 0 },
  );
}

function assetRowsHtml() {
  const rows = assetRows();
  if (!rows.length) {
    return `<tr><td colspan="10"><p class="empty">Belum ada aset yang cocok. Catat aset perusahaan lewat tombol + Aset.</p></td></tr>`;
  }
  return rows
    .map((row) => {
      const values = assetValues(row);
      return `<tr class="clickable${ui.assets.selected === row.id ? " selected" : ""}" data-action="select-asset" data-id="${row.id}">
        <td>${esc(row.code || "—")}</td>
        <td class="strong">${esc(row.name)}</td>
        <td class="num">${values.quantity}</td>
        <td>${esc(row.category || "Lainnya")}</td>
        <td>${fmtDate(row.acquired_date)}</td>
        <td class="num">${rp(values.cost)}</td>
        <td class="num">${values.life ? `${values.life} bln` : "—"}</td>
        <td class="num">${values.monthly ? rp(values.monthly) : "—"}</td>
        <td class="num">${rp(values.book)}</td>
        <td>${assetStatusChip(row.status)}</td>
      </tr>`;
    })
    .join("");
}

function assetSummaryText() {
  const rows = assetRows();
  const totals = assetTotals(rows);
  return `${rows.length} aset · ${totals.units} unit · Perolehan ${rp(totals.cost)} · Penyusutan ${rp(totals.accumulated)} · Nilai buku ${rp(totals.book)}`;
}

function renderAssetsRows() {
  const body = document.getElementById("asset-body");
  if (!body) return render();
  body.innerHTML = assetRowsHtml();
  const summary = document.getElementById("asset-summary");
  if (summary) summary.textContent = assetSummaryText();
}

function assetsView() {
  const totals = assetTotals(db.assets || []);
  const depreciable = totals.monthly ? `${rp(totals.monthly)} per bulan` : "Belum ada aset yang disusutkan";

  return `
  <header class="page-head">
    <div>
      <h1>Aset Perusahaan</h1>
      <p>Aset tetap PT. Diande Putra Mandiri beserta nilai buku dan penyusutan garis lurus</p>
    </div>
    <div class="head-actions">
      <button class="btn primary" data-action="new-asset">+ Aset</button>
    </div>
  </header>

  <section class="kpis">
    ${kpi("Aset aktif", totals.active, `${totals.units} unit dari ${(db.assets || []).length} catatan aset`)}
    ${kpi("Nilai perolehan", rp(totals.cost), "Harga beli seluruh aset")}
    ${kpi("Akumulasi penyusutan", rp(totals.accumulated), depreciable)}
    ${kpi("Nilai buku", rp(totals.book), "Nilai perolehan − penyusutan")}
  </section>

  <article class="card">
    <div class="filters">
      <select data-action="asset-category" aria-label="Filter kategori aset">
        <option value="">Semua kategori</option>
        ${ASSET_CATEGORIES.map((name) => `<option value="${esc(name)}"${ui.assets.category === name ? " selected" : ""}>${esc(name)}</option>`).join("")}
      </select>
      <select data-action="asset-status" aria-label="Filter status aset">
        <option value="">Semua status</option>
        ${ASSET_STATUSES.map((name) => `<option value="${esc(name)}"${ui.assets.status === name ? " selected" : ""}>${esc(name)}</option>`).join("")}
      </select>
      <input class="search" id="asset-search" type="search" placeholder="Cari kode, nama, lokasi, atau keterangan…" value="${esc(ui.assets.search)}">
      <button class="btn" data-action="asset-reset">Reset</button>
    </div>
  </article>

  <article class="card" style="padding-top:10px">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Kode</th><th>Aset</th><th class="num">Qty</th><th>Kategori</th><th>Perolehan</th><th class="num">Nilai perolehan</th><th class="num">Umur</th><th class="num">Susut/bulan</th><th class="num">Nilai buku</th><th>Status</th></tr></thead>
        <tbody id="asset-body">${assetRowsHtml()}</tbody>
      </table>
    </div>
  </article>

  <div class="ledger-foot">
    <span class="summary" id="asset-summary">${assetSummaryText()}</span>
    <div class="actions">
      <button class="btn" data-action="asset-edit-selected"${ui.assets.selected ? "" : " disabled"}>Ubah</button>
      <button class="btn danger" data-action="asset-delete-selected"${ui.assets.selected ? "" : " disabled"}>Hapus</button>
    </div>
  </div>`;
}

/* ---------------------------------------------------------------- komponen */

function statusChip(status) {
  const tone = { Berjalan: "green", Perencanaan: "", Selesai: "gray", Ditunda: "amber", Dibatalkan: "red" }[status] ?? "";
  return `<span class="chip ${tone}">${esc(status)}</span>`;
}

function kpi(label, value, sub, tone = "") {
  return `<article class="kpi">
    <span class="kpi-label">${esc(label)}</span>
    <strong class="kpi-value ${tone}">${value}</strong>
    <span class="kpi-sub">${sub}</span>
  </article>`;
}

function periodOptions(current) {
  const items = [
    ["all", "Semua periode"],
    ["bulan", "Bulan ini"],
    ["6bulan", "6 bulan terakhir"],
    ["tahun", `Tahun ${new Date().getFullYear()}`],
  ];
  return items
    .map(([value, label]) => `<option value="${value}"${value === current ? " selected" : ""}>${label}</option>`)
    .join("");
}

function barsHtml(items) {
  if (!items.length) return `<p class="empty">Belum ada realisasi pengeluaran pada periode ini.</p>`;
  const max = Math.max(...items.map((i) => i.value), 1);
  return `<div class="bars">${items
    .map(
      (item) => `<div class="bar-row">
        <div class="bar-line">
          <span><strong>${esc(item.label)}</strong>${item.sub ? ` <small>${esc(item.sub)}</small>` : ""}</span>
          <span class="bar-value">${shortRp(item.value)}</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.max(1, (item.value / max) * 100)}%;background:${item.color}"></div></div>
      </div>`,
    )
    .join("")}</div>`;
}

function donutHtml(items, allItems, centerLabel) {
  const total = items.reduce((sum, i) => sum + i.value, 0);
  let acc = 0;
  const stops = items.map((item) => {
    const from = total ? (acc / total) * 360 : 0;
    acc += item.value;
    const to = total ? (acc / total) * 360 : 0;
    return `${item.color} ${from}deg ${to}deg`;
  });
  const ring = total ? `conic-gradient(${stops.join(",")})` : "#eef0f6";
  const legend = allItems.slice(0, 6);
  const rest = allItems.slice(6);
  return `<div class="donut-row">
    <div class="donut" style="background:${ring}">
      <div class="donut-center"><span>${esc(centerLabel)}</span><strong>${total ? shortRp(total) : "—"}</strong></div>
    </div>
    <div class="legend">
      ${legend.length
        ? legend
            .map(
              (item) => `<div class="legend-row">
                <i class="dot" style="background:${item.color}"></i>
                <span class="name" title="${esc(item.name)}">${esc(item.name)}</span>
                <span class="value">${shortRp(item.value)}</span>
              </div>`,
            )
            .join("")
        : `<span class="legend-more">Belum ada data kategori.</span>`}
      ${rest.length ? `<span class="legend-more">+${rest.length} kategori lain · ${shortRp(rest.reduce((s, i) => s + i.value, 0))}</span>` : ""}
    </div>
  </div>`;
}

function cashflowCompareBarsHtml(period = "all") {
  const groups = new Map();
  for (const row of db.cashflow || []) {
    if (!inPeriod(row.date, period)) continue;
    const name = row.category || "Lainnya";
    const entry = groups.get(name) || { name, masuk: 0, keluar: 0 };
    if (row.kind === "masuk") entry.masuk += row.amount;
    else entry.keluar += row.amount;
    groups.set(name, entry);
  }
  const items = [...groups.values()]
    .map((item) => ({ ...item, total: item.masuk + item.keluar }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);
  if (!items.length) return `<p class="empty">Belum ada transaksi pada periode ini.</p>`;
  const max = Math.max(...items.flatMap((item) => [item.masuk, item.keluar]), 1);
  const width = (value) => (value ? Math.max(1.5, (value / max) * 100) : 0);
  return `<div class="mbars-legend">
      <em><i class="dot" style="background:var(--green)"></i>Cash In</em>
      <em><i class="dot" style="background:var(--orange)"></i>Cash Out</em>
      ${groups.size > items.length ? `<em style="margin-left:auto">${items.length} kategori terbesar</em>` : ""}
    </div>
    <div class="cmp-bars">${items
      .map(
        (item) => `<div class="cmp-row" title="${esc(item.name)} — Cash In ${rp(item.masuk)} · Cash Out ${rp(item.keluar)}">
          <div class="cmp-head">
            <span class="cmp-name">${esc(item.name)}</span>
            <span class="cmp-values">${item.masuk ? `<b class="in">${shortRp(item.masuk)}</b>` : ""}${item.keluar ? `<b class="out">${shortRp(item.keluar)}</b>` : ""}</span>
          </div>
          <div class="cmp-track"><div class="cmp-fill in" style="width:${width(item.masuk)}%"></div></div>
          <div class="cmp-track"><div class="cmp-fill out" style="width:${width(item.keluar)}%"></div></div>
        </div>`,
      )
      .join("")}</div>`;
}

function cashflowChartsHtml(period, outflow, inflow) {
  const slides = [
    { title: "Komposisi Cash Out", body: donutHtml(outflow.slice(0, 7), outflow, "Cash out") },
    { title: "Komposisi Cash In", body: donutHtml(inflow.slice(0, 7), inflow, "Cash in") },
    { title: "Cash In vs Cash Out", body: cashflowCompareBarsHtml(period) },
  ];
  const active = Math.min(Math.max(ui.cashflow.chart || 0, 0), slides.length - 1);
  ui.cashflow.chart = active;
  return `<div class="chart-slider">
    <div class="chart-track" id="cashflow-chart-track" tabindex="0" aria-label="Grafik cashflow — geser atau pakai tombol panah">
      ${slides
        .map(
          (slide, index) => `<section class="chart-slide" aria-label="${esc(slide.title)} — grafik ${index + 1} dari ${slides.length}">
            <div class="card-head"><h2>${esc(slide.title)}</h2></div>
            ${slide.body}
          </section>`,
        )
        .join("")}
    </div>
    <div class="chart-dots" role="tablist" aria-label="Pilih grafik cashflow">
      ${slides
        .map(
          (slide, index) => `<button type="button" class="chart-dot${index === active ? " active" : ""}" role="tab" aria-selected="${index === active}" aria-label="${esc(slide.title)}" data-action="cashflow-chart" data-index="${index}"></button>`,
        )
        .join("")}
    </div>
  </div>`;
}

function monthlyBarsHtml(months, labels = {}) {
  if (!months.length) return `<p class="empty">Belum ada transaksi pada periode ini.</p>`;
  const inLabel = labels.in || "Masuk";
  const outLabel = labels.out || "Keluar";
  const max = Math.max(...months.flatMap((m) => [m.masuk, m.keluar]), 1);
  const height = (v) => (v <= 0 ? 0 : Math.max(2, (v / max) * 100));
  return `<div class="mbars-legend">
      <em><i class="dot" style="background:var(--green)"></i>${esc(inLabel)}</em>
      <em><i class="dot" style="background:var(--orange)"></i>${esc(outLabel)}</em>
      <em style="margin-left:auto">Nilai maks ${shortRp(max)}</em>
    </div>
    <div class="mbars">${months
      .map(
        (m) => `<div class="mbar-group">
          <div class="mbar-cols">
            <div class="mbar in" style="height:${height(m.masuk)}%" title="${esc(inLabel)} ${rp(m.masuk)}"></div>
            <div class="mbar out" style="height:${height(m.keluar)}%" title="${esc(outLabel)} ${rp(m.keluar)}"></div>
          </div>
          <span>${monthLabel(m.month)}</span>
        </div>`,
      )
      .join("")}</div>`;
}

function progressCell(part, whole) {
  if (!whole) return "—";
  const ratio = part / whole;
  return `<div class="progress-wrap">
    <div class="progress"><i class="${ratio > 1 ? "over" : ""}" style="width:${Math.min(100, Math.max(1, ratio * 100))}%"></i></div>
    <small>${pct(part, whole)}</small>
  </div>`;
}

function projectOptions(selected, withAll = false) {
  const rows = withAll ? `<option value="">Semua proyek</option>` : "";
  return rows + db.projects
    .map((p) => `<option value="${p.id}"${Number(selected) === p.id ? " selected" : ""}>${esc(p.code)} — ${esc(p.name)}</option>`)
    .join("");
}

function categoryOptions(kind, selected) {
  const list = db.categories.filter((c) => !kind || c.kind === kind);
  if (!list.length) return `<option value="">Belum ada kategori</option>`;
  return list
    .map((c) => `<option value="${c.id}"${Number(selected) === c.id ? " selected" : ""}>${esc(c.name)} · ${esc(c.grp)}</option>`)
    .join("");
}

/* -------------------------------------------------------------------- layar */

function dashKpi(label, value, sub, chart, tone = "", accent = "#0490ec") {
  return `<button type="button" class="kpi kpi-click dash-kpi" data-action="dash-chart" data-chart="${chart}" style="--kpi-accent:${accent}" title="Klik untuk melihat rincian">
    <span class="kpi-label"><span>${esc(label)}</span><i class="dash-more">Rincian</i></span>
    <strong class="kpi-value ${tone}">${value}</strong>
    <span class="kpi-sub">${sub}</span>
  </button>`;
}

function dashChartCard(chart, title, body) {
  return `<article class="card dash-chart" role="button" tabindex="0" data-action="dash-chart" data-chart="${chart}" title="Klik untuk melihat rincian">
    <div class="card-head"><h2>${esc(title)}</h2><span class="dash-hint">Klik untuk rincian →</span></div>
    ${body}
  </article>`;
}

function dashProjectsBarsHtml(rows) {
  if (!rows.length) return `<p class="empty">Belum ada proyek.</p>`;
  const max = Math.max(...rows.map((r) => r.keluar), 1);
  return `<div class="dash-proj-list">${rows
    .map((p) => {
      const ratio = p.budget ? p.keluar / p.budget : p.keluar / max;
      const over = p.budget && p.keluar > p.budget;
      return `<div class="dash-proj-row">
        <div class="bar-line">
          <span><strong>${esc(p.code)}</strong> <small>${esc(p.name)}${p.status ? ` · ${esc(p.status)}` : ""}</small></span>
          <span class="bar-value">${rp(p.keluar)}${p.budget ? ` · ${pct(p.keluar, p.budget)}` : ""}</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, Math.max(1, ratio * 100))}%;background:${over ? "var(--red)" : "var(--blue)"}"></div></div>
        <div class="dash-proj-meta">
          <span>Anggaran ${p.budget ? rp(p.budget) : "—"}</span>
          <span>Sisa ${p.budget ? rp(p.budget - p.keluar) : "—"}</span>
          <span>${p.count} trx</span>
        </div>
      </div>`;
    })
    .join("")}</div>`;
}

function dashGroupsHtml(groups) {
  const names = ["Operasional", "Investasi", "Pendanaan"];
  const total = groups.reduce((sum, g) => sum + g.keluar, 0);
  return `<div class="groups">${names
    .map((name, i) => {
      const g = groups.find((x) => x.grp === name) || { masuk: 0, keluar: 0, n: 0 };
      const color = PALETTE[i % PALETTE.length];
      return `<div class="group-block">
        <div class="group-top"><strong><i class="dot" style="background:${color}"></i> ${name}</strong><span>${rp(g.keluar)}</span></div>
        <small>${g.n} transaksi · masuk ${rp(g.masuk)} · ${total ? pct(g.keluar, total) : "—"} dari pengeluaran</small>
        <div class="progress"><i style="width:${total ? Math.max(1, (g.keluar / total) * 100) : 0}%;background:${color}"></i></div>
      </div>`;
    })
    .join("")}</div>`;
}

function dashboardView() {
  if (!db.projects.length) {
    return `<header class="page-head">
        <div><h1>Dashboard Keuangan</h1><p>Ringkasan dan kinerja proyek PT. Diande Putra Mandiri</p></div>
      </header>
      <div class="empty-state">
        <strong>Belum ada proyek</strong>
        <span>Tambahkan proyek untuk mulai mencatat anggaran dan transaksi.</span>
        <button class="btn primary" data-action="new-project">+ Proyek</button>
      </div>`;
  }

  const period = ui.period;
  const project = ui.projectId ? projectById(ui.projectId) : null;
  const pid = project ? project.id : null;
  const totals = project ? projectTotals(pid, period) : grandTotals(period);
  const budget = project ? Number(project.budget) || 0 : totals.budget;
  const spend = totals.keluar;
  const categories = categoryBreakdown(pid, period);
  const incomeCats = categoryBreakdown(pid, period, "pemasukan");
  const groups = groupBreakdown(pid, period);
  const months = monthlySeries(pid, period);
  const recent = filterTransactions({ projectId: pid, period, limit: 8 });
  const allRows = project ? [] : totals.rows;
  const ranked = [...allRows].sort((a, b) => b.keluar - a.keluar);
  const budgeted = allRows.filter((p) => p.budget > 0).length;
  const projectBars = project
    ? [{ code: project.code, name: project.name, status: project.status, budget, keluar: spend, count: totals.count }]
    : ranked;
  const meta = project ? [project.client, project.location].filter(Boolean).join(" · ") : "";
  const range = project
    ? (monthRangeLabel(project.start_date, project.end_date) === "—"
        ? monthRangeLabel(totals.first_date, totals.last_date)
        : monthRangeLabel(project.start_date, project.end_date))
    : "";

  return `
  <header class="page-head">
    <div><h1>Dashboard Keuangan</h1><p>${project ? `${esc(project.code)} · ${esc(project.name)}` : "Ringkasan lengkap seluruh proyek PT. Diande Putra Mandiri"}</p></div>
    <div class="head-actions">
      <select data-action="dash-project" aria-label="Pilih proyek">${projectOptions(project?.id ?? "", true)}</select>
      <select data-action="period" aria-label="Periode laporan">${periodOptions(period)}</select>
      ${project ? `<button class="btn" data-action="open-ledger" data-id="${project.id}">Buku kas proyek</button>` : ""}
      <button class="btn" data-action="${project ? "export-project" : "export-overview"}">Ekspor Excel</button>
      <button class="btn primary" data-action="new-transaction">+ Transaksi</button>
      ${isProjectAdmin() ? "" : `<button class="btn" data-action="new-project">+ Proyek</button>`}
    </div>
  </header>

  ${project ? `<article class="card banner">
    <div class="banner-main">
      <h2>${esc(project.name)}</h2>
      <div class="banner-chips"><span class="chip">${esc(project.code)}</span>${statusChip(project.status)}</div>
      <span class="banner-meta">${meta ? `${esc(meta)}  ·  ` : ""}Periode proyek ${esc(range)}${project.note ? `  ·  ${esc(project.note)}` : ""}</span>
    </div>
    <div class="banner-side">
      <span>Anggaran proyek</span>
      <strong>${budget ? rp(budget) : "Belum diatur"}</strong>
      ${isProjectAdmin() ? "" : `<button class="btn small" data-action="edit-project" data-id="${project.id}">${budget ? "Ubah proyek" : "Atur anggaran"}</button>`}
    </div>
  </article>` : `<article class="card dash-scope-banner">
    <div class="banner-main">
      <span class="chip">Semua proyek</span>
      <span class="banner-meta">${totals.projects} proyek · ${totals.active} berjalan · ${totals.done} selesai · ${periodLabel(period)}</span>
    </div>
    <div class="banner-side">
      <span>Total anggaran</span>
      <strong>${budget ? rp(budget) : "Belum diatur"}</strong>
    </div>
  </article>`}

  <section class="kpis dash-kpis">
    ${project
      ? `${dashKpi("Anggaran", budget ? rp(budget) : "Belum diatur", budget ? "Anggaran proyek" : "Isi lewat Atur anggaran", "budget", budget ? "" : "muted", "#0490ec")}
         ${dashKpi("Realisasi", rp(spend), `${totals.count} transaksi${budget ? ` · ${pct(spend, budget)}` : ""}`, "categories", "", "#7e238b")}
         ${dashKpi("Sisa anggaran", budget ? rp(budget - spend) : "—", budget ? "Anggaran − realisasi" : "Anggaran belum ditetapkan", "budget", budget ? (budget - spend < 0 ? "neg" : "pos") : "muted", "#6845ab")}
         ${dashKpi("Pemasukan", rp(totals.masuk), "Penerimaan tercatat", "income", "", "#103c25")}
         ${dashKpi("Saldo kas", rp(totals.net), "Pemasukan − pengeluaran", "months", totals.net < 0 ? "neg" : "pos", "#435ee5")}`
      : `${dashKpi("Proyek", totals.projects, `${totals.active} berjalan · ${totals.done} selesai`, "projects", "", "#0490ec")}
         ${dashKpi("Total anggaran", budget ? rp(budget) : "—", budget ? `${budgeted} dari ${totals.projects} proyek dianggarkan` : "Belum ada anggaran proyek", "budget", budget ? "" : "muted", "#6845ab")}
         ${dashKpi("Realisasi pengeluaran", rp(spend), `${totals.count} transaksi · ${periodLabel(period).toLowerCase()}`, "categories", "", "#7e238b")}
         ${dashKpi("Pemasukan", rp(totals.masuk), "Penerimaan tercatat", "income", "", "#103c25")}
         ${dashKpi("Saldo kas", rp(totals.net), "Pemasukan − pengeluaran", "months", totals.net < 0 ? "neg" : "pos", "#435ee5")}`}
  </section>

  <section class="dash-grid dash-grid-3-2">
    ${dashChartCard("months", "Arus Kas Bulanan", monthlyBarsHtml(months))}
    ${dashChartCard("categories", "Komposisi Biaya", donutHtml(
      categories.slice(0, 7).map((c) => ({ name: c.name, value: c.total, color: c.color })),
      categories.map((c) => ({ name: c.name, value: c.total, color: c.color })),
      "Pengeluaran",
    ))}
  </section>

  <section class="dash-grid dash-grid-2">
    ${dashChartCard("groups", "Kelompok Arus Kas", dashGroupsHtml(groups))}
    ${dashChartCard("income", "Komposisi Pemasukan", donutHtml(
      incomeCats.slice(0, 7).map((c) => ({ name: c.name, value: c.total, color: c.color })),
      incomeCats.map((c) => ({ name: c.name, value: c.total, color: c.color })),
      "Pemasukan",
    ))}
  </section>

  ${dashChartCard("projects", project ? "Serapan Anggaran Proyek" : "Serapan Anggaran per Proyek", dashProjectsBarsHtml(projectBars))}

  ${project ? `<article class="card">
    <div class="card-head"><h2>Rincian per Kategori</h2></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Kategori</th><th>Kelompok</th><th class="num">Trx</th><th class="num">Total</th><th>Porsi</th></tr></thead>
        <tbody>
          ${categories.length
            ? categories
                .map(
                  (c) => `<tr>
                    <td><i class="dot" style="background:${c.color}"></i> ${esc(c.name)}</td>
                    <td>${esc(c.grp)}</td>
                    <td class="num">${c.n}</td>
                    <td class="num">${rp(c.total)}</td>
                    <td>${progressCell(c.total, spend)}</td>
                  </tr>`,
                )
                .join("")
            : `<tr><td colspan="5"><p class="empty">Belum ada pengeluaran pada periode ini.</p></td></tr>`}
          <tr>
            <td class="strong">Total pengeluaran</td><td></td>
            <td class="num strong">${categories.reduce((sum, c) => sum + c.n, 0)}</td>
            <td class="num strong">${rp(spend)}</td><td></td>
          </tr>
        </tbody>
      </table>
    </div>
  </article>` : `<article class="card">
    <div class="card-head"><h2>Kinerja Proyek</h2><span class="legend-more">Klik baris untuk membuka dashboard proyek</span></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Proyek</th><th>Status</th><th class="num">Anggaran</th><th class="num">Realisasi</th><th class="num">Sisa</th><th>Serapan</th><th class="num">Trx</th></tr></thead>
        <tbody>
          ${totals.rows.length
            ? totals.rows
                .map(
                  (p) => `<tr class="clickable" data-action="open-project" data-id="${p.id}">
                    <td class="strong">${esc(p.name)}</td>
                    <td>${statusChip(p.status)}</td>
                    <td class="num">${p.budget ? rp(p.budget) : "—"}</td>
                    <td class="num">${rp(p.keluar)}</td>
                    <td class="num ${p.budget && p.sisa < 0 ? "amount neg" : ""}">${p.budget ? rp(p.sisa) : "—"}</td>
                    <td>${p.budget ? progressCell(p.keluar, p.budget) : "—"}</td>
                    <td class="num">${p.count}</td>
                  </tr>`,
                )
                .join("")
            : `<tr><td colspan="7"><p class="empty">Belum ada proyek. Tambahkan proyek untuk mulai mencatat.</p></td></tr>`}
        </tbody>
      </table>
    </div>
  </article>`}

  <article class="card">
    <div class="card-head"><h2>Transaksi Terbaru</h2></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Tanggal</th><th>Kode proyek</th>${project ? "" : "<th>Proyek</th>"}<th>Kategori</th><th>Keterangan</th><th>Jenis</th><th class="num">Nominal</th><th class="num">Aksi</th></tr></thead>
        <tbody>
          ${recent.length
            ? recent
                .map(
                  (t) => `<tr${project ? "" : ` class="clickable" data-action="open-project" data-id="${t.project_id}"`}>
                    <td>${fmtDate(t.date)}</td>
                    <td>${esc(t.project_code || "—")}</td>
                    ${project ? "" : `<td>${esc(t.project)}</td>`}
                    <td>${esc(t.category)}</td>
                    <td>${esc(t.description || "—")}</td>
                    <td>${t.kind === "pemasukan" ? "Pemasukan" : "Pengeluaran"}</td>
                    <td class="num amount ${t.kind === "pemasukan" ? "pos" : "neg"}">${rp(t.kind === "pemasukan" ? t.amount : -t.amount)}</td>
                    <td class="num"><button type="button" class="btn small" data-action="edit-transaction" data-id="${t.id}" title="Ubah transaksi">Ubah</button></td>
                  </tr>`,
                )
                .join("")
            : `<tr><td colspan="${project ? 7 : 8}"><p class="empty">Belum ada transaksi pada periode ini.</p></td></tr>`}
        </tbody>
      </table>
    </div>
  </article>`;
}

/* ------------------------------------------------- rincian popup dashboard */

function openDashDetail(type) {
  const period = ui.period;
  const project = ui.projectId ? projectById(ui.projectId) : null;
  const pid = project ? project.id : null;
  const scope = project ? `${project.code} · ${project.name}` : "Semua proyek";
  const rows = filterTransactions({ projectId: pid, period });
  const titles = {
    months: "Arus Kas Bulanan",
    categories: "Rincian Komposisi Biaya",
    projects: "Serapan Anggaran per Proyek",
    groups: "Rincian Kelompok Arus Kas",
    income: "Rincian Pemasukan",
    budget: "Rincian Anggaran",
  };
  const totalRow = (cols) => `<tr class="dash-total-row">${cols}</tr>`;
  const emptyRow = (cols, text) => `<tr><td colspan="${cols}"><p class="empty">${esc(text)}</p></td></tr>`;
  let body = `<p class="empty">Rincian belum tersedia.</p>`;

  if (type === "months") {
    const months = monthlySeries(pid, period);
    const per = new Map();
    for (const t of rows) {
      const m = String(t.date || "").slice(0, 7);
      if (!m) continue;
      const entry = per.get(m) || { n: 0 };
      entry.n += 1;
      per.set(m, entry);
    }
    const totalIn = months.reduce((s, m) => s + m.masuk, 0);
    const totalOut = months.reduce((s, m) => s + m.keluar, 0);
    body = months.length
      ? `<div class="dash-detail-chart">${monthlyBarsHtml(months)}</div>
         <div class="table-wrap"><table>
           <thead><tr><th>Bulan</th><th class="num">Trx</th><th class="num">Masuk</th><th class="num">Keluar</th><th class="num">Selisih</th></tr></thead>
           <tbody>
             ${months.map((m) => `<tr>
               <td class="strong">${monthLabel(m.month)}</td>
               <td class="num">${per.get(m.month)?.n || 0}</td>
               <td class="num amount pos">${rp(m.masuk)}</td>
               <td class="num amount neg">${rp(m.keluar)}</td>
               <td class="num ${m.masuk - m.keluar < 0 ? "amount neg" : "amount pos"}">${rp(m.masuk - m.keluar)}</td>
             </tr>`).join("")}
             ${totalRow(`<td class="strong">Total</td><td class="num strong">${rows.length}</td><td class="num strong">${rp(totalIn)}</td><td class="num strong">${rp(totalOut)}</td><td class="num strong">${rp(totalIn - totalOut)}</td>`)}
           </tbody>
         </table></div>`
      : `<p class="empty">Belum ada transaksi pada periode ini.</p>`;
  }

  if (type === "categories") {
    const categories = categoryBreakdown(pid, period);
    const spend = categories.reduce((s, c) => s + c.total, 0);
    const top = rows.filter((t) => t.kind === "pengeluaran").sort((a, b) => b.amount - a.amount).slice(0, 10);
    body = categories.length
      ? `<div class="dash-detail-chart">${donutHtml(
          categories.slice(0, 7).map((c) => ({ name: c.name, value: c.total, color: c.color })),
          categories.map((c) => ({ name: c.name, value: c.total, color: c.color })),
          "Pengeluaran",
        )}</div>
         <div class="table-wrap"><table>
           <thead><tr><th>Kategori</th><th>Kelompok</th><th class="num">Trx</th><th class="num">Total</th><th class="num">Porsi</th></tr></thead>
           <tbody>
             ${categories.map((c) => `<tr>
               <td class="strong"><i class="dot" style="background:${c.color}"></i> ${esc(c.name)}</td>
               <td>${esc(c.grp)}</td>
               <td class="num">${c.n}</td>
               <td class="num">${rp(c.total)}</td>
               <td class="num">${pct(c.total, spend)}</td>
             </tr>`).join("")}
             ${totalRow(`<td class="strong">Total pengeluaran</td><td></td><td class="num strong">${categories.reduce((s, c) => s + c.n, 0)}</td><td class="num strong">${rp(spend)}</td><td class="num strong">100%</td>`)}
           </tbody>
         </table></div>
         ${top.length ? `<div class="dash-detail-sub">Transaksi pengeluaran terbesar</div>
         <div class="table-wrap"><table>
           <thead><tr><th>Tanggal</th>${project ? "" : "<th>Proyek</th>"}<th>Kategori</th><th>Keterangan</th><th class="num">Nominal</th></tr></thead>
           <tbody>
             ${top.map((t) => `<tr>
               <td>${fmtDate(t.date)}</td>
               ${project ? "" : `<td>${esc(t.project_code || t.project || "—")}</td>`}
               <td>${esc(t.category)}</td>
               <td>${esc(t.description || "—")}</td>
               <td class="num amount neg">${rp(-t.amount)}</td>
             </tr>`).join("")}
           </tbody>
         </table></div>` : ""}`
      : `<p class="empty">Belum ada pengeluaran pada periode ini.</p>`;
  }

  if (type === "income") {
    const cats = categoryBreakdown(pid, period, "pemasukan");
    const total = cats.reduce((s, c) => s + c.total, 0);
    const top = rows.filter((t) => t.kind === "pemasukan").sort((a, b) => b.amount - a.amount).slice(0, 10);
    body = cats.length
      ? `<div class="dash-detail-chart">${donutHtml(
          cats.slice(0, 7).map((c) => ({ name: c.name, value: c.total, color: c.color })),
          cats.map((c) => ({ name: c.name, value: c.total, color: c.color })),
          "Pemasukan",
        )}</div>
         <div class="table-wrap"><table>
           <thead><tr><th>Kategori</th><th>Kelompok</th><th class="num">Trx</th><th class="num">Total</th><th class="num">Porsi</th></tr></thead>
           <tbody>
             ${cats.map((c) => `<tr>
               <td class="strong"><i class="dot" style="background:${c.color}"></i> ${esc(c.name)}</td>
               <td>${esc(c.grp)}</td>
               <td class="num">${c.n}</td>
               <td class="num">${rp(c.total)}</td>
               <td class="num">${pct(c.total, total)}</td>
             </tr>`).join("")}
             ${totalRow(`<td class="strong">Total pemasukan</td><td></td><td class="num strong">${cats.reduce((s, c) => s + c.n, 0)}</td><td class="num strong">${rp(total)}</td><td class="num strong">100%</td>`)}
           </tbody>
         </table></div>
         ${top.length ? `<div class="dash-detail-sub">Transaksi pemasukan terbesar</div>
         <div class="table-wrap"><table>
           <thead><tr><th>Tanggal</th>${project ? "" : "<th>Proyek</th>"}<th>Kategori</th><th>Keterangan</th><th class="num">Nominal</th></tr></thead>
           <tbody>
             ${top.map((t) => `<tr>
               <td>${fmtDate(t.date)}</td>
               ${project ? "" : `<td>${esc(t.project_code || t.project || "—")}</td>`}
               <td>${esc(t.category)}</td>
               <td>${esc(t.description || "—")}</td>
               <td class="num amount pos">${rp(t.amount)}</td>
             </tr>`).join("")}
           </tbody>
         </table></div>` : ""}`
      : `<p class="empty">Belum ada pemasukan pada periode ini.</p>`;
  }

  if (type === "groups") {
    const groups = groupBreakdown(pid, period);
    const total = groups.reduce((s, g) => s + g.keluar, 0);
    const byGroup = new Map();
    for (const t of rows) {
      if (!t.grp || t.grp === "—") continue;
      const entry = byGroup.get(t.grp) || new Map();
      const cat = entry.get(t.category) || { name: t.category, color: t.color, keluar: 0, masuk: 0, n: 0 };
      if (t.kind === "pemasukan") cat.masuk += t.amount;
      else cat.keluar += t.amount;
      cat.n += 1;
      entry.set(t.category, cat);
      byGroup.set(t.grp, entry);
    }
    body = groups.length
      ? `<div class="dash-detail-chart">${dashGroupsHtml(groups)}</div>
         <div class="table-wrap"><table>
           <thead><tr><th>Kelompok</th><th class="num">Masuk</th><th class="num">Keluar</th><th class="num">Selisih</th><th class="num">Trx</th><th class="num">Porsi</th></tr></thead>
           <tbody>
             ${["Operasional", "Investasi", "Pendanaan", ...groups.map((g) => g.grp).filter((n) => !["Operasional", "Investasi", "Pendanaan"].includes(n))]
               .filter((name, i, arr) => arr.indexOf(name) === i)
               .map((name) => {
                 const g = groups.find((x) => x.grp === name) || { masuk: 0, keluar: 0, n: 0 };
                 return `<tr>
                   <td class="strong">${esc(name)}</td>
                   <td class="num">${rp(g.masuk)}</td>
                   <td class="num">${rp(g.keluar)}</td>
                   <td class="num ${g.masuk - g.keluar < 0 ? "amount neg" : "amount pos"}">${rp(g.masuk - g.keluar)}</td>
                   <td class="num">${g.n}</td>
                   <td class="num">${total ? pct(g.keluar, total) : "—"}</td>
                 </tr>`;
               })
               .join("")}
           </tbody>
         </table></div>
         ${[...byGroup.entries()].map(([grp, cats]) => `<div class="dash-detail-sub">${esc(grp)}</div>
           <div class="table-wrap"><table>
             <thead><tr><th>Kategori</th><th class="num">Trx</th><th class="num">Masuk</th><th class="num">Keluar</th></tr></thead>
             <tbody>
               ${[...cats.values()].sort((a, b) => b.keluar - a.keluar).map((c) => `<tr>
                 <td><i class="dot" style="background:${c.color}"></i> ${esc(c.name)}</td>
                 <td class="num">${c.n}</td>
                 <td class="num">${rp(c.masuk)}</td>
                 <td class="num">${rp(c.keluar)}</td>
               </tr>`).join("")}
             </tbody>
           </table></div>`).join("")}`
      : `<p class="empty">Belum ada transaksi pada periode ini.</p>`;
  }

  if (type === "projects") {
    const all = allProjectsSummary(period);
    const totalBudget = all.reduce((s, p) => s + p.budget, 0);
    const totalKeluar = all.reduce((s, p) => s + p.keluar, 0);
    body = all.length
      ? `<div class="table-wrap"><table>
          <thead><tr><th>Proyek</th><th>Status</th><th class="num">Anggaran</th><th class="num">Realisasi</th><th class="num">Sisa</th><th class="num">Serapan</th><th class="num">Trx</th></tr></thead>
          <tbody>
            ${all.map((p) => `<tr${project && p.id === project.id ? ' class="selected"' : ""}>
              <td class="strong">${esc(p.name)} <small>${esc(p.code)}</small></td>
              <td>${statusChip(p.status)}</td>
              <td class="num">${p.budget ? rp(p.budget) : "—"}</td>
              <td class="num">${rp(p.keluar)}</td>
              <td class="num ${p.budget && p.sisa < 0 ? "amount neg" : ""}">${p.budget ? rp(p.sisa) : "—"}</td>
              <td class="num">${p.serapan !== null ? pct(p.keluar, p.budget) : "—"}</td>
              <td class="num">${p.count}</td>
            </tr>`).join("")}
            ${totalRow(`<td class="strong">Total</td><td></td><td class="num strong">${rp(totalBudget)}</td><td class="num strong">${rp(totalKeluar)}</td><td class="num strong">${rp(totalBudget - totalKeluar)}</td><td class="num strong">${totalBudget ? pct(totalKeluar, totalBudget) : "—"}</td><td class="num strong">${all.reduce((s, p) => s + p.count, 0)}</td>`)}
          </tbody>
        </table></div>`
      : `<p class="empty">Belum ada proyek.</p>`;
  }

  if (type === "budget") {
    const all = (project ? allProjectsSummary(period).filter((p) => p.id === project.id) : allProjectsSummary(period));
    const totalBudget = all.reduce((s, p) => s + p.budget, 0);
    const totalKeluar = all.reduce((s, p) => s + p.keluar, 0);
    body = all.length
      ? `<div class="table-wrap"><table>
          <thead><tr><th>Proyek</th><th class="num">Anggaran</th><th class="num">Realisasi</th><th class="num">Sisa</th><th>Serapan</th></tr></thead>
          <tbody>
            ${all.map((p) => `<tr>
              <td class="strong">${esc(p.name)} <small>${esc(p.code)}</small></td>
              <td class="num">${p.budget ? rp(p.budget) : "Belum diatur"}</td>
              <td class="num">${rp(p.keluar)}</td>
              <td class="num ${p.budget && p.sisa < 0 ? "amount neg" : ""}">${p.budget ? rp(p.sisa) : "—"}</td>
              <td>${p.budget ? progressCell(p.keluar, p.budget) : "—"}</td>
            </tr>`).join("")}
            ${totalRow(`<td class="strong">Total</td><td class="num strong">${rp(totalBudget)}</td><td class="num strong">${rp(totalKeluar)}</td><td class="num strong">${rp(totalBudget - totalKeluar)}</td><td>${totalBudget ? progressCell(totalKeluar, totalBudget) : "—"}</td>`)}
          </tbody>
        </table></div>
        ${totalBudget ? "" : `<p class="empty">Belum ada proyek yang memiliki anggaran.</p>`}`
      : `<p class="empty">Belum ada proyek.</p>`;
  }

  const form = showModal({
    title: titles[type] || "Rincian",
    subtitle: `${scope} · ${periodLabel(period)}`,
    body: `<div class="dash-detail">${body}</div>`,
    submit: "Tutup",
    onSubmit: async () => {},
  });
  form.classList.add("modal-card-wide");
  form.querySelector("[data-cancel]")?.remove();
}

/* ------------------------------------------------------------------ buku kas */

function ledgerHasCustomRange() {
  return Boolean(ui.ledger.dateFrom || ui.ledger.dateTo);
}

function ledgerPeriodLabel() {
  const { dateFrom, dateTo } = ui.ledger;
  if (dateFrom && dateTo) return `${fmtDate(dateFrom)} – ${fmtDate(dateTo)}`;
  if (dateFrom) return `Sejak ${fmtDate(dateFrom)}`;
  if (dateTo) return `Sampai ${fmtDate(dateTo)}`;
  return periodLabel(ui.ledger.period);
}

/* Buku Kas Proyek hanya menyajikan transaksi yang kode proyeknya sesuai proyeknya (mis. BPK).
   Kode yang tertulis di transaksi (t.project_code) dipakai apa adanya, jadi kalau entri sudah
   diubah kodenya, entri itu tidak lagi muncul di buku kas proyek ini. */
function ledgerRows() {
  const custom = ledgerHasCustomRange();
  return filterTransactions({
    projectId: ui.ledger.projectId,
    categoryId: ui.ledger.categoryId,
    kind: ui.ledger.kind,
    period: custom ? "all" : ui.ledger.period,
    dateFrom: ui.ledger.dateFrom,
    dateTo: ui.ledger.dateTo,
    search: ui.ledger.search,
  }).filter((t) => {
    const project = projectById(t.project_id);
    const code = shortProjectCode(project);
    if (!code) return true;
    if (!String(t.project_code || "").trim()) return true;
    return String(t.project_code).toUpperCase() === code;
  });
}

function ledgerRowsHtml() {
  const rows = ledgerRows();
  const scoped = Boolean(ui.ledger.projectId);
  if (!rows.length) {
    return `<tr><td colspan="9"><p class="empty">Tidak ada transaksi yang cocok dengan filter.</p></td></tr>`;
  }
  return rows
    .map((t) => {
      const source = t.cashflow_id
        ? (db.cashflow || []).find((row) => Number(row.id) === Number(t.cashflow_id))
        : null;
      const journalId = source ? source.journal_id : undefined;
      return `<tr class="clickable${ui.ledger.selected === t.id ? " selected" : ""}" data-action="select-transaction" data-id="${t.id}">
        <td>${fmtDate(t.date)}</td>
        <td>${esc(t.cash_code || "—")}</td>
        <td>${esc(t.project_code || "—")}</td>
        <td><i class="dot" style="background:${t.color}"></i> ${esc(t.category)}</td>
        <td>${esc(t.description || "—")}</td>
        <td>${t.kind === "pemasukan" ? "Pemasukan" : "Pengeluaran"}</td>
        <td class="num amount ${t.kind === "pemasukan" ? "pos" : "neg"}">${rp(t.kind === "pemasukan" ? t.amount : -t.amount)}</td>
        <td>${esc(t.ref || "—")}</td>
        <td class="num">${journalId !== undefined ? `<button type="button" class="btn small" data-action="view-journal" data-id="${journalId}" title="Transaksi dari jurnal — ubah lewat menu Jurnal">Jurnal</button>` : `<button type="button" class="btn small" data-action="edit-transaction" data-id="${t.id}" title="Ubah transaksi">Ubah</button>`}</td>
      </tr>`;
    })
    .join("");
}

function ledgerSummaryHtml() {
  const rows = ledgerRows();
  const masuk = rows.filter((t) => t.kind === "pemasukan").reduce((sum, t) => sum + t.amount, 0);
  const keluar = rows.filter((t) => t.kind === "pengeluaran").reduce((sum, t) => sum + t.amount, 0);
  return `${rows.length} transaksi · Pengeluaran ${rp(keluar)} · Pemasukan ${rp(masuk)} · Saldo ${rp(masuk - keluar)} (${ledgerPeriodLabel()})`;
}

/* Komposisi pengeluaran per kategori untuk baris buku kas yang sedang tampil. */
function ledgerCategoryBreakdown(rows = ledgerRows()) {
  const groups = new Map();
  for (const row of rows) {
    if (row.kind !== "pengeluaran") continue;
    const key = row.category || "—";
    const entry = groups.get(key) || { name: key, color: row.color || PALETTE[0], n: 0, total: 0 };
    entry.n += 1;
    entry.total += Number(row.amount) || 0;
    groups.set(key, entry);
  }
  return [...groups.values()].sort((a, b) => b.total - a.total);
}

/* Popup charts komposisi kategori, urut dari pengeluaran terbesar ke terkecil. */
function openLedgerCategoryChart() {
  const project = ui.ledger.projectId ? projectById(ui.ledger.projectId) : null;
  const categories = ledgerCategoryBreakdown();
  const total = categories.reduce((sum, c) => sum + c.total, 0);
  const body = categories.length
    ? `<div class="category-chart">
        ${donutHtml(
          categories.slice(0, 7).map((c) => ({ name: c.name, value: c.total, color: c.color })),
          categories.map((c) => ({ name: c.name, value: c.total, color: c.color })),
          "Pengeluaran",
        )}
        <div class="groups">
          ${categories
            .map(
              (c) => `<div class="group-block">
                <div class="group-top">
                  <strong><i class="dot" style="background:${c.color}"></i> ${esc(c.name)}</strong>
                  <span>${rp(c.total)} · ${pct(c.total, total)}</span>
                </div>
                <small>${c.n} transaksi</small>
                <div class="progress"><i style="width:${total ? Math.max(1, (c.total / total) * 100) : 0}%; background:${c.color}"></i></div>
              </div>`,
            )
            .join("")}
        </div>
      </div>`
    : `<p class="modal-text">Belum ada pengeluaran pada filter yang dipilih.</p>`;
  const form = showModal({
    title: "Komposisi Kategori",
    subtitle: `${project ? `${project.code} · ${project.name}` : "Semua proyek"} · ${ledgerPeriodLabel()} · diurutkan dari pengeluaran terbesar ke terkecil.`,
    body,
    submit: "Tutup",
    onSubmit: async () => {},
  });
  form.classList.add("modal-card-wide");
  form.querySelector("[data-cancel]").hidden = true;
}

function ledgerView() {
  const project = ui.ledger.projectId ? projectById(ui.ledger.projectId) : null;
  const scoped = Boolean(project);
  const rows = ledgerRows();
  const categories = ledgerCategoryBreakdown(rows);
  const spendRows = rows.filter((t) => t.kind === "pengeluaran");
  const spend = spendRows.reduce((sum, t) => sum + t.amount, 0);
  const budget = scoped
    ? Number(project.budget) || 0
    : db.projects.reduce((sum, p) => sum + (Number(p.budget) || 0), 0);
  const topCategory = categories[0] || null;
  return `
  <header class="page-head">
    <div>
      <h1>Buku Kas Proyek</h1>
      <p>${scoped ? `${esc(project.code)} · ${esc(project.name)} — transaksi khusus proyek ini` : "Seluruh transaksi lintas proyek — terpisah dari cashflow perusahaan"}</p>
    </div>
    <div class="head-actions">
      ${scoped ? `<button class="btn" data-action="ledger-scope-clear">← Semua proyek</button>` : ""}
      <button class="btn" data-action="export-ledger-coa">Ekspor Buku Kas (COA)</button>
      <button class="btn" data-action="export-ledger">Ekspor Excel</button>
      <button class="btn primary" data-action="new-transaction">+ Transaksi</button>
    </div>
  </header>

  <section class="kpis compact ledger-kpis">
    ${kpi(
      "Total anggaran",
      budget ? rp(budget) : "Belum diatur",
      scoped ? (budget ? `${esc(project.code)} · dari Master Proyek` : "Isi anggaran di Master Proyek") : `${db.projects.length} proyek`,
      budget ? "" : "muted",
    )}
    ${kpi(
      "Realisasi pengeluaran",
      rp(spend),
      `${spendRows.length} transaksi pengeluaran${budget ? ` · ${pct(spend, budget)} dari anggaran` : ""}`,
      budget && spend > budget ? "neg" : "",
    )}
    <button type="button" class="kpi kpi-click" data-action="ledger-category-chart" title="Klik untuk melihat charts komposisi kategori">
      <span class="kpi-label">Komposisi kategori</span>
      <strong class="kpi-value">${categories.length ? `${categories.length} kategori` : "—"}</strong>
      <span class="kpi-sub">${topCategory ? `Terbesar: ${esc(topCategory.name)} · ${rp(topCategory.total)} — klik untuk lihat charts` : "Belum ada pengeluaran pada filter ini"}</span>
    </button>
  </section>

  <article class="card">
    <div class="filters">
      ${scoped ? "" : `<select data-action="ledger-project" aria-label="Filter proyek">${projectOptions(ui.ledger.projectId, true)}</select>`}
      <select data-action="ledger-category" aria-label="Filter kategori">
        <option value="">Semua kategori</option>
        ${db.categories.map((c) => `<option value="${c.id}"${Number(ui.ledger.categoryId) === c.id ? " selected" : ""}>${esc(c.name)}</option>`).join("")}
      </select>
      <select data-action="ledger-kind" aria-label="Filter jenis">
        <option value="">Semua jenis</option>
        <option value="pengeluaran"${ui.ledger.kind === "pengeluaran" ? " selected" : ""}>Pengeluaran</option>
        <option value="pemasukan"${ui.ledger.kind === "pemasukan" ? " selected" : ""}>Pemasukan</option>
      </select>
      <select data-action="ledger-period" aria-label="Filter periode">${periodOptions(ui.ledger.period)}</select>
      <label class="date-field"><span>Dari</span><input type="date" data-action="ledger-date-from" aria-label="Dari tanggal" value="${esc(ui.ledger.dateFrom)}"></label>
      <label class="date-field"><span>Sampai</span><input type="date" data-action="ledger-date-to" aria-label="Sampai tanggal" value="${esc(ui.ledger.dateTo)}"></label>
      <input class="search" id="ledger-search" type="search" placeholder="Cari keterangan, kategori, atau referensi…" value="${esc(ui.ledger.search)}">
      <button class="btn" data-action="ledger-reset">Reset</button>
    </div>
  </article>

  <article class="card" style="padding-top:10px">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Tanggal</th><th>Kode Kas</th><th>Kode Proyek</th><th>Kategori</th><th>Keterangan</th><th>Jenis</th><th class="num">Nominal</th><th>Referensi</th><th class="num">Aksi</th></tr></thead>
        <tbody id="ledger-body">${ledgerRowsHtml()}</tbody>
      </table>
    </div>
  </article>

  <div class="ledger-foot">
    <span class="summary" id="ledger-summary">${ledgerSummaryHtml()}</span>
    <div class="actions">
      <button class="btn" data-action="edit-selected"${ui.ledger.selected ? "" : " disabled"}>Ubah</button>
      ${isProjectAdmin() ? "" : `<button class="btn danger" data-action="delete-selected"${ui.ledger.selected ? "" : " disabled"}>Hapus</button>`}
    </div>
  </div>`;
}

/* ------------------------------------------------------------ master proyek */

function projectsView() {
  const rows = allProjectsSummary("all");
  const totalBudget = rows.reduce((sum, p) => sum + p.budget, 0);
  const totalSpend = rows.reduce((sum, p) => sum + p.keluar, 0);
  return `
  <header class="page-head">
    <div><h1>Master Proyek</h1><p>Daftar proyek DPM beserta anggaran dan serapannya</p></div>
    <div class="head-actions">
      <button class="btn" data-action="open-project" data-id="${ui.projectSelected ?? ""}"${ui.projectSelected ? "" : " disabled"}>Buka dashboard</button>
      ${isProjectAdmin()
        ? ""
        : `<button class="btn" data-action="edit-project" data-id="${ui.projectSelected ?? ""}"${ui.projectSelected ? "" : " disabled"}>Ubah</button>
           <button class="btn danger" data-action="delete-project" data-id="${ui.projectSelected ?? ""}"${ui.projectSelected ? "" : " disabled"}>Hapus</button>
           <button class="btn primary" data-action="new-project">+ Proyek</button>`}
    </div>
  </header>

  <article class="card">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Kode</th><th>Proyek</th><th>Klien</th><th>Status</th><th>Periode</th><th class="num">Anggaran</th><th class="num">Realisasi</th><th class="num">Serapan</th><th class="num">Trx</th></tr></thead>
        <tbody>
          ${rows.length
            ? rows
                .map((p) => {
                  const project = projectById(p.id);
                  return `<tr class="clickable${ui.projectSelected === p.id ? " selected" : ""}" data-action="select-project-row" data-id="${p.id}">
                    <td>${esc(p.code)}</td>
                    <td class="strong">${esc(p.name)}</td>
                    <td>${esc(p.client || "—")}</td>
                    <td>${statusChip(p.status)}</td>
                    <td>${monthRangeLabel(project.start_date, project.end_date)}</td>
                    <td class="num">${p.budget ? rp(p.budget) : "—"}</td>
                    <td class="num">${rp(p.keluar)}</td>
                    <td class="num ${p.budget && p.keluar > p.budget ? "amount neg" : ""}">${p.budget ? pct(p.keluar, p.budget) : "—"}</td>
                    <td class="num">${p.count}</td>
                  </tr>`;
                })
                .join("")
            : `<tr><td colspan="9"><p class="empty">Belum ada proyek. Tambahkan proyek pertama lewat tombol + Proyek.</p></td></tr>`}
        </tbody>
      </table>
    </div>
  </article>

  <p class="ledger-foot"><span class="summary">${rows.length} proyek · Anggaran ${rp(totalBudget)} · Realisasi ${rp(totalSpend)}</span></p>`;
}

/* ---------------------------------------------------------------- kategori */

function categoryGroups() {
  return [...db.categories].sort(
    (a, b) =>
      (GROUP_ORDER[a.grp] ?? 3) - (GROUP_ORDER[b.grp] ?? 3) ||
      (a.kind === "pengeluaran" ? 0 : 1) - (b.kind === "pengeluaran" ? 0 : 1) ||
      (a.sort ?? 0) - (b.sort ?? 0) ||
      a.name.localeCompare(b.name, "id", { sensitivity: "base" }),
  );
}

function categoriesView() {
  const rows = categoryGroups();
  const usage = new Map();
  for (const t of db.transactions) {
    const entry = usage.get(t.category_id) || { n: 0, total: 0 };
    entry.n += 1;
    entry.total += t.amount;
    usage.set(t.category_id, entry);
  }
  const totalSpend = rows
    .filter((c) => c.kind === "pengeluaran")
    .reduce((sum, c) => sum + (usage.get(c.id)?.total || 0), 0);
  const totalAll = db.transactions.reduce((sum, t) => sum + t.amount, 0);

  return `
  <header class="page-head">
    <div><h1>Kategori Biaya</h1><p>Kategori dan kelompok arus kas yang dipakai seluruh proyek</p></div>
    <div class="head-actions">
      <button class="btn" data-action="edit-category" data-id="${ui.categorySelected ?? ""}"${ui.categorySelected ? "" : " disabled"}>Ubah</button>
      <button class="btn danger" data-action="delete-category" data-id="${ui.categorySelected ?? ""}"${ui.categorySelected ? "" : " disabled"}>Hapus</button>
      <button class="btn primary" data-action="new-category">+ Kategori</button>
    </div>
  </header>

  <article class="card">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Kategori</th><th>Kelompok</th><th>Jenis</th><th class="num">Transaksi</th><th class="num">Total</th><th class="num">Porsi</th></tr></thead>
        <tbody>
          ${rows
            .map((c) => {
              const used = usage.get(c.id);
              const share = used && c.kind === "pengeluaran" ? pct(used.total, totalSpend) : "—";
              return `<tr class="clickable${ui.categorySelected === c.id ? " selected" : ""}" data-action="select-category" data-id="${c.id}">
                <td class="strong"><i class="dot" style="background:${c.color}"></i> ${esc(c.name)}</td>
                <td>${esc(c.grp)}</td>
                <td>${c.kind === "pemasukan" ? "Pemasukan" : "Pengeluaran"}</td>
                <td class="num">${used ? used.n : 0}</td>
                <td class="num">${used ? rp(used.total) : "—"}</td>
                <td class="num">${share}</td>
              </tr>`;
            })
            .join("")}
        </tbody>
      </table>
    </div>
  </article>

  <p class="ledger-foot"><span class="summary">${rows.length} kategori · Total pengeluaran tercatat ${rp(totalSpend)} · Total transaksi ${rp(totalAll)}</span></p>`;
}

/* --------------------------------------------------------------- kode kas */

function cashCodesRows() {
  return [...(db.cash_codes || [])].sort((a, b) =>
    String(a.code || "").localeCompare(String(b.code || ""), "id", { sensitivity: "base" }),
  );
}

function cashCodesView() {
  const rows = cashCodesRows();
  const count = (list, code) => {
    const key = String(code || "").toLowerCase();
    return list.filter((row) => String(row.cash_code || "").toLowerCase() === key).length;
  };
  /* Debit = uang masuk, kredit = uang keluar. Transaksi proyek hasil sinkron
     (punya cashflow_id) tidak dihitung dua kali karena sudah ada di cashflow. */
  const flow = (row) => {
    const key = String(row.code || "").toLowerCase();
    const total = { debit: 0, kredit: 0, saldo: 0 };
    for (const item of db.cashflow || []) {
      if (String(item.cash_code || "").toLowerCase() !== key) continue;
      if (item.kind === "masuk") total.debit += Number(item.amount) || 0;
      else total.kredit += Number(item.amount) || 0;
    }
    for (const item of db.transactions || []) {
      if (item.cashflow_id) continue;
      if (String(item.cash_code || "").toLowerCase() !== key) continue;
      if (item.kind === "pemasukan") total.debit += Number(item.amount) || 0;
      else total.kredit += Number(item.amount) || 0;
    }
    total.saldo = (Number(row.opening_balance) || 0) + total.debit - total.kredit;
    return total;
  };
  const selected = rows.find((row) => row.id === ui.cashCodeSelected) || null;

  return `
  <header class="page-head">
    <div><h1>Kode Kas</h1><p>Master kode kas perusahaan — di luar modul proyek, dipakai di cashflow perusahaan dan buku kas proyek</p></div>
    <div class="head-actions">
      <button class="btn" data-action="edit-cash-code" data-id="${selected ? selected.id : ""}"${selected ? "" : " disabled"}>Ubah</button>
      <button class="btn danger" data-action="delete-cash-code" data-id="${selected ? selected.id : ""}"${selected ? "" : " disabled"}>Hapus</button>
      <button class="btn primary" data-action="new-cash-code">+ Kode Kas</button>
    </div>
  </header>

  <article class="card">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Kode Kas</th><th>Keterangan</th><th class="num">Cashflow Perusahaan</th><th class="num">Transaksi Proyek</th><th class="num">Debit</th><th class="num">Kredit</th><th class="num">Saldo</th><th class="num">Laporan</th></tr></thead>
        <tbody>
          ${rows.length
            ? rows
                .map((row) => {
                  const total = flow(row);
                  return `<tr class="clickable${ui.cashCodeSelected === row.id ? " selected" : ""}" data-action="select-cash-code" data-id="${row.id}">
                    <td class="strong">${esc(row.code)}</td>
                    <td>${esc(row.name || "—")}</td>
                    <td class="num">${count(db.cashflow || [], row.code)}</td>
                    <td class="num">${count(db.transactions || [], row.code)}</td>
                    <td class="num">${rp(total.debit)}</td>
                    <td class="num">${rp(total.kredit)}</td>
                    <td class="num">${rp(total.saldo)}</td>
                    <td class="num"><button type="button" class="btn small" data-action="cash-code-open" data-id="${row.id}" title="Buka buku kas khusus kode kas ini">Lihat transaksi</button></td>
                  </tr>`;
                })
                .join("")
            : `<tr><td colspan="8"><p class="empty">Belum ada kode kas. Tambahkan lewat tombol + Kode Kas.</p></td></tr>`}
        </tbody>
      </table>
    </div>
  </article>

  <p class="ledger-foot"><span class="summary">${rows.length} kode kas</span></p>`;
}

/* ------------------------------------------- buku kas khusus satu kode kas */

function activeCashCode() {
  return (db.cash_codes || []).find((row) => row.id === Number(ui.cashCodeView.id)) || null;
}

/*
 * Semua transaksi milik satu kode kas: cashflow perusahaan + transaksi proyek
 * yang tidak tertaut cashflow (transaksi proyek yang tertaut sudah ada di
 * cashflow, jadi tidak dihitung dua kali).
 */
function cashCodeSourceRows(code) {
  const key = String(code || "").toLowerCase();
  const rows = [];
  for (const row of db.cashflow || []) {
    if (String(row.cash_code || "").toLowerCase() !== key) continue;
    rows.push({
      source: "cashflow",
      id: row.id,
      date: row.date,
      kind: row.kind === "masuk" ? "masuk" : "keluar",
      project_code: row.project_code || "",
      category: row.category || "Lainnya",
      description: row.description || "—",
      party_id: row.party_id || 0,
      party_role: row.party_role || "",
      ref: row.ref || "",
      amount: Number(row.amount) || 0,
      journal_id: row.journal_id,
      sort: Number(row.order ?? row.id),
    });
  }
  for (const trx of db.transactions || []) {
    if (trx.cashflow_id) continue;
    if (String(trx.cash_code || "").toLowerCase() !== key) continue;
    const project = projectById(trx.project_id);
    const category = categoryById(trx.category_id);
    rows.push({
      source: "project",
      id: trx.id,
      date: trx.date,
      kind: trx.kind === "pemasukan" ? "masuk" : "keluar",
      project_code: trx.project_code || shortProjectCode(project) || "",
      category: category ? category.name : "Lainnya",
      description: trx.description || "—",
      party_id: 0,
      party_role: "",
      ref: trx.ref || "",
      amount: Number(trx.amount) || 0,
      sort: Number(trx.id),
    });
  }
  return rows.sort((a, b) => (a.date === b.date ? b.sort - a.sort : a.date < b.date ? 1 : -1));
}

function cashCodeViewHasCustomRange() {
  return Boolean(ui.cashCodeView.dateFrom || ui.cashCodeView.dateTo);
}

function cashCodePeriodLabel() {
  const { dateFrom, dateTo } = ui.cashCodeView;
  if (dateFrom && dateTo) return `${fmtDate(dateFrom)} – ${fmtDate(dateTo)}`;
  if (dateFrom) return `Sejak ${fmtDate(dateFrom)}`;
  if (dateTo) return `Sampai ${fmtDate(dateTo)}`;
  return periodLabel(ui.cashCodeView.period);
}

function cashCodeFilterRows(rows) {
  const view = ui.cashCodeView;
  const period = cashCodeViewHasCustomRange() ? "all" : view.period;
  const needle = String(view.search || "").trim().toLowerCase();
  return rows.filter((row) => {
    if (view.kind && row.kind !== view.kind) return false;
    if (!inPeriod(row.date, period)) return false;
    if (view.dateFrom && row.date < view.dateFrom) return false;
    if (view.dateTo && row.date > view.dateTo) return false;
    if (!needle) return true;
    return [
      row.category,
      row.project_code,
      row.description,
      row.ref,
      partyById(row.party_id)?.name,
      row.source === "project" ? "proyek" : "cashflow",
    ].some((value) => String(value || "").toLowerCase().includes(needle));
  });
}

function cashCodeRowsHtml(rows) {
  if (!rows.length) {
    return `<tr><td colspan="9"><p class="empty">Belum ada transaksi untuk kode kas ini pada filter yang dipilih.</p></td></tr>`;
  }
  return rows
    .map(
      (row) => `<tr>
        <td class="nowrap">${fmtDate(row.date)}</td>
        <td class="nowrap"><span class="chip${row.source === "project" ? " gray" : ""}">${row.source === "project" ? "Proyek" : "Cashflow"}</span></td>
        <td class="nowrap">${esc(row.project_code || "—")}</td>
        <td class="col-category"><span class="clip" title="${esc(row.category)}">${esc(row.category)}</span></td>
        <td class="col-desc"><span class="clip" title="${esc(row.description)}">${esc(row.description)}</span></td>
        <td class="nowrap"${partyById(row.party_id) ? ` title="${esc(partyRoleLabel(row.party_role))}"` : ""}>${esc(partyName(row.party_id))}</td>
        <td class="nowrap"><span class="chip ${row.kind === "masuk" ? "green" : "red"}">${cashflowKindLabel(row.kind)}</span></td>
        <td class="num amount ${row.kind === "masuk" ? "pos" : "neg"}">${rp(row.kind === "masuk" ? row.amount : -row.amount)}</td>
        <td class="num">${row.source === "cashflow" && row.journal_id !== undefined ? `<button type="button" class="btn small" data-action="view-journal" data-id="${row.journal_id}" title="Transaksi dari jurnal — ubah lewat menu Jurnal">Jurnal</button>` : `<button type="button" class="btn small" data-action="${row.source === "project" ? "edit-transaction" : "cashflow-edit"}" data-id="${row.id}" title="Ubah transaksi">Ubah</button>`}</td>
      </tr>`,
    )
    .join("");
}

function cashCodeSummary(rows) {
  const masuk = rows.filter((row) => row.kind === "masuk").reduce((sum, row) => sum + row.amount, 0);
  const keluar = rows.filter((row) => row.kind === "keluar").reduce((sum, row) => sum + row.amount, 0);
  return `${rows.length} transaksi · Masuk ${rp(masuk)} · Keluar ${rp(keluar)} · Selisih ${rp(masuk - keluar)} (${cashCodePeriodLabel()})`;
}

function cashCodeTotals(rows, code) {
  const all = cashCodeSourceRows(code.code);
  const sum = (list, kind) => list.filter((row) => row.kind === kind).reduce((total, row) => total + row.amount, 0);
  const opening = Number(code.opening_balance) || 0;
  const allMasuk = sum(all, "masuk");
  const allKeluar = sum(all, "keluar");
  const dates = all.map((row) => row.date).filter(Boolean).sort();
  return {
    masuk: sum(rows, "masuk"),
    keluar: sum(rows, "keluar"),
    opening,
    allMasuk,
    allKeluar,
    saldo: opening + allMasuk - allKeluar,
    first: dates[0] || null,
    last: dates.at(-1) || null,
  };
}

function cashCodeKpisHtml(rows, code) {
  const totals = cashCodeTotals(rows, code);
  return `
    ${kpi("Uang masuk", rp(totals.masuk), `${cashCodePeriodLabel()} · ${rows.length} transaksi`)}
    ${kpi("Uang keluar", rp(totals.keluar), cashCodePeriodLabel())}
    ${kpi("Saldo kode kas", rp(totals.saldo), `Saldo awal ${rp(totals.opening)}`, totals.saldo < 0 ? "neg" : "pos")}
    ${kpi("Transaksi tercatat", rows.length, totals.last ? `Terakhir ${fmtDate(totals.last)}` : "Belum ada transaksi", rows.length ? "" : "muted")}`;
}

function cashCodeView() {
  const code = activeCashCode();
  if (!code) {
    return `
  <header class="page-head">
    <div><h1>Buku Kas Kode Kas</h1><p>Kode kas tidak ditemukan. Pilih kode kas dari daftar Kode Kas.</p></div>
    <div class="head-actions"><button class="btn" data-action="cash-code-back">← Semua kode kas</button></div>
  </header>`;
  }
  const all = cashCodeSourceRows(code.code);
  const rows = cashCodeFilterRows(all);
  const title = kasCodeTitle(code.code);
  return `
  <header class="page-head">
    <div>
      <h1>Buku Kas ${esc(code.code)}</h1>
      <p>${title ? `${esc(title)} · ` : ""}Semua transaksi dengan kode kas ini — cashflow perusahaan dan transaksi proyek</p>
    </div>
    <div class="head-actions">
      <button class="btn" data-action="cash-code-back">← Semua kode kas</button>
      <button class="btn" data-action="export-cash-code">Ekspor Excel</button>
      <button class="btn primary" data-action="cash-code-new">+ Transaksi</button>
    </div>
  </header>

  <section class="kpis compact" id="cash-code-kpis">${cashCodeKpisHtml(rows, code)}</section>

  <article class="card card-tight">
    <div class="filters compact">
      <select data-action="cash-code-kind" aria-label="Filter jenis">
        <option value="">Semua jenis</option>
        <option value="masuk"${ui.cashCodeView.kind === "masuk" ? " selected" : ""}>Masuk</option>
        <option value="keluar"${ui.cashCodeView.kind === "keluar" ? " selected" : ""}>Keluar</option>
      </select>
      <select data-action="cash-code-period" aria-label="Filter periode">${periodOptions(ui.cashCodeView.period)}</select>
      <label class="date-field"><span>Dari</span><input type="date" data-action="cash-code-date-from" aria-label="Dari tanggal" value="${esc(ui.cashCodeView.dateFrom)}"></label>
      <label class="date-field"><span>Sampai</span><input type="date" data-action="cash-code-date-to" aria-label="Sampai tanggal" value="${esc(ui.cashCodeView.dateTo)}"></label>
      <input class="search" id="cash-code-search" type="search" placeholder="Cari kategori, keterangan, proyek…" value="${esc(ui.cashCodeView.search)}">
      <button class="btn" data-action="cash-code-reset">Reset</button>
    </div>
  </article>

  <article class="card card-table">
    <div class="table-wrap">
      <table class="cash-code-table">
        <colgroup><col style="width:100px"><col style="width:86px"><col style="width:74px"><col><col><col style="width:64px"><col style="width:86px"><col style="width:118px"><col style="width:72px"></colgroup>
        <thead><tr><th>Tanggal</th><th>Sumber</th><th>Proyek</th><th>Kategori</th><th>Keterangan</th><th>Pihak</th><th>Jenis</th><th class="num">Nominal</th><th class="num">Aksi</th></tr></thead>
        <tbody id="cash-code-body">${cashCodeRowsHtml(rows)}</tbody>
      </table>
    </div>
  </article>

  <p class="ledger-foot"><span class="summary" id="cash-code-summary">${cashCodeSummary(rows)}</span></p>`;
}

function renderCashCodeRows() {
  const body = document.getElementById("cash-code-body");
  const code = activeCashCode();
  if (!body || !code) return render();
  const rows = cashCodeFilterRows(cashCodeSourceRows(code.code));
  body.innerHTML = cashCodeRowsHtml(rows);
  const kpis = document.getElementById("cash-code-kpis");
  if (kpis) kpis.innerHTML = cashCodeKpisHtml(rows, code);
  const summary = document.getElementById("cash-code-summary");
  if (summary) summary.textContent = cashCodeSummary(rows);
}

function openCashCodeModal(cashCodeId = null) {
  const row = cashCodeId ? (db.cash_codes || []).find((item) => item.id === Number(cashCodeId)) : null;
  const body = `
    <div class="form-grid">
      ${field("Kode kas", textInput("code", row?.code ?? "", "Contoh: KTR", "required maxlength=\"20\""))}
      ${field("Keterangan", textInput("name", row?.name ?? "", "Contoh: Kantor Utama"))}
      ${field("Saldo awal (Rp)", textInput("opening_balance", row?.opening_balance ?? 0, "0", "inputmode=\"numeric\""))}
    </div>`;

  showModal({
    title: row ? "Ubah kode kas" : "Kode kas baru",
    subtitle: "Kode kas dipakai di cashflow perusahaan dan buku kas proyek. Kode disimpan huruf besar dan harus unik.",
    body,
    onSubmit: async (element) => {
      const data = new FormData(element);
      const payload = {
        code: data.get("code"),
        name: data.get("name"),
        opening_balance: data.get("opening_balance"),
      };
      if (!String(payload.code || "").trim()) throw new Error("Kode kas wajib diisi.");
      if (row) {
        await api(`/cash-codes/${row.id}`, { method: "PUT", body: payload });
      } else {
        await api("/cash-codes", { method: "POST", body: payload });
      }
      await reload();
      toast(row ? "Kode kas diperbarui." : `Kode kas ${String(payload.code).toUpperCase()} dibuat.`);
    },
  });
}

/* -------------------------------------------------------------------- pihak */

function partiesSorted() {
  return [...(db.parties || [])].sort((a, b) =>
    String(a.name || "").localeCompare(String(b.name || ""), "id"),
  );
}

/* Ringkasan per pihak: jumlah transaksi, cash out, cash in (semua periode). */
function partySummary(partyId) {
  const total = { count: 0, keluar: 0, masuk: 0 };
  for (const row of db.cashflow || []) {
    if (Number(row.party_id) !== Number(partyId)) continue;
    total.count += 1;
    if (row.kind === "masuk") total.masuk += Number(row.amount) || 0;
    else total.keluar += Number(row.amount) || 0;
  }
  return total;
}

function partiesView() {
  const rows = partiesSorted();
  const selected = rows.find((row) => row.id === ui.partySelected) || null;
  return `
  <header class="page-head">
    <div><h1>Pihak</h1><p>Master pihak (karyawan, vendor, penerima, PIC) — dipakai di kolom Pihak cashflow untuk laporan pengeluaran per orang atau vendor</p></div>
    <div class="head-actions">
      <button class="btn" data-action="edit-party" data-id="${selected ? selected.id : ""}"${selected ? "" : " disabled"}>Ubah</button>
      <button class="btn danger" data-action="delete-party" data-id="${selected ? selected.id : ""}"${selected ? "" : " disabled"}>Hapus</button>
      <button class="btn primary" data-action="new-party">+ Pihak</button>
    </div>
  </header>

  <article class="card">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Nama Pihak</th><th>Jenis</th><th class="num">Transaksi</th><th class="num">Cash Out</th><th class="num">Cash In</th><th>Keterangan</th><th class="num">Laporan</th></tr></thead>
        <tbody>
          ${rows.length
            ? rows
                .map((row) => {
                  const total = partySummary(row.id);
                  return `<tr class="clickable${ui.partySelected === row.id ? " selected" : ""}" data-action="select-party" data-id="${row.id}">
                    <td class="strong">${esc(row.name)}</td>
                    <td>${esc(row.type || "Lainnya")}</td>
                    <td class="num">${total.count}</td>
                    <td class="num">${rp(total.keluar)}</td>
                    <td class="num">${rp(total.masuk)}</td>
                    <td>${esc(row.note || "—")}</td>
                    <td class="num"><button type="button" class="btn small" data-action="party-open" data-id="${row.id}" title="Lihat transaksi pihak ini di Cashflow">Lihat transaksi</button></td>
                  </tr>`;
                })
                .join("")
            : `<tr><td colspan="7"><p class="empty">Belum ada pihak. Tambahkan lewat tombol + Pihak (mis. Pak Yosep, Toko X).</p></td></tr>`}
        </tbody>
      </table>
    </div>
  </article>

  <p class="ledger-foot"><span class="summary">${rows.length} pihak</span></p>`;
}

function openPartyModal(partyId = null) {
  const row = partyId ? partyById(partyId) : null;
  const body = `
    <div class="form-grid">
      ${field("Nama pihak", textInput("name", row?.name ?? "", "Contoh: Pak Yosep", 'required maxlength="120"'))}
      ${field("Jenis", `<select name="type" id="f-type">${PARTY_TYPES.map((name) => `<option value="${name}"${(row?.type || "Karyawan") === name ? " selected" : ""}>${name}</option>`).join("")}</select>`)}
      ${field("Keterangan", textInput("note", row?.note ?? "", "Opsional — jabatan, kontak, dsb."))}
    </div>`;

  showModal({
    title: row ? "Ubah pihak" : "Pihak baru",
    subtitle:
      "Pihak dipakai di kolom Pihak pada transaksi cashflow: penerima uang/vendor atau PIC yang mengeluarkan/mengajukan.",
    body,
    onSubmit: async (element) => {
      const data = new FormData(element);
      const payload = { name: data.get("name"), type: data.get("type"), note: data.get("note") };
      if (!String(payload.name || "").trim()) throw new Error("Nama pihak wajib diisi.");
      if (row) {
        await api(`/parties/${row.id}`, { method: "PUT", body: payload });
      } else {
        await api("/parties", { method: "POST", body: payload });
      }
      await reload();
      toast(row ? "Pihak diperbarui." : `Pihak ${payload.name} dibuat.`);
    },
  });
}

/* ------------------------------------------------------------ laporan kas */

/*
 * Saldo aktual satu kode kas: saldo awal + uang masuk − uang keluar.
 * Sumber: cashflow + transaksi proyek yang belum tertaut cashflow, supaya
 * transaksi hasil sinkron tidak dihitung dua kali.
 */
function cashAccountFlow(code) {
  const key = String(code || "").trim().toLowerCase();
  const master = cashCodeByName(code);
  const flow = { opening: Number(master?.opening_balance) || 0, masuk: 0, keluar: 0, count: 0 };
  for (const row of db.cashflow || []) {
    if (String(row.cash_code || "").trim().toLowerCase() !== key) continue;
    flow.count += 1;
    if (row.kind === "masuk") flow.masuk += Number(row.amount) || 0;
    else flow.keluar += Number(row.amount) || 0;
  }
  for (const trx of db.transactions || []) {
    if (trx.cashflow_id) continue;
    if (String(trx.cash_code || "").trim().toLowerCase() !== key) continue;
    flow.count += 1;
    if (trx.kind === "pemasukan") flow.masuk += Number(trx.amount) || 0;
    else flow.keluar += Number(trx.amount) || 0;
  }
  return { ...flow, saldo: flow.opening + flow.masuk - flow.keluar, name: master?.name || kasCodeTitle(code) };
}

function reportCashTotals(rows) {
  let masuk = 0;
  let keluar = 0;
  for (const row of rows) {
    if (row.kind === "masuk") masuk += Number(row.amount) || 0;
    else keluar += Number(row.amount) || 0;
  }
  return { masuk, keluar, saldo: masuk - keluar, count: rows.length };
}

function bpkProject() {
  const projects = db.projects || [];
  return (
    projects.find((p) => shortProjectCode(p) === "BPK") ||
    projects.find((p) => /BPK/i.test(`${p.code || ""} ${p.name || ""} ${p.ref_code || ""}`)) ||
    null
  );
}

/* Ringkasan satu kelompok transaksi per kode kas: masuk, keluar, saldo. */
function reportKodeKasBreakdown(rows) {
  const map = new Map();
  for (const row of rows) {
    const code = String(row.cash_code || "").trim().toUpperCase() || "—";
    const entry = map.get(code) || { code, name: kasCodeTitle(code), count: 0, masuk: 0, keluar: 0 };
    entry.count += 1;
    if (row.kind === "masuk") entry.masuk += Number(row.amount) || 0;
    else entry.keluar += Number(row.amount) || 0;
    map.set(code, entry);
  }
  return [...map.values()]
    .map((entry) => ({ ...entry, saldo: entry.masuk - entry.keluar }))
    .sort((a, b) => b.masuk + b.keluar - (a.masuk + a.keluar));
}

/* Nilai aktual kas per pihak: uang masuk − uang keluar yang tercatat atas namanya.
   Transaksi tanpa pihak tidak ditampilkan di laporan ini. */
function reportPartyRows() {
  const map = new Map();
  for (const row of db.cashflow || []) {
    const partyId = Number(row.party_id) || 0;
    if (!partyId) continue;
    const entry = map.get(partyId) || {
      id: partyId,
      name: partyName(partyId),
      count: 0,
      masuk: 0,
      keluar: 0,
    };
    entry.count += 1;
    if (row.kind === "masuk") entry.masuk += Number(row.amount) || 0;
    else entry.keluar += Number(row.amount) || 0;
    map.set(partyId, entry);
  }
  return [...map.values()]
    .map((entry) => ({ ...entry, net: entry.masuk - entry.keluar }))
    .sort((a, b) => b.net - a.net || a.name.localeCompare(b.name, "id"));
}

function reportAccountCard(code, label) {
  const flow = cashAccountFlow(code);
  const master = cashCodeByName(code);
  return `<article class="report-account">
    <div class="report-account-head">
      <div>
        <span class="kpi-label">${esc(label)}</span>
        <h3>${esc(code)}${flow.name ? ` — ${esc(flow.name)}` : ""}</h3>
      </div>
      ${master ? `<a class="btn small" href="#/cash-code/${master.id}">Lihat transaksi</a>` : ""}
    </div>
    <strong class="report-account-value${flow.saldo < 0 ? " neg" : ""}">${rp(flow.saldo)}</strong>
    <div class="report-account-lines">
      <span>Saldo awal <strong>${rp(flow.opening)}</strong></span>
      <span>Uang masuk <strong>${rp(flow.masuk)}</strong></span>
      <span>Uang keluar <strong>${rp(flow.keluar)}</strong></span>
      <span>Transaksi <strong>${flow.count}</strong></span>
    </div>
  </article>`;
}

function reportsView() {
  const bpk = bpkProject();
  const bpkCode = bpk ? shortProjectCode(bpk) || "BPK" : "BPK";
  const bpkRows = (db.cashflow || [])
    .filter((row) => cashflowProjectCode(row) === bpkCode)
    .sort((a, b) =>
      a.date === b.date
        ? Number(b.order ?? b.id) - Number(a.order ?? a.id)
        : a.date < b.date
          ? 1
          : -1,
    );
  const bpkTotals = reportCashTotals(bpkRows);
  const bpkBreakdown = reportKodeKasBreakdown(bpkRows);
  const allCodes = cashflowCashCodes();
  const partyRows = reportPartyRows();

  return `
  <header class="page-head">
    <div>
      <h1>Laporan Kas</h1>
      <p>Ringkasan kas dalam tiga bagian: proyek BPK Penabur, kas perusahaan DPM dan kantor, serta nilai aktual kas para pihak.</p>
    </div>
  </header>

  <article class="card report-card">
    <div class="card-head report-head">
      <div>
        <h2>1. Kas Proyek BPK Penabur</h2>
        <p class="report-sub">${bpk ? `${esc(bpk.code)} · ${esc(bpk.name)}${bpk.client ? ` · Klien: ${esc(bpk.client)}` : ""}` : "Proyek BPK Penabur belum ada di Master Proyek."}</p>
      </div>
      ${bpk ? `<a class="btn" href="#/ledger/${bpk.id}">Buku kas proyek</a>` : ""}
    </div>
    ${bpk
      ? `<section class="kpis compact">
          ${kpi("Uang masuk", rp(bpkTotals.masuk), "Total dana masuk proyek", bpkTotals.masuk ? "pos" : "muted")}
          ${kpi("Uang keluar", rp(bpkTotals.keluar), "Total dana keluar proyek", bpkTotals.keluar ? "" : "muted")}
          ${kpi("Saldo kas proyek", rp(bpkTotals.saldo), "Uang masuk − uang keluar", bpkTotals.saldo < 0 ? "neg" : bpkTotals.saldo ? "pos" : "muted")}
          ${kpi("Transaksi", bpkTotals.count, esc(bpkCode))}
        </section>
        <div>
          <h3 class="report-h3">Sumber dana per kode kas</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Kode Kas</th><th>Keterangan</th><th class="num">Transaksi</th><th class="num">Uang masuk</th><th class="num">Uang keluar</th><th class="num">Saldo</th></tr></thead>
              <tbody>
                ${bpkBreakdown.length
                  ? bpkBreakdown
                      .map(
                        (row) => `<tr>
                          <td class="strong">${esc(row.code)}</td>
                          <td>${esc(row.name || "—")}</td>
                          <td class="num">${row.count}</td>
                          <td class="num amount pos">${rp(row.masuk)}</td>
                          <td class="num">${rp(row.keluar)}</td>
                          <td class="num ${row.saldo < 0 ? "amount neg" : "strong"}">${rp(row.saldo)}</td>
                        </tr>`,
                      )
                      .join("")
                  : `<tr><td colspan="6"><p class="empty">Belum ada transaksi untuk proyek BPK.</p></td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
        <details class="report-details">
          <summary>Daftar transaksi proyek BPK (${bpkRows.length})</summary>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Tanggal</th><th>Kode Kas</th><th>Kategori</th><th>Keterangan</th><th>Pihak</th><th>Jenis</th><th class="num">Nominal</th></tr></thead>
              <tbody>
                ${bpkRows.length
                  ? bpkRows
                      .map(
                        (row) => `<tr>
                          <td class="nowrap">${fmtDate(row.date)}</td>
                          <td>${esc(row.cash_code || "—")}</td>
                          <td>${esc(row.category || "Lainnya")}</td>
                          <td>${esc(row.description || "—")}</td>
                          <td>${esc(partyName(row.party_id))}</td>
                          <td><span class="chip ${row.kind === "masuk" ? "green" : "red"}">${cashflowKindLabel(row.kind)}</span></td>
                          <td class="num amount ${row.kind === "masuk" ? "pos" : "neg"}">${rp(row.kind === "masuk" ? row.amount : -row.amount)}</td>
                        </tr>`,
                      )
                      .join("")
                  : `<tr><td colspan="7"><p class="empty">Belum ada transaksi untuk proyek BPK.</p></td></tr>`}
              </tbody>
            </table>
          </div>
        </details>`
      : `<p class="empty">Belum ada proyek BPK Penabur. Tambahkan proyek dengan kode BPK di Master Proyek.</p>`}
  </article>

  <article class="card report-card">
    <div class="card-head report-head">
      <div>
        <h2>2. Kas Perusahaan DPM dan Kas Kantor DPM</h2>
        <p class="report-sub">Saldo aktual = saldo awal + uang masuk − uang keluar.</p>
      </div>
    </div>
    <div class="report-accounts">
      ${reportAccountCard("DPM", "Kas Perusahaan DPM")}
      ${reportAccountCard("KTR", "Kas Kantor DPM")}
    </div>
    <div>
      <h3 class="report-h3">Saldo aktual semua kode kas</h3>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Kode Kas</th><th>Keterangan</th><th class="num">Uang masuk</th><th class="num">Uang keluar</th><th class="num">Saldo aktual</th><th class="num">Aksi</th></tr></thead>
          <tbody>
            ${allCodes.length
              ? allCodes
                  .map((code) => {
                    const flow = cashAccountFlow(code);
                    const master = cashCodeByName(code);
                    return `<tr>
                      <td class="strong">${esc(code)}</td>
                      <td>${esc(flow.name || "—")}</td>
                      <td class="num">${rp(flow.masuk)}</td>
                      <td class="num">${rp(flow.keluar)}</td>
                      <td class="num ${flow.saldo < 0 ? "amount neg" : "strong"}">${rp(flow.saldo)}</td>
                      <td class="num">${master ? `<a class="btn small" href="#/cash-code/${master.id}">Lihat transaksi</a>` : "—"}</td>
                    </tr>`;
                  })
                  .join("")
              : `<tr><td colspan="6"><p class="empty">Belum ada kode kas.</p></td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  </article>

  <article class="card report-card">
    <div class="card-head report-head">
      <div>
        <h2>3. Nilai Aktual Kas Para Pihak</h2>
        <p class="report-sub">Nilai aktual = uang masuk − uang keluar yang tercatat atas nama pihak. Pada uang keluar pihak adalah penerima; pada uang masuk pihak adalah PIC.</p>
      </div>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Pihak</th><th class="num">Transaksi</th><th class="num">Uang masuk</th><th class="num">Uang keluar</th><th class="num">Nilai aktual</th><th class="num">Aksi</th></tr></thead>
        <tbody>
          ${partyRows.length
            ? partyRows
                .map(
                  (row) => `<tr>
                    <td class="strong">${esc(row.name)}</td>
                    <td class="num">${row.count}</td>
                    <td class="num amount pos">${rp(row.masuk)}</td>
                    <td class="num">${rp(row.keluar)}</td>
                    <td class="num ${row.net < 0 ? "amount neg" : row.net > 0 ? "amount pos" : ""}">${rp(row.net)}</td>
                    <td class="num">${row.id ? `<button type="button" class="btn small" data-action="party-open" data-id="${row.id}" title="Lihat transaksi pihak ini">Lihat transaksi</button>` : "—"}</td>
                  </tr>`,
                )
                .join("")
            : `<tr><td colspan="6"><p class="empty">Belum ada transaksi dengan pihak.</p></td></tr>`}
        </tbody>
      </table>
    </div>
  </article>`;
}

/* ------------------------------------------------------------ akuntansi */

const acctIsAsset = (group) => String(group || "").startsWith("Aset");
const acctIsLiab = (group) => String(group || "").startsWith("Liabilitas");
const acctIsEquity = (group) => String(group || "") === "Ekuitas";
const acctIsCost = (group) => String(group || "").startsWith("HPP");
const acctIsExpense = (group) => String(group || "").startsWith("Beban");
const acctIsRevenue = (group) => String(group || "").startsWith("Pendapatan");
const acctIsDebitNormal = (group) => acctIsAsset(group) || acctIsCost(group) || acctIsExpense(group);
const acctAccounts = () => [...(db.accounts || [])].sort((a, b) => String(a.code).localeCompare(String(b.code)));
const acctAccount = (code) => (db.accounts || []).find((a) => a.code === code) || null;
const acctCell = (value) => (Math.abs(Number(value) || 0) < 0.5 ? "—" : rp(value));
const acctGroups = () => [...new Set(acctAccounts().map((a) => a.group))];

function acctMovements(from = "", to = "") {
  const map = new Map();
  for (const journal of db.journals || []) {
    const date = String(journal.date || "");
    if (from && date < from) continue;
    if (to && date > to) continue;
    for (const line of journal.lines || []) {
      const code = String(line.account || "").trim();
      if (!code) continue;
      const current = map.get(code) || { debit: 0, credit: 0 };
      current.debit += Number(line.debit) || 0;
      current.credit += Number(line.credit) || 0;
      map.set(code, current);
    }
  }
  return map;
}

function acctBalanceFor(account, move) {
  const debit = Number(move?.debit) || 0;
  const credit = Number(move?.credit) || 0;
  return acctIsDebitNormal(account?.group) ? debit - credit : credit - debit;
}

function acctAccountRows(from = ui.acct.from, to = ui.acct.to) {
  const moves = acctMovements(from, to);
  return acctAccounts().map((account) => {
    const move = moves.get(account.code) || { debit: 0, credit: 0 };
    return { ...account, debit: move.debit, credit: move.credit, saldo: acctBalanceFor(account, move) };
  });
}

function acctRangeLabel() {
  const { from, to } = ui.acct;
  if (from && to) return `${fmtDate(from)} – ${fmtDate(to)}`;
  if (from) return `Sejak ${fmtDate(from)}`;
  if (to) return `Sampai ${fmtDate(to)}`;
  return "Semua periode";
}

function acctFilterBar({ search = false, account = false, group = false } = {}) {
  return `<div class="filters acct-filters">
    ${group
      ? `<select data-action="acct-group" aria-label="Kelompok akun"><option value="">Semua kelompok</option>${acctGroups()
          .map((name) => `<option value="${esc(name)}"${ui.acct.group === name ? " selected" : ""}>${esc(name)}</option>`)
          .join("")}</select>`
      : ""}
    ${account
      ? `<select data-action="acct-account" aria-label="Pilih akun"><option value="">Semua akun</option>${acctAccounts()
          .map((a) => `<option value="${esc(a.code)}"${ui.acct.account === a.code ? " selected" : ""}>${esc(a.code)} - ${esc(a.name)}</option>`)
          .join("")}</select>`
      : ""}
    ${search
      ? `<input type="search" class="search" id="acct-search" data-acct-search placeholder="Cari akun, nomor jurnal, atau keterangan..." value="${esc(ui.acct.search)}">`
      : ""}
    <label class="date-field"><span>Dari</span><input type="date" data-action="acct-from" value="${esc(ui.acct.from)}"></label>
    <label class="date-field"><span>Sampai</span><input type="date" data-action="acct-to" value="${esc(ui.acct.to)}"></label>
    <button class="btn" data-action="acct-reset">Reset</button>
  </div>`;
}

function acctFilterLines() {
  const { from, to, account, search } = ui.acct;
  const query = String(search || "").trim().toLowerCase();
  const out = [];
  for (const journal of db.journals || []) {
    const date = String(journal.date || "");
    if (from && date < from) continue;
    if (to && date > to) continue;
    for (const line of journal.lines || []) {
      const code = String(line.account || "").trim();
      if (account && code !== account) continue;
      const name = acctAccount(code)?.name || "";
      const group = acctAccount(code)?.group || "";
      const row = {
        journal_id: journal.id,
        date,
        ref: journal.ref || "",
        description: journal.description || "",
        account: code,
        name,
        group,
        memo: line.memo || "",
        debit: Number(line.debit) || 0,
        credit: Number(line.credit) || 0,
      };
      if (query) {
        const hay = `${row.ref} ${row.description} ${row.account} ${row.name} ${row.group} ${row.memo}`.toLowerCase();
        if (!hay.includes(query)) continue;
      }
      out.push(row);
    }
  }
  return out.sort(
    (a, b) =>
      String(a.date).localeCompare(String(b.date)) ||
      journalRefSeq(a.ref) - journalRefSeq(b.ref) ||
      String(a.account).localeCompare(String(b.account)),
  );
}

function acctIncomeStatement(from = ui.acct.from, to = ui.acct.to) {
  const rows = acctAccountRows(from, to).filter((row) => Math.abs(row.saldo) >= 0.5);
  const pick = (fn) => rows.filter((row) => fn(row.group));
  const operating = pick((g) => acctIsRevenue(g) && g !== "Pendapatan Lain");
  const otherIncome = pick((g) => g === "Pendapatan Lain");
  const cost = pick(acctIsCost);
  const opex = pick((g) => g === "Beban Operasional");
  const otherExpense = pick((g) => g === "Beban Lain");
  const sum = (list) => list.reduce((total, row) => total + row.saldo, 0);
  const revenue = sum(operating);
  const hpp = sum(cost);
  const gross = revenue - hpp;
  const opexTotal = sum(opex);
  const operatingProfit = gross - opexTotal;
  const otherIncomeTotal = sum(otherIncome);
  const otherExpenseTotal = sum(otherExpense);
  const netIncome = operatingProfit + otherIncomeTotal - otherExpenseTotal;
  return { operating, otherIncome, cost, opex, otherExpense, revenue, hpp, gross, opexTotal, operatingProfit, otherIncomeTotal, otherExpenseTotal, netIncome };
}

function acctBalanceSheet(from = ui.acct.from, to = ui.acct.to) {
  const rows = acctAccountRows(from, to);
  const withBalance = rows.filter((row) => Math.abs(row.saldo) >= 0.5 || row.debit || row.credit);
  const pick = (fn) => withBalance.filter((row) => fn(row.group));
  const assetsCurrent = pick((g) => acctIsAsset(g) && !String(g).includes("Tetap"));
  const assetsFixed = pick((g) => acctIsAsset(g) && String(g).includes("Tetap"));
  const liabCurrent = pick((g) => acctIsLiab(g) && String(g).includes("Pendek"));
  const liabLong = pick((g) => acctIsLiab(g) && !String(g).includes("Pendek"));
  const equityRows = pick(acctIsEquity);
  const sum = (list) => list.reduce((total, row) => total + row.saldo, 0);
  const pl = acctIncomeStatement(from, to);
  const assets = sum(assetsCurrent) + sum(assetsFixed);
  const liabilities = sum(liabCurrent) + sum(liabLong);
  const equityAccounts = sum(equityRows);
  const totalEquity = equityAccounts + pl.netIncome;
  return {
    assetsCurrent, assetsFixed, liabCurrent, liabLong, equityRows,
    assetsCurrentTotal: sum(assetsCurrent), assetsFixedTotal: sum(assetsFixed), assets,
    liabCurrentTotal: sum(liabCurrent), liabLongTotal: sum(liabLong), liabilities,
    equityAccounts, netIncome: pl.netIncome, totalEquity, totalLiabEquity: liabilities + totalEquity,
  };
}

function acctLastMonths(count = 12) {
  const end = parseIso(ui.acct.to) || new Date();
  const list = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const start = new Date(end.getFullYear(), end.getMonth() - i, 1);
    const monthEnd = new Date(end.getFullYear(), end.getMonth() - i + 1, 0);
    list.push({
      ym: `${monthEnd.getFullYear()}-${pad(monthEnd.getMonth() + 1)}`,
      label: monthLabel(`${monthEnd.getFullYear()}-${pad(monthEnd.getMonth() + 1)}`),
      start: ymd(start),
      end: ymd(monthEnd),
    });
  }
  return list;
}

function prevIsoDate(iso) {
  const d = parseIso(iso);
  if (!d) return "";
  d.setDate(d.getDate() - 1);
  return ymd(d);
}

/* ---- popup rincian transaksi per akun COA ---- */

const coaCodeButton = (code) =>
  `<button type="button" class="journal-ref-link acct-code" data-action="view-coa-detail" data-code="${esc(code)}" title="Lihat detail transaksi akun ${esc(code)}">${esc(code)}</button>`;

/** Buka kembali popup sebelumnya (tombol Kembali di dalam popup). */
function openPreviousPopup(prev) {
  if (!prev) return;
  if (prev.kind === "coa") openCoaDetail(prev.code, null);
  else if (prev.kind === "journal") openJournalDetail(prev.id, null);
}

/** Popup semua baris jurnal untuk satu akun COA pada periode laporan aktif. */
function openCoaDetail(code, backPrev = null) {
  const wanted = String(code || "").trim();
  if (!wanted) return undefined;
  popupCtx = { kind: "coa", code: wanted };
  const account = acctAccount(wanted) || { code: wanted, name: "", group: "" };
  const { from, to } = ui.acct;
  const openingDate = from ? prevIsoDate(from) : "";
  const openingMove = openingDate ? acctMovements("", openingDate).get(wanted) : null;
  const opening = openingMove ? acctBalanceFor(account, openingMove) : 0;
  const lines = [];
  for (const journal of db.journals || []) {
    const date = String(journal.date || "");
    if (from && date < from) continue;
    if (to && date > to) continue;
    for (const line of journal.lines || []) {
      if (String(line.account || "").trim() !== wanted) continue;
      lines.push({
        journal_id: journal.id,
        date,
        ref: journal.ref || "",
        description: journal.description || "",
        memo: line.memo || "",
        debit: Number(line.debit) || 0,
        credit: Number(line.credit) || 0,
      });
    }
  }
  lines.sort(
    (a, b) =>
      String(a.date).localeCompare(String(b.date)) || journalRefSeq(a.ref) - journalRefSeq(b.ref),
  );
  let running = opening;
  const rows = lines.map((row) => {
    const signed = row.debit - row.credit;
    running += acctIsDebitNormal(account.group) ? signed : -signed;
    return { ...row, saldo: running };
  });
  const totalDebit = rows.reduce((sum, row) => sum + row.debit, 0);
  const totalCredit = rows.reduce((sum, row) => sum + row.credit, 0);
  const body = `
    <div class="journal-detail">
      ${backPrev ? `<div class="journal-detail-actions"><button type="button" class="btn small" data-popup-back>← Kembali</button></div>` : ""}
      <div class="journal-detail-meta">
        <div><span>Kode akun</span><strong>${esc(account.code)}</strong></div>
        <div><span>Kelompok</span><strong>${esc(account.group || "—")}</strong></div>
        <div><span>Nama akun</span><strong>${esc(account.name || "—")}</strong></div>
      </div>
      <div class="table-wrap">
        <table class="journal-detail-table">
          <thead><tr><th>Tanggal</th><th>No. Jurnal</th><th>Keterangan</th><th>Memo</th><th class="num">Debit</th><th class="num">Kredit</th><th class="num">Saldo</th></tr></thead>
          <tbody>
            <tr><td colspan="6" class="strong">Saldo awal${openingDate ? ` per ${esc(fmtDate(openingDate))}` : ""}</td><td class="num strong">${acctCell(opening)}</td></tr>
            ${rows.length
              ? rows
                  .map(
                    (row) => `<tr>
                  <td>${esc(fmtDate(row.date))}</td>
                  <td class="strong"><button type="button" class="journal-ref-link" data-action="view-journal" data-id="${row.journal_id}" title="Lihat rincian jurnal">${esc(row.ref || "—")}</button></td>
                  <td>${esc(row.description || "—")}</td>
                  <td>${esc(row.memo || "—")}</td>
                  <td class="num">${row.debit ? rp(row.debit) : "—"}</td>
                  <td class="num">${row.credit ? rp(row.credit) : "—"}</td>
                  <td class="num">${acctCell(row.saldo)}</td>
                </tr>`,
                  )
                  .join("")
              : `<tr><td colspan="7"><p class="empty">Belum ada transaksi untuk akun ini pada periode ini.</p></td></tr>`}
            <tr class="total"><td colspan="4">Total</td><td class="num">${rp(totalDebit)}</td><td class="num">${rp(totalCredit)}</td><td class="num">${acctCell(running)}</td></tr>
          </tbody>
        </table>
      </div>
      <p class="ledger-foot"><span class="summary">${rows.length} transaksi · Debit ${rp(totalDebit)} · Kredit ${rp(totalCredit)}</span></p>
    </div>`;

  const form = showModal({
    title: `Rincian transaksi akun ${account.code}${account.name ? ` - ${account.name}` : ""}`,
    subtitle: `${account.group || "—"} · saldo normal ${acctIsDebitNormal(account.group) ? "Debit" : "Kredit"} · Periode: ${acctRangeLabel()}`,
    body,
    submit: "Tutup",
    onSubmit: async () => {},
  });
  form.classList.add("modal-card-wide");
  form.querySelector("[data-cancel]").hidden = true;
  form.querySelector("[data-popup-back]")?.addEventListener("click", () => {
    modal.close();
    openPreviousPopup(backPrev);
  });
  return undefined;
}

/* ---- halaman: Chart of Accounts ---- */

function coaView() {
  const query = String(ui.acct.search || "").trim().toLowerCase();
  const rows = acctAccountRows().filter((row) => {
    if (ui.acct.group && row.group !== ui.acct.group) return false;
    if (query && !`${row.code} ${row.name} ${row.group}`.toLowerCase().includes(query)) return false;
    return true;
  });
  const totalDebit = rows.reduce((total, row) => total + row.debit, 0);
  const totalCredit = rows.reduce((total, row) => total + row.credit, 0);
  return `
  <header class="page-head">
    <div><h1>Chart of Accounts</h1><p>Daftar akun COA PT. Diande Putra Mandiri beserta kelompok, saldo normal, dan mutasinya. Periode: ${esc(acctRangeLabel())}.</p></div>
    <div class="head-actions">
      <button class="btn" data-action="export-coa">Ekspor Excel</button>
    </div>
  </header>
  <article class="card card-tight">${acctFilterBar({ search: true, group: true })}</article>
  <article class="card">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Kode</th><th>Nama Akun</th><th>Kelompok</th><th>Saldo Normal</th><th class="num">Debit</th><th class="num">Kredit</th><th class="num">Saldo</th></tr></thead>
        <tbody>
          ${rows.length
            ? rows.map((row) => `<tr>
                <td class="strong">${coaCodeButton(row.code)}</td>
                <td>${esc(row.name)}</td>
                <td><span class="chip gray">${esc(row.group)}</span></td>
                <td>${acctIsDebitNormal(row.group) ? "Debit" : "Kredit"}</td>
                <td class="num">${acctCell(row.debit)}</td>
                <td class="num">${acctCell(row.credit)}</td>
                <td class="num strong">${acctCell(row.saldo)}</td>
              </tr>`).join("")
            : `<tr><td colspan="7"><p class="empty">Tidak ada akun yang cocok.</p></td></tr>`}
          ${rows.length ? `<tr class="acct-total"><td colspan="4">Total</td><td class="num">${acctCell(totalDebit)}</td><td class="num">${acctCell(totalCredit)}</td><td class="num">${acctCell(totalDebit - totalCredit)}</td></tr>` : ""}
        </tbody>
      </table>
    </div>
  </article>`;
}

/* ---- halaman: Jurnal Efektif ---- */

function jurnalEfektifView() {
  const rows = acctFilterLines();
  const totalDebit = rows.reduce((total, row) => total + row.debit, 0);
  const totalCredit = rows.reduce((total, row) => total + row.credit, 0);
  return `
  <header class="page-head">
    <div><h1>Jurnal Efektif</h1><p>Semua baris jurnal perusahaan dalam satu daftar. Filter akun, tanggal, atau cari nomor jurnal dan keterangan. Periode: ${esc(acctRangeLabel())}.</p></div>
    <div class="head-actions">
      <button class="btn" data-action="export-jurnal-efektif">Ekspor Excel</button>
    </div>
  </header>
  <article class="card card-tight">${acctFilterBar({ search: true, account: true })}</article>
  <article class="card">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Tanggal</th><th>No. Jurnal</th><th>Keterangan</th><th>Kode</th><th>Nama Akun</th><th>Kelompok</th><th>Memo</th><th class="num">Debit</th><th class="num">Kredit</th></tr></thead>
        <tbody>
          ${rows.length
            ? rows.map((row) => `<tr>
                <td>${esc(fmtDate(row.date))}</td>
                <td class="strong"><button type="button" class="journal-ref-link" data-action="view-journal" data-id="${row.journal_id}">${esc(row.ref || "—")}</button></td>
                <td>${esc(row.description || "—")}</td>
                <td>${coaCodeButton(row.account)}</td>
                <td>${esc(row.name || "—")}</td>
                <td>${esc(row.group || "—")}</td>
                <td>${esc(row.memo || "—")}</td>
                <td class="num">${acctCell(row.debit)}</td>
                <td class="num">${acctCell(row.credit)}</td>
              </tr>`).join("")
            : `<tr><td colspan="9"><p class="empty">Tidak ada baris jurnal untuk filter ini.</p></td></tr>`}
          ${rows.length ? `<tr class="acct-total"><td colspan="7">Total</td><td class="num">${acctCell(totalDebit)}</td><td class="num">${acctCell(totalCredit)}</td></tr>` : ""}
        </tbody>
      </table>
    </div>
    <p class="ledger-foot"><span class="summary">${rows.length} baris · Debit ${rp(totalDebit)} · Kredit ${rp(totalCredit)}${Math.abs(totalDebit - totalCredit) < 0.5 ? " · seimbang" : ""}</span></p>
  </article>`;
}

/* ---- halaman: General Ledger ---- */

function generalLedgerView() {
  const accounts = acctAccounts();
  const code = ui.acct.account && accounts.some((a) => a.code === ui.acct.account) ? ui.acct.account : "1104";
  const account = acctAccount(code) || { code: "", name: "", group: "" };
  ui.acct.account = code;
  const openingDate = ui.acct.from ? prevIsoDate(ui.acct.from) : "";
  const openingMove = openingDate ? acctMovements("", openingDate).get(code) : null;
  const opening = openingMove ? acctBalanceFor(account, openingMove) : 0;
  const lines = acctFilterLines().filter((row) => row.account === code);
  let running = opening;
  const shown = lines.map((row) => {
    const signed = row.debit - row.credit;
    running += acctIsDebitNormal(account.group) ? signed : -signed;
    return { ...row, saldo: running };
  });
  const totalDebit = lines.reduce((total, row) => total + row.debit, 0);
  const totalCredit = lines.reduce((total, row) => total + row.credit, 0);
  return `
  <header class="page-head">
    <div><h1>General Ledger</h1><p>Mutasi dan saldo berjalan per akun. Periode: ${esc(acctRangeLabel())}.</p></div>
    <div class="head-actions">
      <button class="btn" data-action="export-general-ledger">Ekspor Excel</button>
    </div>
  </header>
  <article class="card card-tight">${acctFilterBar({ account: true })}</article>
  <article class="card">
    <div class="card-head">
      <h2>${esc(account.code)} - ${esc(account.name)}</h2>
      <span class="chip gray">${esc(account.group || "—")} · saldo normal ${acctIsDebitNormal(account.group) ? "Debit" : "Kredit"}</span>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Tanggal</th><th>No. Jurnal</th><th>Keterangan</th><th>Memo</th><th class="num">Debit</th><th class="num">Kredit</th><th class="num">Saldo</th></tr></thead>
        <tbody>
          <tr><td colspan="6" class="strong">Saldo awal${openingDate ? ` per ${esc(fmtDate(openingDate))}` : ""}</td><td class="num strong">${acctCell(opening)}</td></tr>
          ${shown.length
            ? shown.map((row) => `<tr>
                <td>${esc(fmtDate(row.date))}</td>
                <td class="strong"><button type="button" class="journal-ref-link" data-action="view-journal" data-id="${row.journal_id}">${esc(row.ref || "—")}</button></td>
                <td>${esc(row.description || "—")}</td>
                <td>${esc(row.memo || "—")}</td>
                <td class="num">${acctCell(row.debit)}</td>
                <td class="num">${acctCell(row.credit)}</td>
                <td class="num">${acctCell(row.saldo)}</td>
              </tr>`).join("")
            : `<tr><td colspan="7"><p class="empty">Belum ada mutasi untuk akun ini pada periode ini.</p></td></tr>`}
          <tr class="acct-total"><td colspan="4">Total mutasi</td><td class="num">${acctCell(totalDebit)}</td><td class="num">${acctCell(totalCredit)}</td><td class="num">${acctCell(running)}</td></tr>
        </tbody>
      </table>
    </div>
  </article>`;
}

/* ---- halaman: Trial Balance ---- */

function trialBalanceView() {
  const rows = acctAccountRows().filter((row) => row.debit || row.credit);
  const totalDebit = rows.reduce((total, row) => total + (row.saldo > 0 ? row.saldo : 0), 0);
  const totalCredit = rows.reduce((total, row) => total + (row.saldo < 0 ? -row.saldo : 0), 0);
  const diff = totalDebit - totalCredit;
  return `
  <header class="page-head">
    <div><h1>Trial Balance</h1><p>Neraca saldo per akun. Periode: ${esc(acctRangeLabel())}. Total debit harus sama dengan total kredit.</p></div>
    <div class="head-actions">
      <button class="btn" data-action="export-trial-balance">Ekspor Excel</button>
    </div>
  </header>
  <article class="card card-tight">${acctFilterBar({})}</article>
  <section class="kpis ledger-kpis">
    ${kpi("Total debit", rp(totalDebit), `${rows.length} akun bermutasi`)}
    ${kpi("Total kredit", rp(totalCredit), acctRangeLabel())}
    ${kpi("Selisih", rp(diff), Math.abs(diff) < 0.5 ? "Seimbang" : "Periksa jurnal", Math.abs(diff) < 0.5 ? "pos" : "neg")}
  </section>
  <article class="card">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Kode</th><th>Nama Akun</th><th>Kelompok</th><th class="num">Debit</th><th class="num">Kredit</th></tr></thead>
        <tbody>
          ${rows.length
            ? rows.map((row) => `<tr>
                <td class="strong">${coaCodeButton(row.code)}</td>
                <td>${esc(row.name)}</td>
                <td>${esc(row.group)}</td>
                <td class="num">${row.saldo > 0 ? acctCell(row.saldo) : "—"}</td>
                <td class="num">${row.saldo < 0 ? acctCell(-row.saldo) : "—"}</td>
              </tr>`).join("")
            : `<tr><td colspan="5"><p class="empty">Belum ada mutasi jurnal.</p></td></tr>`}
          ${rows.length ? `<tr class="acct-total"><td colspan="3">Total</td><td class="num">${acctCell(totalDebit)}</td><td class="num">${acctCell(totalCredit)}</td></tr>` : ""}
        </tbody>
      </table>
    </div>
  </article>`;
}

/* ---- halaman: Laba Rugi ---- */

function acctIncomeSection(title, list, totalLabel, total) {
  if (!list.length) return "";
  return `<tr class="acct-section"><td colspan="2">${esc(title)}</td></tr>
    ${list.map((row) => `<tr><td>${coaCodeButton(row.code)} ${esc(row.name)}</td><td class="num">${acctCell(row.saldo)}</td></tr>`).join("")}
    <tr class="acct-sub"><td>${esc(totalLabel)}</td><td class="num">${acctCell(total)}</td></tr>`;
}

function incomeStatementView() {
  const pl = acctIncomeStatement();
  const months = acctLastMonths(12).map((month) => ({ ...month, ...acctIncomeStatement(month.start, month.end) }));
  return `
  <header class="page-head">
    <div><h1>Laba Rugi</h1><p>Pendapatan, harga pokok, beban, dan laba bersih. Periode: ${esc(acctRangeLabel())}.</p></div>
    <div class="head-actions">
      <button class="btn" data-action="export-income-statement">Ekspor Excel</button>
    </div>
  </header>
  <article class="card card-tight">${acctFilterBar({})}</article>
  <section class="kpis">
    ${kpi("Total pendapatan", rp(pl.revenue + pl.otherIncomeTotal), acctRangeLabel())}
    ${kpi("Laba kotor", rp(pl.gross), `HPP ${rp(pl.hpp)}`, pl.gross >= 0 ? "pos" : "neg")}
    ${kpi("Laba operasional", rp(pl.operatingProfit), `Beban operasional ${rp(pl.opexTotal)}`, pl.operatingProfit >= 0 ? "pos" : "neg")}
    ${kpi("Laba bersih", rp(pl.netIncome), pl.netIncome >= 0 ? "Laba" : "Rugi", pl.netIncome >= 0 ? "pos" : "neg")}
  </section>
  <article class="card">
    <div class="card-head"><h2>Rincian Laba Rugi</h2><span class="chip gray">${esc(acctRangeLabel())}</span></div>
    <div class="table-wrap">
      <table class="acct-report">
        <thead><tr><th>Akun</th><th class="num">Jumlah</th></tr></thead>
        <tbody>
          ${acctIncomeSection("Pendapatan", pl.operating, "Total pendapatan", pl.revenue)}
          ${acctIncomeSection("Harga Pokok Penjualan", pl.cost, "Total HPP", pl.hpp)}
          <tr class="acct-sub"><td>Laba kotor</td><td class="num">${acctCell(pl.gross)}</td></tr>
          ${acctIncomeSection("Beban Operasional", pl.opex, "Total beban operasional", pl.opexTotal)}
          <tr class="acct-sub"><td>Laba operasional</td><td class="num">${acctCell(pl.operatingProfit)}</td></tr>
          ${acctIncomeSection("Pendapatan Lain", pl.otherIncome, "Total pendapatan lain", pl.otherIncomeTotal)}
          ${acctIncomeSection("Beban Lain", pl.otherExpense, "Total beban lain", pl.otherExpenseTotal)}
          <tr class="acct-total"><td>Laba (rugi) bersih</td><td class="num">${acctCell(pl.netIncome)}</td></tr>
        </tbody>
      </table>
    </div>
  </article>
  <article class="card">
    <div class="card-head"><h2>Ringkasan 12 Bulan</h2><span class="chip gray">per bulan</span></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Bulan</th><th class="num">Pendapatan</th><th class="num">HPP</th><th class="num">Laba Kotor</th><th class="num">Beban Operasional</th><th class="num">Laba Bersih</th></tr></thead>
        <tbody>
          ${months.map((m) => `<tr>
            <td class="strong">${esc(m.label)}</td>
            <td class="num">${acctCell(m.revenue)}</td>
            <td class="num">${acctCell(m.hpp)}</td>
            <td class="num">${acctCell(m.gross)}</td>
            <td class="num">${acctCell(m.opexTotal)}</td>
            <td class="num strong">${acctCell(m.netIncome)}</td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div>
  </article>`;
}

/* ---- halaman: Balance Sheet ---- */

function acctBalanceSection(title, list, totalLabel, total) {
  if (!list.length) return "";
  return `<tr class="acct-section"><td colspan="2">${esc(title)}</td></tr>
    ${list.map((row) => `<tr><td>${coaCodeButton(row.code)} ${esc(row.name)}</td><td class="num">${acctCell(row.saldo)}</td></tr>`).join("")}
    <tr class="acct-sub"><td>${esc(totalLabel)}</td><td class="num">${acctCell(total)}</td></tr>`;
}

function balanceSheetView() {
  const bs = acctBalanceSheet();
  const diff = bs.assets - bs.totalLiabEquity;
  return `
  <header class="page-head">
    <div><h1>Balance Sheet</h1><p>Posisi keuangan: aset, liabilitas, dan ekuitas. Periode: ${esc(acctRangeLabel())}.</p></div>
    <div class="head-actions">
      <button class="btn" data-action="export-balance-sheet">Ekspor Excel</button>
    </div>
  </header>
  <article class="card card-tight">${acctFilterBar({})}</article>
  <section class="kpis ledger-kpis">
    ${kpi("Total aset", rp(bs.assets), acctRangeLabel())}
    ${kpi("Total liabilitas", rp(bs.liabilities), "Jangka pendek + panjang")}
    ${kpi("Total ekuitas", rp(bs.totalEquity), `Termasuk laba bersih ${rp(bs.netIncome)}`, bs.totalEquity >= 0 ? "pos" : "neg")}
  </section>
  <article class="card">
    <div class="card-head"><h2>Aset</h2><span class="chip gray">${esc(acctRangeLabel())}</span></div>
    <div class="table-wrap">
      <table class="acct-report">
        <thead><tr><th>Akun</th><th class="num">Jumlah</th></tr></thead>
        <tbody>
          ${acctBalanceSection("Aset Lancar", bs.assetsCurrent, "Total aset lancar", bs.assetsCurrentTotal)}
          ${acctBalanceSection("Aset Tetap", bs.assetsFixed, "Total aset tetap", bs.assetsFixedTotal)}
          <tr class="acct-total"><td>Total aset</td><td class="num">${acctCell(bs.assets)}</td></tr>
        </tbody>
      </table>
    </div>
  </article>
  <article class="card">
    <div class="card-head"><h2>Liabilitas dan Ekuitas</h2><span class="chip gray">${esc(acctRangeLabel())}</span></div>
    <div class="table-wrap">
      <table class="acct-report">
        <thead><tr><th>Akun</th><th class="num">Jumlah</th></tr></thead>
        <tbody>
          ${acctBalanceSection("Liabilitas Jangka Pendek", bs.liabCurrent, "Total liabilitas jangka pendek", bs.liabCurrentTotal)}
          ${acctBalanceSection("Liabilitas Jangka Panjang", bs.liabLong, "Total liabilitas jangka panjang", bs.liabLongTotal)}
          <tr class="acct-sub"><td>Total liabilitas</td><td class="num">${acctCell(bs.liabilities)}</td></tr>
          <tr class="acct-section"><td colspan="2">Ekuitas</td></tr>
          ${bs.equityRows.map((row) => `<tr><td>${coaCodeButton(row.code)} ${esc(row.name)}</td><td class="num">${acctCell(row.saldo)}</td></tr>`).join("")}
          <tr><td>Laba (rugi) periode berjalan</td><td class="num">${acctCell(bs.netIncome)}</td></tr>
          <tr class="acct-sub"><td>Total ekuitas</td><td class="num">${acctCell(bs.totalEquity)}</td></tr>
          <tr class="acct-total"><td>Total liabilitas dan ekuitas</td><td class="num">${acctCell(bs.totalLiabEquity)}</td></tr>
        </tbody>
      </table>
    </div>
    <p class="ledger-foot"><span class="summary">${Math.abs(diff) < 0.5 ? "Aset sama dengan liabilitas dan ekuitas (seimbang)." : `Selisih aset terhadap liabilitas dan ekuitas: ${rp(diff)}.`}</span></p>
  </article>`;
}

/* ---- halaman: Posisi Keuangan 12 Bulan ---- */

function financialPositionView() {
  const months = acctLastMonths(12).map((month) => ({ ...month, bs: acctBalanceSheet("", month.end) }));
  const rows = [
    ["Aset lancar", (bs) => bs.assetsCurrentTotal],
    ["Aset tetap", (bs) => bs.assetsFixedTotal],
    ["Total aset", (bs) => bs.assets, "total"],
    ["Liabilitas jangka pendek", (bs) => bs.liabCurrentTotal],
    ["Liabilitas jangka panjang", (bs) => bs.liabLongTotal],
    ["Total liabilitas", (bs) => bs.liabilities, "sub"],
    ["Total ekuitas", (bs) => bs.totalEquity, "sub"],
    ["Total liabilitas dan ekuitas", (bs) => bs.totalLiabEquity, "total"],
  ];
  return `
  <header class="page-head">
    <div><h1>Posisi Keuangan 12 Bulan</h1><p>Aset, liabilitas, dan ekuitas pada akhir setiap bulan selama 12 bulan terakhir.</p></div>
    <div class="head-actions">
      <button class="btn" data-action="export-financial-position">Ekspor Excel</button>
    </div>
  </header>
  <article class="card">
    <div class="table-wrap">
      <table class="acct-month-table">
        <thead><tr><th>Keterangan</th>${months.map((m) => `<th class="num">${esc(m.label)}</th>`).join("")}</tr></thead>
        <tbody>
          ${rows.map(([label, fn, tone]) => `<tr class="${tone === "total" ? "acct-total" : tone === "sub" ? "acct-sub" : ""}"><td>${esc(label)}</td>${months.map((m) => `<td class="num">${acctCell(fn(m.bs))}</td>`).join("")}</tr>`).join("")}
        </tbody>
      </table>
    </div>
    <p class="ledger-foot"><span class="summary">Angka dihitung dari saldo jurnal sampai akhir bulan yang bersangkutan.</span></p>
  </article>`;
}

/* ---------------------------------------------------------------- jurnal */

function journalAccountName(code) {
  const account = (db.accounts || []).find((item) => item.code === code);
  return account ? account.name : "";
}

/** Nomor urut di ujung nomor bukti, mis. JV-093 → 93; tanpa angka → -1. */
function journalRefSeq(ref) {
  const match = /(\d+)\s*$/.exec(String(ref || ""));
  return match ? Number(match[1]) : -1;
}

function journalsSorted() {
  return [...(db.journals || [])].sort(
    (a, b) =>
      String(b.date || "").localeCompare(String(a.date || "")) ||
      journalRefSeq(b.ref) - journalRefSeq(a.ref) ||
      String(b.ref || "").localeCompare(String(a.ref || "")) ||
      (b.id || 0) - (a.id || 0),
  );
}

function journalTotals(row) {
  let debit = 0;
  let credit = 0;
  for (const line of row.lines || []) {
    debit += Number(line.debit) || 0;
    credit += Number(line.credit) || 0;
  }
  return { debit, credit };
}

function journalView() {
  const rows = journalsSorted();
  let sumDebit = 0;
  let sumCredit = 0;
  for (const row of rows) {
    const totals = journalTotals(row);
    sumDebit += totals.debit;
    sumCredit += totals.credit;
  }

  return `
  <header class="page-head">
    <div><h1>Jurnal</h1><p>Jurnal umum perusahaan — setiap entri harus seimbang: total debit sama dengan total kredit. Klik nomor bukti untuk melihat rincian, ubah, atau hapus.</p></div>
    <div class="head-actions">
      <button class="btn primary" data-action="new-journal">+ Jurnal</button>
    </div>
  </header>

  <article class="card">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Tanggal</th><th>No. Bukti</th><th>Keterangan</th><th class="num">Debit</th><th class="num">Kredit</th></tr></thead>
        <tbody>
          ${rows.length
            ? rows
                .map((row) => {
                  const totals = journalTotals(row);
                  return `<tr>
                    <td>${esc(fmtDate(row.date))}</td>
                    <td class="strong"><button type="button" class="journal-ref-link" data-action="view-journal" data-id="${row.id}" title="Klik untuk melihat rincian">${esc(row.ref || "—")}</button></td>
                    <td>${esc(row.description || "")}</td>
                    <td class="num">${totals.debit ? rp(totals.debit) : "—"}</td>
                    <td class="num">${totals.credit ? rp(totals.credit) : "—"}</td>
                  </tr>`;
                })
                .join("")
            : `<tr><td colspan="5"><p class="empty">Belum ada jurnal. Tambahkan lewat tombol + Jurnal.</p></td></tr>`}
        </tbody>
      </table>
    </div>
  </article>

  <p class="ledger-foot"><span class="summary">${rows.length} jurnal · Total debit ${rp(sumDebit)} · Total kredit ${rp(sumCredit)}</span></p>`;
}

function openJournalDetail(journalId, backPrev = null) {
  const row = (db.journals || []).find((item) => item.id === Number(journalId));
  if (!row) return toast("Jurnal tidak ditemukan.", "error");
  popupCtx = { kind: "journal", id: row.id };
  const lines = row.lines || [];
  const totals = journalTotals(row);
  const body = `
    <div class="journal-detail">
      <div class="journal-detail-actions">
        ${backPrev ? `<button type="button" class="btn small" data-popup-back>← Kembali</button>` : ""}
        <button type="button" class="btn small" id="journal-detail-edit">Ubah</button>
        ${row.src_type
          ? ""
          : `<button type="button" class="btn small danger" id="journal-detail-delete">Hapus</button>`}
        <button type="button" class="btn small" id="journal-detail-print">Print</button>
      </div>
      ${row.src_type
        ? `<p class="modal-text">${row.src_type === "group" ? "Jurnal gabungan otomatis mengikuti transaksi-transaksinya. Klik Ubah untuk memilih transaksi yang mau diubah." : "Jurnal otomatis mengikuti transaksinya. Klik Ubah untuk mengubah transaksi sumbernya."}</p>`
        : ""}
      <div class="journal-detail-meta">
        <div><span>Tanggal</span><strong>${esc(fmtDate(row.date))}</strong></div>
        <div><span>No. Bukti</span><strong>${esc(row.ref || "—")}</strong></div>
        <div><span>Keterangan</span><strong>${esc(row.description || "—")}</strong></div>
      </div>
      <div class="table-wrap">
        <table class="journal-detail-table">
          <thead><tr><th>Kode</th><th>Nama Akun</th><th>Memo</th><th class="num">Debit</th><th class="num">Kredit</th></tr></thead>
          <tbody>
            ${lines
              .map(
                (line) => `<tr>
                  <td>${coaCodeButton(line.account)}</td>
                  <td>${esc(journalAccountName(line.account))}</td>
                  <td>${esc(line.memo || "—")}</td>
                  <td class="num">${line.debit ? rp(line.debit) : "—"}</td>
                  <td class="num">${line.credit ? rp(line.credit) : "—"}</td>
                </tr>`,
              )
              .join("")}
            <tr class="total">
              <td colspan="3">Total</td>
              <td class="num">${rp(totals.debit)}</td>
              <td class="num">${rp(totals.credit)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>`;

  const form = showModal({
    title: `Rincian jurnal ${row.ref || ""}`.trim(),
    subtitle: "Baris akun COA yang membentuk jurnal ini.",
    body,
    submit: "Tutup",
    onSubmit: async () => {},
  });
  form.classList.add("modal-card-wide");
  form.querySelector("[data-cancel]").hidden = true;
  form.querySelector("#journal-detail-edit")?.addEventListener("click", () => {
    modal.close();
    if (row.src_type === "cashflow") return openTransactionForm({ cashflowId: row.src_id });
    if (row.src_type === "transaction") return openTransactionForm({ transactionId: row.src_id });
    if (row.src_type === "group") return openGroupJournalEdit(row);
    openJournalModal(row.id);
  });
  form.querySelector("#journal-detail-delete")?.addEventListener("click", async () => {
    modal.close();
    const yes = await askConfirm({
      title: "Hapus jurnal",
      message: `Hapus jurnal "${row.ref || ""} ${row.description || ""}"?`,
    });
    if (!yes) return;
    try {
      await api(`/journals/${row.id}`, { method: "DELETE" });
      await reload();
      toast("Jurnal dihapus.");
    } catch (err) {
      toast(err.message, "error");
    }
  });
  form.querySelector("#journal-detail-print").addEventListener("click", () => printJournal(row));
  form.querySelector("[data-popup-back]")?.addEventListener("click", () => {
    modal.close();
    openPreviousPopup(backPrev);
  });
}

/** Jurnal gabungan: pilih transaksi sumber yang mau diubah. */
function openGroupJournalEdit(row) {
  const sources = (row.src_ids || [])
    .map((id) => (db.cashflow || []).find((item) => item.id === Number(id)))
    .filter(Boolean);
  if (!sources.length) return toast("Transaksi sumber tidak ditemukan.", "error");
  if (sources.length === 1) return openCashflowModal(sources[0].id);
  /* Semua baris dengan header sama (tanggal, jenis, kode kas, proyek, pihak)
     disunting sebagai satu form berbaris seperti JV-139. */
  const base = sources[0];
  const sameHeader = sources.every(
    (t) =>
      t.date === base.date &&
      t.kind === base.kind &&
      String(t.cash_code || "") === String(base.cash_code || "") &&
      String(t.project_code || "") === String(base.project_code || "") &&
      Number(t.party_id || 0) === Number(base.party_id || 0) &&
      String(t.party_role || "") === String(base.party_role || ""),
  );
  if (sameHeader) return openCashflowModal(null, { rows: sources });
  const body = `
    <div class="journal-detail">
      <p class="modal-text">Pilih transaksi yang mau diubah. Perubahan langsung memperbarui jurnal gabungan.</p>
      <div class="table-wrap">
        <table class="journal-detail-table">
          <thead><tr><th>Tanggal</th><th>Keterangan</th><th class="num">Nominal</th><th></th></tr></thead>
          <tbody>
            ${sources
              .map(
                (t) => `<tr>
                  <td>${esc(fmtDate(t.date))}</td>
                  <td>${esc(t.description || "—")}</td>
                  <td class="num">${rp(t.amount)}</td>
                  <td><button type="button" class="btn small" data-cf-edit="${t.id}">Ubah</button></td>
                </tr>`,
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>`;
  const form = showModal({
    title: `Ubah transaksi ${row.ref || ""}`.trim(),
    subtitle: "Jurnal gabungan mengikuti transaksi sumbernya.",
    body,
    submit: "Tutup",
    onSubmit: async () => {},
  });
  form.classList.add("modal-card-wide");
  form.querySelector("[data-cancel]").hidden = true;
  form.querySelectorAll("[data-cf-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-cf-edit"));
      modal.close();
      openCashflowModal(id);
    });
  });
}

/** Cetak rincian jurnal: hanya area cetak yang tampil, sisanya disembunyikan lewat CSS print. */
function printJournal(row) {
  if (!row) return;
  const lines = row.lines || [];
  const totals = journalTotals(row);
  let area = document.getElementById("print-area");
  if (!area) {
    area = document.createElement("div");
    area.id = "print-area";
    area.className = "print-area";
    document.body.appendChild(area);
  }
  area.innerHTML = `
    <div class="print-kop">
      <img src="/assets/logo-dpm.png" alt="Logo PT DPM">
      <div>
        <strong>PT. DIANDE PUTRA MANDIRI</strong>
        <span>Rincian Jurnal Umum</span>
      </div>
    </div>
    <table class="print-meta">
      <tr><td>Tanggal</td><td>: ${esc(fmtDate(row.date))}</td></tr>
      <tr><td>No. Bukti</td><td>: ${esc(row.ref || "—")}</td></tr>
      <tr><td>Keterangan</td><td>: ${esc(row.description || "—")}</td></tr>
    </table>
    <table class="print-table">
      <thead><tr><th>Kode Akun</th><th>Nama Akun</th><th>Memo</th><th class="num">Debit</th><th class="num">Kredit</th></tr></thead>
      <tbody>
        ${lines
          .map(
            (line) => `<tr>
              <td>${esc(line.account)}</td>
              <td>${esc(journalAccountName(line.account))}</td>
              <td>${esc(line.memo || "—")}</td>
              <td class="num">${line.debit ? rp(line.debit) : "—"}</td>
              <td class="num">${line.credit ? rp(line.credit) : "—"}</td>
            </tr>`,
          )
          .join("")}
        <tr class="total">
          <td colspan="3">Total</td>
          <td class="num">${rp(totals.debit)}</td>
          <td class="num">${rp(totals.credit)}</td>
        </tr>
      </tbody>
    </table>
    <p class="print-foot">Dicetak ${esc(new Date().toLocaleString("id-ID"))}</p>`;
  document.body.classList.add("printing-journal");
  window.addEventListener(
    "afterprint",
    () => document.body.classList.remove("printing-journal"),
    { once: true },
  );
  window.print();
}

function journalLineRowHtml(line = {}) {
  const accounts = db.accounts || [];
  return `<div class="journal-line" style="display:grid;grid-template-columns:minmax(180px,2fr) 1fr 1fr 1.4fr auto;gap:8px;align-items:end;margin-bottom:8px">
    <div class="field"><label>Akun COA</label><select name="account" class="journal-account">
      <option value="">— Pilih akun —</option>
      ${accounts.map((a) => `<option value="${esc(a.code)}"${line.account === a.code ? " selected" : ""}>${esc(a.code)} - ${esc(a.name)}</option>`).join("")}
    </select></div>
    <div class="field"><label>Debit</label><input type="text" name="debit" data-money inputmode="numeric" value="${line.debit ? num(line.debit) : ""}" placeholder="0"></div>
    <div class="field"><label>Kredit</label><input type="text" name="credit" data-money inputmode="numeric" value="${line.credit ? num(line.credit) : ""}" placeholder="0"></div>
    <div class="field"><label>Memo</label><input type="text" name="memo" value="${esc(line.memo || "")}" placeholder="Opsional"></div>
    <button type="button" class="btn small danger journal-remove" title="Hapus baris">×</button>
  </div>`;
}

function openJournalModal(journalId = null) {
  const row = journalId ? (db.journals || []).find((item) => item.id === Number(journalId)) : null;
  const lines = row?.lines?.length ? row.lines : [{}, {}];
  const projectCodes = [
    ...new Set([
      ...(db.projects || []).map(shortProjectCode).filter(Boolean),
      ...(row?.project_code ? [row.project_code] : []),
    ]),
  ].sort((a, b) => a.localeCompare(b, "id"));
  const parties = [...(db.parties || [])].sort((a, b) =>
    String(a.name || "").localeCompare(String(b.name || ""), "id"),
  );
  const selectedProject = String(row?.project_code || "").toUpperCase();
  const selectedParty = row?.party_id ? Number(row.party_id) : "";
  const body = `
    <div class="form-grid">
      <div class="field-row">
        ${field("Tanggal", `<input type="date" name="date" id="f-date" value="${row?.date ?? todayIso()}">`)}
        ${field("No. bukti", textInput("jref", row?.ref ?? "", "Otomatis — JV-001"))}
      </div>
      <div class="field-row">
        ${field("Proyek (opsional)", `<select name="project_code" id="f-project_code">
          <option value="">— Tidak terkait proyek —</option>
          ${projectCodes.map((code) => `<option value="${esc(code)}"${selectedProject === code ? " selected" : ""}>${esc(code)}</option>`).join("")}
        </select>`)}
        ${field("Pihak (opsional)", `<select name="party_id" id="f-party_id">
          <option value="">— Tanpa pihak —</option>
          ${parties.map((party) => `<option value="${party.id}"${String(selectedParty) === String(party.id) ? " selected" : ""}>${esc(party.name)} (${esc(party.type || "Lainnya")})</option>`).join("")}
        </select>`)}
      </div>
      ${field("Keterangan", textInput("jdescription", row?.description ?? "", "Contoh: Penyesuaian biaya operasional"))}
    </div>
    <div class="field">
      <label>Baris jurnal (total debit = total kredit)</label>
      <div id="journal-lines">${lines.map((line) => journalLineRowHtml(line)).join("")}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn small" id="journal-add-line">+ Tambah baris</button>
        <small id="journal-balance"></small>
      </div>
    </div>`;

  const form = showModal({
    title: row ? "Ubah jurnal" : "Jurnal baru",
    subtitle:
      "Pilih akun COA, lalu isi debit atau kredit tiap baris. Total debit harus sama dengan total kredit. Baris yang memakai akun kas (1101, 1104–1107) otomatis tercatat di Buku Kas: debit = uang masuk, kredit = uang keluar. Proyek dan pihak opsional; bila diisi, baris Buku Kas ikut masuk proyek dan pihak itu.",
    body,
    onSubmit: async (element) => {
      const payload = {
        date: element.querySelector("#f-date").value,
        ref: element.querySelector('[name="jref"]').value,
        description: element.querySelector('[name="jdescription"]').value,
        project_code: element.querySelector("#f-project_code").value,
        party_id: element.querySelector("#f-party_id").value ? Number(element.querySelector("#f-party_id").value) : null,
        lines: [...element.querySelectorAll("#journal-lines .journal-line")].map((lineEl) => ({
          account: lineEl.querySelector(".journal-account").value,
          debit: money(lineEl.querySelector('[name="debit"]').value),
          credit: money(lineEl.querySelector('[name="credit"]').value),
          memo: lineEl.querySelector('[name="memo"]').value,
        })),
      };
      if (!payload.date) throw new Error("Tanggal wajib diisi.");
      if (row) {
        await api(`/journals/${row.id}`, { method: "PUT", body: payload });
      } else {
        await api("/journals", { method: "POST", body: payload });
      }
      await reload();
      toast(row ? "Jurnal diperbarui." : "Jurnal disimpan.");
    },
  });

  const container = form.querySelector("#journal-lines");
  const balance = form.querySelector("#journal-balance");
  const updateBalance = () => {
    let debit = 0;
    let credit = 0;
    for (const lineEl of container.querySelectorAll(".journal-line")) {
      debit += money(lineEl.querySelector('[name="debit"]').value);
      credit += money(lineEl.querySelector('[name="credit"]').value);
    }
    balance.textContent = `Total debit ${rp(debit)} · Total kredit ${rp(credit)}${debit === credit ? " (seimbang)" : " (belum seimbang)"}`;
  };
  const wire = (lineEl) => {
    lineEl.querySelector(".journal-remove").addEventListener("click", () => {
      if (container.querySelectorAll(".journal-line").length <= 2) {
        toast("Jurnal minimal 2 baris.", "error");
        return;
      }
      lineEl.remove();
      updateBalance();
    });
    lineEl.querySelectorAll("input").forEach((input) => input.addEventListener("input", updateBalance));
  };
  container.querySelectorAll(".journal-line").forEach(wire);
  form.querySelector("#journal-add-line").addEventListener("click", () => {
    container.insertAdjacentHTML("beforeend", journalLineRowHtml({}));
    wire(container.lastElementChild);
    updateBalance();
  });
  updateBalance();
}

/* -------------------------------------------------------------- pengguna */

async function loadUsers() {
  state.users = await api("/users");
}

/** Perkecil gambar pilihan pengguna menjadi avatar persegi (data URL JPEG). */
function resizePhoto(file, size = 256) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      reject(new Error("Pilih berkas gambar PNG, JPEG, atau WebP."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Berkas tidak bisa dibaca."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("Gambar tidak bisa dibuka."));
      image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        const scale = Math.max(size / image.width, size / image.height);
        const w = image.width * scale;
        const h = image.height * scale;
        ctx.drawImage(image, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/** Identitas akun di sidebar, judul halaman, dan menu khusus pemilik. */
function applyAccount(account) {
  if (!account) return;
  me = account;
  const company = me.company || me.name || me.username || "LamanKeuangan";
  document.title = `LamanKeuangan ERP — ${company}`;
  const foot = document.getElementById("foot-company");
  if (foot) foot.textContent = company;

  const box = document.getElementById("side-user");
  if (box) {
    box.hidden = false;
    const photo = document.getElementById("user-photo");
    const initials = document.getElementById("user-initials");
    if (photo && initials) {
      if (me.photo) {
        photo.src = me.photo;
        photo.hidden = false;
        initials.hidden = true;
      } else {
        photo.hidden = true;
        photo.removeAttribute("src");
        initials.hidden = false;
        initials.textContent = String(me.name || me.username || "?").trim().slice(0, 2).toUpperCase();
      }
    }
    document.getElementById("user-name").textContent = me.name || me.username;
    document.getElementById("user-role").textContent =
      me.role === "owner"
        ? "Pemilik akun"
        : me.role === "project"
          ? `Admin proyek · ${me.projectCode || "—"}`
          : me.unlimited
            ? "Pengguna · proyek tanpa batas"
            : `Pengguna · maks ${me.maxProjects} proyek`;
  }

}

/** Detail perusahaan/akun yang sedang masuk. */
function companyDetails() {
  const company = me?.company || me?.name || me?.username || "—";
  const unlimited = me?.role === "owner" || me?.unlimited;
  const created = me?.created_at ? fmtDate(String(me.created_at).slice(0, 10)) : "—";
  const initials = String(me?.name || me?.username || "?").trim().slice(0, 2).toUpperCase();
  return `
  <article class="card profile-card">
    <div class="profile-head">
      ${me?.photo
        ? `<img class="avatar avatar-lg" src="${esc(me.photo)}" alt="Foto profil ${esc(me?.name || "")}">`
        : `<span class="avatar avatar-lg avatar-fallback">${esc(initials)}</span>`}
      <div class="profile-head-text">
        <strong>${esc(company)}</strong>
        <small>${esc(me?.username || "")}</small>
      </div>
      <button class="btn small" data-action="change-photo">Ubah foto</button>
    </div>
    <div class="profile-grid">
      <div><span>Perusahaan</span><strong>${esc(company)}</strong></div>
      <div><span>Username</span><strong>${esc(me?.username || "—")}</strong></div>
      ${me?.email ? `<div><span>Email</span><strong>${esc(me.email)}</strong></div>` : ""}
      <div><span>Peran</span><strong>${me?.role === "owner" ? "Pemilik akun" : me?.role === "project" ? "Admin proyek" : "Pengguna"}</strong></div>
      <div><span>Proyek</span><strong>${me?.role === "project" ? esc(`${me?.projectCode || ""} · ${me?.projectName || ""}`) : `${me?.projectsUsed ?? 0}${unlimited ? " · tanpa batas" : ` dari ${me?.maxProjects ?? 0}`}`}</strong></div>
      <div><span>Batas proyek</span><strong>${unlimited ? "Tanpa batas" : `${me?.maxProjects ?? 0} proyek`}</strong></div>
      <div><span>Akun dibuat</span><strong>${created}</strong></div>
    </div>
  </article>`;
}

function usersView() {
  const isOwner = me?.role === "owner";
  const rows = isOwner ? state.users : [];
  const pendingCount = rows.filter((u) => u.status === "pending").length;
  return `
  <header class="page-head">
    <div><h1>Pengguna</h1><p>Informasi perusahaan akun ini${isOwner ? ` dan akun yang boleh masuk${pendingCount ? ` · ${pendingCount} menunggu persetujuan` : ""}` : ""}</p></div>
    ${isOwner
      ? `<div class="head-actions"><button class="btn primary" data-action="new-user">+ Pengguna</button></div>`
      : ""}
  </header>

  ${companyDetails()}

  ${isOwner ? `<article class="card">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Username</th><th>Nama</th><th>Peran</th><th>Status</th><th class="num">Proyek</th><th class="num">Batas proyek</th><th></th></tr></thead>
        <tbody>
          ${rows.length
            ? rows
                .map((u) => {
                  const pending = u.status === "pending";
                  return `<tr>
                  <td class="strong">${esc(u.username)}${u.google ? ` <span class="chip gray">Google</span>` : ""}</td>
                  <td>${esc(u.name || "—")}</td>
                  <td><span class="role-chip ${u.role === "owner" ? "owner" : "member"}">${u.role === "owner" ? "Pemilik" : u.role === "project" ? `Admin proyek${u.projectCode ? ` · ${esc(u.projectCode)}` : ""}` : "Pengguna"}</span></td>
                  <td><span class="status-chip ${pending ? "pending" : "active"}">${pending ? "Menunggu" : "Aktif"}</span></td>
                  <td class="num">${u.projects}</td>
                  <td class="num">${u.role === "owner" || !u.maxProjects ? "Tanpa batas" : `${u.maxProjects}`}</td>
                  <td class="num actions-cell">
                    ${pending
                      ? `<button class="btn small primary" data-action="approve-user" data-id="${u.id}">Setujui</button>
                         <button class="btn small danger" data-action="reject-user" data-id="${u.id}">Tolak</button>`
                      : `<button class="btn small" data-action="edit-user" data-id="${u.id}">Ubah</button>
                         ${u.role === "owner" ? "" : `<button class="btn small danger" data-action="delete-user" data-id="${u.id}">Hapus</button>`}`}
                  </td>
                </tr>`;
                })
                .join("")
            : `<tr><td colspan="7"><p class="empty">Belum ada pengguna.</p></td></tr>`}
        </tbody>
      </table>
    </div>
  </article>` : ""}

  ${isOwner
    ? `<p class="ledger-foot"><span class="summary">Batas proyek 0 berarti tanpa batas. Akun pemilik selalu tanpa batas.</span></p>`
    : ""}`;
}

async function openUserModal(userId = null) {
  const user = userId ? state.users.find((u) => u.id === Number(userId)) : null;
  const isNew = !user;
  const projects = await api("/projects").catch(() => []);
  const currentRole = user?.role === "project" ? "project" : "member";
  const projectChoices = projects.length
    ? projects
        .map(
          (p) =>
            `<option value="${p.id}"${Number(user?.projectId) === p.id ? " selected" : ""}>${esc(p.code)} · ${esc(p.name)}</option>`,
        )
        .join("")
    : `<option value="">Belum ada proyek</option>`;
  const body = `
    <div class="form-grid">
      ${field(
        "Username",
        isNew
          ? textInput("username", "", "Contoh: DPM", 'autocomplete="off" spellcheck="false"')
          : `<input type="text" value="${esc(user.username)}" disabled>`,
      )}
      ${field("Nama tampilan", textInput("name", user?.name ?? "", "Contoh: PT. Contoh Jaya"))}
      ${field(
        "Peran",
        `<select name="role" id="f-role"${user?.role === "owner" ? " disabled" : ""}>
          ${user?.role === "owner" ? `<option value="owner" selected>Pemilik akun</option>` : ""}
          <option value="member"${currentRole === "member" ? " selected" : ""}>Pengguna — data miliknya sendiri</option>
          <option value="project"${currentRole === "project" ? " selected" : ""}>Admin proyek — hanya tambah/ubah transaksi</option>
        </select>`,
      )}
      <div id="f-project-wrap"${currentRole === "project" ? "" : " hidden"}>${field(
        "Proyek yang diawasi",
        `<select name="projectId" id="f-projectId">${projectChoices}</select>`,
      )}</div>
      ${field(
        isNew ? "Password" : "Password baru",
        `<input type="password" name="password" id="f-password" autocomplete="new-password" placeholder="${isNew ? "min. 6 karakter" : "biarkan kosong bila tetap"}">`,
      )}
      ${field(
        "Maksimal proyek (0 = tanpa batas)",
        `<input type="number" name="maxProjects" id="f-max" min="0" step="1" value="${user ? Number(user.maxProjects) || 0 : 5}">`,
      )}
    </div>
    <p class="modal-text">Admin proyek melihat seluruh modul proyek yang diawasi, tetapi hanya bisa menambah atau mengubah transaksi — tanpa hapus transaksi, ubah proyek, kategori, cashflow, atau aset. Batas proyek tidak berlaku untuk admin proyek.</p>`;

  const form = showModal({
    title: isNew ? "Pengguna baru" : `Ubah pengguna ${user.username}`,
    subtitle: isNew
      ? "Akun buatan pemilik langsung aktif. Pilih peran sesuai pekerjaannya."
      : "",
    submit: isNew ? "Buat pengguna" : "Simpan",
    body,
    onSubmit: async (element) => {
      const data = new FormData(element);
      const role = data.get("role") === "project" ? "project" : "member";
      const payload = { name: data.get("name"), role };
      if (role === "project") payload.projectId = Number(data.get("projectId"));
      else payload.maxProjects = Number(data.get("maxProjects")) || 0;
      if (String(data.get("password") || "")) payload.password = data.get("password");

      if (isNew) {
        await api("/users", {
          method: "POST",
          body: { ...payload, username: data.get("username") },
        });
      } else {
        await api(`/users/${user.id}`, { method: "PUT", body: payload });
      }
      await loadUsers();
      render();
      toast(isNew ? "Pengguna baru dibuat." : "Pengguna diperbarui.");
    },
  });

  const roleSelect = form.querySelector("#f-role");
  roleSelect?.addEventListener("change", () => {
    const wrap = form.querySelector("#f-project-wrap");
    if (wrap) wrap.hidden = roleSelect.value !== "project";
  });
}

/* ------------------------------------------------------- cashflow perusahaan */

function cashflowView() {
  const period = cashflowFilterPeriod();
  const rows = cashflowRows();
  const totals = cashflowTotals(rows);
  const months = cashflowMonthly(rows);
  const outflow = cashflowCategoryBreakdown("keluar", rows);
  const inflow = cashflowCategoryBreakdown("masuk", rows);
  const outflowShare = totals.masuk ? pct(totals.keluar, totals.masuk) : "—";
  const cashCodesAll = cashflowCashCodes();
  const activeCashCodes = Array.isArray(ui.cashflow.cashCodes) ? ui.cashflow.cashCodes.length : cashCodesAll.length;
  const filterActive = ui.cashflow.kinds.length !== 2 || activeCashCodes !== cashCodesAll.length;

  return `
  <header class="page-head">
    <div>
      <h1>Transaksi</h1>
      <p>Semua transaksi kas perusahaan dan proyek dalam satu daftar. Bila proyek diisi, transaksi otomatis masuk Buku Kas Proyek; jurnal juga otomatis.</p>
    </div>
    <div class="head-actions">
      <button class="btn" data-action="export-cashflow">Ekspor Excel</button>
      <button class="btn primary" data-action="new-cashflow">+ Transaksi</button>
    </div>
  </header>

  <section class="kpis">
    ${kpi("Total cash in", rp(totals.masuk), `${cashflowPeriodLabel()} · ${totals.count} transaksi`)}
    ${kpi("Total cash out", rp(totals.keluar), totals.masuk ? `${outflowShare} dari cash in` : "Belum ada cash in pada periode ini")}
    ${kpi("Saldo kas perusahaan", rp(totals.net), "Cash in − cash out", totals.net < 0 ? "neg" : "pos")}
    ${kpi("Transaksi tercatat", totals.count, totals.last_date ? `Terakhir ${fmtDate(totals.last_date)}` : "Belum ada transaksi", totals.count ? "" : "muted")}
  </section>

  <section class="grid-2">
    <article class="card">
      <div class="card-head"><h2>Arus Kas Bulanan</h2></div>
      ${monthlyBarsHtml(months, { in: "Cash In", out: "Cash Out" })}
    </article>
    <article class="card">
      ${cashflowChartsHtml(period, outflow, inflow)}
    </article>
  </section>

  <article class="card">
    <div class="filters">
      <div class="filter-pop">
        <button class="btn${filterActive ? " primary" : ""}" data-action="cashflow-filter-toggle" aria-expanded="${ui.cashflow.filterOpen ? "true" : "false"}">Filter jenis & kode kas${filterActive ? ` (${ui.cashflow.kinds.length}/2 jenis, ${activeCashCodes}/${cashCodesAll.length} kode kas)` : ""}</button>
        <div class="filter-panel"${ui.cashflow.filterOpen ? "" : " hidden"} role="group" aria-label="Filter jenis dan kode kas">
          <div class="filter-group">
            <span class="filter-group-title">Jenis</span>
            <div class="filter-checks" role="group" aria-label="Filter jenis transaksi">
              <label class="filter-check"><input type="checkbox" data-action="cashflow-kind-check" value="masuk"${ui.cashflow.kinds.includes("masuk") ? " checked" : ""}><span>Cash In</span></label>
              <label class="filter-check"><input type="checkbox" data-action="cashflow-kind-check" value="keluar"${ui.cashflow.kinds.includes("keluar") ? " checked" : ""}><span>Cash Out</span></label>
            </div>
          </div>
          <div class="filter-group">
            <span class="filter-group-title">Kode kas</span>
            <div class="filter-checks filter-checks-col" role="group" aria-label="Filter kode kas">
              ${cashCodesAll.map((code) => {
                const checked = !Array.isArray(ui.cashflow.cashCodes) || ui.cashflow.cashCodes.includes(code);
                return `<label class="filter-check" title="${esc(kasCodeTitle(code) || code)}"><input type="checkbox" data-action="cashflow-cash-code-check" value="${esc(code)}"${checked ? " checked" : ""}><span>${esc(code)}${kasCodeTitle(code) ? ` — ${esc(kasCodeTitle(code))}` : ""}</span></label>`;
              }).join("")}
            </div>
          </div>
        </div>
      </div>
      <select data-action="cashflow-project" aria-label="Filter kode proyek cashflow">
        <option value="">Semua kode proyek</option>
        ${cashflowProjectCodes().map((code) => `<option value="${esc(code)}"${ui.cashflow.projectCode === code ? " selected" : ""}>${esc(code)}</option>`).join("")}
      </select>
      <select data-action="cashflow-party" aria-label="Filter pihak cashflow">
        <option value="">Semua pihak</option>
        ${(db.parties || []).map((party) => `<option value="${party.id}"${Number(ui.cashflow.partyId) === party.id ? " selected" : ""}>${esc(party.name)}</option>`).join("")}
      </select>
      <select data-action="cashflow-period" aria-label="Filter periode cashflow">${periodOptions(ui.cashflow.period)}</select>
      <label class="date-field"><span>Dari</span><input type="date" data-action="cashflow-date-from" aria-label="Dari tanggal" value="${esc(ui.cashflow.dateFrom)}"></label>
      <label class="date-field"><span>Sampai</span><input type="date" data-action="cashflow-date-to" aria-label="Sampai tanggal" value="${esc(ui.cashflow.dateTo)}"></label>
      <input class="search" id="cashflow-search" type="search" placeholder="Cari kategori, keterangan, atau referensi…" value="${esc(ui.cashflow.search)}">
      <button class="btn" data-action="cashflow-reset">Reset</button>
    </div>
  </article>

  <article class="card" style="padding-top:10px">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Tanggal</th><th>Kode Kas</th><th>Kode Proyek</th><th>Kategori</th><th>Keterangan</th><th>Pihak</th><th>Jenis</th><th class="num">Nominal</th><th>Referensi</th><th class="num">Aksi</th></tr></thead>
        <tbody id="cashflow-body">${cashflowRowsHtml()}</tbody>
      </table>
    </div>
  </article>

  <div class="ledger-foot">
    <span class="summary" id="cashflow-summary">${cashflowSummaryText()}</span>
    <div class="actions">
      <button class="btn" data-action="cashflow-edit-selected"${ui.cashflow.selected ? "" : " disabled"}>Ubah</button>
      <button class="btn danger" data-action="cashflow-delete-selected"${ui.cashflow.selected ? "" : " disabled"}>Hapus</button>
    </div>
  </div>`;
}

function renderCashflowRows() {
  const body = document.getElementById("cashflow-body");
  if (!body) return render();
  body.innerHTML = cashflowRowsHtml();
  const summary = document.getElementById("cashflow-summary");
  if (summary) summary.textContent = cashflowSummaryText();
}

/* Slider grafik cashflow: dot bisa diklik, grafik bisa digeser/di-drag. */

let cashflowChartObserver = null;

function setCashflowChartDots(index) {
  document.querySelectorAll(".chart-dot").forEach((dot) => {
    const active = Number(dot.dataset.index) === index;
    dot.classList.toggle("active", active);
    dot.setAttribute("aria-selected", String(active));
  });
}

function showCashflowChart(index) {
  const track = document.getElementById("cashflow-chart-track");
  if (!track) return;
  const next = Math.min(Math.max(Number(index) || 0, 0), track.children.length - 1);
  ui.cashflow.chart = next;
  setCashflowChartDots(next);
  const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  track.scrollTo({ left: next * track.clientWidth, behavior: smooth ? "smooth" : "auto" });
}

function initCashflowCarousel() {
  const track = document.getElementById("cashflow-chart-track");
  if (!track) return;
  const count = track.children.length;
  ui.cashflow.chart = Math.min(Math.max(ui.cashflow.chart || 0, 0), count - 1);

  const align = () => {
    track.scrollLeft = ui.cashflow.chart * track.clientWidth;
  };
  align();

  let frame = 0;
  track.addEventListener(
    "scroll",
    () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!track.clientWidth) return;
        const index = Math.min(count - 1, Math.max(0, Math.round(track.scrollLeft / track.clientWidth)));
        if (index !== ui.cashflow.chart) {
          ui.cashflow.chart = index;
          setCashflowChartDots(index);
        }
      });
    },
    { passive: true },
  );

  track.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      showCashflowChart(ui.cashflow.chart + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      showCashflowChart(ui.cashflow.chart - 1);
    }
  });

  // Drag dengan mouse/pen; sentuhan sudah ditangani scroll native.
  let drag = null;
  track.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch" || event.button !== 0) return;
    drag = { startX: event.clientX, startLeft: track.scrollLeft, moved: false };
    track.classList.add("dragging");
    track.setPointerCapture(event.pointerId);
  });
  track.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    if (Math.abs(dx) > 4) drag.moved = true;
    if (drag.moved) track.scrollLeft = drag.startLeft - dx;
  });
  const endDrag = (event) => {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    track.classList.remove("dragging");
    if (track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
    if (moved) showCashflowChart(Math.round(track.scrollLeft / track.clientWidth));
  };
  track.addEventListener("pointerup", endDrag);
  track.addEventListener("pointercancel", endDrag);

  cashflowChartObserver?.disconnect();
  cashflowChartObserver = new ResizeObserver(align);
  cashflowChartObserver.observe(track);
}

function homeView() {
  const modules = [
    { route: "transactions", title: "Transaksi", desc: "Kas masuk & keluar", icon: "💸", mod: "TRANSAKSI" },
    { route: "ledger", title: "Buku Kas Proyek", desc: "Buku kas per proyek", icon: "📒", mod: "TRANSAKSI" },
    { route: "overview", title: "Dashboard", desc: "Ringkasan keuangan", icon: "📊", mod: "DASHBOARD" },
    { route: "reports", title: "Laporan Kas", desc: "Laporan kas proyek & pihak", icon: "🧾", mod: "LAPORAN" },
    { route: "journals", title: "Jurnal Umum", desc: "Debit/kredit COA", icon: "📘", mod: "LAPORAN" },
    { route: "coa", title: "Chart of Accounts", desc: "Daftar akun COA", icon: "🗂️", mod: "AKUNTANSI" },
    { route: "jurnal-efektif", title: "Jurnal Efektif", desc: "Semua baris jurnal", icon: "📑", mod: "AKUNTANSI" },
    { route: "general-ledger", title: "General Ledger", desc: "Mutasi per akun", icon: "📚", mod: "AKUNTANSI" },
    { route: "trial-balance", title: "Trial Balance", desc: "Neraca saldo", icon: "⚖️", mod: "AKUNTANSI" },
    { route: "income-statement", title: "Laba Rugi", desc: "Pendapatan & beban", icon: "📈", mod: "AKUNTANSI" },
    { route: "balance-sheet", title: "Balance Sheet", desc: "Aset, liabilitas, ekuitas", icon: "🏦", mod: "AKUNTANSI" },
    { route: "financial-position", title: "Posisi Keuangan", desc: "12 bulan terakhir", icon: "🗓️", mod: "AKUNTANSI" },
    { route: "assets", title: "Aset Perusahaan", desc: "Aset tetap & penyusutan", icon: "🏗️", mod: "KEUANGAN" },
    { route: "employees", title: "Karyawan", desc: "Data karyawan", icon: "👷", mod: "HRIS" },
    { route: "payrolls", title: "Payroll", desc: "Upah & jurnal gaji", icon: "💰", mod: "HRIS" },
    { route: "hrdebts", title: "Hutang Piutang", desc: "Utang upah & kasbon", icon: "🤝", mod: "HRIS" },
    { route: "projects", title: "Proyek", desc: "Master proyek", icon: "🏢", mod: "MASTER" },
    { route: "categories", title: "Kategori", desc: "Kategori arus kas", icon: "🏷️", mod: "MASTER" },
    { route: "cash-codes", title: "Kode Kas", desc: "Master kode kas", icon: "🔖", mod: "MASTER" },
    { route: "parties", title: "Pihak", desc: "Vendor & penerima", icon: "👥", mod: "MASTER" },
    { route: "users", title: "Pengguna", desc: "Akun & perusahaan", icon: "⚙️", mod: "PENGATURAN" },
  ];
  const groups = [];
  for (const m of modules) {
    if (!groups.length || groups[groups.length - 1].mod !== m.mod) groups.push({ mod: m.mod, items: [] });
    groups[groups.length - 1].items.push(m);
  }
  return `
  <header class="page-head">
    <div>
      <h1>Beranda</h1>
      <p>Akses cepat ke semua modul LamanKeuangan.</p>
    </div>
  </header>
  ${groups.map((g) => `
    <article class="card" style="margin-bottom:16px">
      <p class="modal-text" style="font-weight:700;letter-spacing:.04em;margin-bottom:12px">${esc(g.mod)}</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px">
        ${g.items.map((m) => `
          <a href="#/${m.route}" style="display:flex;gap:12px;align-items:flex-start;padding:14px;border:1px solid var(--line,#e5e7eb);border-radius:10px;text-decoration:none;color:inherit;background:var(--card,#fff)">
            <span style="font-size:26px;line-height:1">${m.icon}</span>
            <span>
              <strong style="display:block;font-size:13px">${esc(m.title)}</strong>
              <small style="color:var(--muted,#6b7280);font-size:11px">${esc(m.desc)}</small>
            </span>
          </a>`).join("")}
      </div>
    </article>`).join("")}`;
}

const VIEWS = {
  home: homeView,
  transactions: cashflowView,
  overview: dashboardView,
  project: dashboardView,
  ledger: ledgerView,
  reports: reportsView,
  projects: projectsView,
  categories: categoriesView,
  "cash-codes": cashCodesView,
  "cash-code": cashCodeView,
  parties: partiesView,
  journals: journalView,
  cashflow: cashflowView,
  assets: assetsView,
  users: usersView,
  coa: coaView,
  "jurnal-efektif": jurnalEfektifView,
  "general-ledger": generalLedgerView,
  "trial-balance": trialBalanceView,
  "income-statement": incomeStatementView,
  "balance-sheet": balanceSheetView,
  "financial-position": financialPositionView,
  employees: employeesView,
  payrolls: payrollView,
  hrdebts: hrDebtsView,
};

/* -------------------------------------------------------------------- modal */

const modal = document.getElementById("modal");

/* Popup terakhir yang terbuka (rincian COA atau jurnal) untuk tombol Kembali. */
let popupCtx = null;
modal.addEventListener("close", () => {
  popupCtx = null;
});

function showModal({ title, subtitle = "", body, submit = "Simpan", danger = false, onSubmit }) {
  modal.innerHTML = `
    <form class="modal-card" novalidate>
      <h2>${esc(title)}</h2>
      ${subtitle ? `<p class="modal-sub">${esc(subtitle)}</p>` : ""}
      ${body}
      <p class="form-error" hidden></p>
      <div class="modal-actions">
        <button type="button" class="btn" data-cancel>Batal</button>
        <button type="submit" class="btn ${danger ? "danger" : "primary"}">${esc(submit)}</button>
      </div>
    </form>`;

  const form = modal.querySelector("form");
  const error = form.querySelector(".form-error");
  const confirmButton = form.querySelector('button[type="submit"]');

  form.querySelector("[data-cancel]").addEventListener("click", () => modal.close());
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.hidden = true;
    confirmButton.disabled = true;
    try {
      await onSubmit(form);
      modal.close();
    } catch (err) {
      error.textContent = err.message || "Gagal menyimpan data.";
      error.hidden = false;
    } finally {
      confirmButton.disabled = false;
    }
  });

  modal.showModal();
  return form;
}

function askConfirm({ title, message, confirm = "Hapus" }) {
  return new Promise((resolve) => {
    let answered = false;
    const settle = (value) => {
      if (answered) return;
      answered = true;
      resolve(value);
    };
    const form = showModal({
      title,
      body: `<p class="modal-text">${esc(message)}</p>`,
      submit: confirm,
      danger: true,
      onSubmit: async () => settle(true),
    });
    form.querySelector("[data-cancel]").addEventListener("click", () => settle(false), { once: true });
    modal.addEventListener("close", () => settle(false), { once: true });
  });
}

function field(label, input) {
  return `<div class="field"><label>${esc(label)}</label>${input}</div>`;
}

function textInput(name, value, placeholder = "", attrs = "") {
  return `<input type="text" name="${name}" id="f-${name}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${attrs}>`;
}

function openTransactionModal(transactionId = null, presetProject = null) {
  if (!db.projects.length) {
    toast("Tambahkan proyek terlebih dahulu sebelum mencatat transaksi.", "error");
    openProjectModal();
    return;
  }
  const trx = transactionId ? db.transactions.find((t) => t.id === Number(transactionId)) : null;
  const projectId = isProjectAdmin()
    ? db.projects[0]?.id ?? null
    : trx?.project_id ?? presetProject ?? ui.projectId ?? db.projects[0].id;
  const kind = trx?.kind ?? "pengeluaran";
  const lockedProject = isProjectAdmin() ? db.projects.find((p) => p.id === projectId) : null;
  const projectField = lockedProject
    ? field(
        "Proyek",
        `<input type="text" value="${esc(`${lockedProject.code} · ${lockedProject.name}`)}" disabled>
         <input type="hidden" name="project_id" value="${lockedProject.id}">`,
      )
    : field("Proyek", `<select name="project_id" id="f-project">${projectOptions(projectId)}</select>`);

  const body = `
    <div class="form-grid">
      <div class="field-row">
        ${projectField}
        ${field("Jenis", `<select name="kind" id="f-kind">
          <option value="pengeluaran"${kind === "pengeluaran" ? " selected" : ""}>Pengeluaran</option>
          <option value="pemasukan"${kind === "pemasukan" ? " selected" : ""}>Pemasukan</option>
        </select>`)}
      </div>
      ${field("Kategori", `<select name="category_id" id="f-category">${categoryOptions(kind, trx?.category_id)}</select>`)}
      <div class="field-row">
        ${field("Tanggal", `<input type="date" name="date" id="f-date" value="${trx?.date ?? todayIso()}">`)}
        ${field("Nominal", `<input type="text" name="amount" id="f-amount" data-money inputmode="numeric" value="${trx ? num(trx.amount) : ""}" placeholder="0">`)}
      </div>
      ${field("Kode kas (opsional)", `<input type="text" name="cash_code" id="f-cash_code" list="tx-cash-codes" value="${esc(trx?.cash_code ?? "")}" placeholder="Kosongkan atau pilih kode kas"><datalist id="tx-cash-codes">${cashCodeOptionsHtml((db.transactions || []).map((item) => item.cash_code))}</datalist>`)}
      ${field("Kode proyek (opsional)", `<input type="text" name="project_code" id="f-project_code" list="tx-project-codes" value="${esc(trx?.project_code ?? shortProjectCode(projectById(projectId)))}" placeholder="BPK untuk proyek, KTR untuk kantor"><datalist id="tx-project-codes">${[...new Set([...(db.projects || []).map(shortProjectCode).filter(Boolean), ...(db.transactions || []).map((item) => item.project_code).filter(Boolean), "KTR"])].map((code) => `<option value="${esc(code)}"></option>`).join("")}</datalist>`)}
      ${field("Keterangan", textInput("description", trx?.description ?? "", "Contoh: Pembelian besi beton 12 mm"))}
      ${field("No. referensi", textInput("ref", trx?.ref ?? "", "Otomatis — CO-001/KODE/XII/2026"))}
    </div>`;

  const form = showModal({
    title: trx ? "Ubah transaksi" : "Transaksi baru",
    subtitle:
      "Nominal selalu positif; jenis transaksi menentukan arah arus kas. Nomor referensi dibuat otomatis bila dikosongkan.",
    body,
    onSubmit: async (element) => {
      const data = new FormData(element);
      const payload = {
        project_id: Number(data.get("project_id")),
        category_id: Number(data.get("category_id")),
        kind: data.get("kind"),
        date: data.get("date"),
        amount: money(data.get("amount")),
        description: data.get("description"),
        cash_code: data.get("cash_code"),
        project_code: data.get("project_code"),
        ref: data.get("ref"),
      };
      if (!payload.category_id) throw new Error("Pilih kategori transaksi.");
      if (payload.amount <= 0) throw new Error("Nominal harus lebih besar dari nol.");
      if (trx) {
        await api(`/transactions/${trx.id}`, { method: "PUT", body: payload });
      } else {
        await api("/transactions", { method: "POST", body: payload });
      }
      await reload();
      toast(trx ? "Perubahan transaksi disimpan." : `Transaksi ${rp(payload.amount)} disimpan.`);
    },
  });

  const kindSelect = form.querySelector("#f-kind");
  const categorySelect = form.querySelector("#f-category");
  kindSelect.addEventListener("change", () => {
    categorySelect.innerHTML = categoryOptions(kindSelect.value, null);
  });
  /* Ganti proyek: kode proyek ikut menyesuaikan bila belum diubah manual. */
  const projectSelect = form.querySelector("#f-project");
  const projectCodeInput = form.querySelector("#f-project_code");
  if (projectSelect && projectCodeInput) {
    const original = shortProjectCode(projectById(Number(projectSelect.value)));
    projectSelect.addEventListener("change", () => {
      if (!projectCodeInput.value || projectCodeInput.value === original) {
        projectCodeInput.value = shortProjectCode(projectById(Number(projectSelect.value)));
      }
    });
  }
  form.querySelector("#f-amount")?.focus();
}

function openProjectModal(projectId = null) {
  const project = projectId ? projectById(projectId) : null;
  if (!project && projectId) {
    toast("Proyek tidak ditemukan.", "error");
    return;
  }
  const body = `
    <div class="form-grid">
      <div class="field-row">
        ${field("Kode proyek", textInput("code", project?.code ?? "", "Contoh: DJG"))}
        ${field("Kode referensi (untuk nomor pajak)", textInput("ref_code", project?.ref_code ?? "", "Contoh: PG-PNB"))}
        ${field("Status", `<select name="status" id="f-status">
          ${["Berjalan", "Perencanaan", "Selesai", "Ditunda", "Dibatalkan"]
            .map((s) => `<option value="${s}"${(project?.status ?? "Berjalan") === s ? " selected" : ""}>${s}</option>`)
            .join("")}
        </select>`)}
      </div>
      ${field("Nama proyek", textInput("name", project?.name ?? "", "Contoh: Proyek Gedung Kantor"))}
      ${field("Klien / pemberi kerja", textInput("client", project?.client ?? "", "Nama pemberi kerja"))}
      ${field("Lokasi", textInput("location", project?.location ?? "", "Kota / area pekerjaan"))}
      ${field("Anggaran", `<input type="text" name="budget" id="f-budget" data-money inputmode="numeric" value="${project?.budget ? num(project.budget) : ""}" placeholder="0">`)}
      <div class="field-row">
        ${field("Tanggal mulai", `<input type="date" name="start_date" id="f-start" value="${project?.start_date ?? todayIso()}">`)}
        ${field("Tanggal selesai", `<input type="date" name="end_date" id="f-end" value="${project?.end_date ?? todayIso()}">`)}
      </div>
      ${field("Upah harian (skema gaji)", `<input type="text" name="daily_wage" id="f-daily_wage" data-money inputmode="numeric" value="${project?.daily_wage ? num(project.daily_wage) : ""}" placeholder="0">`)}
      ${field("Catatan", textInput("note", project?.note ?? "", "Opsional"))}
    </div>`;

  showModal({
    title: project ? "Ubah proyek" : "Proyek baru",
    subtitle:
      "Satu proyek punya anggaran, periode, dan transaksi sendiri. Kode proyek harus unik; kode referensi dipakai pada nomor referensi transaksi otomatis.",
    body,
    onSubmit: async (element) => {
      const data = new FormData(element);
      const payload = {
        code: data.get("code"),
        ref_code: data.get("ref_code"),
        name: data.get("name"),
        client: data.get("client"),
        location: data.get("location"),
        budget: money(data.get("budget")),
        start_date: data.get("start_date") || null,
        end_date: data.get("end_date") || null,
        status: data.get("status"),
        note: data.get("note"),
        daily_wage: money(data.get("daily_wage")),
      };
      if (!String(payload.code || "").trim() || !String(payload.name || "").trim()) {
        throw new Error("Kode dan nama proyek wajib diisi.");
      }
      if (payload.start_date && payload.end_date && payload.end_date < payload.start_date) {
        throw new Error("Tanggal selesai tidak boleh sebelum tanggal mulai.");
      }
      if (project) {
        await api(`/projects/${project.id}`, { method: "PUT", body: payload });
      } else {
        await api("/projects", { method: "POST", body: payload });
      }
      await reload();
      toast(project ? "Data proyek diperbarui." : `Proyek ${payload.name} dibuat.`);
    },
  });
}

function openCategoryModal(categoryId = null) {
  const category = categoryId ? categoryById(categoryId) : null;
  const body = `
    <div class="form-grid">
      ${field("Nama kategori", textInput("name", category?.name ?? "", "Contoh: Material & subkontraktor", "required"))}
      <div class="field-row">
        ${field("Kelompok arus kas", `<select name="grp" id="f-grp">
          ${["Operasional", "Investasi", "Pendanaan"]
            .map((g) => `<option value="${g}"${(category?.grp ?? "Operasional") === g ? " selected" : ""}>${g}</option>`)
            .join("")}
        </select>`)}
        ${field("Jenis", `<select name="kind" id="f-kind">
          <option value="pengeluaran"${(category?.kind ?? "pengeluaran") === "pengeluaran" ? " selected" : ""}>Pengeluaran</option>
          <option value="pemasukan"${category?.kind === "pemasukan" ? " selected" : ""}>Pemasukan</option>
        </select>`)}
      </div>
      <div class="field">
        <label>Warna</label>
        <div class="color-row">
          <input type="color" name="color" id="f-color" value="${(category?.color ?? "#2A3565").toUpperCase()}">
          <code id="f-color-hex">${(category?.color ?? "#2A3565").toUpperCase()}</code>
        </div>
      </div>
    </div>`;

  const form = showModal({
    title: category ? "Ubah kategori" : "Kategori baru",
    subtitle: "Setiap transaksi dikelompokkan ke satu kategori dan satu kelompok arus kas.",
    body,
    onSubmit: async (element) => {
      const data = new FormData(element);
      const payload = {
        name: data.get("name"),
        grp: data.get("grp"),
        kind: data.get("kind"),
        color: data.get("color"),
      };
      if (!String(payload.name || "").trim()) throw new Error("Nama kategori wajib diisi.");
      if (category) {
        await api(`/categories/${category.id}`, { method: "PUT", body: payload });
      } else {
        await api("/categories", { method: "POST", body: payload });
      }
      await reload();
      toast(category ? "Kategori diperbarui." : `Kategori ${payload.name} dibuat.`);
    },
  });

  const color = form.querySelector("#f-color");
  color.addEventListener("input", () => {
    form.querySelector("#f-color-hex").textContent = color.value.toUpperCase();
  });
}

/**
 * Satu pintu input transaksi untuk semua modul: form yang sama dipakai di
 * Cashflow Perusahaan, Buku Kas Proyek, dashboard proyek, dan Jurnal.
 * Data disimpan sebagai cashflow; Buku Kas Proyek dan Jurnal ikut otomatis.
 * Admin proyek (tanpa akses cashflow) tetap memakai form transaksi proyek.
 */
function openTransactionForm({ cashflowId = null, transactionId = null, projectId = null } = {}) {
  if (isProjectAdmin()) {
    const linked = cashflowId
      ? (db.transactions || []).find((t) => Number(t.cashflow_id) === Number(cashflowId))
      : null;
    return openTransactionModal(transactionId ?? linked?.id ?? null, projectId);
  }
  if (cashflowId) return openCashflowModal(cashflowId);
  const trx = transactionId ? (db.transactions || []).find((t) => t.id === Number(transactionId)) : null;
  if (trx) {
    if (trx.cashflow_id && (db.cashflow || []).some((c) => c.id === Number(trx.cashflow_id))) {
      return openCashflowModal(trx.cashflow_id);
    }
    return openTransactionModal(trx.id);
  }
  const project = projectId ? projectById(projectId) : null;
  const preset = project ? { projectCode: shortProjectCode(project) } : {};
  return openCashflowModal(null, preset);
}

/** Baris rincian transaksi: akun COA, nominal, keterangan. */
function txLineRowHtml(line = {}) {
  const all = db.categories || [];
  const out = all.filter((c) => c.kind === "pengeluaran").map((c) => c.name);
  const inc = all.filter((c) => c.kind === "pemasukan").map((c) => c.name);
  const known = new Set([...out, ...inc]);
  const extra = line.category && !known.has(line.category) ? [line.category] : [];
  const opt = (name) => `<option value="${esc(name)}"${line.category === name ? " selected" : ""}>${esc(name)}</option>`;
  return `<div class="tx-line"${line.rowId ? ` data-row-id="${line.rowId}"` : ""} style="display:grid;grid-template-columns:minmax(180px,2fr) 1fr minmax(150px,1.5fr) auto;gap:8px;align-items:end;margin-bottom:8px">
    <div class="field"><label>Akun COA</label><select name="account" class="tx-account">
      <option value="">— Pilih akun —</option>
      ${out.length ? `<optgroup label="Pengeluaran">${out.map(opt).join("")}</optgroup>` : ""}
      ${inc.length ? `<optgroup label="Pemasukan">${inc.map(opt).join("")}</optgroup>` : ""}
      ${extra.length ? `<optgroup label="Lainnya">${extra.map(opt).join("")}</optgroup>` : ""}
    </select></div>
    <div class="field"><label>Nominal</label><input type="text" name="tamount" data-money inputmode="numeric" value="${line.amount ? num(line.amount) : ""}" placeholder="0"></div>
    <div class="field"><label>Keterangan</label><input type="text" name="tdescription" value="${esc(line.description || "")}" placeholder="Contoh: Sarung tangan"></div>
    <button type="button" class="btn small danger tx-remove" title="Hapus baris">×</button>
  </div>`;
}

function openCashflowModal(cashflowId = null, preset = {}) {
  const presetRows = Array.isArray(preset?.rows) ? preset.rows.filter(Boolean) : [];
  const single = cashflowId ? (db.cashflow || []).find((item) => item.id === Number(cashflowId)) : null;
  const rows = presetRows.length ? presetRows : single ? [single] : [];
  const row = rows[0] || null;
  const multi = rows.length > 1;
  const kind = row?.kind ?? preset?.kind ?? "masuk";
  const projectCodes = [
    ...new Set([
      ...(db.projects || []).map(shortProjectCode).filter(Boolean),
      ...(row?.project_code ? [row.project_code] : []),
    ]),
  ].sort((a, b) => a.localeCompare(b, "id"));
  const parties = [...(db.parties || [])].sort((a, b) =>
    String(a.name || "").localeCompare(String(b.name || ""), "id"),
  );
  const selectedCashCode = String(row?.cash_code || preset?.cashCode || "").toUpperCase();
  const cashCodes = [...new Set([...cashflowCashCodes(), ...(selectedCashCode ? [selectedCashCode] : [])])];
  const selectedProject = String(row?.project_code || preset?.projectCode || "").toUpperCase();
  const selectedParty = row?.party_id ? Number(row.party_id) : preset?.partyId ? Number(preset.partyId) : "";
  const selectedRole = row?.party_role === "pic" ? "pic" : row ? "penerima" : preset?.partyRole === "pic" ? "pic" : "penerima";

  const body = `
    <div class="form-grid">
      <div class="field-row">
        ${field("Tanggal", `<input type="date" name="date" id="f-date" value="${row?.date ?? todayIso()}">`)}
        ${field("Jenis", `<select name="kind" id="f-kind">
          <option value="masuk"${kind === "masuk" ? " selected" : ""}>Uang masuk</option>
          <option value="keluar"${kind === "keluar" ? " selected" : ""}>Uang keluar</option>
        </select>`)}
      </div>
      <div class="field-row">
        ${field("Kode kas", `<select name="cash_code" id="f-cash_code" required>
          <option value="">— Pilih kode kas —</option>
          ${cashCodes.map((code) => `<option value="${esc(code)}"${selectedCashCode === code ? " selected" : ""}>${esc(code)}${cashCodeByName(code)?.name ? ` — ${esc(cashCodeByName(code).name)}` : ""}</option>`).join("")}
        </select>`)}
        ${field("Proyek (opsional)", `<select name="project_code" id="f-project_code">
          <option value="">— Tidak terkait proyek —</option>
          ${projectCodes.map((code) => `<option value="${esc(code)}"${selectedProject === code ? " selected" : ""}>${esc(code)}</option>`).join("")}
        </select>`)}
      </div>
      <div class="field-row">
        ${field("Pihak (opsional)", `<select name="party_id" id="f-party_id">
          <option value="">— Tanpa pihak —</option>
          ${parties.map((party) => `<option value="${party.id}"${String(selectedParty) === String(party.id) ? " selected" : ""}>${esc(party.name)} (${esc(party.type || "Lainnya")})</option>`).join("")}
        </select>`)}
        ${field("Peran pihak", `<select name="party_role" id="f-party_role">
          ${PARTY_ROLES.map(([value, label]) => `<option value="${value}"${selectedRole === value ? " selected" : ""}>${esc(label)}</option>`).join("")}
        </select>`)}
      </div>
    </div>
    <div class="field">
      <label>Rincian transaksi (satu baris = satu item; di Jurnal digabung per tanggal, akun COA, kode kas, dan arah yang sama, serta satu baris untuk keterangan proyek yang sama)</label>
      <div id="tx-lines">
        ${rows.length
          ? rows
              .map((r) =>
                txLineRowHtml({ rowId: r.id, category: r.category, amount: r.amount, description: r.description }),
              )
              .join("")
          : txLineRowHtml({})}
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn small" id="tx-add-line">+ Tambah baris</button>
        <small id="tx-total"></small>
      </div>
    </div>
    ${multi ? "" : field("No. referensi", textInput("ref", row?.ref ?? "", "Opsional — bukti kas / transfer"))}`;

  const form = showModal({
    title: row ? "Ubah transaksi" : "Transaksi baru",
    subtitle:
      "Satu form untuk semua modul: transaksi masuk ke Transaksi, Buku Kas Proyek (bila proyek diisi), dan Jurnal otomatis. Tambah baris bila satu transaksi berisi beberapa item.",
    body,
    onSubmit: async (element) => {
      const data = new FormData(element);
      const header = {
        date: data.get("date"),
        kind: data.get("kind"),
        project_code: data.get("project_code") || "",
        cash_code: data.get("cash_code"),
        party_id: data.get("party_id") ? Number(data.get("party_id")) : null,
        party_role: data.get("party_role"),
        ref: multi ? "" : data.get("ref") || "",
      };
      if (!header.date) throw new Error("Tanggal wajib diisi.");
      if (!header.cash_code) throw new Error("Pilih kode kas terlebih dahulu.");
      const lines = [...element.querySelectorAll("#tx-lines .tx-line")].map((el) => ({
        rowId: el.dataset.rowId ? Number(el.dataset.rowId) : null,
        category: el.querySelector(".tx-account").value,
        amount: money(el.querySelector('[name="tamount"]').value),
        description: el.querySelector('[name="tdescription"]').value.trim(),
      }));
      if (!lines.length) throw new Error("Isi minimal satu baris transaksi.");
      lines.forEach((line, index) => {
        if (!line.category) throw new Error(`Baris ${index + 1}: pilih akun COA.`);
        if (line.amount <= 0) throw new Error(`Baris ${index + 1}: nominal harus lebih besar dari nol.`);
        if (!line.description) line.description = line.category;
      });
      const keptIds = new Set(lines.filter((line) => line.rowId).map((line) => line.rowId));
      for (const old of rows) {
        if (!keptIds.has(Number(old.id))) await api(`/cashflow/${old.id}`, { method: "DELETE" });
      }
      let created = 0;
      for (const line of lines) {
        const old = line.rowId ? rows.find((r) => Number(r.id) === Number(line.rowId)) : null;
        const payload = {
          date: header.date,
          kind: header.kind,
          project_code: header.project_code,
          cash_code: header.cash_code,
          party_id: header.party_id,
          party_role: header.party_role,
          category: line.category,
          amount: line.amount,
          description: line.description,
          ref: line.rowId ? (multi ? old?.ref ?? "" : header.ref) : created === 0 ? header.ref : "",
        };
        if (line.rowId) {
          await api(`/cashflow/${line.rowId}`, { method: "PUT", body: payload });
        } else {
          await api("/cashflow", { method: "POST", body: payload });
          created += 1;
        }
      }
      await reload();
      toast(row ? "Transaksi diperbarui." : `Transaksi ${cashflowKindLabel(header.kind)} ${rp(lines.reduce((sum, line) => sum + line.amount, 0))} disimpan.`);
    },
  });

  const container = form.querySelector("#tx-lines");
  const totalEl = form.querySelector("#tx-total");
  const updateTotal = () => {
    let total = 0;
    for (const el of container.querySelectorAll(".tx-line")) {
      total += money(el.querySelector('[name="tamount"]').value);
    }
    totalEl.textContent = `Total ${rp(total)}`;
  };
  const wire = (el) => {
    el.querySelector(".tx-remove").addEventListener("click", () => {
      if (container.querySelectorAll(".tx-line").length <= 1) {
        toast("Minimal satu baris transaksi.", "error");
        return;
      }
      el.remove();
      updateTotal();
    });
    el.querySelectorAll("input").forEach((input) => input.addEventListener("input", updateTotal));
  };
  container.querySelectorAll(".tx-line").forEach(wire);
  form.querySelector("#tx-add-line").addEventListener("click", () => {
    container.insertAdjacentHTML("beforeend", txLineRowHtml({}));
    wire(container.lastElementChild);
    updateTotal();
  });
  updateTotal();
}

function openAssetModal(assetId = null) {
  const row = assetId ? (db.assets || []).find((item) => item.id === Number(assetId)) : null;
  const categories = [
    ...new Set([
      ...ASSET_CATEGORIES,
      ...(db.assets || []).map((item) => item.category).filter(Boolean),
    ]),
  ];

  const body = `
    <div class="form-grid">
      <div class="field-row">
        ${field("Kode aset", textInput("code", row?.code ?? "", "Opsional — mis. KND-01"))}
        ${field("Nama aset", textInput("name", row?.name ?? "", "Contoh: Mobil operasional"))}
      </div>
      <div class="field-row">
        ${field(
          "Kategori",
          `<input type="text" name="category" id="f-category" list="asset-categories" value="${esc(row?.category ?? "")}" placeholder="Contoh: Kendaraan">
          <datalist id="asset-categories">${categories.map((name) => `<option value="${esc(name)}"></option>`).join("")}</datalist>`,
        )}
        ${field("Lokasi", textInput("location", row?.location ?? "", "Opsional — mis. Kantor pusat"))}
      </div>
      <div class="field-row">
        ${field("Tanggal perolehan", `<input type="date" name="acquired_date" id="f-acquired_date" value="${row?.acquired_date ?? todayIso()}">`)}
        ${field("Status", `<select name="status" id="f-status">${ASSET_STATUSES.map((name) => `<option value="${name}"${(row?.status ?? "Aktif") === name ? " selected" : ""}>${name}</option>`).join("")}</select>`)}
      </div>
      <div class="field-row">
        ${field("Kuantitas", `<input type="number" name="quantity" id="f-quantity" min="1" max="100000" step="1" value="${row?.quantity ?? 1}">`)}
        ${field("Nilai perolehan (total)", `<input type="text" name="cost" id="f-cost" data-money inputmode="numeric" value="${row ? num(row.cost) : ""}" placeholder="0">`)}
      </div>
      <div class="field-row">
        ${field("Umur ekonomis (bulan)", `<input type="number" name="life_months" id="f-life_months" min="0" max="600" step="1" value="${row?.life_months ?? 60}">`)}
      </div>
      ${field("Keterangan", textInput("note", row?.note ?? "", "Opsional — nomor faktur, kondisi, dsb."))}
    </div>`;

  showModal({
    title: row ? "Ubah aset perusahaan" : "Aset perusahaan baru",
    subtitle:
      "Penyusutan memakai garis lurus: nilai perolehan ÷ umur ekonomis (bulan). Isi 0 bulan untuk aset yang tidak disusutkan, seperti tanah.",
    body,
    onSubmit: async (element) => {
      const data = new FormData(element);
      const payload = {
        code: data.get("code"),
        name: data.get("name"),
        category: data.get("category"),
        location: data.get("location"),
        acquired_date: data.get("acquired_date"),
        status: data.get("status"),
        cost: money(data.get("cost")),
        quantity: Number(data.get("quantity") || 1),
        life_months: Number(data.get("life_months") || 0),
        note: data.get("note"),
      };
      if (!String(payload.name || "").trim()) throw new Error("Nama aset wajib diisi.");
      if (!payload.acquired_date) throw new Error("Tanggal perolehan wajib diisi.");
      if (payload.cost <= 0) throw new Error("Nilai perolehan harus lebih besar dari nol.");
      if (!Number.isInteger(payload.quantity) || payload.quantity < 1) {
        throw new Error("Kuantitas harus 1 atau lebih.");
      }
      if (!Number.isInteger(payload.life_months) || payload.life_months < 0) {
        throw new Error("Umur ekonomis harus 0 bulan atau lebih.");
      }
      if (row) {
        await api(`/assets/${row.id}`, { method: "PUT", body: payload });
      } else {
        await api("/assets", { method: "POST", body: payload });
      }
      await reload();
      toast(row ? "Aset diperbarui." : `Aset ${payload.name} disimpan.`);
    },
  });
}

/* ------------------------------------------------------------------- HRIS */

function employeesView() {
  const rows = [...(db.employees || [])].sort((a, b) =>
    String(a.name).localeCompare(String(b.name), "id", { sensitivity: "base" }),
  );
  const activeRows = rows.filter((row) => row.status !== "Nonaktif");
  const totalWage = activeRows.reduce((sum, row) => sum + (Number(row.daily_wage) || 0), 0);
  return `
  <header class="page-head">
    <div><h1>Karyawan</h1><p>Master data karyawan untuk payroll: upah harian, jabatan, dan status.</p></div>
    <div class="head-actions">
      <button class="btn primary" data-action="new-employee">+ Karyawan</button>
    </div>
  </header>
  <section class="kpis">
    ${kpi("Total karyawan", rows.length, `${activeRows.length} aktif`)}
    ${kpi("Karyawan aktif", activeRows.length, "Siap diproses payroll")}
    ${kpi("Total upah harian", rp(totalWage), "Semua karyawan aktif per hari")}
  </section>
  <article class="card">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Nama</th><th>Jabatan</th><th class="num">Upah Harian</th><th>Status</th><th>Tanggal Masuk</th><th>Telepon</th><th class="num">Aksi</th></tr></thead>
        <tbody>
          ${rows.length
            ? rows
                .map(
                  (row) => `<tr>
                <td class="strong">${esc(row.name)}</td>
                <td>${esc(row.position || "—")}</td>
                <td class="num">${row.daily_wage ? rp(row.daily_wage) : "—"}</td>
                <td><span class="chip ${row.status === "Nonaktif" ? "gray" : "green"}">${esc(row.status || "Aktif")}</span></td>
                <td>${row.join_date ? esc(fmtDate(row.join_date)) : "—"}</td>
                <td>${esc(row.phone || "—")}</td>
                <td class="num">
                  <button type="button" class="btn small" data-action="edit-employee" data-id="${row.id}">Ubah</button>
                  <button type="button" class="btn small danger" data-action="delete-employee" data-id="${row.id}">Hapus</button>
                </td>
              </tr>`,
                )
                .join("")
            : `<tr><td colspan="7"><p class="empty">Belum ada karyawan. Tambahkan lewat tombol + Karyawan.</p></td></tr>`}
        </tbody>
      </table>
    </div>
  </article>`;
}

function openEmployeeModal(employeeId = null) {
  const row = employeeId ? (db.employees || []).find((item) => item.id === Number(employeeId)) : null;
  const body = `
    <div class="form-grid">
      <div class="field-row">
        ${field("Nama", textInput("name", row?.name ?? "", "Nama lengkap karyawan"))}
        ${field("Jabatan", textInput("position", row?.position ?? "", "Contoh: Operator, Kenek"))}
      </div>
      <div class="field-row">
        ${field("Upah harian", `<input type="text" name="daily_wage" id="f-daily_wage" data-money inputmode="numeric" value="${row ? num(row.daily_wage) : ""}" placeholder="0">`)}
        ${field("Nilai standby (per kali)", `<input type="text" name="standby_value" id="f-standby_value" data-money inputmode="numeric" value="${row ? num(row.standby_value) : ""}" placeholder="0">`)}
      </div>
      <div class="field-row">
        ${field("Tarif lembur", `<input type="text" name="overtime_rate" id="f-overtime_rate" data-money inputmode="numeric" value="${row ? num(row.overtime_rate) : ""}" placeholder="0">`)}
        ${field("Satuan lembur", `<select name="overtime_unit" id="f-overtime_unit">${["jam","kali"].map((u)=>`<option value="${u}"${(row?.overtime_unit||"jam")===u?" selected":""}>${u}</option>`).join("")}</select>`)}
      </div>
      <div class="field-row">
        ${field("Status", `<select name="status" id="f-status">${["Aktif", "Nonaktif"].map((name) => `<option value="${name}"${(row?.status ?? "Aktif") === name ? " selected" : ""}>${name}</option>`).join("")}</select>`)}
        <div></div>
      </div>
      <div class="field-row">
        ${field("Tanggal masuk", `<input type="date" name="join_date" id="f-join_date" value="${row?.join_date ?? ""}">`)}
        ${field("Telepon", textInput("phone", row?.phone ?? "", "Opsional"))}
      </div>
      ${field("Catatan", textInput("note", row?.note ?? "", "Opsional"))}
    </div>`;

  showModal({
    title: row ? "Ubah karyawan" : "Karyawan baru",
    subtitle: "Upah harian menjadi dasar payroll; nilainya disimpan per karyawan saat payroll diproses.",
    body,
    onSubmit: async (element) => {
      const data = new FormData(element);
      const payload = {
        name: data.get("name"),
        position: data.get("position"),
        daily_wage: money(data.get("daily_wage")),
        standby_value: money(data.get("standby_value")),
        overtime_rate: money(data.get("overtime_rate")),
        overtime_unit: data.get("overtime_unit") || "jam",
        status: data.get("status"),
        join_date: data.get("join_date"),
        phone: data.get("phone"),
        note: data.get("note"),
      };
      if (!String(payload.name || "").trim()) throw new Error("Nama karyawan wajib diisi.");
      if (row) await api(`/employees/${row.id}`, { method: "PUT", body: payload });
      else await api("/employees", { method: "POST", body: payload });
      await reload();
      toast(row ? "Karyawan diperbarui." : `Karyawan ${payload.name} disimpan.`);
    },
  });
}

function payrollsSorted() {
  return [...(db.payrolls || [])].sort(
    (a, b) => String(b.date || "").localeCompare(String(a.date || "")) || (b.id || 0) - (a.id || 0),
  );
}

function payrollView() {
  const rows = payrollsSorted();
  const employees = db.employees || [];
  const active = employees.filter((row) => row.status !== "Nonaktif").length;
  const paid = rows.reduce((sum, row) => sum + (Number(row.paid_amount) || ((row.status || "Dibayar") === "Dibayar" ? Number(row.total_net) || 0 : 0)), 0);
  const unpaidTotal = rows.reduce((sum, row) => {
    if ((row.status || "Dibayar") === "Dibayar") return sum;
    const total = Number(row.total_net) || 0;
    const paidAmt = Number(row.paid_amount) || 0;
    return sum + Math.max(0, total - paidAmt);
  }, 0);
  const deducted = rows.reduce((sum, row) => sum + (Number(row.total_deduction) || 0), 0);
  return `
  <header class="page-head">
    <div><h1>Payroll</h1><p>Proses upah karyawan: hitung upah harian, tunjangan, dan potongan kasbon, lalu otomatis buat jurnal (5201 Upah, 1206 Kasbon, 1104 Kas DPM).</p></div>
    <div class="head-actions">
      <button class="btn primary" data-action="new-payroll">+ Proses Payroll</button>
    </div>
  </header>
  <section class="kpis">
    ${kpi("Karyawan aktif", active, `${employees.length} karyawan terdaftar`)}
    ${kpi("Total dibayar", rp(paid), `${rows.filter((row) => (row.status || "Dibayar") === "Dibayar").length} payroll lunas`)}
    ${kpi("Utang upah", rp(unpaidTotal), `${rows.filter((row) => (row.status || "Dibayar") !== "Dibayar").length} payroll belum dibayar`)}
    ${kpi("Potongan kasbon", rp(deducted), "Dikreditkan ke akun 1206")}
  </section>
  <article class="card">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Tanggal</th><th>Keterangan</th><th class="num">Pekerja</th><th class="num">Upah kotor</th><th class="num">Potongan</th><th class="num">Dibayar</th><th>Status</th><th>Jurnal</th><th class="num">Aksi</th></tr></thead>
        <tbody>
          ${rows.length
            ? rows
                .map(
                  (row) => `<tr>
                <td>${esc(fmtDate(row.date))}</td>
                <td>${esc(row.description || "—")}</td>
                <td class="num">${(row.items || []).length}</td>
                <td class="num">${rp(row.total_gross)}</td>
                <td class="num">${row.total_deduction ? rp(row.total_deduction) : "—"}</td>
                <td class="num strong">${rp(row.total_net)}</td>
                <td><span class="chip ${row.status === "Dibayar" || !row.status ? "green" : "amber"}">${esc(row.status || "Dibayar")}</span></td>
                <td>${row.journal_id ? `<button type="button" class="journal-ref-link" data-action="view-journal" data-id="${row.journal_id}" title="Lihat rincian jurnal">${esc(row.journal_ref || "Jurnal")}</button>` : "—"}</td>
                <td class="num">
                  <button type="button" class="btn small" data-action="view-payroll" data-id="${row.id}">Rincian</button>
                  ${(row.status || "Dibayar") !== "Dibayar" ? `<button type="button" class="btn small primary" data-action="pay-payroll" data-id="${row.id}">Bayar</button>` : ""}
                  <button type="button" class="btn small danger" data-action="delete-payroll" data-id="${row.id}">Hapus</button>
                </td>
              </tr>`,
                )
                .join("")
            : `<tr><td colspan="8"><p class="empty">Belum ada payroll. Klik + Proses Payroll untuk menghitung upah karyawan.</p></td></tr>`}
        </tbody>
      </table>
    </div>
  </article>`;
}

function openPayrollDetail(payrollId) {
  const row = (db.payrolls || []).find((item) => item.id === Number(payrollId));
  if (!row) return toast("Payroll tidak ditemukan.", "error");
  const items = row.items || [];
  const period =
    row.period_from || row.period_to
      ? `${row.period_from ? fmtDate(row.period_from) : "…"} – ${row.period_to ? fmtDate(row.period_to) : "…"}`
      : "—";
  const body = `
    <div class="journal-detail">
      <div class="journal-detail-meta">
        <div><span>Tanggal</span><strong>${esc(fmtDate(row.date))}</strong></div>
        <div><span>Periode</span><strong>${esc(period)}</strong></div>
        <div><span>Keterangan</span><strong>${esc(row.description || "—")}</strong></div>
      </div>
      <div class="table-wrap">
        <table class="journal-detail-table">
          <thead><tr><th>Karyawan</th><th class="num">HK</th><th class="num">Standby</th><th class="num">Lembur</th><th class="num">Tunjangan</th><th class="num">Kotor</th><th class="num">Potongan</th><th class="num">Dibayar</th></tr></thead>
          <tbody>
            ${items
              .map(
                (item) => `<tr>
              <td class="strong">${esc(item.name)}${item.position ? `<br><small style="color:var(--muted)">${esc(item.position)}</small>` : ""}</td>
              <td class="num">${num(item.hk_days ?? item.days)}</td>
              <td class="num">${num(item.standby_count)}</td>
              <td class="num">${num(item.overtime_amount)}</td>
              <td class="num">${item.allowance ? rp(item.allowance) : "—"}</td>
              <td class="num">${rp(item.gross)}</td>
              <td class="num">${item.deduction ? rp(item.deduction) : "—"}</td>
              <td class="num strong">${rp(item.net)}</td>
            </tr>`,
              )
              .join("")}
            <tr class="total"><td colspan="4">Total</td><td class="num">${rp(row.total_gross)}</td><td class="num">${rp(row.total_deduction)}</td><td class="num">${rp(row.total_net)}</td></tr>
          </tbody>
        </table>
      </div>
      <div class="journal-detail-meta">
        <div><span>Status pembayaran</span><strong>${esc(row.status || "Dibayar")}</strong></div>
        <div><span>Total upah bersih</span><strong>${rp(row.total_net)}</strong></div>
        <div><span>Sudah dibayar</span><strong>${rp(Number(row.paid_amount) || 0)}</strong></div>
        <div><span>Sisa utang upah</span><strong>${rp(Math.max(0, (Number(row.total_net) || 0) - (Number(row.paid_amount) || 0)))}</strong></div>
        ${row.payment_ref ? `<div><span>Jurnal pembayaran terakhir</span><strong>${esc(row.payment_ref)}</strong></div>` : ""}
      </div>
      ${Array.isArray(row.payments) && row.payments.length ? `<div class="table-wrap"><table class="journal-detail-table"><thead><tr><th>Tanggal</th><th>Ref</th><th class="num">Jumlah</th></tr></thead><tbody>${row.payments.map((p) => `<tr><td>${esc(fmtDate(p.date))}</td><td>${p.journal_id ? `<button type="button" class="journal-ref-link" data-action="view-journal" data-id="${p.journal_id}" title="Lihat rincian jurnal">${esc(p.ref || "Jurnal")}</button>` : esc(p.ref || "—")}</td><td class="num">${rp(p.amount)}</td></tr>`).join("")}</tbody></table></div>` : ""}
      <div class="journal-detail-actions">
        ${row.journal_id ? `<button type="button" class="btn small" data-action="view-journal" data-id="${row.journal_id}">Lihat jurnal ${esc(row.journal_ref || "")}</button>` : ""}
        ${(row.status || "Dibayar") !== "Dibayar" ? `<button type="button" class="btn small primary" data-action="pay-payroll" data-id="${row.id}">Bayar payroll</button>` : ""}
      </div>
    </div>`;
  const form = showModal({
    title: `Rincian payroll ${row.description || ""}`.trim(),
    subtitle: "Upah karyawan yang dibayarkan pada proses ini.",
    body,
    submit: "Tutup",
    onSubmit: async () => {},
  });
  form.classList.add("modal-card-wide");
  form.querySelector("[data-cancel]").hidden = true;
  return undefined;
}

function openPayrollModal() {
  const employees = (db.employees || []).filter((row) => row.status !== "Nonaktif");
  if (!employees.length) {
    toast("Tambahkan karyawan aktif terlebih dahulu.", "error");
    location.hash = "#/employees";
    return;
  }
  const body = `
    <div class="form-grid">
      <div class="field-row">
        ${field("Tanggal pembayaran", `<input type="date" name="date" id="f-date" value="${todayIso()}">`)}
        ${field("Keterangan", textInput("description", "", "Opsional — mis. Upah minggu ke-1"))}
      </div>
      <div class="field-row">
        ${field("Periode dari", `<input type="date" name="period_from" id="f-period_from" value="">`)}
        ${field("Periode sampai", `<input type="date" name="period_to" id="f-period_to" value="">`)}
      </div>
      <div class="field-row">
        ${field("No. referensi", textInput("ref", "", "Opsional — nomor bukti / transfer"))}
        <div></div>
      </div>
      <div class="field-row">
        ${field("Pembayaran", `<select name="pay_mode" id="f-pay_mode"><option value="unpaid">Belum dibayar (Utang Upah 2110)</option><option value="paid">Langsung dibayar dari kas</option></select>`)}
        ${field("Kas (jika dibayar)", `<select name="cash_code" id="f-cash_code">${(db.cash_codes || []).map((code) => `<option value="${esc(code.code)}"${code.code === "DPM" ? " selected" : ""}>${esc(code.code)} — ${esc(code.name || "")}</option>`).join("")}</select>`)}
      </div>
      <div class="field">
        <label>Komponen upah (hari kerja × upah harian + tunjangan − potongan kasbon)</label>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Karyawan</th><th class="num">HK</th><th class="num">Standby</th><th class="num">Lembur</th><th class="num">Tunjangan</th><th class="num">Potongan</th><th class="num">Dibayar</th></tr></thead>
            <tbody>
              ${employees
                .map(
                  (emp) => `<tr data-employee="${emp.id}">
                <td class="strong">${esc(emp.name)}<br><small style="color:var(--muted)">HK ${rp(emp.daily_wage || 0)} · SB ${rp(emp.standby_value || 0)} · LB ${rp(emp.overtime_rate || 0)}</small></td>
                <td class="num"><input type="number" name="hk-${emp.id}" class="payroll-hk" min="0" step="0.5" value="0" style="width:64px" aria-label="HK ${esc(emp.name)}"></td>
                <td class="num"><input type="number" name="standby-${emp.id}" class="payroll-standby" min="0" step="1" value="0" style="width:64px" aria-label="Standby ${esc(emp.name)}"></td>
                <td class="num"><input type="number" name="overtime-${emp.id}" class="payroll-overtime" min="0" step="0.5" value="0" style="width:64px" aria-label="Lembur ${esc(emp.name)}"></td>
                <td class="num"><input type="text" name="allowance-${emp.id}" class="payroll-allowance" data-money inputmode="numeric" value="" placeholder="0" style="width:90px" aria-label="Tunjangan ${esc(emp.name)}"></td>
                <td class="num"><input type="text" name="deduction-${emp.id}" class="payroll-deduction" data-money inputmode="numeric" value="" placeholder="0" style="width:90px" aria-label="Potongan ${esc(emp.name)}"></td>
                <td class="num payroll-net strong">—</td>
              </tr>`,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
      <p class="modal-text" id="payroll-total">Isi jumlah hari kerja (dan tunjangan/potongan bila ada).</p>
    </div>`;

  const form = showModal({
    title: "Proses payroll",
    subtitle:
      "Jurnal otomatis: debit 5201 Upah, kredit 1206 Potongan kasbon (bila ada), lalu kredit 2110 Utang Upah bila belum dibayar atau kredit kas bila langsung dibayar.",
    body,
    submit: "Proses Payroll",
    onSubmit: async (element) => {
      const current = new FormData(element);
      const items = [];
      for (const emp of employees) {
        const hk = Number(current.get(`hk-${emp.id}`) || 0);
        const standby = Number(current.get(`standby-${emp.id}`) || 0);
        const overtime = Number(current.get(`overtime-${emp.id}`) || 0);
        const allowance = money(current.get(`allowance-${emp.id}`));
        const deduction = money(current.get(`deduction-${emp.id}`));
        if (hk > 0 || standby > 0 || overtime > 0 || allowance > 0 || deduction > 0) {
          items.push({
            employee_id: emp.id,
            hk_days: hk,
            standby_count: standby,
            overtime_amount: overtime,
            daily_wage: emp.daily_wage || 0,
            standby_value: emp.standby_value || 0,
            overtime_rate: emp.overtime_rate || 0,
            allowance,
            deduction,
          });
        }
      }
      if (!items.length) throw new Error("Isi minimal satu karyawan dengan komponen upah.");
      const result = await api("/payrolls", {
        method: "POST",
        body: {
          date: current.get("date"),
          period_from: current.get("period_from") || "",
          period_to: current.get("period_to") || "",
          description: current.get("description") || "",
          ref: current.get("ref") || "",
          pay_now: current.get("pay_mode") === "paid",
          cash_code: current.get("cash_code") || "DPM",
          items,
        },
      });
      await reload();
      toast(`Payroll diproses: ${result.journal_ref || "jurnal baru"} · dibayar ${rp(result.total_net)}.`);
    },
  });

  const totals = form.querySelector("#payroll-total");
  const updateTotals = () => {
    let gross = 0;
    let deduction = 0;
    let net = 0;
    let count = 0;
    for (const emp of employees) {
      const row = form.querySelector(`tr[data-employee="${emp.id}"]`);
      if (!row) continue;
      const hk = Number(row.querySelector(".payroll-hk").value || 0);
      const standby = Number(row.querySelector(".payroll-standby").value || 0);
      const overtime = Number(row.querySelector(".payroll-overtime").value || 0);
      const allowance = money(row.querySelector(".payroll-allowance").value);
      const deductionValue = money(row.querySelector(".payroll-deduction").value);
      const employeeGross = Math.round(hk * (Number(emp.daily_wage) || 0))
        + Math.round(standby * (Number(emp.standby_value) || 0))
        + Math.round(overtime * (Number(emp.overtime_rate) || 0))
        + allowance;
      const employeeNet = Math.max(0, employeeGross - deductionValue);
      row.querySelector(".payroll-net").textContent = employeeGross > 0 ? rp(employeeNet) : "—";
      if (hk > 0 || standby > 0 || overtime > 0 || allowance > 0 || deductionValue > 0) count += 1;
      gross += employeeGross;
      deduction += deductionValue;
      net += employeeNet;
    }
    totals.textContent = count
      ? `${count} karyawan · Upah kotor ${rp(gross)} · Potongan ${rp(deduction)} · Dibayar ${rp(net)}`
      : "Isi komponen upah (HK, standby, lembur, tunjangan, potongan).";
  };
  const applyAttendance = () => {
    const pf = form.querySelector('input[name="period_from"]')?.value || "";
    const pt = form.querySelector('input[name="period_to"]')?.value || "";
    if (!pf || !pt) return;
    const totals = new Map();
    for (const a of db.attendances || []) {
      const ws = a.week_start || "";
      const we = a.week_end || ws;
      if (ws < pf || we > pt) continue;
      const cur = totals.get(a.employee_id) || { hk: 0, standby: 0, overtime: 0 };
      cur.hk += Number(a.hk_days ?? a.days_worked ?? 0) || 0;
      cur.standby += Number(a.standby_count || 0) || 0;
      cur.overtime += Number(a.overtime_amount ?? a.overtime_hours ?? 0) || 0;
      totals.set(a.employee_id, cur);
    }
    if (!totals.size) return;
    for (const emp of employees) {
      const row = form.querySelector(`tr[data-employee="${emp.id}"]`);
      if (!row) continue;
      const t = totals.get(emp.id);
      if (!t) continue;
      row.querySelector(".payroll-hk").value = t.hk;
      row.querySelector(".payroll-standby").value = t.standby;
      row.querySelector(".payroll-overtime").value = t.overtime;
    }
    updateTotals();
  };
  form.querySelector('input[name="period_from"]')?.addEventListener("change", applyAttendance);
  form.querySelector('input[name="period_to"]')?.addEventListener("change", applyAttendance);
  form.querySelectorAll(".payroll-hk, .payroll-standby, .payroll-overtime, .payroll-allowance, .payroll-deduction").forEach((input) =>
    input.addEventListener("input", updateTotals),
  );
  updateTotals();
}



/* ---------------------------------------------------------------- HRIS debts */

function hrDebtsView() {
  const d = db.hr_debts || { kasbon: [], kasbon_total: 0, utang_upah: [], utang_upah_total: 0 };
  const unpaid = d.utang_upah || [];
  const kasbon = d.kasbon || [];
  const kasbonOwed = kasbon.filter((row) => (Number(row.balance) || 0) > 0);
  return `
  <header class="page-head">
    <div><h1>Hutang Piutang Karyawan</h1><p>Utang upah yang belum dibayar dan piutang kasbon karyawan (akun 1206).</p></div>
    <div class="head-actions">
      <button class="btn primary" data-action="pay-kasbon">+ Catat pelunasan kasbon</button>
    </div>
  </header>
  <section class="kpis">
    ${kpi("Utang upah", rp(d.utang_upah_total || 0), `${unpaid.filter((r) => r.remaining > 0).length} payroll belum lunas`)}
    ${kpi("Piutang kasbon", rp(d.kasbon_total || 0), `${kasbonOwed.length} karyawan menunggak`)}
    ${kpi("Total kasbon tercatat", rp(kasbon.reduce((s, r) => s + (Number(r.debit) || 0), 0)), "Debit akun 1206")}
  </section>
  <article class="card">
    <h3>Utang upah (payroll)</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Tanggal</th><th>Keterangan</th><th>Status</th><th class="num">Upah tertagih</th><th class="num">Sudah dibayar</th><th class="num">Sisa utang upah</th><th>Jurnal</th><th class="num">Aksi</th></tr></thead>
        <tbody>
          ${unpaid.length
            ? unpaid
                .map(
                  (row) => `<tr>
                <td>${esc(fmtDate(row.date))}</td>
                <td>${esc(row.description || "—")}</td>
                <td><span class="chip ${row.status === "Lunas" ? "green" : row.status === "Dibayar Sebagian" ? "amber" : "red"}">${esc(row.status)}</span></td>
                <td class="num">${rp(row.total_net)}</td>
                <td class="num">${rp(row.paid_amount)}</td>
                <td class="num strong">${row.remaining > 0 ? rp(row.remaining) : "Lunas"}</td>
                <td>${row.journal_id ? `<button type="button" class="journal-ref-link" data-action="view-journal" data-id="${row.journal_id}" title="Lihat rincian jurnal">${esc(row.journal_ref || "Jurnal")}</button>` : "—"}</td>
                <td class="num">
                  <button type="button" class="btn small" data-action="view-payroll" data-id="${row.id}">Rincian</button>
                  ${row.remaining > 0 ? `<button type="button" class="btn small primary" data-action="pay-payroll" data-id="${row.id}">Bayar</button>` : ""}
                </td>
              </tr>`,
                )
                .join("")
            : `<tr><td colspan="8"><p class="empty">Belum ada payroll.</p></td></tr>`}
        </tbody>
      </table>
    </div>
  </article>
  <article class="card">
    <h3>Piutang karyawan (kasbon)</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Karyawan</th><th class="num">Kasbon baru</th><th class="num">Potongan/lunas</th><th class="num">Saldo</th><th>Transaksi terakhir</th><th class="num">Aksi</th></tr></thead>
        <tbody>
          ${kasbon.length
            ? kasbon
                .map(
                  (row) => `<tr>
                <td class="strong">${esc(row.name)}</td>
                <td class="num">${rp(row.debit)}</td>
                <td class="num">${rp(row.credit)}</td>
                <td class="num strong">${rp(row.balance)}</td>
                <td>${row.last_date ? esc(fmtDate(row.last_date)) : "—"}</td>
                <td class="num">
                  <button type="button" class="btn small" data-action="view-kasbon" data-name="${esc(row.name)}">Rincian</button>
                </td>
              </tr>`,
                )
                .join("")
            : `<tr><td colspan="6"><p class="empty">Belum ada transaksi kasbon (akun 1206).</p></td></tr>`}
        </tbody>
      </table>
    </div>
  </article>
  `;
}

function openPayPayrollModal(payrollId) {
  const row = (db.payrolls || []).find((item) => item.id === Number(payrollId));
  if (!row) return toast("Payroll tidak ditemukan.", "error");
  const cashCodes = db.cash_codes || [];
    const remaining = Math.max(0, (Number(row.total_net) || 0) - (Number(row.paid_amount) || 0));
  const body = `
    <div class="form-grid">
      <div class="field-row">
        ${field("Tanggal pembayaran", `<input type="date" name="date" id="f-date" value="${todayIso()}">`)}
        ${field("Bayar dari kas", `<select name="cash_code" id="f-cash_code">${cashCodes.map((code) => `<option value="${esc(code.code)}"${code.code === "DPM" ? " selected" : ""}>${esc(code.code)} — ${esc(code.name || "")}</option>`).join("")}</select>`)}
      </div>
      <div class="field-row">
        ${field("Jumlah dibayar", `<input type="text" name="amount" id="f-amount" data-money inputmode="numeric" value="${remaining}" placeholder="0">`)}
        ${field("Sisa utang upah", `<input type="text" value="${rp(remaining)}" disabled>`)}
      </div>
      <div class="field-row">
        ${field("No. referensi", textInput("ref", "", "Opsional — nomor bukti / transfer"))}
        <div></div>
      </div>
      <p class="modal-text">Payroll <strong>${esc(row.description || "")}</strong>: total ${rp(row.total_net)}, sudah dibayar ${rp(Number(row.paid_amount) || 0)}, sisa ${rp(remaining)}.</p>
    </div>`;
  showModal({
    title: "Bayar payroll",
    subtitle: "Buat jurnal pelunasan: debit 2110 Utang Upah, kredit akun kas.",
    body,
    submit: "Bayar",
    onSubmit: async (element) => {
      const data = new FormData(element);
      await api(`/payrolls/${row.id}/pay`, {
        method: "POST",
        body: {
          date: data.get("date"),
          cash_code: data.get("cash_code"),
          ref: data.get("ref") || "",
          amount: money(data.get("amount")),
        },
      });
      await reload();
      toast(`Pembayaran payroll dicatat: ${rp(money(data.get("amount")))}.`);
    },
  });
}

function openPayKasbonModal() {
  const employees = db.employees || [];
  const cashCodes = db.cash_codes || [];
  const body = `
    <div class="form-grid">
      <div class="field-row">
        ${field("Karyawan", `<select name="employee_name" id="f-employee_name">${employees.map((emp) => `<option value="${esc(emp.name)}">${esc(emp.name)}</option>`).join("")}</select>`)}
        ${field("Jumlah", `<input type="text" name="amount" id="f-amount" data-money inputmode="numeric" value="" placeholder="0">`)}
      </div>
      <div class="field-row">
        ${field("Tanggal", `<input type="date" name="date" id="f-date" value="${todayIso()}">`)}
        ${field("Terima di kas", `<select name="cash_code" id="f-cash_code">${cashCodes.map((code) => `<option value="${esc(code.code)}"${code.code === "DPM" ? " selected" : ""}>${esc(code.code)} — ${esc(code.name || "")}</option>`).join("")}</select>`)}
      </div>
      ${field("Keterangan", textInput("description", "", "Opsional — mis. Pelunasan kasbon"))}
      ${field("No. referensi", textInput("ref", "", "Opsional — nomor bukti / transfer"))}
    </div>`;
  showModal({
    title: "Catat pelunasan kasbon",
    subtitle: "Buat jurnal: debit akun kas, kredit 1206 Piutang Karyawan.",
    body,
    submit: "Simpan",
    onSubmit: async (element) => {
      const data = new FormData(element);
      await api("/kasbons", {
        method: "POST",
        body: {
          employee_name: data.get("employee_name"),
          amount: money(data.get("amount")),
          date: data.get("date"),
          cash_code: data.get("cash_code"),
          description: data.get("description"),
          ref: data.get("ref") || "",
        },
      });
      await reload();
      toast("Pelunasan kasbon dicatat.");
    },
  });
}

function openKasbonDetail(name) {
  const bucket = (db.hr_debts && (db.hr_debts.kasbon || []).find((row) => row.name === name)) || null;
  if (!bucket) return toast("Data kasbon tidak ditemukan.", "error");
  const body = `
    <div class="journal-detail">
      <div class="journal-detail-meta">
        <div><span>Karyawan</span><strong>${esc(bucket.name)}</strong></div>
        <div><span>Saldo</span><strong>${rp(bucket.balance)}</strong></div>
      </div>
      <div class="table-wrap">
        <table class="journal-detail-table">
          <thead><tr><th>Tanggal</th><th>Ref</th><th>Uraian</th><th class="num">Debit</th><th class="num">Kredit</th></tr></thead>
          <tbody>
            ${bucket.lines
              .map(
                (line) => `<tr>
              <td>${esc(fmtDate(line.date))}</td>
              <td>${line.journal_id ? `<button type="button" class="journal-ref-link" data-action="view-journal" data-id="${line.journal_id}" title="Lihat rincian jurnal">${esc(line.ref || "—")}</button>` : esc(line.ref || "—")}</td>
              <td>${esc(line.memo || line.description || "—")}</td>
              <td class="num">${line.debit ? rp(line.debit) : "—"}</td>
              <td class="num">${line.credit ? rp(line.credit) : "—"}</td>
            </tr>`,
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>`;
  const form = showModal({ title: `Rincian kasbon ${bucket.name}`, subtitle: "Mutasi akun 1206 per karyawan.", body, submit: "Tutup", onSubmit: async () => {} });
  form.classList.add("modal-card-wide");
  form.querySelector("[data-cancel]").hidden = true;
  return undefined;
}


/* ---------------------------------------------------------------- presensi mingguan */

function attendancesSorted() {
  return [...(db.attendances || [])].sort(
    (a, b) => String(b.week_start || "").localeCompare(String(a.week_start || "")) || (b.id || 0) - (a.id || 0),
  );
}

function toIsoDateLocal(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function saturdayOfWeek(dateStr) {
  const d = new Date((dateStr || todayIso()) + "T00:00:00");
  const day = d.getDay(); // 0 Sun ... 6 Sat
  const diff = (day - 6 + 7) % 7; // days since Saturday
  d.setDate(d.getDate() - diff);
  return toIsoDateLocal(d);
}
function addDays(dateStr, n) {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + n);
  return toIsoDateLocal(d);
}
function formatDayShort(dateStr) {
  const d = new Date(dateStr + "T00:00:00");
  const names = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
  return `${names[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
}

function dailyAttendanceView() {
  if (!ui.daily.weekStart) {
    const weeks = [...new Set((db.daily_attendances || []).map((r) => saturdayOfWeek(r.date)))];
    weeks.sort();
    ui.daily.weekStart = weeks.length ? weeks[weeks.length - 1] : saturdayOfWeek(todayIso());
  }
  const start = saturdayOfWeek(ui.daily.weekStart);
  ui.daily.weekStart = start;
  const end = addDays(start, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const employees = (db.employees || []).filter((e) => e.status !== "Nonaktif").sort((a, b) => String(a.name).localeCompare(String(b.name), "id"));
  const byKey = new Map((db.daily_attendances || []).map((r) => [`${r.employee_id}|${r.date}`, r]));
  const codeLabel = { OFF: "Libur", "1": "HK", "0.5": "Standby", S: "Sakit", I: "Izin", A: "Alpha" };
  const options = ["OFF", "1", "0.5", "S", "I", "A"];
  return `
  <header class="page-head">
    <div>
      <h1>Absensi Harian</h1>
      <p>Periode Sabtu–Jumat. Isi kehadiran per hari lalu klik Rekap ke Mingguan.</p>
    </div>
    <div class="head-actions">
      <button type="button" class="btn" id="daily-prev">← Pekan lalu</button>
      <input type="date" id="daily-week-start" value="${esc(start)}" title="Mulai pekan (Sabtu)">
      <button type="button" class="btn" id="daily-next">Pekan depan →</button>
      <button type="button" class="btn" id="daily-save">Simpan</button>
      <button type="button" class="btn primary" id="daily-aggregate">Rekap ke Mingguan</button>
    </div>
  </header>
  <article class="card">
    <p class="modal-text">Periode: <strong>${esc(fmtDate(start))}</strong> s.d. <strong>${esc(fmtDate(end))}</strong></p>
    <div class="table-wrap" style="overflow-x:auto">
      <table id="daily-att-table" style="font-size:12px;min-width:900px">
        <thead><tr>
          <th style="position:sticky;left:0;background:var(--card)">Karyawan</th>
          ${days.map((d) => `<th style="min-width:96px">${esc(formatDayShort(d))}</th>`).join("")}
          <th class="num">HK</th><th class="num">SB</th><th class="num">LB</th>
        </tr></thead>
        <tbody>
          ${employees.length ? employees.map((emp) => `
            <tr data-emp="${emp.id}">
              <td class="strong" style="position:sticky;left:0;background:var(--card)">${esc(emp.name)}</td>
              ${days.map((d) => {
                const rec = byKey.get(`${emp.id}|${d}`);
                const val = rec?.code || "OFF";
                const lembur = rec?.lembur || 0;
                return `<td style="padding:4px">
                  <select class="daily-code" data-emp="${emp.id}" data-date="${d}" style="width:60px;font-size:12px">
                    ${options.map((o) => `<option value="${o}"${o === val ? " selected" : ""}>${codeLabel[o]}</option>`).join("")}
                  </select>
                  <input type="number" class="daily-lembur" data-emp="${emp.id}" data-date="${d}" min="0" step="0.5" value="${lembur || ""}" title="Lembur (jam/kali)" style="width:40px;font-size:11px" placeholder="">
                </td>`;
              }).join("")}
              <td class="num daily-hk">0</td>
              <td class="num daily-sb">0</td>
              <td class="num daily-lb">0</td>
            </tr>`).join("") : `<tr><td colspan="11"><p class="empty">Belum ada karyawan aktif.</p></td></tr>`}
        </tbody>
      </table>
    </div>
    <p class="modal-text" style="margin-top:8px;font-size:12px">Keterangan: HK = hari kerja penuh · Standby = setengah hari · Sakit/Izin/Alpha · Libur = tidak kerja. Kolom LB = lembur (jam/kali).</p>
  </article>`;
}

function bindDailyAttendance() {
  const startInput = document.getElementById("daily-week-start");
  const prev = document.getElementById("daily-prev");
  const next = document.getElementById("daily-next");
  const saveBtn = document.getElementById("daily-save");
  const aggBtn = document.getElementById("daily-aggregate");
  const table = document.getElementById("daily-att-table");
  if (!table) return;
  const updateTotals = () => {
    table.querySelectorAll("tbody tr[data-emp]").forEach((tr) => {
      let hk = 0, sb = 0, lb = 0;
      tr.querySelectorAll(".daily-code").forEach((sel) => {
        if (sel.value === "1") hk += 1;
        else if (sel.value === "0.5") sb += 1;
      });
      tr.querySelectorAll(".daily-lembur").forEach((inp) => { lb += Number(inp.value || 0); });
      tr.querySelector(".daily-hk").textContent = hk;
      tr.querySelector(".daily-sb").textContent = sb;
      tr.querySelector(".daily-lb").textContent = lb || "0";
    });
  };
  table.addEventListener("input", updateTotals);
  table.addEventListener("change", updateTotals);
  updateTotals();
  startInput?.addEventListener("change", () => { ui.daily.weekStart = saturdayOfWeek(startInput.value); render(); bindDailyAttendance(); });
  prev?.addEventListener("click", () => { ui.daily.weekStart = addDays(saturdayOfWeek(ui.daily.weekStart), -7); render(); bindDailyAttendance(); });
  next?.addEventListener("click", () => { ui.daily.weekStart = addDays(saturdayOfWeek(ui.daily.weekStart), 7); render(); bindDailyAttendance(); });
  const collect = () => {
    const records = [];
    table.querySelectorAll("tbody tr[data-emp]").forEach((tr) => {
      const empId = Number(tr.dataset.emp);
      tr.querySelectorAll(".daily-code").forEach((sel) => {
        const date = sel.dataset.date;
        const lemburInput = tr.querySelector(`.daily-lembur[data-date="${date}"]`);
        records.push({ employee_id: empId, date, code: sel.value, lembur: Number(lemburInput?.value || 0) });
      });
    });
    return records;
  };
  saveBtn?.addEventListener("click", async () => {
    saveBtn.disabled = true;
    try {
      await api("/daily-attendances", { method: "POST", body: { records: collect() } });
      await reload();
      toast("Absensi harian disimpan.");
    } catch (err) { toast(err.message, "error"); }
    finally { saveBtn.disabled = false; }
  });
  aggBtn?.addEventListener("click", async () => {
    aggBtn.disabled = true;
    try {
      await api("/daily-attendances", { method: "POST", body: { records: collect() } });
      await api("/daily-attendances", { method: "POST", body: { aggregate: true, week_start: ui.daily.weekStart, week_end: addDays(ui.daily.weekStart, 6) } });
      await reload();
      toast("Absensi direkap ke Presensi Mingguan.");
    } catch (err) { toast(err.message, "error"); }
    finally { aggBtn.disabled = false; }
  });
}

function attendancesView() {
  const rows = attendancesSorted();
  const employees = db.employees || [];
  const projects = db.projects || [];
  return `
  <header class="page-head">
    <h1>Presensi Mingguan</h1>
    <p>Catat kehadiran karyawan per minggu; dipakai untuk mengisi hari kerja pada payroll.</p>
    <div class="head-actions">
      <button class="btn primary" data-action="new-attendance">+ Tambah presensi</button>
    </div>
  </header>
  <article class="card">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Karyawan</th><th>Proyek</th><th>Minggu</th><th class="num">HK</th><th class="num">Standby</th><th class="num">Lembur</th><th>Catatan</th><th class="num">Aksi</th></tr></thead>
        <tbody>
          ${rows.length
            ? rows
                .map(
                  (row) => `<tr>
                <td class="strong">${esc(row.employee_name || "—")}</td>
                <td>${esc(row.project_code || "—")}</td>
                <td>${esc(fmtDate(row.week_start))}${row.week_end ? ` – ${esc(fmtDate(row.week_end))}` : ""}</td>
                <td class="num">${num(row.hk_days ?? row.days_worked)}</td>
                <td class="num">${num(row.standby_count)}</td>
                <td class="num">${num(row.overtime_amount ?? row.overtime_hours)}</td>
                <td>${esc(row.note || "—")}</td>
                <td class="num">
                  <button type="button" class="btn small" data-action="edit-attendance" data-id="${row.id}">Ubah</button>
                  <button type="button" class="btn small danger" data-action="delete-attendance" data-id="${row.id}">Hapus</button>
                </td>
              </tr>`,
                )
                .join("")
            : `<tr><td colspan="8"><p class="empty">Belum ada presensi. Klik + Tambah presensi.</p></td></tr>`}
        </tbody>
      </table>
    </div>
  </article>`;
}

function openAttendanceModal(attendanceId = null) {
  const row = attendanceId ? (db.attendances || []).find((item) => item.id === Number(attendanceId)) : null;
  const employees = (db.employees || []).filter((e) => e.status !== "Nonaktif");
  const projects = db.projects || [];
  const body = `
    <div class="form-grid">
      <div class="field-row">
        ${field("Karyawan", `<select name="employee_id" id="f-employee_id">${employees.map((e) => `<option value="${e.id}"${(row?.employee_id ?? employees[0]?.id) === e.id ? " selected" : ""}>${esc(e.name)}</option>`).join("")}</select>`)}
        ${field("Proyek (opsional)", `<select name="project_id" id="f-project_id"><option value="">—</option>${projects.map((p) => `<option value="${p.id}"${row?.project_id === p.id ? " selected" : ""}>${esc(p.code)} — ${esc(p.name)}</option>`).join("")}</select>`)}
      </div>
      <div class="field-row">
        ${field("Minggu dari", `<input type="date" name="week_start" id="f-week_start" value="${row?.week_start || todayIso()}">`)}
        ${field("Minggu sampai", `<input type="date" name="week_end" id="f-week_end" value="${row?.week_end || ""}">`)}
      </div>
      <div class="field-row">
        ${field("Hari kerja penuh (HK)", `<input type="number" name="hk_days" id="f-hk_days" min="0" step="0.5" value="${row?.hk_days ?? row?.days_worked ?? 0}">`)}
        ${field("Standby (kali)", `<input type="number" name="standby_count" id="f-standby_count" min="0" step="1" value="${row?.standby_count ?? 0}">`)}
      </div>
      <div class="field-row">
        ${field("Lembur (jam/kali)", `<input type="number" name="overtime_amount" id="f-overtime_amount" min="0" step="0.5" value="${row?.overtime_amount ?? row?.overtime_hours ?? 0}">`)}
        <div></div>
      </div>
      ${field("Catatan", textInput("note", row?.note || "", "Opsional"))}
    </div>`;
  showModal({
    title: row ? "Ubah presensi" : "Tambah presensi",
    subtitle: "Presensi mingguan per karyawan.",
    body,
    submit: row ? "Simpan" : "Tambah",
    onSubmit: async (element) => {
      const data = new FormData(element);
      const payload = {
        employee_id: Number(data.get("employee_id")),
        project_id: data.get("project_id") || null,
        week_start: data.get("week_start"),
        week_end: data.get("week_end") || "",
        hk_days: Number(data.get("hk_days") || 0),
        standby_count: Number(data.get("standby_count") || 0),
        overtime_amount: Number(data.get("overtime_amount") || 0),
        note: data.get("note") || "",
      };
      if (row) await api(`/attendances/${row.id}`, { method: "PUT", body: payload });
      else await api("/attendances", { method: "POST", body: payload });
      await reload();
      toast(row ? "Presensi diperbarui." : "Presensi ditambahkan.");
    },
  });
}

async function exportReport(payload) {
  const res = await fetch("/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let message = "Gagal membuat laporan Excel.";
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      /* biarkan pesan bawaan */
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${payload.filename || "LamanKeuangan"}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  toast(`Laporan disimpan: ${link.download}`);
}

async function exportOverview() {
  const period = ui.period;
  const rows = filterTransactions({ period });
  const masuk = rows.filter((t) => t.kind === "pemasukan").reduce((sum, t) => sum + t.amount, 0);
  const keluar = rows.filter((t) => t.kind === "pengeluaran").reduce((sum, t) => sum + t.amount, 0);
  await exportReport({
    filename: `LamanKeuangan-Semua-Proyek-${period}`,
    sheetTitle: "Rekap Semua Proyek",
    title: `Rekap Keuangan Semua Proyek — ${periodLabel(period)}`,
    meta: `Semua proyek · Periode: ${periodLabel(period)}`,
    headers: ["Tanggal", "Proyek", "Kategori", "Keterangan", "Jenis", "Nominal", "Referensi"],
    rows: rows.map((t) => [
      fmtDate(t.date), t.project, t.category, t.description || "",
      t.kind === "pemasukan" ? "Pemasukan" : "Pengeluaran", t.amount, t.ref || "",
    ]),
    summary: [["Total pemasukan", masuk], ["Total pengeluaran", keluar], ["Saldo", masuk - keluar]],
    moneyCols: [5],
  });
}

async function exportProject() {
  const project = projectById(ui.projectId);
  if (!project) return;
  const period = ui.period;
  const rows = filterTransactions({ projectId: project.id, period });
  const totals = projectTotals(project.id, period);
  await exportReport({
    filename: `LamanKeuangan-${slug(project.name) || "Proyek"}-${period}`,
    sheetTitle: "Rekap Proyek",
    title: `${project.name} — Rekap Keuangan`,
    meta: `${project.code} · ${project.name} · Periode: ${periodLabel(period)}`,
    headers: ["Tanggal", "Kategori", "Keterangan", "Jenis", "Nominal", "Referensi"],
    rows: rows.map((t) => [
      fmtDate(t.date), t.category, t.description || "",
      t.kind === "pemasukan" ? "Pemasukan" : "Pengeluaran", t.amount, t.ref || "",
    ]),
    summary: [
      ["Anggaran", Number(project.budget) || 0],
      ["Total pemasukan", totals.masuk],
      ["Total pengeluaran", totals.keluar],
      ["Saldo kas", totals.net],
    ],
    moneyCols: [4],
  });
}

async function exportLedger() {
  const rows = ledgerRows();
  const project = ui.ledger.projectId ? projectById(ui.ledger.projectId) : null;
  const masuk = rows.filter((t) => t.kind === "pemasukan").reduce((sum, t) => sum + t.amount, 0);
  const keluar = rows.filter((t) => t.kind === "pengeluaran").reduce((sum, t) => sum + t.amount, 0);
  await exportReport({
    filename: `${project ? `LamanKeuangan-Buku-Kas-Proyek-${slug(project.name)}` : "LamanKeuangan-Buku-Kas-Proyek"}${ledgerHasCustomRange() ? `-${ui.ledger.dateFrom || "awal"}-sd-${ui.ledger.dateTo || "akhir"}` : ""}`,
    sheetTitle: "Buku Kas Proyek",
    title: project ? `Buku Kas Proyek — ${project.name}` : "Buku Kas Proyek — Semua Proyek",
    meta: `${project ? `${project.code} · ${project.name}` : "Semua proyek"} · Periode: ${ledgerPeriodLabel()}`,
    headers: ["Tanggal", "Kode Kas", "Kode Proyek", "Kategori", "Keterangan", "Jenis", "Nominal", "Referensi"],
    rows: rows.map((t) => [
      fmtDate(t.date), t.cash_code || "", t.project_code || "", t.category, t.description || "",
      t.kind === "pemasukan" ? "Pemasukan" : "Pengeluaran", t.amount, t.ref || "",
    ]),
    summary: [["Total pemasukan", masuk], ["Total pengeluaran", keluar], ["Saldo", masuk - keluar]],
    moneyCols: [6],
  });
}

async function exportLedgerCoa() {
  const chosen = ui.ledger.projectId ? projectById(ui.ledger.projectId) : null;
  const rows = ledgerRows();
  if (!rows.length) {
    toast("Tidak ada transaksi untuk diekspor.", "error");
    return;
  }
  const projectIds = new Set(rows.map((t) => t.project_id));
  const project = chosen || (projectIds.size === 1 ? projectById(rows[0].project_id) : null);
  const filename = `COA-Buku-Kas-${project ? slug(project.code) || slug(project.name) || "Proyek" : "Semua-Proyek"}${ledgerHasCustomRange() ? `-${ui.ledger.dateFrom || "awal"}-sd-${ui.ledger.dateTo || "akhir"}` : ""}.xlsx`;
  try {
    const res = await fetch("/api/export-buku-kas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filename,
        project: project
          ? {
              code: project.code,
              name: project.name,
              ref_code: project.ref_code,
              client: project.client,
              location: project.location,
              start_date: project.start_date,
              end_date: project.end_date,
              budget: project.budget,
            }
          : { code: "SEMUA PROYEK", name: "Semua Proyek" },
        rows: rows.map((t) => ({
          id: t.id,
          date: t.date,
          category: t.category,
          description: t.description || "",
          kind: t.kind,
          amount: t.amount,
          ref: t.ref || "",
        })),
      }),
    });
    if (!res.ok) {
      let message = "Gagal membuat workbook buku kas COA.";
      try {
        const data = await res.json();
        if (data?.error) message = data.error;
      } catch {
        /* biarkan pesan bawaan */
      }
      throw new Error(message);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast(`Buku kas COA disimpan: ${link.download}`);
  } catch (err) {
    toast(err.message, "error");
  }
}

async function exportCashflow() {
  const rows = cashflowRows();
  const totals = cashflowTotals(rows);
  await exportReport({
    filename: `LamanKeuangan-Cashflow-Perusahaan-${cashflowHasCustomRange() ? `${ui.cashflow.dateFrom || "awal"}-sd-${ui.cashflow.dateTo || "akhir"}` : ui.cashflow.period}`,
    sheetTitle: "Cashflow Perusahaan",
    title: `Cashflow Perusahaan — ${cashflowPeriodLabel()}`,
    meta: `PT. Diande Putra Mandiri · Kas perusahaan (non-proyek) · Periode: ${cashflowPeriodLabel()}`,
    headers: ["Tanggal", "Kode Kas", "Kode Proyek", "Kategori", "Keterangan", "Pihak", "Jenis", "Nominal", "Referensi"],
    rows: rows.map((row) => [
      fmtDate(row.date),
      row.cash_code || "",
      row.project_code || "",
      row.category || "Lainnya",
      row.description || "",
      partyById(row.party_id) ? partyName(row.party_id) : "",
      cashflowKindLabel(row.kind),
      row.amount,
      row.ref || "",
    ]),
    summary: [
      ["Total cash in", totals.masuk],
      ["Total cash out", totals.keluar],
      ["Saldo kas perusahaan", totals.net],
    ],
    moneyCols: [7],
  });
}

async function exportCashCode() {
  const code = activeCashCode();
  if (!code) return toast("Kode kas tidak ditemukan.", "error");
  const rows = cashCodeFilterRows(cashCodeSourceRows(code.code));
  const totals = cashCodeTotals(rows, code);
  const title = kasCodeTitle(code.code);
  const range = cashCodeViewHasCustomRange()
    ? `${ui.cashCodeView.dateFrom || "awal"}-sd-${ui.cashCodeView.dateTo || "akhir"}`
    : ui.cashCodeView.period;
  await exportReport({
    filename: `LamanKeuangan-Kode-Kas-${slug(code.code)}-${range}`,
    sheetTitle: `Buku Kas ${code.code}`,
    title: `Buku Kas ${code.code}${title ? ` — ${title}` : ""} — ${cashCodePeriodLabel()}`,
    meta: `PT. Diande Putra Mandiri · Kode kas ${code.code}${title ? ` (${title})` : ""} · Periode: ${cashCodePeriodLabel()}`,
    headers: ["Tanggal", "Sumber", "Kode Proyek", "Kategori", "Keterangan", "Pihak", "Jenis", "Nominal", "Referensi"],
    rows: rows.map((row) => [
      fmtDate(row.date),
      row.source === "project" ? "Proyek" : "Cashflow",
      row.project_code || "",
      row.category,
      row.description,
      row.source === "project" ? "" : partyById(row.party_id) ? partyName(row.party_id) : "",
      cashflowKindLabel(row.kind),
      row.amount,
      row.ref || "",
    ]),
    summary: [
      ["Saldo awal", totals.opening],
      ["Total uang masuk", totals.masuk],
      ["Total uang keluar", totals.keluar],
      ["Saldo kode kas", totals.saldo],
    ],
    moneyCols: [7],
  });
}

/* ---------------------------------------------------------- ekspor akuntansi */

async function exportCoa() {
  const rows = acctAccountRows();
  await exportReport({
    filename: `COA-DPM-${todayIso()}`,
    sheetTitle: "Chart of Accounts",
    title: "Chart of Accounts — PT. Diande Putra Mandiri",
    meta: `Periode: ${acctRangeLabel()}`,
    headers: ["Kode", "Nama Akun", "Kelompok", "Saldo Normal", "Debit", "Kredit", "Saldo"],
    rows: rows.map((row) => [row.code, row.name, row.group, acctIsDebitNormal(row.group) ? "Debit" : "Kredit", row.debit, row.credit, row.saldo]),
    summary: [
      ["Total debit", rows.reduce((total, row) => total + row.debit, 0)],
      ["Total kredit", rows.reduce((total, row) => total + row.credit, 0)],
    ],
    moneyCols: [4, 5, 6],
  });
}

async function exportJurnalEfektif() {
  const rows = acctFilterLines();
  await exportReport({
    filename: `Jurnal-Efektif-${todayIso()}`,
    sheetTitle: "Jurnal Efektif",
    title: `Jurnal Efektif — ${acctRangeLabel()}`,
    meta: `Total ${rows.length} baris`,
    headers: ["Tanggal", "No. Jurnal", "Keterangan", "Kode Akun", "Nama Akun", "Kelompok", "Memo", "Debit", "Kredit"],
    rows: rows.map((row) => [fmtDate(row.date), row.ref, row.description, row.account, row.name, row.group, row.memo, row.debit, row.credit]),
    summary: [
      ["Total debit", rows.reduce((total, row) => total + row.debit, 0)],
      ["Total kredit", rows.reduce((total, row) => total + row.credit, 0)],
    ],
    moneyCols: [7, 8],
  });
}

async function exportGeneralLedger() {
  const account = acctAccount(ui.acct.account) || { code: "", name: "", group: "" };
  const code = account.code;
  if (!code) return;
  const lines = acctFilterLines().filter((row) => row.account === code);
  const openingMove = ui.acct.from ? acctMovements("", prevIsoDate(ui.acct.from)).get(code) : null;
  let running = openingMove ? acctBalanceFor(account, openingMove) : 0;
  const bodyRows = lines.map((row) => {
    const signed = row.debit - row.credit;
    running += acctIsDebitNormal(account.group) ? signed : -signed;
    return [fmtDate(row.date), row.ref, row.description, row.memo, row.debit, row.credit, running];
  });
  await exportReport({
    filename: `General-Ledger-${code}-${todayIso()}`,
    sheetTitle: "General Ledger",
    title: `General Ledger ${code} - ${account.name}`,
    meta: `Periode: ${acctRangeLabel()}`,
    headers: ["Tanggal", "No. Jurnal", "Keterangan", "Memo", "Debit", "Kredit", "Saldo"],
    rows: bodyRows,
    summary: [["Saldo akhir", running]],
    moneyCols: [4, 5, 6],
  });
}

async function exportTrialBalance() {
  const rows = acctAccountRows().filter((row) => row.debit || row.credit);
  const totalDebit = rows.reduce((total, row) => total + (row.saldo > 0 ? row.saldo : 0), 0);
  const totalCredit = rows.reduce((total, row) => total + (row.saldo < 0 ? -row.saldo : 0), 0);
  await exportReport({
    filename: `Trial-Balance-${todayIso()}`,
    sheetTitle: "Trial Balance",
    title: `Trial Balance — ${acctRangeLabel()}`,
    meta: `Total debit ${rp(totalDebit)} · Total kredit ${rp(totalCredit)}`,
    headers: ["Kode", "Nama Akun", "Kelompok", "Debit", "Kredit"],
    rows: rows.map((row) => [row.code, row.name, row.group, row.saldo > 0 ? row.saldo : 0, row.saldo < 0 ? -row.saldo : 0]),
    summary: [["Total", totalDebit, totalCredit]],
    moneyCols: [3, 4],
  });
}

async function exportIncomeStatement() {
  const pl = acctIncomeStatement();
  const bodyRows = [];
  const push = (title, list) => {
    if (!list.length) return;
    bodyRows.push([title, ""]);
    for (const row of list) bodyRows.push([`${row.code} ${row.name}`, row.saldo]);
  };
  push("Pendapatan", pl.operating);
  push("Harga Pokok Penjualan", pl.cost);
  push("Beban Operasional", pl.opex);
  push("Pendapatan Lain", pl.otherIncome);
  push("Beban Lain", pl.otherExpense);
  await exportReport({
    filename: `Laba-Rugi-${todayIso()}`,
    sheetTitle: "Laba Rugi",
    title: `Laba Rugi — ${acctRangeLabel()}`,
    meta: "Disusun dari baris jurnal perusahaan",
    headers: ["Akun", "Jumlah"],
    rows: bodyRows,
    summary: [
      ["Total pendapatan", pl.revenue + pl.otherIncomeTotal],
      ["Laba kotor", pl.gross],
      ["Laba operasional", pl.operatingProfit],
      ["Laba (rugi) bersih", pl.netIncome],
    ],
    moneyCols: [1],
  });
}

async function exportBalanceSheet() {
  const bs = acctBalanceSheet();
  const bodyRows = [];
  const push = (title, list) => {
    if (!list.length) return;
    bodyRows.push([title, ""]);
    for (const row of list) bodyRows.push([`${row.code} ${row.name}`, row.saldo]);
  };
  push("Aset Lancar", bs.assetsCurrent);
  push("Aset Tetap", bs.assetsFixed);
  bodyRows.push(["Total aset", bs.assets]);
  push("Liabilitas Jangka Pendek", bs.liabCurrent);
  push("Liabilitas Jangka Panjang", bs.liabLong);
  push("Ekuitas", bs.equityRows);
  bodyRows.push(["Laba (rugi) periode berjalan", bs.netIncome]);
  await exportReport({
    filename: `Balance-Sheet-${todayIso()}`,
    sheetTitle: "Balance Sheet",
    title: `Balance Sheet — ${acctRangeLabel()}`,
    meta: "Disusun dari baris jurnal perusahaan",
    headers: ["Akun", "Jumlah"],
    rows: bodyRows,
    summary: [
      ["Total aset", bs.assets],
      ["Total liabilitas", bs.liabilities],
      ["Total ekuitas", bs.totalEquity],
      ["Total liabilitas dan ekuitas", bs.totalLiabEquity],
    ],
    moneyCols: [1],
  });
}

async function exportFinancialPosition() {
  const months = acctLastMonths(12).map((month) => ({ ...month, bs: acctBalanceSheet("", month.end) }));
  const defs = [
    ["Aset lancar", (bs) => bs.assetsCurrentTotal],
    ["Aset tetap", (bs) => bs.assetsFixedTotal],
    ["Total aset", (bs) => bs.assets],
    ["Liabilitas jangka pendek", (bs) => bs.liabCurrentTotal],
    ["Liabilitas jangka panjang", (bs) => bs.liabLongTotal],
    ["Total liabilitas", (bs) => bs.liabilities],
    ["Total ekuitas", (bs) => bs.totalEquity],
    ["Total liabilitas dan ekuitas", (bs) => bs.totalLiabEquity],
  ];
  await exportReport({
    filename: `Posisi-Keuangan-12-Bulan-${todayIso()}`,
    sheetTitle: "Posisi Keuangan 12 Bulan",
    title: "Posisi Keuangan 12 Bulan",
    meta: "Saldo akhir setiap bulan",
    headers: ["Keterangan", ...months.map((m) => m.label)],
    rows: defs.map(([label, fn]) => [label, ...months.map((m) => fn(m.bs))]),
    moneyCols: months.map((_, index) => index + 1),
  });
}

/* -------------------------------------------------------------------- toast */

let toastTimer = null;
function toast(message, tone = "ok") {
  const element = document.getElementById("toast");
  element.textContent = message;
  element.className = `toast show${tone === "error" ? " error" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    element.className = "toast";
  }, 4200);
}

/* ------------------------------------------------------------------ render */

function render() {
  document.getElementById("view").innerHTML = VIEWS[ui.view]();
  document.querySelectorAll(".nav a").forEach((link) => {
    const routes = String(link.dataset.routes || link.dataset.route || "")
      .split(",")
      .map((route) => route.trim())
      .filter(Boolean);
    link.hidden = isProjectAdmin() && !routes.some((route) => PROJECT_ADMIN_VIEWS.has(route));
    const active =
      routes.includes(ui.view) || (ui.view === "cash-code" && routes.includes("cash-codes"));
    link.classList.toggle("active", active);
  });
  document.querySelectorAll(".nav-module").forEach((module) => {
    const visible = [...module.querySelectorAll("a")].some((link) => !link.hidden);
    module.hidden = !visible;
  });
  document.getElementById("stat-count").textContent = num(db.transactions.length);
  const limit = me && me.role !== "owner" && Number(me.maxProjects) > 0 ? ` / ${me.maxProjects}` : "";
  document.getElementById("stat-projects").textContent = `${db.projects.length}${limit} proyek`;
  initCashflowCarousel();
}

function renderLedgerRows() {
  const body = document.getElementById("ledger-body");
  if (!body) return render();
  body.innerHTML = ledgerRowsHtml();
  const summary = document.getElementById("ledger-summary");
  if (summary) summary.textContent = ledgerSummaryHtml();
}

/* ------------------------------------------------------------------ aksi */

function selectedTransactionId() {
  return ui.ledger.selected;
}

/* Tombol Ubah/Hapus yang bergantung pada baris terpilih ikut aktif setelah baris dipilih. */
function setSelectionActions(actions, enabled) {
  actions.forEach((action) => {
    document.querySelectorAll(`[data-action="${action}"]`).forEach((button) => {
      button.disabled = !enabled;
    });
  });
}

async function handleAction(action, element) {
  const id = element.dataset.id ? Number(element.dataset.id) : null;

  switch (action) {
    case "logout":
      await api("/logout", { method: "POST" }).catch(() => {});
      location.replace("/login");
      return;

    case "change-photo": {
      const picker = document.createElement("input");
      picker.type = "file";
      picker.accept = "image/png,image/jpeg,image/webp";
      picker.addEventListener("change", async () => {
        const file = picker.files?.[0];
        if (!file) return;
        try {
          const photo = await resizePhoto(file);
          const account = await api("/me", { method: "PUT", body: { photo } });
          applyAccount(account);
          render();
          toast("Foto profil diperbarui.");
        } catch (err) {
          toast(err.message, "error");
        }
      });
      picker.click();
      return;
    }

    case "new-user":
      return openUserModal();

    case "edit-user":
      if (!id) return toast("Pilih satu pengguna terlebih dahulu.", "error");
      return openUserModal(id);

    case "approve-user": {
      const user = state.users.find((u) => u.id === id);
      if (!user) return;
      try {
        await api(`/users/${id}`, { method: "PUT", body: { status: "active" } });
        await loadUsers();
        render();
        toast(`Akun ${user.username} disetujui.`);
      } catch (err) {
        toast(err.message, "error");
      }
      return;
    }

    case "reject-user": {
      const user = state.users.find((u) => u.id === id);
      if (!user) return;
      const yes = await askConfirm({
        title: "Tolak pendaftaran",
        message: `Tolak dan hapus akun "${user.username}"? Pendaftar perlu mendaftar ulang untuk mencoba lagi.`,
      });
      if (!yes) return;
      try {
        await api(`/users/${id}`, { method: "DELETE" });
        await loadUsers();
        render();
        toast("Pendaftaran ditolak dan akun dihapus.");
      } catch (err) {
        toast(err.message, "error");
      }
      return;
    }

    case "delete-user": {
      if (!id) return toast("Pilih satu pengguna terlebih dahulu.", "error");
      const user = state.users.find((u) => u.id === id);
      if (!user) return;
      const yes = await askConfirm({
        title: "Hapus pengguna",
        message: `Hapus akun "${user.username}"? Proyek dan cashflow miliknya harus dihapus lebih dahulu.`,
      });
      if (!yes) return;
      try {
        await api(`/users/${id}`, { method: "DELETE" });
        await loadUsers();
        render();
        toast("Pengguna dihapus.");
      } catch (err) {
        toast(err.message, "error");
      }
      return;
    }

    case "open-project":
      if (!id) return toast("Pilih satu proyek terlebih dahulu.", "error");
      location.hash = `#/project/${id}`;
      return;

    case "open-ledger":
      if (!id) return toast("Pilih satu proyek terlebih dahulu.", "error");
      location.hash = `#/ledger/${id}`;
      return;

    case "new-project":
      return openProjectModal();

    case "edit-project":
      if (!id) return toast("Pilih satu proyek terlebih dahulu.", "error");
      return openProjectModal(id);

    case "delete-project": {
      if (!id) return toast("Pilih satu proyek terlebih dahulu.", "error");
      const project = projectById(id);
      if (!project) return;
      const count = db.transactions.filter((t) => t.project_id === id).length;
      const detail = count ? ` ${count} transaksi proyek ini ikut terhapus.` : "";
      const yes = await askConfirm({ title: "Hapus proyek", message: `Hapus proyek "${project.name}"?${detail}` });
      if (!yes) return;
      try {
        await api(`/projects/${id}`, { method: "DELETE" });
        if (ui.projectId === id) ui.projectId = null;
        if (ui.ledger.projectId === id) ui.ledger.projectId = null;
        if (ui.projectSelected === id) ui.projectSelected = null;
        await reload();
        toast("Proyek dihapus.");
      } catch (err) {
        toast(err.message, "error");
      }
      return;
    }

    case "select-project-row":
      ui.projectSelected = id;
      return render();

    case "new-category":
      return openCategoryModal();

    case "edit-category":
      if (!id) return toast("Pilih satu kategori terlebih dahulu.", "error");
      return openCategoryModal(id);

    case "delete-category": {
      if (!id) return toast("Pilih satu kategori terlebih dahulu.", "error");
      const category = categoryById(id);
      if (!category) return;
      const yes = await askConfirm({ title: "Hapus kategori", message: `Hapus kategori "${category.name}"?` });
      if (!yes) return;
      try {
        await api(`/categories/${id}`, { method: "DELETE" });
        if (ui.categorySelected === id) ui.categorySelected = null;
        await reload();
        toast("Kategori dihapus.");
      } catch (err) {
        toast(err.message, "error");
      }
      return;
    }

    case "select-category":
      ui.categorySelected = id;
      return render();

    case "new-cash-code":
      return openCashCodeModal();

    case "edit-cash-code":
      if (!id) return toast("Pilih satu kode kas terlebih dahulu.", "error");
      return openCashCodeModal(id);

    case "delete-cash-code": {
      if (!id) return toast("Pilih satu kode kas terlebih dahulu.", "error");
      const row = (db.cash_codes || []).find((item) => item.id === id);
      if (!row) return undefined;
      const yes = await askConfirm({ title: "Hapus kode kas", message: `Hapus kode kas "${row.code}"?` });
      if (!yes) return undefined;
      try {
        await api(`/cash-codes/${id}`, { method: "DELETE" });
        if (ui.cashCodeSelected === id) ui.cashCodeSelected = null;
        await reload();
        toast("Kode kas dihapus.");
      } catch (err) {
        toast(err.message, "error");
      }
      return undefined;
    }

    case "select-cash-code":
      ui.cashCodeSelected = id;
      return render();

    case "new-journal":
      return openJournalModal();

    case "view-coa-detail": {
      const prev = popupCtx && popupCtx.kind === "journal" ? popupCtx : null;
      return openCoaDetail(element.dataset.code, prev);
    }

    case "view-journal": {
      const prev = popupCtx && popupCtx.kind === "coa" ? popupCtx : null;
      return openJournalDetail(id, prev);
    }

    case "ledger-category-chart":
      return openLedgerCategoryChart();

    case "edit-journal":
      if (!id) return toast("Pilih satu jurnal terlebih dahulu.", "error");
      return openJournalModal(id);

    case "delete-journal": {
      if (!id) return toast("Pilih satu jurnal terlebih dahulu.", "error");
      const row = (db.journals || []).find((item) => item.id === id);
      if (!row) return undefined;
      const yes = await askConfirm({
        title: "Hapus jurnal",
        message: `Hapus jurnal "${row.ref || ""} ${row.description || ""}"?`,
      });
      if (!yes) return undefined;
      try {
        await api(`/journals/${id}`, { method: "DELETE" });
        await reload();
        toast("Jurnal dihapus.");
      } catch (err) {
        toast(err.message, "error");
      }
      return undefined;
    }

    case "new-transaction":
      return openTransactionForm({
        projectId: ui.view === "ledger" ? ui.ledger.projectId : ui.projectId,
      });

    case "edit-transaction":
      if (!id) return undefined;
      return openTransactionForm({ transactionId: id });

    case "select-transaction":
      ui.ledger.selected = id;
      document.querySelectorAll("#ledger-body tr").forEach((row) => {
        row.classList.toggle("selected", Number(row.dataset.id) === id);
      });
      setSelectionActions(["edit-selected", "delete-selected"], Boolean(id));
      return;

    case "edit-selected": {
      const trxId = selectedTransactionId();
      if (!trxId) return toast("Pilih satu transaksi terlebih dahulu.", "error");
      return openTransactionForm({ transactionId: trxId });
    }

    case "delete-selected": {
      const trxId = selectedTransactionId();
      if (!trxId) return toast("Pilih satu transaksi terlebih dahulu.", "error");
      const trx = db.transactions.find((t) => t.id === trxId);
      if (!trx) return;
      const yes = await askConfirm({
        title: "Hapus transaksi",
        message: `Hapus transaksi "${trx.description || "tanpa keterangan"}" sebesar ${rp(trx.amount)}?`,
      });
      if (!yes) return;
      try {
        await api(`/transactions/${trxId}`, { method: "DELETE" });
        ui.ledger.selected = null;
        await reload();
        toast("Transaksi dihapus.");
      } catch (err) {
        toast(err.message, "error");
      }
      return;
    }

    case "ledger-scope-clear":
      ui.ledger.projectId = null;
      ui.ledger.selected = null;
      /* Bila hash sudah #/ledger (proyek dipilih lewat dropdown), hashchange tidak
         terpicu, jadi render langsung. */
      if (location.hash === "#/ledger" || location.hash === "#/ledger/") return render();
      location.hash = "#/ledger";
      return;

    case "ledger-reset":
      Object.assign(ui.ledger, { categoryId: "", kind: "", period: "all", dateFrom: "", dateTo: "", search: "", selected: null });
      return render();

    case "dash-chart":
      return openDashDetail(element.dataset.chart || "months");

    case "export-overview":
      return exportOverview();

    case "export-project":
      return exportProject();

    case "export-ledger":
      return exportLedger();

    case "export-ledger-coa":
      return exportLedgerCoa();

    case "new-cashflow":
      return openCashflowModal();

    case "select-cashflow":
      ui.cashflow.selected = id;
      document.querySelectorAll("#cashflow-body tr").forEach((row) => {
        row.classList.toggle("selected", Number(row.dataset.id) === id);
      });
      setSelectionActions(["cashflow-edit-selected", "cashflow-delete-selected"], Boolean(id));
      return undefined;

    case "cashflow-edit": {
      if (!id) return undefined;
      const row = (db.cashflow || []).find((item) => item.id === id);
      if (row?.journal_id !== undefined) return openJournalDetail(row.journal_id);
      return openCashflowModal(id);
    }

    case "cashflow-edit-selected": {
      const cashflowId = ui.cashflow.selected;
      if (!cashflowId) return toast("Pilih satu transaksi cashflow terlebih dahulu.", "error");
      const row = (db.cashflow || []).find((item) => item.id === cashflowId);
      if (row?.journal_id !== undefined) return openJournalDetail(row.journal_id);
      return openCashflowModal(cashflowId);
    }

    case "cashflow-delete-selected": {
      const cashflowId = ui.cashflow.selected;
      if (!cashflowId) return toast("Pilih satu transaksi cashflow terlebih dahulu.", "error");
      const row = (db.cashflow || []).find((item) => item.id === cashflowId);
      if (!row) return undefined;
      const yes = await askConfirm({
        title: "Hapus transaksi cashflow",
        message: `Hapus ${cashflowKindLabel(row.kind)} ${rp(row.amount)} — "${row.description || row.category || "tanpa keterangan"}"?`,
      });
      if (!yes) return undefined;
      try {
        await api(`/cashflow/${cashflowId}`, { method: "DELETE" });
        ui.cashflow.selected = null;
        await reload();
        toast("Transaksi cashflow dihapus.");
      } catch (err) {
        toast(err.message, "error");
      }
      return undefined;
    }

    case "cashflow-sync": {
      try {
        const res = await api("/cashflow/sync", { method: "POST" });
        await reload();
        toast(`Sinkron selesai: ${res.synced} cashflow tertaut, ${res.skipped} dilewati, total ${res.transactions} transaksi proyek.`);
      } catch (err) {
        toast(err.message, "error");
      }
      return undefined;
    }

    case "cashflow-reset":
      Object.assign(ui.cashflow, { kinds: ["masuk", "keluar"], projectCode: "", cashCodes: null, partyId: "", period: "all", dateFrom: "", dateTo: "", search: "", selected: null, filterOpen: false });
      return render();

    case "cashflow-filter-toggle":
      ui.cashflow.filterOpen = !ui.cashflow.filterOpen;
      return render();

    case "cashflow-chart":
      return showCashflowChart(Number(element.dataset.index));

    case "export-cashflow":
      return exportCashflow();

    case "cash-code-open": {
      const row = (db.cash_codes || []).find((item) => item.id === id);
      if (!row) return undefined;
      Object.assign(ui.cashCodeView, { id: row.id, kind: "", period: "all", dateFrom: "", dateTo: "", search: "", selected: null });
      const target = `#/cash-code/${row.id}`;
      if (location.hash === target) return render();
      location.hash = target;
      return undefined;
    }

    case "cash-code-back":
      location.hash = "#/cash-codes";
      return undefined;

    case "cash-code-reset":
      Object.assign(ui.cashCodeView, { kind: "", period: "all", dateFrom: "", dateTo: "", search: "", selected: null });
      return render();

    case "cash-code-new": {
      const code = activeCashCode();
      if (!code) return undefined;
      return openCashflowModal(null, { cashCode: code.code });
    }

    case "export-cash-code":
      return exportCashCode();

    case "party-open": {
      const party = partyById(id);
      if (!party) return undefined;
      Object.assign(ui.cashflow, { kinds: ["masuk", "keluar"], projectCode: "", cashCodes: null, partyId: party.id, period: "all", dateFrom: "", dateTo: "", search: "", selected: null });
      if (location.hash === "#/cashflow") return render();
      location.hash = "#/cashflow";
      return undefined;
    }

    case "new-party":
      return openPartyModal();

    case "select-party":
      ui.partySelected = id;
      return render();

    case "edit-party":
      if (!id) return toast("Pilih satu pihak terlebih dahulu.", "error");
      return openPartyModal(id);

    case "delete-party": {
      if (!id) return toast("Pilih satu pihak terlebih dahulu.", "error");
      const party = partyById(id);
      if (!party) return undefined;
      const yes = await askConfirm({
        title: "Hapus pihak",
        message: `Hapus pihak "${party.name}"? Transaksi yang memakai pihak ini tetap tersimpan tanpa pihak — cukup dikenali dari kode proyeknya.`,
      });
      if (!yes) return undefined;
      try {
        await api(`/parties/${id}`, { method: "DELETE" });
        ui.partySelected = null;
        await reload();
        toast("Pihak dihapus.");
      } catch (err) {
        toast(err.message, "error");
      }
      return undefined;
    }

    case "new-employee":
      return openEmployeeModal();

    case "edit-employee":
      if (!id) return undefined;
      return openEmployeeModal(id);

    case "delete-employee": {
      if (!id) return undefined;
      const emp = (db.employees || []).find((row) => row.id === id);
      if (!emp) return undefined;
      const yes = await askConfirm({ title: "Hapus karyawan", message: `Hapus karyawan "${emp.name}"?` });
      if (!yes) return undefined;
      try {
        await api(`/employees/${id}`, { method: "DELETE" });
        await reload();
        toast("Karyawan dihapus.");
      } catch (err) {
        toast(err.message, "error");
      }
      return undefined;
    }

    case "new-attendance":
      return openAttendanceModal();

    case "edit-attendance":
      if (!id) return undefined;
      return openAttendanceModal(id);

    case "delete-attendance": {
      if (!id) return undefined;
      const att = (db.attendances || []).find((row) => row.id === id);
      if (!att) return undefined;
      const yes = await askConfirm({ title: "Hapus presensi", message: `Hapus presensi "${att.employee_name || ""}"?` });
      if (!yes) return undefined;
      try {
        await api(`/attendances/${id}`, { method: "DELETE" });
        await reload();
        toast("Presensi dihapus.");
      } catch (err) {
        toast(err.message, "error");
      }
      return undefined;
    }

    case "new-payroll":
      return openPayrollModal();

    case "view-payroll":
      return openPayrollDetail(id);

    case "delete-payroll": {
      if (!id) return undefined;
      const payroll = (db.payrolls || []).find((row) => row.id === id);
      if (!payroll) return undefined;
      const yes = await askConfirm({
        title: "Hapus payroll",
        message: `Hapus payroll "${payroll.description || ""}"? Jurnal ${payroll.journal_ref || ""} dan baris Buku Kasnya ikut dihapus.`,
      });
      if (!yes) return undefined;
      try {
        await api(`/payrolls/${id}`, { method: "DELETE" });
        await reload();
        toast("Payroll dihapus.");
      } catch (err) {
        toast(err.message, "error");
      }
      return undefined;
    }

    case "pay-payroll":
      if (!id) return undefined;
      return openPayPayrollModal(id);

    case "pay-kasbon":
      return openPayKasbonModal();

    case "view-kasbon": {
      const name = element.dataset.name;
      if (!name) return undefined;
      return openKasbonDetail(name);
    }

    case "new-asset":
      return openAssetModal();

    case "select-asset":
      ui.assets.selected = id;
      document.querySelectorAll("#asset-body tr").forEach((row) => {
        row.classList.toggle("selected", Number(row.dataset.id) === id);
      });
      setSelectionActions(["asset-edit-selected", "asset-delete-selected"], Boolean(id));
      return undefined;

    case "asset-edit-selected": {
      const assetId = ui.assets.selected;
      if (!assetId) return toast("Pilih satu aset terlebih dahulu.", "error");
      return openAssetModal(assetId);
    }

    case "asset-delete-selected": {
      const assetId = ui.assets.selected;
      if (!assetId) return toast("Pilih satu aset terlebih dahulu.", "error");
      const asset = (db.assets || []).find((item) => item.id === assetId);
      if (!asset) return undefined;
      const yes = await askConfirm({
        title: "Hapus aset",
        message: `Hapus aset "${asset.name}"? Catatan nilainya ikut hilang.`,
      });
      if (!yes) return undefined;
      try {
        await api(`/assets/${assetId}`, { method: "DELETE" });
        ui.assets.selected = null;
        await reload();
        toast("Aset dihapus.");
      } catch (err) {
        toast(err.message, "error");
      }
      return undefined;
    }

    case "asset-reset":
      Object.assign(ui.assets, { category: "", status: "", search: "", selected: null });
      return render();

    case "acct-reset":
      Object.assign(ui.acct, { from: "", to: "", search: "", account: "", group: "" });
      return render();

    case "export-coa":
      return exportCoa();
    case "export-jurnal-efektif":
      return exportJurnalEfektif();
    case "export-general-ledger":
      return exportGeneralLedger();
    case "export-trial-balance":
      return exportTrialBalance();
    case "export-income-statement":
      return exportIncomeStatement();
    case "export-balance-sheet":
      return exportBalanceSheet();
    case "export-financial-position":
      return exportFinancialPosition();

    default:
      return undefined;
  }
}

document.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const card = event.target.closest(".dash-chart[data-action]");
  if (!card) return;
  event.preventDefault();
  card.click();
});

document.addEventListener("click", (event) => {
  if (!ui.cashflow.filterOpen) return;
  if (event.target.closest(".filter-pop")) return;
  ui.cashflow.filterOpen = false;
  render();
});

document.addEventListener("click", (event) => {
  const element = event.target.closest("[data-action]");
  if (!element) return;
  const action = element.dataset.action;
  if (["period", "select-project", "dash-project", "ledger-project", "ledger-category", "ledger-kind", "ledger-period", "ledger-date-from", "ledger-date-to", "cashflow-kind-check", "cashflow-cash-code-check", "cashflow-project", "cashflow-party", "cashflow-period", "cashflow-date-from", "cashflow-date-to", "acct-from", "acct-to", "acct-group", "acct-account"].includes(action)) {
    return; // ditangani pada event change
  }
  event.preventDefault();
  Promise.resolve(handleAction(action, element)).catch((err) => toast(err.message, "error"));
});

document.addEventListener("change", (event) => {
  if (event.target.id === "cashflow-search") return render();
  const element = event.target.closest("[data-action]");
  if (!element) return;
  const action = element.dataset.action;

  if (action === "acct-from" || action === "acct-to") {
    ui.acct[action === "acct-from" ? "from" : "to"] = element.value;
    if (ui.acct.from && ui.acct.to && ui.acct.from > ui.acct.to) {
      const [from, to] = ui.acct.from < ui.acct.to ? [ui.acct.from, ui.acct.to] : [ui.acct.to, ui.acct.from];
      ui.acct.from = from;
      ui.acct.to = to;
    }
    return render();
  }
  if (action === "acct-group") {
    ui.acct.group = element.value;
    return render();
  }
  if (action === "acct-account") {
    ui.acct.account = element.value;
    return render();
  }

  if (action === "period") {
    ui.period = element.value;
    return render();
  }
  if (action === "select-project") {
    const id = Number(element.value);
    if (id) {
      ui.projectId = id;
      location.hash = `#/project/${id}`;
    }
    return;
  }
  if (action === "dash-project") {
    const id = Number(element.value) || null;
    const target = id ? `#/overview/${id}` : "#/overview";
    if (location.hash === target) {
      ui.projectId = id;
      return render();
    }
    location.hash = target;
    return;
  }
  if (action === "ledger-project") {
    const projectId = element.value ? Number(element.value) : null;
    ui.ledger.projectId = projectId;
    ui.ledger.selected = null;
    /* Tandai proyek di hash agar tombol/back browser konsisten. */
    if (projectId && location.hash !== `#/ledger/${projectId}`) {
      location.hash = `#/ledger/${projectId}`;
      return;
    }
    return render();
  }
  if (action === "ledger-category") {
    ui.ledger.categoryId = element.value;
    return renderLedgerRows();
  }
  if (action === "ledger-kind") {
    ui.ledger.kind = element.value;
    return renderLedgerRows();
  }
  if (action === "ledger-period") {
    ui.ledger.period = element.value;
    ui.ledger.dateFrom = "";
    ui.ledger.dateTo = "";
    return render();
  }
  if (action === "ledger-date-from" || action === "ledger-date-to") {
    ui.ledger[action === "ledger-date-from" ? "dateFrom" : "dateTo"] = element.value;
    if (ui.ledger.dateFrom && ui.ledger.dateTo && ui.ledger.dateFrom > ui.ledger.dateTo) {
      ui.ledger.dateFrom = element.value < ui.ledger.dateTo ? element.value : "";
      ui.ledger.dateTo = element.value < ui.ledger.dateTo ? ui.ledger.dateTo : element.value;
      const fromInput = document.querySelector('[data-action="ledger-date-from"]');
      const toInput = document.querySelector('[data-action="ledger-date-to"]');
      if (fromInput) fromInput.value = ui.ledger.dateFrom;
      if (toInput) toInput.value = ui.ledger.dateTo;
    }
    ui.ledger.period = "all";
    const periodSelect = document.querySelector('[data-action="ledger-period"]');
    if (periodSelect) periodSelect.value = "all";
    ui.ledger.selected = null;
    return renderLedgerRows();
  }
  if (action === "cash-code-kind") {
    ui.cashCodeView.kind = element.value;
    return render();
  }
  if (action === "cash-code-period") {
    ui.cashCodeView.period = element.value;
    ui.cashCodeView.dateFrom = "";
    ui.cashCodeView.dateTo = "";
    return render();
  }
  if (action === "cash-code-date-from" || action === "cash-code-date-to") {
    ui.cashCodeView[action === "cash-code-date-from" ? "dateFrom" : "dateTo"] = element.value;
    if (ui.cashCodeView.dateFrom && ui.cashCodeView.dateTo && ui.cashCodeView.dateFrom > ui.cashCodeView.dateTo) {
      ui.cashCodeView.dateFrom = element.value < ui.cashCodeView.dateTo ? element.value : "";
      ui.cashCodeView.dateTo = element.value < ui.cashCodeView.dateTo ? ui.cashCodeView.dateTo : element.value;
      const fromInput = document.querySelector('[data-action="cash-code-date-from"]');
      const toInput = document.querySelector('[data-action="cash-code-date-to"]');
      if (fromInput) fromInput.value = ui.cashCodeView.dateFrom;
      if (toInput) toInput.value = ui.cashCodeView.dateTo;
    }
    ui.cashCodeView.period = "all";
    const periodSelect = document.querySelector('[data-action="cash-code-period"]');
    if (periodSelect) periodSelect.value = "all";
    return render();
  }
  if (action === "cashflow-kind-check") {
    const value = element.value;
    const kinds = new Set(ui.cashflow.kinds);
    if (element.checked) kinds.add(value);
    else kinds.delete(value);
    ui.cashflow.kinds = ["masuk", "keluar"].filter((kind) => kinds.has(kind));
    ui.cashflow.selected = null;
    return render();
  }
  if (action === "cashflow-project") {
    ui.cashflow.projectCode = element.value;
    ui.cashflow.selected = null;
    return render();
  }
  if (action === "cashflow-cash-code-check") {
    const value = String(element.value || "").toUpperCase();
    const all = cashflowCashCodes();
    const selected = new Set(Array.isArray(ui.cashflow.cashCodes) ? ui.cashflow.cashCodes : all);
    if (element.checked) selected.add(value);
    else selected.delete(value);
    const next = all.filter((code) => selected.has(code));
    ui.cashflow.cashCodes = next.length === all.length ? null : next;
    ui.cashflow.selected = null;
    return render();
  }
  if (action === "cashflow-party") {
    ui.cashflow.partyId = element.value;
    ui.cashflow.selected = null;
    return render();
  }
  if (action === "cashflow-period") {
    ui.cashflow.period = element.value;
    ui.cashflow.dateFrom = "";
    ui.cashflow.dateTo = "";
    ui.cashflow.selected = null;
    return render();
  }
  if (action === "cashflow-date-from" || action === "cashflow-date-to") {
    const key = action === "cashflow-date-from" ? "dateFrom" : "dateTo";
    ui.cashflow[key] = element.value;
    if (ui.cashflow.dateFrom && ui.cashflow.dateTo && ui.cashflow.dateFrom > ui.cashflow.dateTo) {
      const [from, to] = ui.cashflow.dateFrom < ui.cashflow.dateTo
        ? [ui.cashflow.dateFrom, ui.cashflow.dateTo]
        : [ui.cashflow.dateTo, ui.cashflow.dateFrom];
      ui.cashflow.dateFrom = from;
      ui.cashflow.dateTo = to;
    }
    ui.cashflow.period = "all";
    ui.cashflow.selected = null;
    return render();
  }
  if (action === "asset-category") {
    ui.assets.category = element.value;
    ui.assets.selected = null;
    return renderAssetsRows();
  }
  if (action === "asset-status") {
    ui.assets.status = element.value;
    ui.assets.selected = null;
    return renderAssetsRows();
  }
});

document.addEventListener("input", (event) => {
  const element = event.target;
  if (element.matches("[data-acct-search]")) {
    ui.acct.search = element.value;
    const caret = element.selectionStart;
    render();
    const next = document.getElementById("acct-search");
    if (next) { next.focus(); try { next.setSelectionRange(caret, caret); } catch { /* biarkan */ } }
    return;
  }
  if (element.matches("[data-money]")) {
    const digits = element.value.replace(/\D/g, "");
    element.value = digits ? num(Number(digits)) : "";
    return;
  }
  if (element.id === "ledger-search") {
    ui.ledger.search = element.value;
    renderLedgerRows();
  }
  if (element.id === "cashflow-search") {
    ui.cashflow.search = element.value;
    renderCashflowRows();
  }
  if (element.id === "cash-code-search") {
    ui.cashCodeView.search = element.value;
    renderCashCodeRows();
  }
  if (element.id === "asset-search") {
    ui.assets.search = element.value;
    renderAssetsRows();
  }
});

/* Penting: formatter nominal di atas berjalan setelah input, jadi kursor tetap
   di akhir angka. Data dibaca ulang dari nilai saat submit. */

/* ------------------------------------------------------------- gulung menu */

const NAV_MODULE_KEY = "lk.navModuleOpen";
/* Submodul tiap modul: menentukan modul yang terbuka saat halaman dibuka. */
const VIEW_MODULE = {
  home: "home",
  transactions: "transaction",
  ledger: "transaction",
  overview: "dashboard",
  project: "dashboard",
  reports: "reports",
  journals: "reports",
  assets: "finance",
  projects: "master",
  categories: "master",
  "cash-codes": "master",
  "cash-code": "master",
  parties: "master",
  users: "setting",
  coa: "acct",
  "jurnal-efektif": "acct",
  "general-ledger": "acct",
  "trial-balance": "acct",
  "income-statement": "acct",
  "balance-sheet": "acct",
  "financial-position": "acct",
  employees: "hr",
  payrolls: "hr",
  hrdebts: "hr",
};

function navModuleState() {
  try {
    const saved = JSON.parse(localStorage.getItem(NAV_MODULE_KEY) || "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

function setModuleNav(name, open, persist = true) {
  const module = document.querySelector(`.nav-module[data-module="${name}"]`);
  if (!module) return;
  const toggle = module.querySelector("[data-nav-toggle]");
  const group = module.querySelector(".nav-group");
  if (!toggle || !group) return;
  if (open) {
    document.querySelectorAll(".nav-module").forEach((other) => {
      if (other === module) return;
      const oToggle = other.querySelector("[data-nav-toggle]");
      const oGroup = other.querySelector(".nav-group");
      if (oToggle && oGroup) {
        oToggle.setAttribute("aria-expanded", "false");
        oGroup.hidden = true;
      }
      if (persist) {
        const saved = navModuleState();
        saved[other.dataset.module] = false;
        try { localStorage.setItem(NAV_MODULE_KEY, JSON.stringify(saved)); } catch {}
      }
    });
  }
  toggle.setAttribute("aria-expanded", String(open));
  group.hidden = !open;
  if (persist) {
    const saved = navModuleState();
    saved[name] = open;
    try {
      localStorage.setItem(NAV_MODULE_KEY, JSON.stringify(saved));
    } catch {
      /* localStorage bisa diblokir browser; cukup pakai status sesi ini */
    }
  }
}

function initModuleNav() {
  const modules = document.querySelectorAll(".nav-module");
  if (!modules.length) return;
  /* Saat halaman dibuka, semua modul dalam kondisi menutup. Modul terbuka
     saat diklik, atau saat berpindah ke halaman di dalam modul itu. */
  modules.forEach((module) => {
    const name = module.dataset.module;
    const open = false;
    setModuleNav(name, open, false);
    const toggle = module.querySelector("[data-nav-toggle]");
    toggle?.addEventListener("click", () => {
      setModuleNav(name, toggle.getAttribute("aria-expanded") !== "true");
    });
  });
}

function initMobileNav() {
  const sidebar = document.querySelector(".sidebar");
  const burger = document.getElementById("nav-burger");
  const nav = document.getElementById("main-nav");
  if (!sidebar || !burger) return;

  const setOpen = (open) => {
    sidebar.classList.toggle("nav-open", open);
    burger.setAttribute("aria-expanded", String(open));
    burger.setAttribute("aria-label", open ? "Tutup menu" : "Buka menu");
  };

  burger.addEventListener("click", () => setOpen(!sidebar.classList.contains("nav-open")));
  if (nav) {
    nav.addEventListener("click", (event) => {
      if (event.target.closest("a")) setOpen(false);
    });
  }
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setOpen(false);
  });

  /* Rail di tepi kiri (desktop): sidebar melayang tersembunyi seperti taskbar
     auto-hide. Klik rail membuka/menutup pin menu; kursor di tepi juga
     memunculkannya lewat CSS. */
  const shell = document.querySelector(".shell");
  const rail = document.getElementById("sidebar-rail");
  if (shell && rail) {
    const setPinned = (open) => {
      shell.classList.toggle("sidebar-open", open);
      rail.setAttribute("aria-expanded", String(open));
    };
    rail.addEventListener("click", () => setPinned(!shell.classList.contains("sidebar-open")));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") setPinned(false);
    });
    document.addEventListener("click", (event) => {
      if (!shell.classList.contains("sidebar-open")) return;
      if (event.target.closest(".sidebar") || event.target.closest("#sidebar-rail")) return;
      setPinned(false);
    });

    /* Panel pojok kanan atas (info transaksi proyek + akun): auto-hide dengan
       cara yang sama, muncul saat tab kanan disorot atau diklik. */
    const cornerRail = document.getElementById("corner-rail");
    if (cornerRail) {
      const setCorner = (open) => {
        shell.classList.toggle("corner-open", open);
        cornerRail.setAttribute("aria-expanded", String(open));
      };
      cornerRail.addEventListener("click", () => setCorner(!shell.classList.contains("corner-open")));
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") setCorner(false);
      });
      document.addEventListener("click", (event) => {
        if (!shell.classList.contains("corner-open")) return;
        if (event.target.closest("#corner-panel") || event.target.closest("#corner-rail")) return;
        setCorner(false);
      });
    }
  }
}

/* ------------------------------------------------------------------ router */

function routeFromHash(autoOpenGroups = false) {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  /* Tanpa hash: Transaksi untuk pemilik, atau buku kas proyek untuk admin proyek. */
  const home = isProjectAdmin() ? "ledger" : "home";
  const rawName = parts[0] || home;
  const name = rawName === "cashflow" ? "transactions" : rawName;
  ui.view = Object.hasOwn(VIEWS, name) ? name : home;
  if (isProjectAdmin() && !PROJECT_ADMIN_VIEWS.has(ui.view)) ui.view = "ledger";

  if (ui.view === "overview" || ui.view === "project") {
    const id = Number(parts[1]);
    ui.projectId = id && projectById(id) ? id : null;
  }
  if (ui.view === "ledger") {
    const id = parts[1] ? Number(parts[1]) : null;
    ui.ledger.projectId = id && projectById(id) ? id : null;
    ui.ledger.selected = null;
  }
  if (ui.view === "cashflow" || ui.view === "transactions") {
    ui.cashflow.selected = null;
  }
  if (ui.view === "assets") {
    ui.assets.selected = null;
  }
  if (ui.view === "cash-codes") {
    ui.cashCodeSelected = null;
  }
  if (ui.view === "cash-code") {
    const codeId = Number(parts[1]);
    ui.cashCodeView.id = codeId && (db.cash_codes || []).some((row) => row.id === codeId) ? codeId : null;
    ui.cashCodeView.selected = null;
  }
  if (ui.view === "parties") {
    ui.partySelected = null;
  }
  /* Saat pindah halaman, jangan biarkan submodul aktif tersembunyi di balik
     modul tergulung. Pemuatan ulang tetap memakai pilihan pengguna. */
  if (autoOpenGroups && VIEW_MODULE[ui.view]) setModuleNav(VIEW_MODULE[ui.view], true);
  if (ui.view === "users" && me?.role === "owner") {
    loadUsers()
      .then(render)
      .catch((err) => toast(err.message, "error"));
  }
  render();
  if (ui.view === "dailyattendance") bindDailyAttendance();
}

async function boot() {
  try {
    applyAccount(await api("/me"));
  } catch (err) {
    /* api() sudah mengalihkan ke /login bila sesi tidak sah. */
    document.getElementById("view").innerHTML = `<div class="empty-state">
      <strong>Perlu masuk</strong>
      <span>${esc(err.message)}</span>
    </div>`;
    return;
  }
  try {
    db = await api("/data");
    if (db.account) applyAccount(db.account);
  } catch (err) {
    document.getElementById("view").innerHTML = `<div class="empty-state">
      <strong>Tidak bisa memuat data</strong>
      <span>${esc(err.message)}</span>
      <span>Pastikan server LamanKeuangan berjalan.</span>
    </div>`;
    return;
  }
  initModuleNav();
  initMobileNav();
  window.addEventListener("hashchange", () => routeFromHash(true));
  if (!location.hash) location.replace(isProjectAdmin() ? "#/ledger" : "#/transactions");
  routeFromHash();
  if (me?.role === "owner") loadUsers().catch(() => {});
}

boot();
