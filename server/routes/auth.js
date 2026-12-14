const express = require('express');
const bcrypt = require('bcryptjs');
const { get, run } = require('../db');
const { requireAuth, sanitizeUser, signToken } = require('../middleware/auth');

const router = express.Router();

router.post('/register', async (req, res) => {
  try {
    const username = typeof req.body.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const displayName =
      typeof req.body.display_name === 'string' && req.body.display_name.trim()
        ? req.body.display_name.trim()
        : username;

    if (!username || username.length < 3) {
      return res.status(400).json({ error: 'Username must be at least 3 characters' });
    }
    if (!password || password.length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters' });
    }

    const existing = await get('SELECT id FROM users WHERE username = ?', [username]);
    if (existing) {
      return res.status(409).json({ error: 'Username is already taken' });
    }

    const favoriteGenres = Array.isArray(req.body.favorite_genres)
      ? req.body.favorite_genres.map((g) => String(g).trim()).filter(Boolean).join(',')
      : typeof req.body.favorite_genres === 'string'
        ? req.body.favorite_genres.trim()
        : '';

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await run(
      `INSERT INTO users (username, password_hash, display_name, avatar_url, bio, accent_color, favorite_genres)
       VALUES (?, ?, ?, '', '', '#1DB954', ?)`,
      [username, passwordHash, displayName, favoriteGenres]
    );

    const created = await get('SELECT * FROM users WHERE id = ?', [result.lastID]);
    const user = sanitizeUser(created);
    const token = signToken(user);
    return res.status(201).json({ token, user });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Registration failed' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const username = typeof req.body.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    const found = await get('SELECT * FROM users WHERE username = ?', [username]);
    if (!found) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const valid = await bcrypt.compare(password, found.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const user = sanitizeUser(found);
    const token = signToken(user);
    return res.json({ token, user });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Login failed' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    const found = await get('SELECT * FROM users WHERE id = ?', [req.userId]);
    if (!found) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ user: sanitizeUser(found) });
  } catch (err) {
    console.error('Auth me error:', err);
    return res.status(500).json({ error: 'Failed to load current user' });
  }
});

module.exports = router;
