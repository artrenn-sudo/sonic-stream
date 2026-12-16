const fs = require('fs');
const path = require('path');
const express = require('express');
const { UPLOADS_ROOT, all, get, run } = require('../db');
const { optionalAuth, requireAuth } = require('../middleware/auth');
const {
  getCredentials,
  findSpotifyArtistByName,
  findSpotifyAlbumByTitle,
  getSpotifyArtistProfile,
  getSpotifyAlbumDetail,
  classifyReleaseLabel,
} = require('../services/spotify');
const { fetchWikipediaArtistBio } = require('../services/wikipedia');

const router = express.Router();

function normalizeTrackTitle(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\s*\((official|remastered|audio|lyric|mv)[^)]*\)/gi, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function isTrackFileCached(row) {
  if (!row || !row.file_url || Number(row.is_preview) === 1) return false;
  if (String(row.file_url).includes('itunes_')) return false;
  const rel = String(row.file_url)
    .replace(/^\/+/, '')
    .replace(/^uploads[\\/]/, '');
  return fs.existsSync(path.join(UPLOADS_ROOT, rel));
}

function withLikedFlag(rows) {
  return rows.map((row) => ({
    ...row,
    is_liked: Boolean(row.is_liked),
    is_cached: isTrackFileCached(row),
  }));
}

router.get('/playlists', optionalAuth, async (req, res) => {
  try {
    if (!req.userId) {
      return res.json({ playlists: [] });
    }
    const playlists = await all(
      `SELECT p.id, p.user_id, p.title, p.description, p.cover_url,
              p.is_public, p.folder_name, p.created_at,
              u.display_name AS owner_name
       FROM playlists p
       LEFT JOIN users u ON u.id = p.user_id
       WHERE p.user_id = ?
       ORDER BY p.created_at DESC`,
      [req.userId]
    );
    return res.json({ playlists });
  } catch (err) {
    console.error('Get playlists error:', err);
    return res.status(500).json({ error: 'Failed to load playlists' });
  }
});

router.get('/artists/resolve', async (req, res) => {
  try {
    const name = typeof req.query.name === 'string' ? req.query.name.trim() : '';
    if (!name) {
      return res.status(400).json({ error: 'Artist name is required' });
    }

    const local = await get(
      'SELECT id, spotify_id FROM artists WHERE name = ? COLLATE NOCASE LIMIT 1',
      [name]
    );
    if (local) {
      if (local.spotify_id) {
        return res.json({ type: 'artist', id: local.id, spotifyId: local.spotify_id });
      }
      return res.json({ type: 'artist', id: local.id });
    }

    if (getCredentials().configured) {
      const spMatch = await findSpotifyArtistByName(name);
      if (spMatch?.spotify_id) {
        return res.json({ type: 'spotify-artist', spotifyId: spMatch.spotify_id });
      }
    }

    return res.status(404).json({ error: 'Artist not found' });
  } catch (err) {
    console.error('Resolve artist error:', err);
    return res.status(500).json({ error: 'Failed to resolve artist' });
  }
});

router.get('/playlists/:id', optionalAuth, async (req, res) => {
  try {
    const playlist = await get(
      `SELECT p.id, p.user_id, p.title, p.description, p.cover_url,
              p.is_public, p.folder_name, p.created_at,
              u.display_name AS owner_name
       FROM playlists p
       LEFT JOIN users u ON u.id = p.user_id
       WHERE p.id = ?`,
      [req.params.id]
    );
    if (!playlist) {
      return res.status(404).json({ error: 'Playlist not found' });
    }

    const userId = req.userId || 0;
    const tracks = await all(
      `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
              t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
              t.is_preview, t.youtube_id, t.spotify_id, t.video_url, t.artist_credit, t.created_at,
              COALESCE(NULLIF(t.artist_credit, ''), ar.name) AS artist_name,
              ar.name AS primary_artist_name,
              al.title AS album_title,
              pt.position,
              CASE WHEN ul.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_liked
       FROM playlist_tracks pt
       JOIN tracks t ON t.id = pt.track_id
       LEFT JOIN artists ar ON ar.id = t.artist_id
       LEFT JOIN albums al ON al.id = t.album_id
       LEFT JOIN user_likes ul ON ul.track_id = t.id AND ul.user_id = ?
       WHERE pt.playlist_id = ?
       ORDER BY pt.position ASC, pt.added_at ASC`,
      [userId, req.params.id]
    );

    return res.json({ playlist, tracks: withLikedFlag(tracks) });
  } catch (err) {
    console.error('Get playlist error:', err);
    return res.status(500).json({ error: 'Failed to load playlist' });
  }
});

