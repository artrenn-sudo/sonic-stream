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
  if (process.env.SONIC_ENV_PATH) {
    parseEnvFile(process.env.SONIC_ENV_PATH);
  }
  parseEnvFile(path.join(__dirname, '..', '.env'));
  if (process.resourcesPath) {
    parseEnvFile(path.join(process.resourcesPath, 'server', '.env'));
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
const chartCache = new Map();
const CHART_CACHE_TTL_MS = 15 * 60 * 1000;
const monthlyListenersCache = new Map();
const MONTHLY_LISTENERS_TTL_MS = 6 * 60 * 60 * 1000;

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

function mapSpotifyPlaylist(item) {
  const images = Array.isArray(item.images) ? item.images : [];
  const rawDesc = String(item.description || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    spotify_id: item.id,
    title: item.name || 'Playlist',
    description: rawDesc,
    cover_url: images[0]?.url || '',
    owner_name: item.owner?.display_name || item.owner?.id || 'Spotify',
    track_count: Number(item.tracks?.total) || 0,
  };
}

async function fetchSpotifyMonthlyListeners(spotifyArtistId) {
  const cleanId = String(spotifyArtistId || '').trim();
  if (!cleanId) return null;

  const cached = monthlyListenersCache.get(cleanId);
  if (cached && Date.now() - cached.timestamp < MONTHLY_LISTENERS_TTL_MS) {
    return cached.value;
  }

  try {
    const res = await fetch(`https://open.spotify.com/artist/${encodeURIComponent(cleanId)}`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const metaMatch =
      html.match(/<meta\s+(?:name="description"|property="og:description")\s+content="([^"]+)"/i) ||
      html.match(/content="([^"]+)"\s+(?:name="description"|property="og:description")/i);
    const haystack = metaMatch ? metaMatch[1] : html.slice(0, 12000);
    const listenerMatch = haystack.match(/([\d,.]+(?:\.\d+)?\s*[MK]?)\s+monthly\s+listeners/i);
    const value = listenerMatch ? listenerMatch[1].trim() : null;
    monthlyListenersCache.set(cleanId, { timestamp: Date.now(), value });
    return value;
  } catch {
    return null;
  }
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
    return { configured: false, artists: [], albums: [], tracks: [], playlists: [] };
  }
  const safeLimit = Math.max(1, Math.min(10, Number(limit) || 8));
  const data = await spotifyGet(
    `/search?q=${encodeURIComponent(query)}&type=artist,album,track,playlist&market=US&limit=${safeLimit}`
  );

  return {
    configured: true,
    artists: (data.artists?.items || []).filter(Boolean).map(mapSpotifyArtist),
    albums: (data.albums?.items || []).filter(Boolean).map(mapSpotifyAlbum),
    tracks: (data.tracks?.items || []).filter(Boolean).map((t) => mapSpotifyTrack(t)),
    playlists: (data.playlists?.items || []).filter(Boolean).map(mapSpotifyPlaylist),
  };
}

