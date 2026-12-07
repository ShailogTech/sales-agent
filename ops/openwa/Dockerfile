# Self-hosted pure-JS OpenWA-compatible WhatsApp gateway (Baileys Multi-Device)
# Runs internally inside the WarmPulse Docker network on :2785 — zero Chromium, zero native addons.
FROM node:20-alpine

WORKDIR /app

COPY local-bridge/package.json local-bridge/package-lock.json ./
RUN npm ci --omit=dev

COPY local-bridge/server.mjs ./

ENV HOST=0.0.0.0 \
    PORT=2785 \
    DATA_DIR=/app/data \
    WARMPULSE_WEBHOOK_URL=http://django:8000/api/webhooks/openwa/ \
    NODE_ENV=production

RUN mkdir -p /app/data

VOLUME ["/app/data"]
EXPOSE 2785

CMD ["node", "server.mjs"]