router.post('/playlists', requireAuth, async (req, res) => {
  try {
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const description =
      typeof req.body.description === 'string' ? req.body.description.trim() : '';

    if (!title) {
      return res.status(400).json({ error: 'Playlist title is required' });
    }

    const result = await run(
      'INSERT INTO playlists (user_id, title, description, cover_url) VALUES (?, ?, ?, ?)',
      [req.userId, title, description, '']
    );

    const playlist = await get(
      `SELECT p.id, p.user_id, p.title, p.description, p.cover_url, p.created_at,
              u.display_name AS owner_name
       FROM playlists p
       LEFT JOIN users u ON u.id = p.user_id
       WHERE p.id = ?`,
      [result.lastID]
    );

    return res.status(201).json({ playlist });
  } catch (err) {
    console.error('Create playlist error:', err);
    return res.status(500).json({ error: 'Failed to create playlist' });
  }
});

router.put('/playlists/:id', requireAuth, async (req, res) => {
  try {
    const existing = await get('SELECT * FROM playlists WHERE id = ?', [req.params.id]);
    if (!existing) {
      return res.status(404).json({ error: 'Playlist not found' });
    }
    if (existing.user_id !== req.userId) {
      return res.status(403).json({ error: 'You can only edit your own playlists' });
    }

    const title =
      typeof req.body.title === 'string' && req.body.title.trim()
        ? req.body.title.trim()
        : existing.title;
    const description =
      typeof req.body.description === 'string'
        ? req.body.description.trim()
        : existing.description;
    const isPublic =
      req.body.is_public !== undefined
        ? req.body.is_public
          ? 1
          : 0
        : existing.is_public ?? 1;
    const folderName =
      typeof req.body.folder_name === 'string'
        ? req.body.folder_name.trim()
        : existing.folder_name || '';

    await run(
      'UPDATE playlists SET title = ?, description = ?, is_public = ?, folder_name = ? WHERE id = ?',
      [title, description, isPublic, folderName, req.params.id]
    );

    const updated = await get(
      `SELECT p.id, p.user_id, p.title, p.description, p.cover_url,
              p.is_public, p.folder_name, p.created_at,
              u.display_name AS owner_name
       FROM playlists p
       LEFT JOIN users u ON u.id = p.user_id
       WHERE p.id = ?`,
      [req.params.id]
    );
    return res.json({ playlist: updated });
  } catch (err) {
    console.error('Update playlist error:', err);
    return res.status(500).json({ error: 'Failed to update playlist' });
  }
});

router.delete('/playlists/:id', requireAuth, async (req, res) => {
  try {
    const existing = await get('SELECT * FROM playlists WHERE id = ?', [req.params.id]);
    if (!existing) {
      return res.status(404).json({ error: 'Playlist not found' });
    }
    if (existing.user_id !== req.userId) {
      return res.status(403).json({ error: 'You can only delete your own playlists' });
    }

    await run('DELETE FROM playlists WHERE id = ?', [req.params.id]);
    return res.json({ deleted: true });
  } catch (err) {
    console.error('Delete playlist error:', err);
    return res.status(500).json({ error: 'Failed to delete playlist' });
  }
});

