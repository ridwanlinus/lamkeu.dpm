# LamanKeuangan Web

Versi web dari ERP keuangan proyek **PT. Diande Putra Mandiri** — layar dan
fitur yang sama dengan aplikasi desktop, dibuka lewat peramban sehingga bisa
dipakai bersama dari beberapa komputer.

## Menjalankan

```bash
git clone https://github.com/ridwanlinus/LamanKeuangan-DPM.git
cd LamanKeuangan-DPM
node server.mjs
```

Buka <http://localhost:8090> (harus dengan `http://` dan portnya). Server juga
membuka peramban sendiri bila dijalankan dari sesi desktop.

- Butuh Node 18+ (disarankan 20+). Tidak ada `npm install`, tidak ada dependensi.
- Port diubah lewat `PORT` (mis. `PORT=9000 node server.mjs`). Tanpa `PORT`,
  bila 8090 sibuk server memakai port berikutnya dan menuliskan alamatnya.
- Jangan tutup terminal tempat server berjalan — proses ikut berhenti.
- Server mendengarkan `0.0.0.0`, jadi komputer lain di jaringan kantor bisa
  membuka `http://<ip-komputer>:8090`. Di Ubuntu, izinkan port bila firewall
  aktif: `sudo ufw allow 8090/tcp`.

### Bila localhost tidak bisa dibuka

1. Pastikan terminal masih menjalankan server dan menampilkan
   `LamanKeuangan Web berjalan di http://localhost:<port>`.
2. Periksa dari terminal lain:

   ```bash
   curl http://localhost:8090/api/health
   ```

   Jawaban `{"ok":true,...}` berarti server hidup; masalahnya di alamat yang
   dibuka di peramban (pakai `http`, bukan `https`, dan sertakan port).
3. Bila terminal menampilkan `Port 8090 sudah dipakai`, jalankan
   `PORT=8091 node server.mjs` lalu buka `http://localhost:8091`.
4. Bila muncul pesan Node.js tidak ditemukan, pasang Node.js 18+ lebih dahulu.
5. Alamat `http://0.0.0.0:8090` tidak bisa dibuka; itu hanya alamat dengaran.
   Gunakan `localhost`.

## Akun, login, dan batas proyek

Versi web berjalan sebagai layanan berlangganan: setiap pengguna masuk dengan
username dan password, dan hanya melihat proyek serta cashflow miliknya sendiri.

- Halaman masuk: `/login`. Halaman lain dialihkan ke sana selama belum masuk,
  dan semua endpoint API (kecuali `/api/login`, `/api/logout`, `/api/health`)
  menolak permintaan tanpa sesi.
- Akun bawaan dibuat otomatis saat penyimpanan belum punya pengguna:

  | Username | Password | Peran | Batas proyek |
  | --- | --- | --- | --- |
  | `Ridwan` | `Muhammadd1` | pemilik | tanpa batas |
  | `DPM` | `Password123` | pengguna | 5 |

- Proyek dan cashflow yang sudah ada menjadi milik akun `DPM`, sehingga
  pekerjaan DPM tetap utuh saat login diaktifkan.
- **Admin proyek**: akun khusus satu proyek, dibuat pemilik lewat **Pengguna →
  + Pengguna** dengan peran *Admin proyek* lalu memilih proyeknya (mis. Admin
  untuk `SEKOLAH BPK PENABUR`). Akun ini membuka modul proyek itu — dashboard,
  buku kas, master proyek, kategori, dan ekspor laporan — tetapi satu-satunya
  aksi tulis adalah **tambah dan ubah transaksi**. Hapus transaksi, ubah proyek,
  kategori, cashflow, dan aset ditolak server dengan `403`, bukan sekadar
  tombol yang disembunyikan. Cashflow perusahaan dan aset perusahaan tidak ikut
  terlihat. Batas proyek tidak berlaku untuk peran ini.
- **Nomor referensi otomatis**: bila kolom *No. referensi* kosong, server
  membuat nomor bergaya laporan pajak, mis. `CO-002/PG-PNB/DPM-TOT/XII/2026` —
  `CO` untuk pengeluaran dan `CI` untuk pemasukan, nomor urut 3 digit per proyek
  per bulan, kode referensi proyek, token perusahaan, bulan romawi, dan tahun
  pajak. Kode tengah diambil dari isian **Kode referensi** pada proyek (mis.
  `PG-PNB`); bila kosong dipakai inisial kode proyek. Token perusahaan diatur
  lewat `LK_REF_COMPANY` (bawaan `DPM-TOT`). Nomor yang sudah ada tidak berubah
  saat transaksi diubah.
