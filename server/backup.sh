#!/bin/sh
# ينسخ قاعدة البيانات إلى ملف باسم اليوم. يُكتب باسم مؤقت أولاً، فلا يبقى ملف ناقص يبدو سليماً.
set -e
DIR="${BACKUP_OUT:-/backups}"
F="$DIR/awqaf-$(date +%F).dump"
if pg_dump -Fc -f "$F.tmp" && pg_restore -l "$F.tmp" >/dev/null; then
  mv "$F.tmp" "$F"
  # الحذف فقط بعد نجاح نسخة اليوم.
  find "$DIR" -name 'awqaf-*.dump' -mtime +"${BACKUP_DAYS:-30}" -delete
  echo "تم النسخ: $F"
else
  rm -f "$F.tmp"; echo "فشل النسخ الاحتياطي" >&2; exit 1
fi