router.post('/playlists/:id/tracks', requireAuth, async (req, res) => {
  try {
    const playlist = await get('SELECT * FROM playlists WHERE id = ?', [req.params.id]);
    if (!playlist) {
      return res.status(404).json({ error: 'Playlist not found' });
    }
    if (playlist.user_id !== req.userId) {
      return res.status(403).json({ error: 'You can only modify your own playlists' });
    }

    const trackId = Number(req.body.track_id);
    if (!trackId) {
      return res.status(400).json({ error: 'Valid track_id is required' });
    }

    const track = await get('SELECT id FROM tracks WHERE id = ?', [trackId]);
    if (!track) {
      return res.status(404).json({ error: 'Track not found' });
    }

    const existingEntry = await get(
      'SELECT playlist_id FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?',
      [playlist.id, trackId]
    );
    if (existingEntry) {
      return res.json({ added: false, duplicate: true, message: 'Track already in playlist' });
    }

    const maxPos = await get(
      'SELECT COALESCE(MAX(position), 0) AS max_pos FROM playlist_tracks WHERE playlist_id = ?',
      [playlist.id]
    );
    const nextPos = (maxPos?.max_pos || 0) + 1;

    await run(
      'INSERT INTO playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)',
      [playlist.id, trackId, nextPos]
    );

    return res.status(201).json({ added: true, duplicate: false });
  } catch (err) {
    console.error('Add track to playlist error:', err);
    return res.status(500).json({ error: 'Failed to add track to playlist' });
  }
});

router.delete('/playlists/:id/tracks/:trackId', requireAuth, async (req, res) => {
  try {
    const playlist = await get('SELECT * FROM playlists WHERE id = ?', [req.params.id]);
    if (!playlist) {
      return res.status(404).json({ error: 'Playlist not found' });
    }
    if (playlist.user_id !== req.userId) {
      return res.status(403).json({ error: 'You can only modify your own playlists' });
    }

    await run('DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?', [
      playlist.id,
      req.params.trackId,
    ]);
    return res.json({ removed: true });
  } catch (err) {
    console.error('Remove track from playlist error:', err);
    return res.status(500).json({ error: 'Failed to remove track from playlist' });
  }
});

