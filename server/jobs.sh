#!/bin/sh
APP="${APP_URL:-http://app:3000}"
last=""   # 21:00 UTC = 23:00 بتوقيت ليبيا، مثل vercel.json
while true; do
  curl -fsS --max-time 300 "$APP/api/schedule/run" || echo "تعذرت دورة النشر" >&2
  curl -fsS --max-time 60 "$APP/api/reminders/run" || echo "تعذرت دورة التذكير" >&2
  if [ "$(date -u +%H)" = "21" ] && [ "$last" != "$(date -u +%F)" ]; then
    curl -fsS --max-time 300 -o /dev/null -H "Authorization: Bearer $CRON_SECRET" "$APP/api/collect" && last="$(date -u +%F)"
  fi
  sleep 900
done
