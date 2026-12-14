export interface FollowedArtistEntry {
  key: string;
  name: string;
  avatar_url: string;
  local_id?: number;
  spotify_id?: string;
}

const FOLLOWS_KEY = 'sonic_stream_followed_artists';
const FOLDERS_KEY = 'sonic_stream_playlist_folders';

export function getFollowedArtistsMap(): Record<string, FollowedArtistEntry> {
  try {
    const raw = localStorage.getItem(FOLLOWS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getFollowedArtistsCount(): number {
  return Object.keys(getFollowedArtistsMap()).length;
}

export function isArtistFollowed(artistKey: string): boolean {
  if (!artistKey) return false;
  const map = getFollowedArtistsMap();
  return Boolean(map[artistKey.toLowerCase()]);
}

export function toggleFollowArtist(entry: FollowedArtistEntry): boolean {
  const normKey = entry.key.toLowerCase();
  const map = getFollowedArtistsMap();
  let nextFollowed = false;
  if (map[normKey]) {
    delete map[normKey];
    nextFollowed = false;
  } else {
    map[normKey] = entry;
    nextFollowed = true;
  }
  try {
    localStorage.setItem(FOLLOWS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors.
  }
  window.dispatchEvent(new CustomEvent('sonic:follows-changed'));
  return nextFollowed;
}

export function getStoredPlaylistFolders(): string[] {
  try {
    const raw = localStorage.getItem(FOLDERS_KEY);
    if (!raw) return ['Favorites', 'Chill & Focus', 'Workout'];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x) => typeof x === 'string' && x.trim())
      : ['Favorites', 'Chill & Focus', 'Workout'];
  } catch {
    return ['Favorites', 'Chill & Focus', 'Workout'];
  }
}

export function addStoredPlaylistFolder(folderName: string): string[] {
  const clean = folderName.trim();
  const current = getStoredPlaylistFolders();
  if (!clean) return current;
  if (current.some((f) => f.toLowerCase() === clean.toLowerCase())) {
    return current;
  }
  const next = [...current, clean];
  try {
    localStorage.setItem(FOLDERS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors.
  }
  return next;
}