router.get('/artists/:id', optionalAuth, async (req, res) => {
  try {
    const artist = await get(
      'SELECT id, name, avatar_url, bio, spotify_id, wikipedia_url FROM artists WHERE id = ?',
      [req.params.id]
    );
    if (!artist) {
      return res.status(404).json({ error: 'Artist not found' });
    }

    const userId = req.userId || 0;
    const [tracks, albums] = await Promise.all([
      all(
        `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
                t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
                t.is_preview, t.youtube_id, t.spotify_id, t.video_url, t.artist_credit, t.created_at,
                COALESCE(NULLIF(t.artist_credit, ''), ar.name) AS artist_name,
                ar.name AS primary_artist_name,
                al.title AS album_title,
                CASE WHEN ul.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_liked
         FROM tracks t
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN user_likes ul ON ul.track_id = t.id AND ul.user_id = ?
         WHERE t.artist_id = ?
         ORDER BY t.play_count DESC, t.id ASC`,
        [userId, req.params.id]
      ),
      all(
        `SELECT a.id, a.title, a.artist_id,
                COALESCE(
                  NULLIF(a.cover_url, ''),
                  (SELECT t.cover_url FROM tracks t WHERE t.album_id = a.id AND t.cover_url IS NOT NULL AND t.cover_url != '' LIMIT 1),
                  ''
                ) AS cover_url,
                a.release_year,
                a.spotify_id,
                ar.name AS artist_name
         FROM albums a
         LEFT JOIN artists ar ON ar.id = a.artist_id
         WHERE a.artist_id = ?
         ORDER BY a.release_year DESC, a.id ASC`,
        [req.params.id]
      ),
    ]);

    let mergedTracks = withLikedFlag(tracks);
    let mergedAlbums = albums.map((a) => ({
      ...a,
      album_group: 'album',
      release_label: 'Album',
    }));
    let relatedArtists = [];
    let artistFollowers = 0;
    let artistGenres = [];
    let debutYear = null;
    let releaseCount = mergedAlbums.length;
    let wikipediaUrl = artist.wikipedia_url || '';
    let monthlyListeners = null;

    const needsWiki =
      !artist.bio ||
      /catalog$/i.test(artist.bio.trim()) ||
      /on SonicStream$/i.test(artist.bio.trim()) ||
      /\d+\s+followers/i.test(artist.bio.trim());

    const wikiPromise = needsWiki
      ? fetchWikipediaArtistBio(artist.name).catch(() => null)
      : Promise.resolve(null);

    // Always hydrate full Spotify discography & top tracks for local artists
    if (getCredentials().configured) {
      try {
        let targetSpotifyId = (artist.spotify_id || '').trim();
        let fallbackAvatar = '';
        if (!targetSpotifyId) {
          const spMatch = await findSpotifyArtistByName(artist.name);
          if (spMatch?.spotify_id) {
            targetSpotifyId = spMatch.spotify_id;
            fallbackAvatar = spMatch.avatar_url || '';
          }
        }

        if (targetSpotifyId) {
          const spProfile = await getSpotifyArtistProfile(targetSpotifyId);
          artistFollowers = spProfile.artist.followers || 0;
          artistGenres = spProfile.artist.genres || [];
          monthlyListeners = spProfile.artist.monthly_listeners || null;
          relatedArtists = spProfile.relatedArtists || [];
          if (!wikipediaUrl && spProfile.artist.wikipedia_url) {
            wikipediaUrl = spProfile.artist.wikipedia_url;
          }
          const hdAvatar = spProfile.artist.avatar_url || fallbackAvatar || '';

          const wikiRes = await wikiPromise;
          const nextBio =
            (wikiRes && wikiRes.bio) ||
            spProfile.artist.bio ||
            artist.bio ||
            '';
          if (wikiRes?.wikipedia_url) {
            wikipediaUrl = wikiRes.wikipedia_url;
          }
          const nextAvatar = hdAvatar || artist.avatar_url;

          if (
            nextAvatar !== artist.avatar_url ||
            nextBio !== artist.bio ||
            artist.spotify_id !== targetSpotifyId ||
            wikipediaUrl !== (artist.wikipedia_url || '')
          ) {
            await run(
              'UPDATE artists SET avatar_url = ?, bio = ?, spotify_id = ?, wikipedia_url = ? WHERE id = ?',
              [nextAvatar, nextBio, targetSpotifyId, wikipediaUrl, artist.id]
            );
            artist.avatar_url = nextAvatar;
            artist.bio = nextBio;
            artist.spotify_id = targetSpotifyId;
            artist.wikipedia_url = wikipediaUrl;
          }

          const allSpAlbums = [...spProfile.albums, ...spProfile.singles];

          // Backfill missing covers/spotify_id on existing local albums
          for (const localAl of mergedAlbums) {
            const normLocal = normalizeTrackTitle(localAl.title);
            const foundSpAl = allSpAlbums.find(
              (sa) =>
                normalizeTrackTitle(sa.title) === normLocal ||
                normLocal.includes(normalizeTrackTitle(sa.title))
            );
            if (foundSpAl) {
              localAl.album_group = foundSpAl.album_group || 'album';
              localAl.release_label =
                foundSpAl.release_label ||
                classifyReleaseLabel(
                  foundSpAl.album_group,
                  foundSpAl.total_tracks,
                  localAl.title
                );
              const updatedCover = localAl.cover_url || foundSpAl.cover_url;
              const updatedSpId = localAl.spotify_id || foundSpAl.spotify_id;
              if (
                updatedCover !== localAl.cover_url ||
                updatedSpId !== localAl.spotify_id
              ) {
                localAl.cover_url = updatedCover;
                localAl.spotify_id = updatedSpId;
                await run(
                  'UPDATE albums SET cover_url = ?, release_year = COALESCE(release_year, ?), spotify_id = ? WHERE id = ?',
                  [updatedCover, foundSpAl.release_year, updatedSpId, localAl.id]
                );
              }
            }
          }

          // Merge uncached Spotify top tracks
          const existingTrackKeys = new Set(
            mergedTracks.map((t) => normalizeTrackTitle(t.title))
          );
          spProfile.topTracks.forEach((spTr, idx) => {
            const norm = normalizeTrackTitle(spTr.title);
            const matchedLocal = mergedTracks.find(
              (t) => t.spotify_id === spTr.spotify_id || normalizeTrackTitle(t.title) === norm
            );
            if (matchedLocal) {
              if (!matchedLocal.cover_url && spTr.cover_url) {
                matchedLocal.cover_url = spTr.cover_url;
              }
              if (spTr.popularity) {
                matchedLocal.popularity = spTr.popularity;
              }
              return;
            }
            if (!existingTrackKeys.has(norm)) {
              existingTrackKeys.add(norm);
              mergedTracks.push({
                id: -(1000 + idx),
                title: spTr.title,
                artist_id: artist.id,
                album_id: null,
                file_url: '',
                cover_url: spTr.cover_url || artist.avatar_url || '',
                canvas_gif_url: '',
                duration_sec: spTr.duration_sec,
                genre: 'Spotify',
                lyrics: '',
                play_count: 0,
                popularity: Number(spTr.popularity) || 0,
                is_preview: 0,
                spotify_id: spTr.spotify_id,
                artist_name: spTr.artist_name || artist.name,
                album_title: spTr.album_title,
                is_liked: false,
              });
            }
          });

          // Merge full Spotify discography albums & singles (deduplicated by normalized title)
          const existingAlbumKeys = new Set(
            mergedAlbums.map((a) => normalizeTrackTitle(a.title))
          );
          allSpAlbums.forEach((spAl, idx) => {
            const norm = normalizeTrackTitle(spAl.title);
            if (!existingAlbumKeys.has(norm)) {
              existingAlbumKeys.add(norm);
              mergedAlbums.push({
                id: -(2000 + idx),
                title: spAl.title,
                artist_id: artist.id,
                cover_url: spAl.cover_url,
                release_year: spAl.release_year,
                artist_name: artist.name,
                spotify_id: spAl.spotify_id,
                album_group: spAl.album_group || 'album',
                release_label:
                  spAl.release_label ||
                  classifyReleaseLabel(spAl.album_group, spAl.total_tracks, spAl.title),
              });
            }
          });
        }
      } catch (spErr) {
        console.warn('Spotify artist auto-hydration skipped:', spErr.message);
      }
    } else {
      const wikiRes = await wikiPromise;
      if (wikiRes?.bio) {
        wikipediaUrl = wikiRes.wikipedia_url || wikipediaUrl;
        await run('UPDATE artists SET bio = ?, wikipedia_url = ? WHERE id = ?', [
          wikiRes.bio,
          wikipediaUrl,
          artist.id,
        ]);
        artist.bio = wikiRes.bio;
        artist.wikipedia_url = wikipediaUrl;
      }
    }

    const years = mergedAlbums
      .map((a) => a.release_year)
      .filter((y) => typeof y === 'number' && y > 1900);
    debutYear = years.length > 0 ? Math.min(...years) : null;
    releaseCount = mergedAlbums.length;

    if (relatedArtists.length === 0) {
      const localRelated = await all(
        `SELECT id, name, avatar_url, spotify_id
         FROM artists
         WHERE id != ? AND avatar_url != ''
         ORDER BY id ASC
         LIMIT 8`,
        [artist.id]
      );
      relatedArtists = localRelated.map((lr) => ({
        local_id: lr.id,
        spotify_id: lr.spotify_id || '',
        name: lr.name,
        avatar_url: lr.avatar_url,
        followers: 0,
        genres: [],
      }));
    }

    return res.json({
      artist: {
        ...artist,
        followers: artistFollowers,
        monthly_listeners: monthlyListeners,
        genres: artistGenres,
        wikipedia_url: wikipediaUrl,
        release_count: releaseCount,
        debut_year: debutYear,
        avatar_url:
          artist.avatar_url ||
          mergedTracks.find((t) => t.cover_url)?.cover_url ||
          mergedAlbums.find((a) => a.cover_url)?.cover_url ||
          '',
        bio:
          artist.bio && !/catalog$/i.test(artist.bio.trim())
            ? artist.bio
            : `${mergedTracks[0]?.genre || 'Mainstream'} • ${mergedTracks.length} track${
                mergedTracks.length === 1 ? '' : 's'
              } • ${mergedAlbums.length} release${mergedAlbums.length === 1 ? '' : 's'}`,
      },
      tracks: mergedTracks,
      albums: mergedAlbums,
      relatedArtists,
    });
  } catch (err) {
    console.error('Get artist error:', err);
    return res.status(500).json({ error: 'Failed to load artist' });
  }
});

