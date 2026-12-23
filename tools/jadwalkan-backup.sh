#!/usr/bin/env bash
# Pasang cadangan harian data live LamanKeuangan.
#
#   ./tools/jadwalkan-backup.sh              # tiap hari 21:00 waktu lokal
#   LK_TIME=06:30 ./tools/jadwalkan-backup.sh
#   LK_KEEP=14 ./tools/jadwalkan-backup.sh   # simpan 14 cadangan terbaru saja
#
# Memakai timer systemd pengguna bila tersedia, kalau tidak jatuh ke cron.
# Cadangan ditulis ke folder backup/ di samping skrip ini (diabaikan Git).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WEB_DIR="$(dirname "$HERE")"
JAM="${LK_TIME:-21:00}"
SIMPAN="${LK_KEEP:-30}"
NODE="$(command -v node || true)"

if [ -z "$NODE" ]; then
  echo "Node.js tidak ditemukan. Pasang Node 18+ lebih dahulu." >&2
  exit 1
fi

echo "Folder aplikasi : $WEB_DIR"
echo "Node            : $NODE"
echo "Jadwal          : setiap hari $JAM (retensi $SIMPAN cadangan)"

if systemctl --user show-environment >/dev/null 2>&1; then
  UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
  mkdir -p "$UNIT_DIR"

  cat >"$UNIT_DIR/lamkeu-backup.service" <<EOF
[Unit]
Description=Cadangan harian data LamanKeuangan (lamkeudpm.vercel.app)

[Service]
Type=oneshot
WorkingDirectory=$WEB_DIR
ExecStart=$NODE $HERE/backup.mjs --keep $SIMPAN
EOF

  cat >"$UNIT_DIR/lamkeu-backup.timer" <<EOF
[Unit]
Description=Jalankan cadangan LamanKeuangan setiap hari

[Timer]
OnCalendar=*-*-* $JAM:00
Persistent=true

[Install]
WantedBy=timers.target
EOF

  systemctl --user daemon-reload
  systemctl --user enable --now lamkeu-backup.timer
  echo
  echo "Timer terpasang:"
  systemctl --user list-timers lamkeu-backup.timer --no-pager
  echo
  echo "Uji sekali sekarang : systemctl --user start lamkeu-backup.service"
  echo "Lihat log           : journalctl --user -u lamkeu-backup.service -n 30"
  echo "Hentikan jadwal     : systemctl --user disable --now lamkeu-backup.timer"
  exit 0
fi

# Tanpa systemd pengguna: pakai cron.
if ! command -v crontab >/dev/null 2>&1; then
  echo "Tidak ada systemd pengguna maupun cron; jalankan tools/backup.mjs manual." >&2
  exit 1
fi

BARIS="cd $WEB_DIR && $NODE tools/backup.mjs --keep $SIMPAN >> backup/cron.log 2>&1 # lamkeu-backup"
JADWAL="$(echo "$JAM" | cut -d: -f2) $(echo "$JAM" | cut -d: -f1)"

( crontab -l 2>/dev/null | grep -v 'lamkeu-backup' || true; echo "$JADWAL * * * $BARIS" ) | crontab -
echo
echo "Baris cron terpasang:"
crontab -l | grep 'lamkeu-backup'
echo
echo "Hentikan jadwal: crontab -e lalu hapus baris berlabel lamkeu-backup."
