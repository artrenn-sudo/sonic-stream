import type {
  AlbumDetailResponse,
  ArtistDetailResponse,
  HomeResponse,
  Playlist,
  PlaylistDetailResponse,
  Track,
  User,
} from '../types/music';

export const API_BASE = 'http://localhost:4000';
export const TOKEN_STORAGE_KEY = 'sonic_stream_token';

export function resolveMediaUrl(url: string | undefined | null): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  return `${API_BASE}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors.
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export const api = {
  getHome: () => request<HomeResponse>('/api/home'),

  register: (username: string, password: string, displayName: string) =>
    request<{ token: string; user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password, display_name: displayName }),
    }),

  login: (username: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  getMe: () => request<{ user: User }>('/api/auth/me'),

  updateProfile: (payload: {
    display_name: string;
    bio: string;
    accent_color: string;
    avatar_url?: string;
  }) =>
    request<{ user: User }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  uploadAvatar: (file: File) => {
    const formData = new FormData();
    formData.append('avatar', file);
    return request<{ user: User }>('/api/profile/avatar', {
      method: 'POST',
      body: formData,
    });
  },

  getPlaylist: (id: number) => request<PlaylistDetailResponse>(`/api/playlists/${id}`),

  createPlaylist: (title: string, description: string) =>
    request<{ playlist: Playlist }>('/api/playlists', {
      method: 'POST',
      body: JSON.stringify({ title, description }),
    }),

  updatePlaylist: (id: number, title: string, description: string) =>
    request<{ playlist: Playlist }>(`/api/playlists/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ title, description }),
    }),

  deletePlaylist: (id: number) =>
    request<{ deleted: boolean }>(`/api/playlists/${id}`, {
      method: 'DELETE',
    }),

  getArtist: (id: number) => request<ArtistDetailResponse>(`/api/artists/${id}`),

  getAlbum: (id: number) => request<AlbumDetailResponse>(`/api/albums/${id}`),

  getLikes: () => request<{ tracks: Track[] }>('/api/likes'),
};
