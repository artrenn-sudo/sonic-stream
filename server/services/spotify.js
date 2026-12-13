const fs = require('fs');
const path = require('path');
const { DATA_ROOT } = require('../db');

function parseEnvFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return;
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key] && val) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore unreadable .env files.
  }
}

function loadServerEnv() {
  parseEnvFile(path.join(__dirname, '..', '.env'));
  if (process.resourcesPath) {
    parseEnvFile(path.join(process.resourcesPath, 'server-env', '.env'));
  }
  if (DATA_ROOT) {
    parseEnvFile(path.join(DATA_ROOT, '.env'));
  }
}

let cachedToken = null;
let tokenExpiresAt = 0;
let inFlightToken = null;

function getCredentials() {
  loadServerEnv();
  const clientId = (process.env.SPOTIFY_CLIENT_ID || '').trim();
  const clientSecret = (process.env.SPOTIFY_CLIENT_SECRET || '').trim();
  return { clientId, clientSecret, configured: Boolean(clientId && clientSecret) };
}

async function getAccessToken() {
  const { clientId, clientSecret, configured } = getCredentials();
  if (!configured) {
    throw new Error('SPOTIFY_NOT_CONFIGURED');
  }

  if (cachedToken && Date.now() < tokenExpiresAt - 30000) {
    return cachedToken;
  }

  if (inFlightToken) {
    return inFlightToken;
  }

  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  inFlightToken = fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(8000),
  })
    .then(async (res) => {
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Spotify token error (${res.status}): ${text}`);
      }
      const data = await res.json();
      cachedToken = data.access_token;
      tokenExpiresAt = Date.now() + (Number(data.expires_in) || 3600) * 1000;
      return cachedToken;
    })
    .finally(() => {
      inFlightToken = null;
    });

  return inFlightToken;
}

async function spotifyGet(endpointPath) {
  const token = await getAccessToken();
  const res = await fetch(`https://api.spotify.com/v1${endpointPath}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    signal: AbortSignal.timeout(10000),
  });

  if (res.status === 401) {
    cachedToken = null;
    tokenExpiresAt = 0;
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Spotify API ${res.status}: ${text}`);
  }
  return res.json();
}

function mapSpotifyTrack(item, fallbackAlbum) {
  const album = item.album || fallbackAlbum || {};
  const images = Array.isArray(album.images) ? album.images : [];
  const primaryArtist = Array.isArray(item.artists) && item.artists[0] ? item.artists[0] : {};
  return {
    spotify_id: item.id,
    title: item.name || 'Untitled',
    artist_name: Array.isArray(item.artists)
      ? item.artists.map((a) => a.name).join(', ')
      : primaryArtist.name || 'Artist',
    artist_spotify_id: primaryArtist.id || '',
    album_title: album.name || 'Single',
    album_spotify_id: album.id || '',
    cover_url: images[0]?.url || '',
    duration_sec: Math.max(0, Math.round((Number(item.duration_ms) || 0) / 1000)),
  };
}

function mapSpotifyAlbum(item) {
  const images = Array.isArray(item.images) ? item.images : [];
  const primaryArtist = Array.isArray(item.artists) && item.artists[0] ? item.artists[0] : {};
  return {
    spotify_id: item.id,
    title: item.name || 'Album',
    artist_name: Array.isArray(item.artists)
      ? item.artists.map((a) => a.name).join(', ')
      : primaryArtist.name || 'Artist',
    artist_spotify_id: primaryArtist.id || '',
    cover_url: images[0]?.url || '',
    release_year: item.release_date ? Number(String(item.release_date).slice(0, 4)) || null : null,
    album_group: item.album_group || item.album_type || 'album',
    total_tracks: Number(item.total_tracks) || 0,
  };
}

function mapSpotifyArtist(item) {
  const images = Array.isArray(item.images) ? item.images : [];
  return {
    spotify_id: item.id,
    name: item.name || 'Artist',
    avatar_url: images[0]?.url || '',
    followers: Number(item.followers?.total) || 0,
    genres: Array.isArray(item.genres) ? item.genres : [],
  };
}

async function searchSpotify(query, limit = 8) {
  const { configured } = getCredentials();
  if (!configured) {
    return { configured: false, artists: [], albums: [], tracks: [] };
  }
  const safeLimit = Math.max(1, Math.min(20, Number(limit) || 8));
  const data = await spotifyGet(
    `/search?q=${encodeURIComponent(query)}&type=artist,album,track&limit=${safeLimit}`
  );

  return {
    configured: true,
    artists: (data.artists?.items || []).map(mapSpotifyArtist),
    albums: (data.albums?.items || []).map(mapSpotifyAlbum),
    tracks: (data.tracks?.items || []).map((t) => mapSpotifyTrack(t)),
  };
}

async function getSpotifyArtistProfile(spotifyId) {
  const [artistRaw, topRaw, albumsRaw] = await Promise.all([
    spotifyGet(`/artists/${encodeURIComponent(spotifyId)}`),
    spotifyGet(`/artists/${encodeURIComponent(spotifyId)}/top-tracks?market=US`),
    spotifyGet(
      `/artists/${encodeURIComponent(
        spotifyId
      )}/albums?include_groups=album,single&market=US&limit=50`
    ),
  ]);

  const artist = mapSpotifyArtist(artistRaw);
  const topTracks = (topRaw.tracks || []).map((t) => mapSpotifyTrack(t));

  const seenTitles = new Set();
  const albums = [];
  const singles = [];

  for (const rawAlbum of albumsRaw.items || []) {
    const mapped = mapSpotifyAlbum(rawAlbum);
    const dedupeKey = `${mapped.title.toLowerCase()}::${mapped.album_group}`;
    if (seenTitles.has(dedupeKey)) continue;
    seenTitles.add(dedupeKey);

    if (mapped.album_group === 'single') {
      singles.push(mapped);
    } else {
      albums.push(mapped);
    }
  }

  return { artist, topTracks, albums, singles };
}

async function getSpotifyAlbumDetail(spotifyId) {
  const raw = await spotifyGet(`/albums/${encodeURIComponent(spotifyId)}?market=US`);
  const album = mapSpotifyAlbum(raw);
  const tracks = (raw.tracks?.items || []).map((t) => mapSpotifyTrack(t, raw));
  return { album, tracks };
}

function normalizeName(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\s*[-–—]\s*(the\s+\d+\w*\s+(mini\s+)?album|single|ep).*$/i, '')
    .replace(/\s*\((deluxe|remastered|special|expanded)[^)]*\)/gi, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

async function findSpotifyArtistByName(name) {
  const { configured } = getCredentials();
  const clean = String(name || '').trim();
  if (!configured || !clean) return null;

  const data = await spotifyGet(
    `/search?q=${encodeURIComponent(clean)}&type=artist&limit=5`
  );
  const items = (data.artists?.items || []).map(mapSpotifyArtist);
  if (items.length === 0) return null;

  const target = clean.toLowerCase();
  return (
    items.find((a) => a.name.toLowerCase() === target) ||
    items.find((a) => normalizeName(a.name) === normalizeName(clean)) ||
    items[0]
  );
}

async function findSpotifyAlbumByTitle(title, artistName = '') {
  const { configured } = getCredentials();
  const cleanTitle = String(title || '').trim();
  const cleanArtist = String(artistName || '').trim();
  if (!configured || !cleanTitle) return null;

  const strippedTitle = cleanTitle
    .replace(/\s*[-–—]\s*(the\s+\d+\w*\s+(mini\s+)?album|single|ep).*$/i, '')
    .trim();

  const query = cleanArtist
    ? `${strippedTitle || cleanTitle} ${cleanArtist}`
    : cleanTitle;
  const data = await spotifyGet(
    `/search?q=${encodeURIComponent(query)}&type=album&limit=8`
  );
  const items = (data.albums?.items || []).map(mapSpotifyAlbum);
  if (items.length === 0) return null;

  const normTitle = normalizeName(cleanTitle);
  const normArtist = normalizeName(cleanArtist);

  const exactBoth = items.find(
    (al) =>
      normalizeName(al.title) === normTitle &&
      (!normArtist || normalizeName(al.artist_name).includes(normArtist))
  );
  if (exactBoth) return exactBoth;

  const artistMatch = normArtist
    ? items.find(
        (al) =>
          (normalizeName(al.title).includes(normTitle) ||
            normTitle.includes(normalizeName(al.title))) &&
          normalizeName(al.artist_name).includes(normArtist)
      )
    : null;
  if (artistMatch) return artistMatch;

  return items.find((al) => normalizeName(al.title) === normTitle) || items[0];
}

module.exports = {
  loadServerEnv,
  getCredentials,
  searchSpotify,
  getSpotifyArtistProfile,
  getSpotifyAlbumDetail,
  findSpotifyArtistByName,
  findSpotifyAlbumByTitle,
};
