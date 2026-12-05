# Self-hosted in-site OpenWA gateway (https://github.com/rmyndharis/OpenWA.git)
# Runs internally inside the WarmPulse Docker network on :2785 — no separate public domain needed.
FROM node:20-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    git ca-certificates curl chromium \
    && rm -rf /var/lib/apt/lists/*

ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium \
    PORT=2785 \
    NODE_ENV=production

WORKDIR /app
RUN git clone --depth 1 https://github.com/rmyndharis/OpenWA.git /app \
    && npm install --legacy-peer-deps \
    && npm run build --if-present

VOLUME ["/app/data"]
EXPOSE 2785

CMD ["npm", "start"]
