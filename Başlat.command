#!/bin/zsh
# Gazlı Söndürme Hesap Aracı
# Çift tıklayınca sunucuyu başlatır ve tarayıcıyı açar.
# ÖNEMLİ: Bu pencere açık kaldığı sürece site çalışır. Kapatmayın!

export PATH="$HOME/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
cd "$(dirname "$0")"

PORT=5173
echo "Sunucu başlatılıyor..."
npm run dev -- --port $PORT --strictPort &>/tmp/gazsondurme-dev.log &
SERVER_PID=$!

echo "Sunucu bekleniyor (en fazla 60 sn)..."
READY=0
for i in {1..60}; do
  if curl -sf -o /dev/null "http://localhost:$PORT/"; then
    READY=1
    break
  fi
  sleep 1
done

if [ $READY -eq 1 ]; then
  echo "Sunucu hazır: http://localhost:$PORT/"
  open "http://localhost:$PORT/"
  echo ""
  echo "=================================================="
  echo "  Site açık. BU PENCEREYİ KAPATMAYIN."
  echo "  Bitince bu pencereyi kapatın, sunucu durur."
  echo "=================================================="
  wait $SERVER_PID
else
  echo "HATA: Sunucu 60 sn içinde açılmadı. Log:"
  tail -n 30 /tmp/gazsondurme-dev.log
  kill $SERVER_PID 2>/dev/null
  echo "Çıkmak için bir tuşa basın..."
  read -k1
fi