- Setelah masuk, aplikasi langsung membuka **Cashflow Perusahaan**; menu itu
  juga berada paling atas, di atas modul proyek.
- Menu **Pengguna** terbuka untuk semua akun dan menampilkan detail perusahaan
  akun tersebut: nama usaha, username, peran, jumlah/batas proyek, dan tanggal
  akun dibuat. Bagi pemilik, halaman yang sama memuat daftar akun beserta
  tombol membuat akun, mengganti password, dan mengatur maksimal proyek
  (0 = tanpa batas). Akun pemilik selalu tanpa batas.
- **Pendaftaran mandiri**: pengunjung membuka `/register` lalu mengisi username,
  nama perusahaan, dan password. Akun tersimpan berstatus *Menunggu* dan belum
  bisa dipakai — login dijawab `403` sampai pemilik menekan **Setujui** di
  halaman Pengguna. Tombol **Tolak** menghapus pendaftaran itu. Ridwan berperan
  sebagai pembuat sekaligus penyetuju akun; akun yang ia buat sendiri langsung
  aktif.
- **Daftar dengan Google**: di halaman **Daftar**, isi nama perusahaan lebih
  dulu lalu tekan *Daftar dengan Google*. Satu akun Google menjadi **satu akun
  LamanKeuangan** yang langsung aktif memakai nama perusahaan itu (email Google
  sudah terverifikasi, jadi tidak perlu persetujuan). Akun tersebut muncul di
  halaman Pengguna dengan tanda `Google` dan emailnya, lalu batas
  proyek/password/hapusnya diatur pemilik seperti akun lain. Bila akun Google
  itu sudah pernah mendaftar, alur ini hanya memasukkan ke akun yang sama —
  bukan membuat akun kedua.
