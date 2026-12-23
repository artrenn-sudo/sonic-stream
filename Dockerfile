FROM node:20-bookworm-slim

# Install ffmpeg, python3, build-essential, curl, and certificates for native sqlite3 compilation
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    build-essential \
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

# Install production backend dependencies and compile sqlite3 against container GLIBC
COPY server/package*.json ./server/
RUN npm --prefix server ci --omit=dev && npm --prefix server rebuild sqlite3 --build-from-source

COPY server/ ./server/

ENV NODE_ENV=production
EXPOSE 4000

CMD ["node", "server/index.js"]
