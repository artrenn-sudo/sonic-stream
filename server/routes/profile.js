const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const { UPLOADS_ROOT, get, run } = require('../db');
const { requireAuth, sanitizeUser } = require('../middleware/auth');

const router = express.Router();
const AVATAR_DIR = path.join(UPLOADS_ROOT, 'avatars');
fs.mkdirSync(AVATAR_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(AVATAR_DIR, { recursive: true });
    cb(null, AVATAR_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    cb(null, `user-${req.userId}-${Date.now()}${ext}`);
  },
});

const uploadAvatar = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only .jpg, .png, .webp, and .gif images are supported'));
    }
  },
});

router.put('/', requireAuth, async (req, res) => {
  try {
    const existing = await get('SELECT * FROM users WHERE id = ?', [req.userId]);
    if (!existing) {
      return res.status(404).json({ error: 'User not found' });
    }

    const displayName =
      typeof req.body.display_name === 'string' && req.body.display_name.trim()
        ? req.body.display_name.trim()
        : existing.display_name;
    const bio = typeof req.body.bio === 'string' ? req.body.bio.trim() : existing.bio;
    const accentColor =
      typeof req.body.accent_color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(req.body.accent_color.trim())
        ? req.body.accent_color.trim()
        : existing.accent_color;
    const avatarUrl =
      typeof req.body.avatar_url === 'string' ? req.body.avatar_url.trim() : existing.avatar_url;
    const favoriteGenres = Array.isArray(req.body.favorite_genres)
      ? req.body.favorite_genres.map((g) => String(g).trim()).filter(Boolean).join(',')
      : typeof req.body.favorite_genres === 'string'
        ? req.body.favorite_genres.trim()
        : existing.favorite_genres || '';

    await run(
      `UPDATE users
       SET display_name = ?, bio = ?, accent_color = ?, avatar_url = ?, favorite_genres = ?
       WHERE id = ?`,
      [displayName, bio, accentColor, avatarUrl, favoriteGenres, req.userId]
    );

    const updated = await get('SELECT * FROM users WHERE id = ?', [req.userId]);
    return res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    console.error('Update profile error:', err);
    return res.status(500).json({ error: 'Failed to update profile' });
  }
});

router.post('/avatar', requireAuth, uploadAvatar.single('avatar'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Avatar image file is required' });
    }

    const avatarUrl = `/uploads/avatars/${req.file.filename}`;
    await run('UPDATE users SET avatar_url = ? WHERE id = ?', [avatarUrl, req.userId]);
    const updated = await get('SELECT * FROM users WHERE id = ?', [req.userId]);
    return res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    console.error('Avatar upload error:', err);
    return res.status(500).json({ error: 'Failed to upload avatar' });
  }
});

module.exports = router;
