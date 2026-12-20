FROM node:20-bookworm-slim

# Install ffmpeg, python3, curl, certificates, and native build tools for sqlite3 fallback
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    make \
    g++ \
    curl \
    ca-certificates \
  && curl -fL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
  && chmod a+rx /usr/local/bin/yt-dlp \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Build React + TypeScript frontend (client/dist)
COPY client/package*.json ./client/
RUN npm --prefix client ci

COPY client/ ./client/
RUN npm --prefix client run build \
  && rm -rf ./client/node_modules

# Install production backend dependencies
COPY server/package*.json ./server/
RUN npm --prefix server ci --omit=dev

COPY server/ ./server/

ENV NODE_ENV=production
EXPOSE 4000

CMD ["node", "server/index.js"]
