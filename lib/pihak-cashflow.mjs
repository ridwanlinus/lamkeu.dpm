/**
 * Pihak otomatis dari keterangan (description) cashflow perusahaan.
 *
 * Nama orang di keterangan dicocokkan dengan daftar nama yang dikenal
 * (KNOWN_PARTIES, termasuk variasi ejaan seperti "Gum" = Gugum, "Pandji" =
 * Panji, "Diane" = Diande) dan dengan nama yang sudah ada di master Pihak.
 * Pihak yang belum ada dibuat di master (per pemilik data), lalu transaksi
 * cashflow yang belum punya pihak diisi party_id dan party_role: "penerima"
 * untuk uang keluar, "pic" untuk uang masuk.
 *
 * Modul ini dipakai oleh:
 * - lib/store.mjs (migrasi idempoten saat data dimuat; party_id yang sudah
 *   terisi tidak ditimpa),
 * - tools/migrasi-pihak-cashflow.mjs (pratinjau dan perbaikan data yang ada).
 */

/* Gelar sapaan di depan nama yang diabaikan saat mencocokkan nama pihak. */
const TITLE_WORDS = new Set([
  "pak", "bapak", "bpk", "bu", "ibu", "bang", "bg", "mas", "mbak", "kak", "om", "tante",
]);

/*
 * Nama orang yang dikenal beserta variasi ejaan di keterangan.
 * Jenis mengikuti pilihan di master Pihak (Karyawan/Vendor/Penerima/Lainnya).
 */
export const KNOWN_PARTIES = [
  { name: "Andi", type: "Karyawan", variants: ["andi"] },
  { name: "Ridwan", type: "Karyawan", variants: ["ridwan"] },
  { name: "Kondang", type: "Karyawan", variants: ["kondang"] },
  { name: "Gugum", type: "Lainnya", variants: ["gugum", "gum"] },
  { name: "Diande", type: "Karyawan", variants: ["diande", "diane"] },
  { name: "Yosep", type: "Vendor", variants: ["yosep"] },
  { name: "Agus", type: "Karyawan", variants: ["agus"] },
  { name: "Nilo", type: "Karyawan", variants: ["nilo"] },
  { name: "Panji", type: "Karyawan", variants: ["panji", "pandji"] },
  { name: "Fahri", type: "Karyawan", variants: ["fahri"] },
  { name: "Rinto", type: "Karyawan", variants: ["rinto"] },
  { name: "Merta", type: "Karyawan", variants: ["merta"] },
  { name: "Edho Sirait", type: "Karyawan", variants: ["edho", "edo"] },
];

const normText = (value) => String(value ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/* Kunci nama tanpa gelar: "Pak Yosep" -> "yosep". */
export function nameKey(value) {
  const words = String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  while (words.length > 1 && TITLE_WORDS.has(words[0])) words.shift();
  return words.join(" ");
}

function escapeRe(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/*
 * Posisi kemunculan pertama salah satu variasi nama di keterangan
 * (kata utuh, tidak peka huruf besar/kecil). -1 bila tidak ada.
 */
export function matchPosition(description, variants) {
  const text = normText(description);
  if (!text) return -1;
  let best = -1;
  let bestLength = 0;
  for (const variant of variants || []) {
    const value = normText(variant);
    if (!value) continue;
    const re = new RegExp(`(^|[^a-z0-9])${escapeRe(value)}(?![a-z0-9])`);
    const m = re.exec(text);
    if (!m) continue;
    const pos = m.index + (m[1] ? m[1].length : 0);
    if (best === -1 || pos < best || (pos === best && value.length > bestLength)) {
      best = pos;
      bestLength = value.length;
    }
  }
  return best;
}

/**
 * Buat master Pihak untuk nama yang dikenal di keterangan lalu isi party_id
 * transaksi cashflow yang masih kosong. Idempoten: pemanggilan berikutnya tidak
 * menambah pihak atau mengubah baris lagi, dan party_id yang sudah terisi
 * (pilihan manual) tidak ditimpa.
 *
 * Mengembalikan { added, changes }:
 * - added  : daftar pihak baru { id, owner_id, name, type }
 * - changes: daftar transaksi yang diisi { id, party_id, party, kind, description }
 */
export function migrateCashflowParties(data) {
  const result = { added: [], changes: [] };
  if (!data || !Array.isArray(data.cashflow) || !data.cashflow.length) return result;
  if (!Array.isArray(data.parties)) data.parties = [];
  if (!data.next || typeof data.next !== "object") data.next = {};

  const owners = [...new Set(data.cashflow.map((row) => row.owner_id))].filter(
    (id) => id !== undefined && id !== null,
  );
  let nextId = Math.max(
    Number(data.next.parties) || 0,
    data.parties.reduce((max, party) => Math.max(max, Number(party.id) || 0), 0) + 1,
  );

  for (const ownerId of owners) {
    const ownerRows = data.cashflow.filter((row) => row.owner_id === ownerId);

    /* Pihak yang sudah ada di master milik pemilik ini. */
    const people = [];
    const byKey = new Map();
    for (const party of data.parties) {
      if (party.owner_id !== ownerId) continue;
      const key = nameKey(party.name);
      if (!key || byKey.has(key)) continue;
      const known = KNOWN_PARTIES.find((item) => nameKey(item.name) === key);
      const person = {
        key,
        variants: known ? [...known.variants] : [key],
        party,
      };
      byKey.set(key, person);
      people.push(person);
    }

    /* Nama dikenal yang belum ada di master dan muncul di keterangan → buat. */
    for (const known of KNOWN_PARTIES) {
      const key = nameKey(known.name);
      if (byKey.has(key)) continue;
      const appears = ownerRows.some(
        (row) => !(Number(row.party_id) > 0) && matchPosition(row.description, known.variants) >= 0,
      );
      if (!appears) continue;
      const party = {
        id: nextId++,
        owner_id: ownerId,
        name: known.name,
        type: known.type,
        note: "",
        created_at: new Date().toISOString(),
      };
      data.parties.push(party);
      result.added.push({ id: party.id, owner_id: ownerId, name: party.name, type: party.type });
      const person = { key, variants: [...known.variants], party };
      byKey.set(key, person);
      people.push(person);
    }
    if (nextId > (Number(data.next.parties) || 0)) data.next.parties = nextId;

    /* Isi pihak transaksi yang masih kosong dengan nama yang paling awal muncul. */
    for (const row of ownerRows) {
      if (Number(row.party_id) > 0) continue;
      let best = null;
      for (const person of people) {
        const pos = matchPosition(row.description, person.variants);
        if (pos < 0) continue;
        if (!best || pos < best.pos) best = { person, pos };
      }
      if (!best) continue;
      row.party_id = best.person.party.id;
      row.party_role = row.kind === "masuk" ? "pic" : "penerima";
      result.changes.push({
        id: row.id,
        party_id: row.party_id,
        party: best.person.party.name,
        kind: row.kind,
        description: row.description || "",
      });
    }
  }
  return result;
}