router.get('/albums/:id', optionalAuth, async (req, res) => {
  try {
    const album = await get(
      `SELECT a.id, a.title, a.artist_id, a.cover_url, a.release_year, a.spotify_id,
              ar.name AS artist_name
       FROM albums a
       LEFT JOIN artists ar ON ar.id = a.artist_id
       WHERE a.id = ?`,
      [req.params.id]
    );
    if (!album) {
      return res.status(404).json({ error: 'Album not found' });
    }

    const userId = req.userId || 0;
    const [artist, rawTracks] = await Promise.all([
      get('SELECT id, name, avatar_url, bio FROM artists WHERE id = ?', [album.artist_id]),
      all(
        `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
                t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
                t.is_preview, t.youtube_id, t.spotify_id, t.video_url, t.artist_credit, t.created_at,
                COALESCE(NULLIF(t.artist_credit, ''), ar.name) AS artist_name,
                ar.name AS primary_artist_name,
                al.title AS album_title,
                CASE WHEN ul.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_liked
         FROM tracks t
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN user_likes ul ON ul.track_id = t.id AND ul.user_id = ?
         WHERE t.album_id = ?
         ORDER BY t.id ASC`,
        [userId, req.params.id]
      ),
    ]);

    const isDiskCached = (fileUrl, isPreview) => {
      if (!fileUrl || typeof fileUrl !== 'string' || Number(isPreview) === 1) return false;
      const rel = fileUrl.replace(/^\/+/, '').replace(/^uploads[\\/]/, '');
      return fs.existsSync(path.join(UPLOADS_ROOT, rel));
    };

    const localTracks = withLikedFlag(rawTracks).map((lt) => ({
      ...lt,
      is_cached: isDiskCached(lt.file_url, lt.is_preview),
    }));
    let mergedTracks = [...localTracks];

    if (getCredentials().configured) {
      try {
        let targetSpotifyId = String(album.spotify_id || '').trim();
        let fallbackCover = '';
        if (!targetSpotifyId) {
          const spAlMatch = await findSpotifyAlbumByTitle(
            album.title,
            album.artist_name || artist?.name || ''
          );
          if (spAlMatch?.spotify_id) {
            targetSpotifyId = spAlMatch.spotify_id;
            fallbackCover = spAlMatch.cover_url || '';
          }
        }

        if (targetSpotifyId) {
          const spDetail = await getSpotifyAlbumDetail(targetSpotifyId);
          const hdCover = spDetail.album.cover_url || fallbackCover || '';

          if (
            (hdCover && album.cover_url !== hdCover) ||
            album.spotify_id !== targetSpotifyId ||
            (!album.release_year && spDetail.album.release_year)
          ) {
            const nextCover = hdCover || album.cover_url || '';
            await run(
              'UPDATE albums SET cover_url = ?, release_year = COALESCE(release_year, ?), spotify_id = ? WHERE id = ?',
              [nextCover, spDetail.album.release_year, targetSpotifyId, album.id]
            );
            album.cover_url = nextCover;
            album.spotify_id = targetSpotifyId;
            if (!album.release_year && spDetail.album.release_year) {
              album.release_year = spDetail.album.release_year;
            }
            if (nextCover) {
              await run(
                `UPDATE tracks
                 SET cover_url = ?
                 WHERE album_id = ? AND (cover_url IS NULL OR cover_url = '')`,
                [nextCover, album.id]
              );
            }
          }

          if (spDetail.album.release_label) {
            album.release_label = spDetail.album.release_label;
          }

          if (artist && !artist.avatar_url) {
            const spAr = await findSpotifyArtistByName(artist.name);
            if (spAr?.avatar_url) {
              await run('UPDATE artists SET avatar_url = ? WHERE id = ?', [
                spAr.avatar_url,
                artist.id,
              ]);
              artist.avatar_url = spAr.avatar_url;
            }
          }

          if (spDetail.tracks.length > 0) {
            const usedLocalIds = new Set();
            const ordered = [];

            spDetail.tracks.forEach((spTr, idx) => {
              const normSp = normalizeTrackTitle(spTr.title);
              const matchedLocal = localTracks.find(
                (lt) =>
                  !usedLocalIds.has(lt.id) &&
                  ((lt.spotify_id && lt.spotify_id === spTr.spotify_id) ||
                    normalizeTrackTitle(lt.title) === normSp)
              );

              if (matchedLocal) {
                usedLocalIds.add(matchedLocal.id);
                ordered.push({
                  ...matchedLocal,
                  spotify_id: matchedLocal.spotify_id || spTr.spotify_id || '',
                  popularity: Number(spTr.popularity) || matchedLocal.popularity || 0,
                  cover_url: matchedLocal.cover_url || hdCover || spTr.cover_url,
                });
              } else {
                ordered.push({
                  id: -(3000 + idx),
                  title: spTr.title,
                  artist_id: album.artist_id,
                  album_id: album.id,
                  file_url: '',
                  cover_url: spTr.cover_url || hdCover || album.cover_url || '',
                  canvas_gif_url: '',
                  duration_sec: spTr.duration_sec,
                  genre: 'Spotify',
                  lyrics: '',
                  play_count: 0,
                  popularity: Number(spTr.popularity) || 0,
                  is_preview: 0,
                  spotify_id: spTr.spotify_id,
                  artist_name:
                    spTr.artist_name || album.artist_name || artist?.name || 'Artist',
                  album_title: album.title,
                  is_liked: false,
                  is_cached: false,
                });
              }
            });

            for (const lt of localTracks) {
              if (!usedLocalIds.has(lt.id)) {
                ordered.push({
                  ...lt,
                  cover_url: lt.cover_url || hdCover || album.cover_url || '',
                });
              }
            }

            mergedTracks = ordered;
          }
        }
      } catch (spErr) {
        console.warn('Spotify album auto-hydration skipped:', spErr.message);
      }
    }

    if (!album.cover_url) {
      album.cover_url = mergedTracks.find((t) => t.cover_url)?.cover_url || '';
    }
    album.total_tracks = mergedTracks.length;

    return res.json({ album, artist, tracks: mergedTracks });
  } catch (err) {
    console.error('Get album error:', err);
    return res.status(500).json({ error: 'Failed to load album' });
  }
});

