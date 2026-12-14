const express = require('express');
const { get } = require('../db');
const { optionalAuth } = require('../middleware/auth');

const router = express.Router();
const jamSessions = new Map();

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

router.post('/create', optionalAuth, async (req, res) => {
  try {
    let hostName = typeof req.body?.hostName === 'string' ? req.body.hostName.trim() : '';
    if (!hostName && req.userId) {
      const user = await get('SELECT display_name, username FROM users WHERE id = ?', [
        req.userId,
      ]);
      hostName = user?.display_name || user?.username || 'Host';
    }
    if (!hostName) hostName = 'Listener';

    let code = generateCode();
    while (jamSessions.has(code)) {
      code = generateCode();
    }

    const now = new Date().toISOString();
    const session = {
      code,
      hostName,
      contextTitle:
        typeof req.body?.contextTitle === 'string' && req.body.contextTitle.trim()
          ? req.body.contextTitle.trim()
          : 'Live Jam',
      currentTrack: req.body?.currentTrack || null,
      isPlaying: Boolean(req.body?.isPlaying),
      currentTime: Number(req.body?.currentTime) || 0,
      queue: Array.isArray(req.body?.queue) ? req.body.queue.slice(0, 30) : [],
      participants: [
        {
          id: `host-${Date.now()}`,
          name: hostName,
          isHost: true,
          joinedAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    jamSessions.set(code, session);
    return res.status(201).json({ session });
  } catch (err) {
    console.error('Create Jam error:', err);
    return res.status(500).json({ error: 'Failed to create Jam session' });
  }
});

router.get('/:code', (req, res) => {
  const code = String(req.params.code || '')
    .trim()
    .toUpperCase();
  const session = jamSessions.get(code);
  if (!session) {
    return res.status(404).json({ error: 'Jam session not found or expired' });
  }

  const joinName =
    typeof req.query.joinName === 'string' ? req.query.joinName.trim() : '';
  if (
    joinName &&
    !session.participants.some((p) => p.name.toLowerCase() === joinName.toLowerCase())
  ) {
    session.participants.push({
      id: `guest-${Date.now()}`,
      name: joinName,
      isHost: false,
      joinedAt: new Date().toISOString(),
    });
    session.updatedAt = new Date().toISOString();
  }

  return res.json({ session });
});

router.post('/:code/sync', (req, res) => {
  const code = String(req.params.code || '')
    .trim()
    .toUpperCase();
  const session = jamSessions.get(code);
  if (!session) {
    return res.status(404).json({ error: 'Jam session not found or expired' });
  }

  if (req.body?.leave && typeof req.body?.participantName === 'string') {
    const target = req.body.participantName.trim().toLowerCase();
    session.participants = session.participants.filter(
      (p) => p.isHost || p.name.toLowerCase() !== target
    );
    session.updatedAt = new Date().toISOString();
    return res.json({ session });
  }

  if (req.body?.currentTrack !== undefined) {
    session.currentTrack = req.body.currentTrack;
  }
  if (typeof req.body?.isPlaying === 'boolean') {
    session.isPlaying = req.body.isPlaying;
  }
  if (typeof req.body?.currentTime === 'number') {
    session.currentTime = req.body.currentTime;
  }
  if (Array.isArray(req.body?.queue)) {
    session.queue = req.body.queue.slice(0, 30);
  }
  if (
    typeof req.body?.participantName === 'string' &&
    req.body.participantName.trim()
  ) {
    const pName = req.body.participantName.trim();
    if (
      !session.participants.some((p) => p.name.toLowerCase() === pName.toLowerCase())
    ) {
      session.participants.push({
        id: `guest-${Date.now()}`,
        name: pName,
        isHost: false,
        joinedAt: new Date().toISOString(),
      });
    }
  }

  session.updatedAt = new Date().toISOString();
  return res.json({ session });
});

module.exports = router;
