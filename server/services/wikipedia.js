const wikiCache = new Map();
const WIKI_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

async function fetchSummaryTitle(title) {
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
    title.replace(/\s+/g, '_')
  )}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'SonicStreamDesktop/1.0',
    },
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (!data || data.type === 'disambiguation' || !data.extract) {
    return null;
  }
  const extract = String(data.extract || '').trim();
  if (!extract || extract.length < 30) return null;
  const pageUrl =
    data.content_urls?.desktop?.page ||
    `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}`;
  return { bio: extract, wikipedia_url: pageUrl };
}

async function fetchWikipediaArtistBio(artistName) {
  const clean = String(artistName || '').trim();
  if (!clean) return null;

  const key = clean.toLowerCase();
  const cached = wikiCache.get(key);
  if (cached && Date.now() - cached.ts < WIKI_CACHE_TTL_MS) {
    return cached.data;
  }

  const candidates = [
    clean,
    `${clean} (band)`,
    `${clean} (singer)`,
    `${clean} (group)`,
    `${clean} (musician)`,
  ];

  let result = null;
  for (const candidate of candidates) {
    try {
      const found = await fetchSummaryTitle(candidate);
      if (found) {
        const lowerBio = found.bio.toLowerCase();
        const isMusicRelated =
          candidate !== clean ||
          /\b(singer|band|group|rapper|musician|songwriter|artist|dj|producer|duo|trio|vocalist|album|music|k-pop|pop|hip hop|rock)\b/i.test(
            lowerBio
          );
        if (isMusicRelated) {
          result = found;
          break;
        }
      }
    } catch {
      // Ignore individual timeout/network errors and try next fallback.
    }
  }

  wikiCache.set(key, { ts: Date.now(), data: result });
  return result;
}

module.exports = {
  fetchWikipediaArtistBio,
};