async function fetchSpotifyPlaylistViaEmbed(spotifyId) {
  const cleanId = String(spotifyId || '').trim();
  if (!cleanId) return null;

  try {
    const res = await fetch(
      `https://open.spotify.com/embed/playlist/${encodeURIComponent(cleanId)}`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: AbortSignal.timeout(3500),
      }
    );
    if (!res.ok) return null;
    const html = await res.text();
    const scriptMatch = html.match(
      /<script[^>]+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i
    );
    if (!scriptMatch || !scriptMatch[1]) return null;

    const nextData = JSON.parse(scriptMatch[1]);
    const entity = nextData?.props?.pageProps?.state?.data?.entity;
    if (!entity) return null;

    const coverSources =
      entity.coverArt?.sources || entity.visualIdentity?.image || [];
    const coverUrl =
      (Array.isArray(coverSources) && coverSources[0]?.url) || '';
    const title = entity.name || entity.title || 'Public Playlist';
    const ownerName =
      (Array.isArray(entity.authors) && entity.authors[0]?.name) ||
      (typeof entity.subtitle === 'string' && entity.subtitle.trim()) ||
      'Spotify';

    const rawList = Array.isArray(entity.trackList) ? entity.trackList : [];
    const tracks = rawList
      .filter((item) => item && (item.title || item.uri))
      .map((item) => {
        const uri = String(item.uri || '');
        const uriMatch = uri.match(/spotify:track:([a-zA-Z0-9]{10,40})/);
        const trackSpId = uriMatch ? uriMatch[1] : '';
        const artistName = String(item.subtitle || 'Artist')
          .replace(/\u00a0/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        return {
          spotify_id: trackSpId,
          title: String(item.title || 'Untitled').trim(),
          artist_name: artistName || 'Artist',
          artist_spotify_id: '',
          album_title: title,
          album_spotify_id: '',
          cover_url: coverUrl,
          duration_sec: Math.max(0, Math.round((Number(item.duration) || 0) / 1000)),
          popularity: 0,
        };
      });

    return {
      playlist: {
        spotify_id: cleanId,
        title,
        description: '',
        cover_url: coverUrl,
        owner_name: ownerName,
        track_count: tracks.length,
      },
      tracks,
    };
  } catch {
    return null;
  }
}

function extractPlaylistTracksFromItems(items, fallbackCover = '') {
  if (!Array.isArray(items)) return [];
  return items
    .map((entry) => entry?.track || entry?.item || null)
    .filter((tr) => tr && tr.id && (!tr.type || tr.type === 'track'))
    .map((tr) => {
      const mapped = mapSpotifyTrack(tr);
      if (!mapped.cover_url && fallbackCover) {
        mapped.cover_url = fallbackCover;
      }
      return mapped;
    });
}