router.get('/likes', requireAuth, async (req, res) => {
  try {
    const tracks = await all(
      `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
              t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
              t.is_preview, t.youtube_id, t.spotify_id, t.video_url, t.artist_credit, t.created_at,
              COALESCE(NULLIF(t.artist_credit, ''), ar.name) AS artist_name,
              ar.name AS primary_artist_name,
              al.title AS album_title,
              1 AS is_liked
       FROM user_likes ul
       JOIN tracks t ON t.id = ul.track_id
       LEFT JOIN artists ar ON ar.id = t.artist_id
       LEFT JOIN albums al ON al.id = t.album_id
       WHERE ul.user_id = ?
       ORDER BY ul.created_at DESC`,
      [req.userId]
    );

    return res.json({ tracks: withLikedFlag(tracks) });
  } catch (err) {
    console.error('Get likes error:', err);
    return res.status(500).json({ error: 'Failed to load liked songs' });
  }
});

router.post('/likes/:trackId', requireAuth, async (req, res) => {
  try {
    const trackId = Number(req.params.trackId);
    const track = await get('SELECT id FROM tracks WHERE id = ?', [trackId]);
    if (!track) {
      return res.status(404).json({ error: 'Track not found' });
    }

    const existing = await get(
      'SELECT user_id FROM user_likes WHERE user_id = ? AND track_id = ?',
      [req.userId, trackId]
    );

    if (existing) {
      await run('DELETE FROM user_likes WHERE user_id = ? AND track_id = ?', [
        req.userId,
        trackId,
      ]);
      return res.json({ liked: false });
    }

    await run('INSERT INTO user_likes (user_id, track_id) VALUES (?, ?)', [
      req.userId,
      trackId,
    ]);
    return res.json({ liked: true });
  } catch (err) {
    console.error('Toggle like error:', err);
    return res.status(500).json({ error: 'Failed to toggle like' });
  }
});