- **Masuk dengan Google**: tombol di halaman **Masuk** hanya untuk akun Google
  yang sudah terdaftar lewat halaman Daftar. Akun Google yang belum terdaftar
  dijawab dengan pesan *Akun Google ini belum terdaftar* dan tidak membuat akun
  baru. Rincian penyiapan ada di bagian
  [Daftar dan masuk dengan Google](#daftar-dan-masuk-dengan-google).
- **Foto profil**: setiap pengguna bisa mengganti fotonya lewat tombol *Ubah
  foto* di halaman Pengguna (gambar diperkecil ke 256 × 256 JPEG di peramban).
  Akun `DPM` memakai logo DPM (`/assets/logo-dpm.png`) sebagai foto awal.
  Akun Google memakai foto profil Google-nya bila tersedia.
- **Aset perusahaan**: menu *Aset Perusahaan* mencatat aset tetap milik akun
  (kode, nama, kuantitas, kategori, lokasi, tanggal dan nilai perolehan, umur
  ekonomis dalam bulan, status, keterangan). Nilai perolehan adalah total untuk
  seluruh kuantitas dalam satu catatan. Penyusutan dan nilai buku dihitung dengan
  metode garis lurus — nilai perolehan ÷ umur ekonomis — dan isi umur 0 bulan
  untuk aset yang tidak disusutkan seperti tanah. Aset terpisah dari kas proyek
  dan hanya terlihat oleh akun pemiliknya.
- Logo aplikasi memakai logo **LamanDigital** (`/assets/logo-lamandigital.png`);
  logo DPM lama disimpan sebagai `logo-dpm.png` untuk foto profil DPM.
- Batas proyek diperiksa saat membuat proyek baru; proyek yang sudah ada tidak
  terhapus dan data tidak berubah saat batas diturunkan.
- Password disimpan sebagai hash scrypt, sesi berupa cookie `HttpOnly` bertanda
  tangan HMAC (7 hari), jadi tidak perlu penyimpanan sesi di server.
- Kategori biaya masih berupa master bersama untuk semua akun.
- Aplikasi desktop tidak memakai login dan tetap menyimpan data di SQLite.

## Daftar dan masuk dengan Google

Fitur ini memakai OAuth 2.0 Authorization Code tanpa dependensi: server
menukar `code` menjadi token, memverifikasi tanda tangan ID token dengan kunci
publik Google, lalu membuat akun baru (alur **daftar**) atau sesi (alur
**masuk**) seperti login biasa. Client secret hanya ada di server. Saat daftar,
nama perusahaan dari formulir ikut disimpan di cookie state OAuth sehingga
akun Google tetap punya detail perusahaan.

1. Buka [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
   → **Create credentials** → **OAuth client ID** → jenis **Web application**.
2. Tambahkan **Authorized redirect URIs**:

   ```
   https://lamkeudpm.vercel.app/api/auth/google/callback
   http://localhost:8090/api/auth/google/callback
   ```

   Untuk domain lain (atau port lain saat mencoba di lokal), tambahkan alamat
   itu dengan akhiran `/api/auth/google/callback`.
3. Pasang dua variabel lingkungan pada project Vercel (Settings → Environment
   Variables) atau terminal lokal:

   ```
   GOOGLE_CLIENT_ID=...apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=...
   ```

   `LK_BASE_URL` opsional, dipakai bila alamat publik aplikasi berbeda dari
   `Host` permintaan (mis. di belakang reverse proxy):
   `LK_BASE_URL=https://lamkeudpm.vercel.app`.
4. Deploy/redeploy, lalu tekan **Daftar dengan Google** di `/register` untuk
   membuat akun baru, atau **Masuk dengan Google** di `/login` untuk akun yang
   sudah terdaftar.

Tanpa kedua variabel itu tombol tetap tampil, tetapi kembali ke halaman masuk
 dengan pesan bahwa Google belum aktif; login username/password tidak terganggu.

## Deploy ke Vercel

Vercel menjalankan aplikasi sebagai serverless function: folder aplikasi
read-only dan memori tidak bertahan antar-instans. Karena itu server menyimpan
data sebagai satu objek JSON di **Supabase Storage** bila variabel lingkungan
dari integrasi Supabase tersedia:

```
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_SECRET_KEY=...        # atau SUPABASE_SERVICE_ROLE_KEY (kunci lama)
GOOGLE_CLIENT_ID=...           # opsional: daftar/masuk dengan Google
GOOGLE_CLIENT_SECRET=...
```

Setiap penyimpanan memeriksa nomor revisi (`rev`) objek data di Supabase.
Bila data sudah diubah pengguna lain sejak halaman dimuat, simpanan ditolak
dengan `409` dan pengguna diminta memuat ulang halaman, sehingga perubahan
yang lain tidak tertimpa.

Project `lamkeu.dpm` (`https://lamkeudpm.vercel.app`) terhubung ke repo GitHub
`ridwanlinus/lamkeu.dpm` (branch `main`), jadi `git push` ke `main` langsung
memicu deploy produksi. Deploy manual dari folder `web/` tetap bisa:

```bash
cd ~/Desktop/DPM/LamanKeuangan/web
vercel link --project lamkeu.dpm     # sekali saja, membuat .vercel/ (diabaikan Git)
vercel deploy --prod
```

Langkah penyiapan penyimpanan:

1. Pasang integrasi **Supabase** pada project Vercel (Marketplace → Supabase),
   lalu hubungkan ke project ini. Vercel menyetel variabel di atas otomatis.
2. **Redeploy** project agar variabel terbaca.
3. Buka `https://<domain>/api/health`; jawaban `"storage":"supabase"` berarti
data tersimpan permanen.

Bucket privat `lamankeungan` beserta objek `lamankeungan.json` dibuat sendiri
oleh server pada penyimpanan pertama — tidak ada tabel atau SQL yang perlu
dijalankan. Nama bucket dan objek bisa diganti lewat `LK_SUPABASE_BUCKET` dan
`LK_SUPABASE_OBJECT`.

Tanpa Supabase, halaman tetap terbuka tetapi tambah/ubah/hapus ditolak dengan
pesan "Server ini tidak bisa menulis berkas data (folder read-only)…" karena
filesystem Vercel tidak bisa ditulisi. Di mesin/VPS biasa (atau Render,
Railway) penyimpanan berkas tetap dipakai, dan `LK_DATA_DIR` bisa diarahkan ke
folder data permanen.

## Data

- Berkas data: `data/lamankeungan.json`, dibuat otomatis saat pertama
  dijalankan.
- `data/seed.json` adalah data awal: dipakai selama `lamankeungan.json` belum
  ada, lalu disimpan sebagai berkas data. Isinya cadangan data produksi akun
  DPM (proyek Sekolah BPK Penabur, 2 transaksi proyek, 12 cashflow, 2 aset),
  sehingga instance baru menampilkan angka yang sama dengan situs live.
- Berkas data diabaikan Git (lihat `.gitignore`), jadi aman menjalankan server
  langsung di folder hasil clone tanpa ikut ter-commit.
- Transaksi proyek dan transaksi cashflow perusahaan disimpan di berkas yang
  sama tetapi di koleksi berbeda (`transactions` dan `cashflow`), sehingga
  laporan proyek tidak pernah bercampur dengan kas perusahaan. Berkas data lama
  otomatis mendapat koleksi `cashflow` kosong.
- Arahkan penyimpanan ke folder lain (mis. untuk cadangan di luar folder
  aplikasi) dengan `LK_DATA_DIR`:

  ```bash
  LK_DATA_DIR=/srv/lamankeuangan node server.mjs
  ```

- Cadangan dan pemulihan data live memakai `tools/backup.mjs` dan
  `tools/restore.mjs` (lihat bagian berikut). Untuk mengulang dari data awal,
  hentikan server lalu hapus `lamankeungan.json`.

## Cadangan & pemulihan

`tools/backup.mjs` menarik data dari situs live lalu menyimpannya ke `backup/`,
dan `tools/restore.mjs` mengembalikannya. Keduanya tanpa dependensi; folder
`backup/` diabaikan Git karena berisi data keuangan.

```bash
node tools/backup.mjs                 # live -> backup/lamkeudpm-<waktu>.json + latest.json
node tools/restore.mjs --dry-run      # lihat apa yang akan dipulihkan
node tools/restore.mjs                # latest.json -> data/lamankeungan.json
node tools/restore.mjs --to supabase  # pulihkan ke Supabase (butuh kunci server)
```

- Pilihan backup: `--base` (bawaan `https://lamkeudpm.vercel.app`), `--user`
  (bawaan `DPM`), `--pass`, `--out`; bisa juga lewat `LK_BASE`, `LK_USER`,
  `LK_PASS`, dan `LK_BACKUP_DIR`.
- Pemulihan ke berkas mempertahankan akun dan rahasia sesi yang sudah ada, dan
  menyalin berkas lama ke `backup/sebelum-pulih-<waktu>.json` lebih dahulu.
- Pemulihan ke Supabase hanya mengganti daftar proyek, kategori, transaksi,
  cashflow, dan aset; pengguna serta rahasia sesi di objek itu dibiarkan utuh.
  Kredensial dibaca dari `SUPABASE_URL` + `SUPABASE_SECRET_KEY` (lingkungan atau
  `.deploy-secrets`); tanpa kredensial pakai `--to file`.
- `--data-dir` memilih folder tujuan (bawaan `data/`, atau `LK_DATA_DIR`).
- `--keep` menyisakan sekian cadangan harian terbaru (bawaan 30); `latest.json`
  dan salinan `sebelum-pulih-*` tidak ikut dihitung.
- Jadwal harian: `./tools/jadwalkan-backup.sh` memasang timer systemd pengguna
  `lamkeu-backup.timer` (bawaan 21:00, `Persistent=true` sehingga mengejar jam
  yang terlewat) atau baris cron bila systemd tidak tersedia. Ubah jam dan
  retensi lewat `LK_TIME=06:30 LK_KEEP=14 ./tools/jadwalkan-backup.sh`, lalu
  hentikan dengan `systemctl --user disable --now lamkeu-backup.timer`.

## Fitur

Navigasi dibagi menjadi dua modul: **Proyek** (semua layar proyek) dan
**Perusahaan** (arus kas internal dan aset tetap PT DPM, terpisah dari kas
proyek).

| Layar | Isi |
| --- | --- |
| **Semua Proyek** | KPI proyek/anggaran/realisasi/saldo, peringkat realisasi per proyek, komposisi kategori, tabel kinerja proyek, transaksi terbaru, filter periode, ekspor |
| **Dashboard Proyek** | Pilih proyek, identitas & status, anggaran vs realisasi, arus kas bulanan, komposisi biaya, rincian per kategori, kelompok arus kas, transaksi proyek |
| **Buku Kas Proyek** | Buku kas gabungan atau khusus satu proyek, filter proyek/kategori/jenis/periode/pencarian, tambah/ubah/hapus transaksi. Kolomnya sejajar dengan Cashflow Perusahaan: Tanggal, Kode Kas (kosong sampai diisi), Kode Proyek (kode pendek proyek, mis. `BPK` dari `PRO-BPK`), Kategori, Keterangan, Jenis, Nominal, Referensi. Hanya entri yang kode proyeknya sama dengan kode pendek proyek yang terpilih yang ditampilkan, plus entri yang kolom Kode Proyek kosong. Kode lain diabaikan, sehingga entri yang sudah diubah kodenya tidak lagi muncul di buku kas proyek itu. |
| **Master Proyek** | CRUD proyek: kode, nama, klien, lokasi, anggaran, periode, status, catatan |
| **Kategori** | CRUD kategori dengan kelompok arus kas, jenis, warna, pemakaian, dan total. Kategori bawaan mengikuti COA umum (akun pendapatan & beban, mis. `5402 - Biaya Bahan Bakar & Pelumas`); ekspor Buku Kas COA membaca kode 4 digit di awal nama kategori |
| **Cashflow Perusahaan** | Modul terpisah untuk cash in & cash out internal PT DPM: KPI saldo kas perusahaan, arus kas bulanan, komposisi cash out per kategori, filter jenis/kode proyek/kode kas/pihak/periode/pencarian, CRUD, ekspor. KPI, grafik, tabel, dan ekspor mengikuti semua filter aktif. Kolom **Kode Kas** (mis. `KTR` = Kantor Utama) wajib dipilih dari master; **Pihak** (penerima/vendor atau PIC) opsional dan bila diisi harus ada di master; kode proyek opsional dan harus ada di Master Proyek. Kolom **Kategori (COA)** ditentukan otomatis dari keterangan (lihat bagian *Kategori otomatis dari keterangan*). Kolom **Pihak** juga diisi otomatis dari nama di keterangan saat data dimuat (lihat bagian *Pihak otomatis dari keterangan*). Data lama yang menulis kode dalam tanda kurung, mis. `(KTR)`, diisi otomatis ke kolom Kode Kas saat data dimuat. |
| **Pihak** | Master pihak (karyawan, vendor, penerima, lainnya) dengan jumlah transaksi, total cash out, dan total cash in per pihak; tombol **Lihat transaksi** membuka Cashflow dengan filter pihak tersebut. Dipakai untuk menjawab pertanyaan seperti "pengeluaran Pak Yosep". |
| **Aset Perusahaan** | Daftar aset tetap dengan kuantitas, nilai perolehan, umur ekonomis, penyusutan garis lurus per bulan, akumulasi penyusutan, dan nilai buku; filter kategori/status/pencarian, CRUD |
| **Hutang Piutang Karyawan (HRIS)** | Submodul HRIS: utang upah (payroll belum dibayar, akun 2110) dengan tombol Bayar (buat jurnal pelunasan debit 2110, kredit kas) dan piutang kasbon karyawan (akun 1206) dengan rincian mutasi per karyawan dan catat pelunasan. |
| **Karyawan & Payroll (HRIS)** | Modul HRIS: master karyawan (nama, jabatan, upah harian, status Aktif/Nonaktif, tanggal masuk, telepon, catatan) dengan CRUD; dan proses payroll: pilih tanggal/periode, isi hari kerja, tunjangan, dan potongan kasbon per karyawan aktif, lalu **Proses Payroll** menghitung upah kotor (hari × upah harian + tunjangan) dan bersih (kotor − potongan), membuat satu jurnal otomatis (debit 5201 Upah, kredit 1206 Potongan kasbon bila ada, kredit 1104 Kas DPM sebesar upah bersih, plus baris Buku Kas dari akun kas), dan menyimpan riwayat payroll dengan popup rincian per karyawan. Hapus payroll ikut menghapus jurnal dan baris Buku Kasnya. Karyawan yang sudah tercatat di payroll tidak bisa dihapus — nonaktifkan saja. |
| **Laporan Kas** | Satu halaman untuk tiga laporan: (1) kas proyek BPK Penabur — uang masuk, uang keluar, saldo, sumber dana per kode kas, dan daftar transaksi; (2) kas perusahaan DPM (kode `DPM`) dan kas kantor (kode `KTR`) beserta saldo aktual semua kode kas; (3) nilai aktual kas para pihak — uang masuk, uang keluar, dan selisih per pihak dengan tombol Lihat transaksi. |
| **Jurnal** | Jurnal umum perusahaan (grup Perusahaan): entri tanggal, no. bukti otomatis (`JV-001`), keterangan, dan baris akun COA dengan debit/kredit; total debit wajib sama dengan total kredit; CRUD. Jurnal otomatis dibuat per COA per hari (tanggal, akun COA, kode kas, dan arah sama); belanja proyek dengan keterangan yang sama pada hari itu dijumlahkan jadi satu baris jurnal. Transaksi di Buku Kas Proyek tetap tercatat per transaksi. Jurnal manual yang memakai akun kas (1101 KTR, 1104 DPM, 1105 YOS, 1106 KUR, 1107 CAK) otomatis tercatat di Buku Kas: debit = uang masuk, kredit = uang keluar, kategori dari akun lawan. Baris Buku Kas hasil jurnal hanya bisa diubah atau dihapus lewat jurnalnya. |
| **Kode Kas** | Master kode kas perusahaan di grup Perusahaan (di luar modul proyek): kode pendek + keterangan (mis. `KTR` = Kantor Utama), jumlah pemakaian di cashflow perusahaan dan transaksi proyek, kolom Debit (uang masuk), Kredit (uang keluar), dan Saldo (saldo awal + Debit − Kredit), CRUD, dan tombol **Lihat transaksi** yang membuka halaman khusus **Buku Kas <kode>** (`#/cash-code/<id>`): semua transaksi kode kas itu (cashflow perusahaan + transaksi proyek yang tidak tertaut cashflow, tanpa hitung dua kali), KPI uang masuk/keluar/saldo/jumlah transaksi, filter jenis/periode/rentang tanggal/pencarian, tombol Ubah per baris, tombol + Transaksi (kode kas terisi otomatis), dan Ekspor Excel. Halaman ini terpisah dari Cashflow Perusahaan. Saldo awal diisi di form kode kas. Debit/Kredit menjumlahkan cashflow perusahaan dan transaksi proyek tanpa menghitung dua kali transaksi proyek hasil sinkron. Kode ikut ditawarkan sebagai saran di form cashflow dan form transaksi |

**Sinkron cashflow ↔ buku kas proyek**: transaksi cashflow perusahaan yang
punya kode proyek (mis. `BPK`) otomatis dicatat juga di Buku Kas Proyek proyek
itu (ditautkan lewat `cashflow_id`). Tambah/ubah/hapus di cashflow ikut mengubah
transaksi proyek; ubah/hapus transaksi proyek hasil sinkron ikut mengubah/menghapus
transaksi cashflow asalnya. Kategori cashflow berbasis COA (lihat bagian
*Kategori otomatis dari keterangan*). Kode proyek yang tidak cocok dengan
proyek mana pun (mis. `KTR`) dilewati. Tombol **Sinkron ke Proyek** di halaman
cashflow menyinkronkan data lama; setara dengan `POST /api/cashflow/sync`.

**Kategori otomatis dari keterangan**: kategori cashflow memakai akun COA
berformat `KODE - Nama Akun` (mis. `5402 - Biaya Bahan Bakar & Pelumas`). Saat
form cashflow diisi, keterangan dicocokkan dengan deskripsi akun COA di
`lib/coa-akun.mjs` lalu kategori terpilih otomatis (bisa diubah manual atau
dikosongkan agar otomatis lagi). Server juga menentukan kategori saat kategori
dikosongkan, dan data lama ber-kategori teks bebas dipetakan ulang sekali saat
data dimuat lalu hasilnya disimpan otomatis (migrasi idempoten). Contoh aturan: bensin/solar/oli → `5402`, konsumsi/makan/rokok →
`6199` (kantor/KTR) atau `5508` (proyek), uang makan/UM (bukan kasbon) → `5201`,
ojeg proyek → `5501`, steker/stopkontak → `5404`, kasbon karyawan → `1206`, ATK/cetak/P3K
→ `6104`, e-toll/ongkir/grab proyek → `5501`, parkir/grab kantor → `6199`,
token/listrik/pulsa → `6103`, sewa kos → `6102`, setoran modal/penerimaan dari
pemilik → `3101`, penjualan kursi → `7102`, beli kursi dagang → `1301`, cicilan
leasing → `2202`, sesuai deskripsi akun COA. Akun baru `1206 - Piutang Karyawan
(Kasbon)` ditambahkan ke COA, dan tujuh akun COA (`1103`, `1206`, `1301`, `1401`,
`1405`, `2202`, `3101`) ditambahkan ke master kategori bila belum ada.
`node tools/migrasi-kategori-cashflow.mjs --file data/lamankeungan.json` (atau
`--to supabase --apply`) menjalankan migrasi kategori pada data yang sudah ada;
tanpa `--apply` hanya menampilkan rencana perubahan.

**Pihak otomatis dari keterangan**: nama orang di keterangan cashflow dicocokkan
dengan daftar nama dikenal di `lib/pihak-cashflow.mjs` (Andi, Ridwan, Kondang,
Gugum, Diande, Yosep, Agus, Nilo, Panji, Fahri, Rinto, Merta, Edho Sirait;
variasi ejaan seperti `Gum` = Gugum, `Pandji` = Panji, `Diane` = Diande) dan
dengan nama yang sudah ada di master Pihak. Pihak yang belum ada dibuat di
master (jenis mengikuti daftar, umumnya Karyawan), lalu transaksi cashflow yang
belum punya pihak diisi otomatis: uang keluar → peran *penerima*, uang masuk →
peran *pic*. Pihak yang sudah dipilih manual tidak ditimpa; bila satu keterangan
menyebut dua nama, dipakai nama yang paling awal muncul. Migrasi berjalan
idempoten saat data dimuat. `node tools/migrasi-pihak-cashflow.mjs --file
data/lamankeungan.json` (atau `--to supabase --apply`) menjalankan migrasi pada
data yang sudah ada; tanpa `--apply` hanya menampilkan rencana perubahan.
`node tools/calon-pihak.mjs` mencetak calon nama baru dari uraian.

**Ekspor Excel** di setiap layar menghasilkan berkas `.xlsx` asli dengan kop
PT. Diande Putra Mandiri, judul laporan, tabel berwarna, filter otomatis,
angka rupiah, dan ringkasan total — formatnya sama dengan ekspor aplikasi
desktop.

## API

Semua dipakai oleh antarmuka web; berguna juga untuk integrasi lain.

```
GET    /api/data                seluruh proyek, kategori, transaksi
GET    /api/meta                daftar kelompok, jenis, status
POST   /api/projects            buat proyek
PUT    /api/projects/:id        ubah proyek
DELETE /api/projects/:id        hapus proyek (transaksinya ikut terhapus)
POST   /api/categories          buat kategori
PUT    /api/categories/:id      ubah kategori
DELETE /api/categories/:id      hapus kategori (ditolak bila masih dipakai)
POST   /api/transactions        buat transaksi proyek
PUT    /api/transactions/:id    ubah transaksi proyek
DELETE /api/transactions/:id    hapus transaksi proyek
GET    /api/cashflow            transaksi cashflow perusahaan
POST   /api/cashflow/sync       sinkronkan cashflow berkode proyek ke buku kas proyek
POST   /api/cashflow/kategori   saran kategori COA dari keterangan (kind, description, project_code)
POST   /api/journals            buat jurnal umum (baris debit/kredit harus seimbang)
PUT    /api/journals/:id        ubah jurnal
DELETE /api/journals/:id        hapus jurnal
POST   /api/parties             buat pihak (nama, jenis: Karyawan/Vendor/Penerima/Lainnya)
PUT    /api/parties/:id         ubah pihak
DELETE /api/parties/:id         hapus pihak (transaksi yang memakainya dilepas dari pihak)
POST   /api/cashflow            buat transaksi cashflow (kind: masuk/keluar; cash_code wajib; party_id dan project_code opsional)
PUT    /api/cashflow/:id        ubah transaksi cashflow
DELETE /api/cashflow/:id        hapus transaksi cashflow
POST   /api/cash-codes          buat kode kas (kode + keterangan)
PUT    /api/cash-codes/:id      ubah kode kas (kode lama di transaksi ikut berganti)
DELETE /api/cash-codes/:id      hapus kode kas (ditolak bila masih dipakai)
POST   /api/assets              buat aset perusahaan
POST   /api/employees           buat karyawan (HRIS)
PUT    /api/employees/:id       ubah karyawan
DELETE /api/employees/:id       hapus karyawan (ditolak bila sudah dipakai payroll)
POST   /api/payrolls            proses payroll: buat riwayat + jurnal otomatis
DELETE /api/payrolls/:id        hapus payroll beserta jurnal dan baris Buku Kasnya
POST   /api/payrolls/:id/pay    bayar payroll: jurnal pelunasan debit 2110, kredit kas
POST   /api/kasbons             catat pelunasan kasbon: jurnal debit kas, kredit 1206
PUT    /api/assets/:id          ubah aset perusahaan
DELETE /api/assets/:id          hapus aset perusahaan
POST   /api/export              hasilkan laporan Excel (menerima isi tabel)
POST   /api/export-buku-kas     workbook buku kas proyek 4 sheet sesuai COA Dasar DPM (COA, Buku Kas, Laba Rugi, Jurnal Umum)
GET    /api/health              status server, lokasi data, mode penyimpanan (file/supabase)
POST   /api/register            pendaftaran pengunjung (status menunggu)
GET    /api/auth/google         mulai masuk dengan Google (redirect ke Google)
GET    /api/auth/google/callback  kembali dari Google, membuat sesi
POST   /api/login               masuk, menyetel cookie sesi
POST   /api/logout              keluar, menghapus cookie sesi
GET    /api/me                  akun yang sedang masuk beserta batas proyek
PUT    /api/me                  ganti foto profil sendiri
GET    /api/projects            pilihan proyek untuk admin proyek (pemilik: semua proyek)
GET    /api/users               daftar pengguna (pemilik saja)
POST   /api/users               buat pengguna atau admin proyek (pemilik saja)
PUT    /api/users/:id           ubah nama, password, peran, proyek, atau batas proyek (pemilik saja)
DELETE /api/users/:id           hapus pengguna (pemilik saja)
```

Selain endpoint masuk dan status server, semua permintaan harus membawa cookie
sesi; tanpa itu jawabannya `401`. Permintaan ke data pengguna lain dijawab
`404` agar keberadaan datanya tidak terbocorkan.

Kesalahan dikembalikan sebagai `{"error": "pesan"}` dengan status 4xx/5xx.

## Struktur

```
web/
├── server.mjs            # server HTTP: API, berkas statis, ekspor
├── lib/
│   ├── store.mjs         # penyimpanan JSON + validasi
│   ├── coa-akun.mjs      # daftar akun COA + deskripsinya
│   ├── kategori-coa.mjs  # aturan kategori cashflow dari keterangan + migrasi
│   ├── pihak-cashflow.mjs # pihak otomatis dari keterangan cashflow + migrasi
│   └── xlsx.mjs          # penulis .xlsx tanpa dependensi
├── data/
│   ├── seed.json         # data awal (cadangan produksi, ikut di-commit)
│   └── lamankeungan.json # data berjalan (dibuat otomatis, diabaikan Git)
├── tools/
│   ├── backup.mjs        # tarik data live ke backup/*.json
│   ├── restore.mjs       # pulihkan cadangan ke berkas lokal atau Supabase
│   ├── migrasi-kategori-cashflow.mjs # petakan kategori cashflow lama ke kategori COA
│   ├── migrasi-pihak-cashflow.mjs # buat pihak + isi pihak cashflow dari keterangan
│   ├── uji-admin-proyek.mjs # uji peran admin proyek di server lokal sementara
│   └── jadwalkan-backup.sh # pasang timer systemd/cron cadangan harian
├── backup/               # hasil cadangan (diabaikan Git)
└── public/
    ├── index.html
    ├── css/app.css
    ├── js/app.js
    └── assets/           # logo & ikon DPM
```

## Catatan pemakaian

- `LK_NO_OPEN=1 node server.mjs` mematikan pembukaan peramban otomatis.
- Aplikasi ini memakai login akun sendiri (lihat bagian *Akun, login, dan
  batas proyek*) dan bisa diakses dari internet; tetap disarankan memakai
  HTTPS, misalnya lewat Vercel atau reverse proxy Caddy/Nginx.
- Penyimpanan JSON cocok untuk satu kantor dengan beberapa pengguna; tulis
  dilakukan berurutan oleh satu proses server. Untuk pemakaian yang jauh lebih
  besar, pindahkan `lib/store.mjs` ke basis data.
- Aplikasi desktop tetap bisa dipakai berdampingan; keduanya menyimpan data
  terpisah (SQLite vs JSON).