async function getSpotifyPlaylistDetail(spotifyId) {
  const cleanId = String(spotifyId || '').trim();
  let restPlaylist = null;
  let tracks = [];

  try {
    const raw = await spotifyGet(`/playlists/${encodeURIComponent(cleanId)}?market=US`);
    restPlaylist = mapSpotifyPlaylist(raw);
    const initialItems = raw.tracks?.items || raw.items || [];
    tracks = extractPlaylistTracksFromItems(initialItems, restPlaylist.cover_url);

    if (tracks.length === 0) {
      try {
        const tracksPage = await spotifyGet(
          `/playlists/${encodeURIComponent(cleanId)}/tracks?market=US&limit=50`
        );
        tracks = extractPlaylistTracksFromItems(
          tracksPage?.items || [],
          restPlaylist.cover_url
        );
      } catch {
        // Proceed to embed fallback below.
      }
    }
  } catch {
    // REST API failed (e.g. 403/404 on editorial/public playlist in Dev Mode); fall back to embed.
  }

  if (tracks.length === 0) {
    const embedData = await fetchSpotifyPlaylistViaEmbed(cleanId);
    if (embedData) {
      const mergedPlaylist = restPlaylist
        ? {
            ...restPlaylist,
            cover_url: restPlaylist.cover_url || embedData.playlist.cover_url,
            track_count: embedData.tracks.length || restPlaylist.track_count,
          }
        : embedData.playlist;
      const hydratedTracks = embedData.tracks.map((t) => ({
        ...t,
        cover_url: t.cover_url || mergedPlaylist.cover_url || '',
      }));
      return { playlist: mergedPlaylist, tracks: hydratedTracks };
    }
  }

  if (!restPlaylist) {
    throw new Error('Failed to load Spotify playlist');
  }

  return {
    playlist: {
      ...restPlaylist,
      track_count: tracks.length || restPlaylist.track_count,
    },
    tracks,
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

  const [relatedArtists, wikiInfo, monthlyListeners] = await Promise.all([
    fetchRelatedSpotifyArtists(cleanId, artist.name, artist.genres),
    fetchWikipediaArtistBio(artist.name),
    fetchSpotifyMonthlyListeners(cleanId),
  ]);

  const allYears = [...albums, ...singles]
    .map((r) => r.release_year)
    .filter((y) => typeof y === 'number' && y > 1900);
  const debutYear = allYears.length > 0 ? Math.min(...allYears) : null;
  const releaseCount = albums.length + singles.length;

  const enrichedArtist = {
    ...artist,
    monthly_listeners: monthlyListeners,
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

const CHART_FEEDS = {
  'chart-global-top-50': {
    id: 'chart-global-top-50',
    title: 'Global Top Hits',
    description: 'Daily update of the 50 most-played hit songs worldwide.',
    url: 'https://rss.marketingtools.apple.com/api/v2/us/music/most-played/50/songs.json',
    fallbackUrl: 'https://itunes.apple.com/us/rss/topsongs/limit=50/json',
  },
  'chart-vn-top-50': {
    id: 'chart-vn-top-50',
    title: 'Top 50 - Vietnam',
    description: 'Daily update of the 50 most-played tracks in Vietnam.',
    url: 'https://rss.marketingtools.apple.com/api/v2/vn/music/most-played/50/songs.json',
    fallbackUrl: 'https://itunes.apple.com/vn/rss/topsongs/limit=50/json',
  },
  'chart-kr-top-50': {
    id: 'chart-kr-top-50',
    title: 'K-Pop Top 50',
    description: 'Daily update of the 50 most-played tracks in South Korea.',
    url: 'https://rss.marketingtools.apple.com/api/v2/kr/music/most-played/50/songs.json',
    fallbackUrl: 'https://itunes.apple.com/kr/rss/topsongs/limit=50/json',
  },
};

async function getChartPlaylistDetail(chartId) {
  const def = CHART_FEEDS[chartId];
  if (!def) {
    throw new Error('Unknown chart ID');
  }

  const cached = chartCache.get(chartId);
  if (cached && Date.now() - cached.timestamp < CHART_CACHE_TTL_MS) {
    return cached.data;
  }

  let tracks = [];

  try {
    const res = await fetch(def.url, { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      const data = await res.json();
      const results = Array.isArray(data?.feed?.results) ? data.feed.results : [];
      tracks = results.map((entry, idx) => ({
        spotify_id: '',
        title: String(entry.name || 'Untitled').trim(),
        artist_name: String(entry.artistName || 'Artist').trim(),
        artist_spotify_id: '',
        album_title: String(entry.collectionName || def.title).trim(),
        album_spotify_id: '',
        cover_url: entry.artworkUrl100
          ? String(entry.artworkUrl100).replace(/\d+x\d+bb/, '600x600bb')
          : '',
        duration_sec: 0,
        popularity: Math.max(40, 100 - idx),
        chart_rank: idx + 1,
      }));
    }
  } catch {
    // Fall back to iTunes RSS v1 below.
  }

  if (tracks.length === 0 && def.fallbackUrl) {
    const fbRes = await fetch(def.fallbackUrl, { signal: AbortSignal.timeout(6000) });
    if (!fbRes.ok) {
      throw new Error(`Chart fallback feed HTTP ${fbRes.status}`);
    }
    const fbData = await fbRes.json();
    const rawEntries = fbData?.feed?.entry;
    const entries = Array.isArray(rawEntries)
      ? rawEntries
      : rawEntries
        ? [rawEntries]
        : [];
    tracks = entries.map((entry, idx) => {
      const imgs = Array.isArray(entry?.['im:image']) ? entry['im:image'] : [];
      const rawImg = imgs[imgs.length - 1]?.label || '';
      return {
        spotify_id: '',
        title: String(entry?.['im:name']?.label || 'Untitled').trim(),
        artist_name: String(entry?.['im:artist']?.label || 'Artist').trim(),
        artist_spotify_id: '',
        album_title: String(
          entry?.['im:collection']?.['im:name']?.label || def.title
        ).trim(),
        album_spotify_id: '',
        cover_url: rawImg ? String(rawImg).replace(/\d+x\d+bb/, '600x600bb') : '',
        duration_sec: 0,
        popularity: Math.max(40, 100 - idx),
        chart_rank: idx + 1,
      };
    });
  }

  const previewCovers = [];
  const seenCovers = new Set();
  for (const tr of tracks) {
    if (tr.cover_url && !seenCovers.has(tr.cover_url)) {
      seenCovers.add(tr.cover_url);
      previewCovers.push(tr.cover_url);
      if (previewCovers.length >= 4) break;
    }
  }

  const payload = {
    playlist: {
      id: def.id,
      spotify_id: def.id,
      title: def.title,
      description: def.description,
      cover_url: previewCovers[0] || '',
      preview_covers: previewCovers,
      owner_name: 'SonicStream Charts',
      track_count: tracks.length,
    },
    tracks,
  };

  if (tracks.length > 0) {
    chartCache.set(chartId, { timestamp: Date.now(), data: payload });
  }
  return payload;
}

async function fetchChartPlaylistsSummary() {
  const ids = Object.keys(CHART_FEEDS);
  const settled = await Promise.allSettled(
    ids.map((id) => getChartPlaylistDetail(id))
  );
  const list = [];
  for (const res of settled) {
    if (res.status === 'fulfilled' && res.value.tracks.length > 0) {
      list.push(res.value.playlist);
    }
  }
  return list;
}

async function fetchCommunityGlobalPlaylists() {
  try {
    const settled = await Promise.allSettled([
      spotifyGet(`/search?q=${encodeURIComponent('Top 50 Global')}&type=playlist&market=US&limit=8`),
      spotifyGet(`/search?q=${encodeURIComponent('Global Top Hits')}&type=playlist&market=US&limit=8`),
    ]);
    const seen = new Set();
    const playlists = [];
    for (const res of settled) {
      if (res.status !== 'fulfilled') continue;
      for (const raw of res.value.playlists?.items || []) {
        if (!raw || !raw.id || isNoisyTitle(raw.name)) continue;
        if (seen.has(raw.id)) continue;
        seen.add(raw.id);
        playlists.push(mapSpotifyPlaylist(raw));
        if (playlists.length >= 12) return playlists;
      }
    }
    return playlists;
  } catch {
    return [];
  }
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
    const chartPlaylists = await fetchChartPlaylistsSummary();
    return {
      configured: false,
      genres: activeGenres,
      topHits: [],
      recommendedMixes: [],
      popularArtists: [],
      chartPlaylists,
      communityPlaylists: [],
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

  const [settled, chartPlaylists, communityPlaylists] = await Promise.all([
    Promise.allSettled(requests),
    fetchChartPlaylistsSummary(),
    fetchCommunityGlobalPlaylists(),
  ]);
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
    chartPlaylists,
    communityPlaylists,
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
  const searchTitle = strippedTitle || cleanTitle;

  let items = [];
  if (cleanArtist) {
    const strictQuery = `album:"${searchTitle}" artist:"${cleanArtist}"`;
    const strictData = await spotifyGet(
      `/search?q=${encodeURIComponent(strictQuery)}&type=album&market=US&limit=10`
    );
    items = (strictData.albums?.items || []).filter(Boolean).map(mapSpotifyAlbum);
  }

  if (items.length === 0) {
    const broadQuery = cleanArtist ? `${searchTitle} ${cleanArtist}` : cleanTitle;
    const broadData = await spotifyGet(
      `/search?q=${encodeURIComponent(broadQuery)}&type=album&market=US&limit=10`
    );
    items = (broadData.albums?.items || []).filter(Boolean).map(mapSpotifyAlbum);
  }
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
  getSpotifyPlaylistDetail,
  getChartPlaylistDetail,
  findSpotifyArtistByName,
  findSpotifyAlbumByTitle,
  getSpotifyRecommendations,
  getPersonalizedHomeFeed,
  classifyReleaseLabel,
  fetchSpotifyMonthlyListeners,
};