router.post('/history/:trackId', optionalAuth, async (req, res) => {
  try {
    const trackId = Number(req.params.trackId);
    if (!trackId) {
      return res.status(400).json({ error: 'Invalid trackId' });
    }
    const userId = req.userId || 0;
    await run('INSERT INTO listening_history (track_id, user_id) VALUES (?, ?)', [
      trackId,
      userId,
    ]);
    await run('UPDATE tracks SET play_count = COALESCE(play_count, 0) + 1 WHERE id = ?', [
      trackId,
    ]);
    return res.json({ recorded: true });
  } catch (err) {
    console.error('Record history error:', err);
    return res.status(500).json({ error: 'Failed to record play history' });
  }
});

router.get('/stats', optionalAuth, async (req, res) => {
  try {
    const userId = req.userId || 0;
    if (!userId) {
      return res.json({ recentlyPlayed: [], topTracks: [], topArtists: [] });
    }
    const [recentlyPlayed, topTracksRaw, topArtistsRaw] = await Promise.all([
      all(
        `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
                t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
                t.is_preview, t.youtube_id, t.spotify_id, t.video_url, t.artist_credit, t.created_at,
                COALESCE(NULLIF(t.artist_credit, ''), ar.name) AS artist_name,
                ar.name AS primary_artist_name,
                al.title AS album_title,
                MAX(lh.played_at) AS last_played_at,
                CASE WHEN ul.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_liked
         FROM listening_history lh
         JOIN tracks t ON t.id = lh.track_id
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN user_likes ul ON ul.track_id = t.id AND ul.user_id = ?
         WHERE lh.user_id = ?
         GROUP BY t.id
         ORDER BY MAX(lh.id) DESC
         LIMIT 30`,
        [userId, userId]
      ),
      all(
        `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
                t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
                t.is_preview, t.youtube_id, t.spotify_id, t.video_url, t.artist_credit, t.created_at,
                COALESCE(NULLIF(t.artist_credit, ''), ar.name) AS artist_name,
                ar.name AS primary_artist_name,
                al.title AS album_title,
                COUNT(lh.id) AS user_plays,
                CASE WHEN ul.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_liked
         FROM listening_history lh
         JOIN tracks t ON t.id = lh.track_id
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN user_likes ul ON ul.track_id = t.id AND ul.user_id = ?
         WHERE lh.user_id = ?
         GROUP BY t.id
         ORDER BY user_plays DESC, MAX(lh.id) DESC
         LIMIT 10`,
        [userId, userId]
      ),
      all(
        `SELECT ar.id, ar.name, ar.bio, ar.spotify_id,
                COALESCE(
                  NULLIF(ar.avatar_url, ''),
                  (SELECT t2.cover_url FROM tracks t2 WHERE t2.artist_id = ar.id AND t2.cover_url != '' LIMIT 1),
                  ''
                ) AS avatar_url,
                COUNT(lh.id) AS total_plays
         FROM listening_history lh
         JOIN tracks t ON t.id = lh.track_id
         JOIN artists ar ON ar.id = t.artist_id
         WHERE lh.user_id = ?
         GROUP BY ar.id
         ORDER BY total_plays DESC, ar.id ASC
         LIMIT 8`,
        [userId]
      ),
    ]);

    return res.json({
      recentlyPlayed: withLikedFlag(recentlyPlayed),
      topTracks: withLikedFlag(topTracksRaw),
      topArtists: topArtistsRaw,
    });
  } catch (err) {
    console.error('Get stats error:', err);
    return res.status(500).json({ error: 'Failed to load listening stats' });
  }
});

module.exports = router;
