# ---------- Builder: installera beroenden och bygg frontend + backend ----------
FROM node:22-slim AS builder
WORKDIR /app

COPY client/package.json client/package-lock.json ./client/
COPY server/package.json server/package-lock.json ./server/
RUN npm ci --prefix client && npm ci --prefix server

COPY client ./client
COPY server ./server

RUN npm run build --prefix client \
 && npm run build --prefix server \
 && npm prune --omit=dev --prefix server

# ---------- Runner: ren produktionscontainer ----------
FROM node:22-slim AS runner

# Typsnitt för PDF-generering (dagordning / Word→PDF)
RUN apt-get update \
 && apt-get install -y --no-install-recommends fonts-liberation fonts-dejavu-core ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production \
    PORT=10000 \
    DATA_DIR=/var/data \
    UPLOAD_DIR=/var/data/uploads

COPY --from=builder /app/server/package.json ./server/package.json
COPY --from=builder /app/server/node_modules ./server/node_modules
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/server/assets ./server/assets
COPY --from=builder /app/client/dist ./client/dist

RUN mkdir -p /var/data/uploads

EXPOSE 10000
CMD ["node", "server/dist/index.js"]
