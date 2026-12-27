#!/usr/bin/env bash
set -euo pipefail
BUCKET_NAME="${R2_BUCKET_NAME:-propertyinvest-uploads}"
echo "[R2] Uploading ${BUCKET_NAME} media objects..."
npx wrangler r2 object put "${BUCKET_NAME}/chat/1798306686582_images.jpg" --file="./server/uploads/chat/1798306686582_images.jpg" --content-type="image/jpeg" --remote
npx wrangler r2 object put "${BUCKET_NAME}/chat/1798306694844_images.jpg" --file="./server/uploads/chat/1798306694844_images.jpg" --content-type="image/jpeg" --remote
echo "[R2] Completed uploading 2 file(s)."
