const fs = require('fs');
const path = require('path');
const { DATA_ROOT } = require('../db');
const { fetchWikipediaArtistBio } = require('./wikipedia');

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

const artistProfileCache = new Map();
const ARTIST_CACHE_TTL_MS = 10 * 60 * 1000;
const homeFeedCache = new Map();
const HOME_FEED_TTL_MS = 5 * 60 * 1000;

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
        console.error(`[Spotify Auth ${res.status}] ${text}`);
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
    console.error(`[Spotify API ${res.status}] GET ${endpointPath} -> ${text}`);
    const err = new Error(`Spotify API ${res.status}: ${text}`);
    err.status = res.status;
    err.body = text;
    throw err;
  }
  return res.json();
}

function classifyReleaseLabel(albumType, totalTracks, title) {
  const group = String(albumType || 'album').toLowerCase();
  if (group === 'single') {
    if (Number(totalTracks) >= 4 || /\b(ep|mini album)\b/i.test(String(title || ''))) {
      return 'EP';
    }
    return 'Single';
  }
  return 'Album';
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
    popularity: Number(item.popularity) || 0,
  };
}

function mapSpotifyAlbum(item) {
  const images = Array.isArray(item.images) ? item.images : [];
  const primaryArtist = Array.isArray(item.artists) && item.artists[0] ? item.artists[0] : {};
  const title = item.name || 'Album';
  const albumGroup = item.album_group || item.album_type || 'album';
  const totalTracks = Number(item.total_tracks) || 0;
  return {
    spotify_id: item.id,
    title,
    artist_name: Array.isArray(item.artists)
      ? item.artists.map((a) => a.name).join(', ')
      : primaryArtist.name || 'Artist',
    artist_spotify_id: primaryArtist.id || '',
    cover_url: images[0]?.url || '',
    release_year: item.release_date ? Number(String(item.release_date).slice(0, 4)) || null : null,
    album_group: albumGroup,
    total_tracks: totalTracks,
    release_label: classifyReleaseLabel(albumGroup, totalTracks, title),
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

function normalizeName(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\s*[-–—]\s*(the\s+\d+\w*\s+(mini\s+)?album|single|ep).*$/i, '')
    .replace(/\s*\((deluxe|remastered|special|expanded)[^)]*\)/gi, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

async function searchSpotify(query, limit = 8) {
  const { configured } = getCredentials();
  if (!configured) {
    return { configured: false, artists: [], albums: [], tracks: [] };
  }
  const safeLimit = Math.max(1, Math.min(10, Number(limit) || 8));
  const data = await spotifyGet(
    `/search?q=${encodeURIComponent(query)}&type=artist,album,track&market=US&limit=${safeLimit}`
  );

  return {
    configured: true,
    artists: (data.artists?.items || []).map(mapSpotifyArtist),
    albums: (data.albums?.items || []).map(mapSpotifyAlbum),
    tracks: (data.tracks?.items || []).map((t) => mapSpotifyTrack(t)),
  };
}

async function fetchFallbackTopTracks(artistName, spotifyId) {
  if (!artistName) return [];
  const queries = [`artist:"${artistName}"`, artistName];

  for (const q of queries) {
    try {
      const pages = await Promise.allSettled([
        spotifyGet(`/search?q=${encodeURIComponent(q)}&type=track&market=US&limit=10&offset=0`),
        spotifyGet(`/search?q=${encodeURIComponent(q)}&type=track&market=US&limit=10&offset=10`),
      ]);
      const rawItems = [];
      for (const p of pages) {
        if (p.status === 'fulfilled' && Array.isArray(p.value.tracks?.items)) {
          rawItems.push(...p.value.tracks.items);
        }
      }
      if (rawItems.length === 0) continue;

      const normTarget = normalizeName(artistName);
      const matching = rawItems.filter((item) => {
        if (!Array.isArray(item.artists)) return false;
        return item.artists.some(
          (a) =>
            (spotifyId && a.id === spotifyId) ||
            normalizeName(a.name) === normTarget
        );
      });

      const chosen = matching.length > 0 ? matching : rawItems;
      const seen = new Set();
      const deduped = [];
      for (const item of chosen) {
        const mapped = mapSpotifyTrack(item);
        const key = normalizeName(mapped.title);
        if (seen.has(key)) continue;
        seen.add(key);
        deduped.push(mapped);
        if (deduped.length >= 10) break;
      }
      if (deduped.length > 0) return deduped;
    } catch {
      // Try next fallback query.
    }
  }

  return [];
}

async function fetchArtistDiscographyPages(spotifyId, artistName) {
  const rawAlbums = [];
  const firstPageResult = await Promise.allSettled([
    spotifyGet(
      `/artists/${encodeURIComponent(
        spotifyId
      )}/albums?include_groups=album,single&market=US&limit=10&offset=0`
    ),
  ]);

  if (firstPageResult[0].status === 'fulfilled') {
    const page0 = firstPageResult[0].value;
    if (Array.isArray(page0.items)) {
      rawAlbums.push(...page0.items);
    }
    const total = Math.min(50, Number(page0.total) || rawAlbums.length);
    const offsets = [];
    for (let offset = 10; offset < total; offset += 10) {
      offsets.push(offset);
    }
    if (offsets.length > 0) {
      const morePages = await Promise.allSettled(
        offsets.map((offset) =>
          spotifyGet(
            `/artists/${encodeURIComponent(
              spotifyId
            )}/albums?include_groups=album,single&market=US&limit=10&offset=${offset}`
          )
        )
      );
      for (const res of morePages) {
        if (res.status === 'fulfilled' && Array.isArray(res.value.items)) {
          rawAlbums.push(...res.value.items);
        }
      }
    }
  } else if (artistName) {
    try {
      const fallback = await spotifyGet(
        `/search?q=${encodeURIComponent(`artist:"${artistName}"`)}&type=album&market=US&limit=10`
      );
      if (Array.isArray(fallback.albums?.items)) {
        rawAlbums.push(...fallback.albums.items);
      }
    } catch {
      // Return empty discography gracefully if search fallback also fails.
    }
  }

  return rawAlbums;
}

async function getSpotifyArtistProfile(spotifyId) {
  const cleanId = String(spotifyId || '').trim();
  const cached = artistProfileCache.get(cleanId);
  if (cached && Date.now() - cached.timestamp < ARTIST_CACHE_TTL_MS) {
    return cached.data;
  }

  const [artistResult, topResult] = await Promise.allSettled([
    spotifyGet(`/artists/${encodeURIComponent(cleanId)}`),
    spotifyGet(`/artists/${encodeURIComponent(cleanId)}/top-tracks?market=US`),
  ]);

  if (artistResult.status === 'rejected') {
    throw artistResult.reason;
  }

  const artist = mapSpotifyArtist(artistResult.value);

  let topTracks = [];
  if (topResult.status === 'fulfilled' && Array.isArray(topResult.value.tracks)) {
    topTracks = topResult.value.tracks.map((t) => mapSpotifyTrack(t));
  }
  if (topTracks.length === 0) {
    topTracks = await fetchFallbackTopTracks(artist.name, cleanId);
  }

  const rawAlbums = await fetchArtistDiscographyPages(cleanId, artist.name);

  const seenTitles = new Set();
  const albums = [];
  const singles = [];

  for (const rawAlbum of rawAlbums) {
    const mapped = mapSpotifyAlbum(rawAlbum);
    const dedupeKey = `${normalizeName(mapped.title)}::${mapped.album_group}`;
    if (seenTitles.has(dedupeKey)) continue;
    seenTitles.add(dedupeKey);

    if (mapped.album_group === 'single') {
      singles.push(mapped);
    } else {
      albums.push(mapped);
    }
  }

  const [relatedArtists, wikiInfo] = await Promise.all([
    fetchRelatedSpotifyArtists(cleanId, artist.name, artist.genres),
    fetchWikipediaArtistBio(artist.name),
  ]);

  const allYears = [...albums, ...singles]
    .map((r) => r.release_year)
    .filter((y) => typeof y === 'number' && y > 1900);
  const debutYear = allYears.length > 0 ? Math.min(...allYears) : null;
  const releaseCount = albums.length + singles.length;

  const enrichedArtist = {
    ...artist,
    bio: wikiInfo?.bio || '',
    wikipedia_url: wikiInfo?.wikipedia_url || '',
    release_count: releaseCount,
    debut_year: debutYear,
  };

  const profileData = {
    artist: enrichedArtist,
    topTracks,
    albums,
    singles,
    relatedArtists,
  };
  artistProfileCache.set(cleanId, { timestamp: Date.now(), data: profileData });
  return profileData;
}

async function fetchRelatedSpotifyArtists(spotifyId, artistName, genres = []) {
  const results = [];
  const seenIds = new Set([spotifyId]);
  const normSelf = normalizeName(artistName);

  // Try official endpoint quietly first, then fall back to genre/style artist search
  try {
    const token = await getAccessToken();
    const relRes = await fetch(
      `https://api.spotify.com/v1/artists/${encodeURIComponent(spotifyId)}/related-artists`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(6000),
      }
    );
    if (relRes.ok) {
      const relData = await relRes.json();
      for (const item of relData.artists || []) {
        const mapped = mapSpotifyArtist(item);
        if (!seenIds.has(mapped.spotify_id) && normalizeName(mapped.name) !== normSelf) {
          seenIds.add(mapped.spotify_id);
          results.push(mapped);
          if (results.length >= 8) return results;
        }
      }
    }
  } catch {
    // Fall back to genre search below.
  }

  const fallbackQuery =
    Array.isArray(genres) && genres.length > 0 ? genres[0] : artistName || 'Pop';
  try {
    const searchData = await spotifyGet(
      `/search?q=${encodeURIComponent(fallbackQuery)}&type=artist&market=US&limit=10`
    );
    for (const item of searchData.artists?.items || []) {
      const mapped = mapSpotifyArtist(item);
      if (
        mapped.spotify_id &&
        !seenIds.has(mapped.spotify_id) &&
        normalizeName(mapped.name) !== normSelf
      ) {
        seenIds.add(mapped.spotify_id);
        results.push(mapped);
        if (results.length >= 8) break;
      }
    }
  } catch {
    // Return partial or empty array gracefully.
  }

  return results;
}

async function getSpotifyRecommendations(seedQuery, excludeTitles = [], limit = 6) {
  const { configured } = getCredentials();
  if (!configured) return [];
  const excluded = new Set(excludeTitles.map((t) => normalizeName(t)));
  const safeQuery = String(seedQuery || '').trim() || 'Top Hits';

  const pages = await Promise.allSettled([
    spotifyGet(
      `/search?q=${encodeURIComponent(safeQuery)}&type=track&market=US&limit=10&offset=0`
    ),
    spotifyGet(
      `/search?q=${encodeURIComponent(safeQuery)}&type=track&market=US&limit=10&offset=10`
    ),
  ]);

  const out = [];
  for (const p of pages) {
    if (p.status !== 'fulfilled') continue;
    for (const raw of p.value.tracks?.items || []) {
      const mapped = mapSpotifyTrack(raw);
      const norm = normalizeName(mapped.title);
      if (!norm || excluded.has(norm)) continue;
      excluded.add(norm);
      out.push(mapped);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

const SPAM_KEYWORDS_REGEX =
  /\b(ballet|karaoke|lullaby|kids|tribute|instrumental|ringtone|workout mix|piano cover|bada)\b/i;

function isNoisyTitle(text) {
  return SPAM_KEYWORDS_REGEX.test(String(text || ''));
}

async function getPersonalizedHomeFeed(rawGenres = []) {
  const { configured } = getCredentials();
  const cleanGenres = rawGenres
    .map((g) => String(g || '').trim())
    .filter(Boolean)
    .slice(0, 5);
  const activeGenres =
    cleanGenres.length > 0 ? cleanGenres : ['Pop', 'K-Pop', 'R&B', 'Hip-Hop'];

  if (!configured) {
    return {
      configured: false,
      genres: activeGenres,
      topHits: [],
      recommendedMixes: [],
      popularArtists: [],
    };
  }

  const cacheKey = activeGenres.map((g) => g.toLowerCase()).join('|');
  const cached = homeFeedCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < HOME_FEED_TTL_MS) {
    return cached.data;
  }

  const genreQueries = activeGenres.slice(0, 3);
  const requests = [
    spotifyGet(
      `/search?q=${encodeURIComponent(`${genreQueries[0]} hits`)}&type=track,album,artist&market=US&limit=10`
    ),
    ...genreQueries.slice(1).map((g) =>
      spotifyGet(
        `/search?q=${encodeURIComponent(g)}&type=track,album,artist&market=US&limit=8`
      )
    ),
  ];

  const settled = await Promise.allSettled(requests);
  const seenTracks = new Set();
  const seenAlbums = new Set();
  const seenArtists = new Set();

  const rawTopHits = [];
  const recommendedMixes = [];
  const popularArtists = [];

  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    const val = res.value;

    for (const tr of val.tracks?.items || []) {
      const mapped = mapSpotifyTrack(tr);
      if (isNoisyTitle(mapped.title) || isNoisyTitle(mapped.artist_name) || isNoisyTitle(mapped.album_title)) {
        continue;
      }
      const key = `${normalizeName(mapped.title)}::${normalizeName(mapped.artist_name)}`;
      if (!seenTracks.has(key)) {
        seenTracks.add(key);
        rawTopHits.push(mapped);
      }
    }

    for (const al of val.albums?.items || []) {
      const mapped = mapSpotifyAlbum(al);
      if (isNoisyTitle(mapped.title) || isNoisyTitle(mapped.artist_name)) {
        continue;
      }
      const key = normalizeName(mapped.title);
      if (!seenAlbums.has(key) && recommendedMixes.length < 12) {
        seenAlbums.add(key);
        recommendedMixes.push(mapped);
      }
    }

    for (const ar of val.artists?.items || []) {
      const mapped = mapSpotifyArtist(ar);
      if (isNoisyTitle(mapped.name)) {
        continue;
      }
      const key = normalizeName(mapped.name);
      if (!seenArtists.has(key) && mapped.avatar_url && popularArtists.length < 12) {
        seenArtists.add(key);
        popularArtists.push(mapped);
      }
    }
  }

  rawTopHits.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
  const topHits = rawTopHits.slice(0, 12);

  const payload = {
    configured: true,
    genres: activeGenres,
    topHits,
    recommendedMixes,
    popularArtists,
  };
  homeFeedCache.set(cacheKey, { timestamp: Date.now(), data: payload });
  return payload;
}

async function getSpotifyAlbumDetail(spotifyId) {
  const raw = await spotifyGet(`/albums/${encodeURIComponent(spotifyId)}?market=US`);
  const album = mapSpotifyAlbum(raw);
  const tracks = (raw.tracks?.items || []).map((t) => mapSpotifyTrack(t, raw));
  return { album, tracks };
}

async function findSpotifyArtistByName(name) {
  const { configured } = getCredentials();
  const clean = String(name || '').trim();
  if (!configured || !clean) return null;

  const data = await spotifyGet(
    `/search?q=${encodeURIComponent(clean)}&type=artist&market=US&limit=5`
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
    `/search?q=${encodeURIComponent(query)}&type=album&market=US&limit=10`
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
  getSpotifyRecommendations,
  getPersonalizedHomeFeed,
  classifyReleaseLabel,
};
