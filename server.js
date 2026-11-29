const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const DATA = path.join(__dirname, 'data');
const UP = path.join(__dirname, 'uploads');

fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(UP, { recursive: true });

const dbFile = path.join(DATA, 'db.json');

const defaults = {
  users: [],
  messages: [],
  posts: [],
  global: [],
  stories: [],
  notifications: [],
  reports: [],
  announcements: [],
  adminLogs: [],
  settings: {
    banner: '',
    announcementEnabled: true
  }
};

let db = defaults;

try {
  if (fs.existsSync(dbFile)) {
    const loaded = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
    db = { ...defaults, ...loaded };
    db.settings = { ...defaults.settings, ...(loaded.settings || {}) };
  }
} catch (e) {
  console.error('DB xatosi:', e);
}

function save() {
  fs.writeFileSync(dbFile, JSON.stringify(db, null, 2));
}

const sessions = new Map();
const adminSessions = new Set();
const online = new Map();

const activeCalls = new Map();
const userCalls = new Map();

const hash = value =>
  crypto.createHash('sha256').update(value).digest('hex');

const uid = () => crypto.randomUUID();

app.use(express.json({ limit: '5mb' }));
app.use(express.static(__dirname));
app.use('/uploads', express.static(UP));

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UP),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).slice(0, 12);
    cb(null, Date.now() + '-' + crypto.randomBytes(5).toString('hex') + ext);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    cb(null, /^(image|video|audio)\//.test(file.mimetype));
  }
});

function pub(user) {
  if (!user) return null;

  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    avatar: user.avatar || '',
    bio: user.bio || '',
    followers: user.followers || [],
    following: user.following || [],
    createdAt: user.createdAt,
    verified: !!user.verified
  };
}

function auth(req, res, next) {
  const token = String(req.headers.authorization || '')
    .replace(/^Bearer\s+/i, '');

  const userId = sessions.get(token);

  if (!userId) {
    return res.status(401).json({
      error: 'Sessiya tugagan. Qayta kiring.'
    });
  }

  req.user = db.users.find(u => u.id === userId);

  if (!req.user) {
    return res.status(401).json({
      error: 'Foydalanuvchi topilmadi.'
    });
  }

  if (req.user.banned) {
    sessions.delete(token);
    return res.status(403).json({
      error: 'Hisobingiz bloklangan.'
    });
  }

  next();
}

function notify(userId, fromId, type, text, extra = {}) {
  if (!userId || userId === fromId) return;

  const item = {
    id: uid(),
    userId,
    fromId,
    type,
    text,
    read: false,
    createdAt: Date.now(),
    ...extra
  };

  db.notifications ||= [];
  db.notifications.push(item);
  save();

  io.to('user:' + userId).emit('notification', item);
}

function isOnline(userId) {
  return (online.get(userId)?.size || 0) > 0;
}

function postWithUser(post) {
  return {
    ...post,
    user: pub(db.users.find(u => u.id === post.userId)),
    likes: post.likes || [],
    comments: post.comments || [],
    views: post.views || [],
    viewsCount: (post.views || []).length
  };
}

// CALL HELPERS

function clearCall(callId, reason, notifyUsers = true) {
  const call = activeCalls.get(callId);
  if (!call) return;

  activeCalls.delete(callId);
  userCalls.delete(call.from);
  userCalls.delete(call.to);

  if (notifyUsers) {
    io.to('user:' + call.from).emit('call-ended', {
      callId,
      reason
    });

    io.to('user:' + call.to).emit('call-ended', {
      callId,
      reason
    });
  }
}

function getCallForUser(userId) {
  const callId = userCalls.get(userId);
  return callId ? activeCalls.get(callId) : null;
}

// AUTH

app.post('/api/register', (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');

  if (!/^[A-Za-z0-9_.]{3,20}$/.test(username)) {
    return res.status(400).json({
      error: 'Nickname 3–20 belgi bo‘lishi kerak.'
    });
  }

  if (password.length < 6) {
    return res.status(400).json({
      error: 'Parol kamida 6 ta belgidan iborat bo‘lsin.'
    });
  }

  if (db.users.some(
    u => u.username.toLowerCase() === username.toLowerCase()
  )) {
    return res.status(400).json({
      error: 'Bu nickname band.'
    });
  }

  const user = {
    id: uid(),
    username,
    displayName: username,
    password: hash(password),
    avatar: '',
    bio: '',
    followers: [],
    following: [],
    verified: false,
    banned: false,
    createdAt: Date.now()
  };

  db.users.push(user);

  const token = uid();
  sessions.set(token, user.id);
  save();

  res.json({ token, user: pub(user) });
});

app.post('/api/login', (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');

  const user = db.users.find(
    u => u.username.toLowerCase() === username.toLowerCase()
  );

  if (!user || user.password !== hash(password)) {
    return res.status(401).json({
      error: 'Nickname yoki parol noto‘g‘ri.'
    });
  }

  if (user.banned) {
    return res.status(403).json({
      error: 'Hisobingiz bloklangan.'
    });
  }

  const token = uid();
  sessions.set(token, user.id);

  res.json({ token, user: pub(user) });
});

app.get('/api/me', auth, (req, res) => {
  res.json(pub(req.user));
});
// USERS AND PROFILES

app.get('/api/users', auth, (req, res) => {
  const q = String(req.query.q || '').toLowerCase();

  res.json(
    db.users
      .filter(u => u.id !== req.user.id)
      .filter(u =>
        !q ||
        u.username.toLowerCase().includes(q) ||
        (u.displayName || '').toLowerCase().includes(q)
      )
      .map(u => ({ ...pub(u), online: isOnline(u.id) }))
  );
});

app.get('/api/profile/:id', auth, (req, res) => {
  const user = db.users.find(u =>
    u.id === req.params.id || u.username === req.params.id
  );

  if (!user) {
    return res.status(404).json({ error: 'Profil topilmadi.' });
  }

  const posts = db.posts
    .filter(p => p.userId === user.id)
    .map(postWithUser);

  res.json({
    ...pub(user),
    online: isOnline(user.id),
    posts
  });
});

app.patch('/api/profile', auth, (req, res) => {
  const displayName = String(req.body.displayName || '').trim().slice(0, 40);
  const bio = String(req.body.bio || '').trim().slice(0, 250);
  const avatar = String(req.body.avatar || '').slice(0, 500);

  if (displayName) req.user.displayName = displayName;
  req.user.bio = bio;

  if (avatar.startsWith('/uploads/')) {
    req.user.avatar = avatar;
  }

  save();
  res.json(pub(req.user));
});

// UPLOAD

app.post('/api/upload', auth, upload.single('media'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      error: 'Fayl yuklanmadi. Rasm yoki video tanlang.'
    });
  }

  const fileUrl = '/uploads/' + req.file.filename;

  res.json({
    url: fileUrl,
    mimetype: req.file.mimetype,
    size: req.file.size,
    filename: req.file.filename
  });
});

// POSTS

app.post('/api/posts', auth, (req, res) => {
  const url = String(req.body.url || '');
  const caption = String(req.body.caption || '').slice(0, 2000);
  const type = req.body.type === 'video' ? 'video' : 'image';

  if (!url.startsWith('/uploads/')) {
    return res.status(400).json({
      error: 'Media manzili noto‘g‘ri.'
    });
  }

  const filename = path.basename(url);
  const filePath = path.join(UP, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({
      error: 'Media fayli serverda topilmadi.'
    });
  }

  const post = {
    id: uid(),
    userId: req.user.id,
    url: '/uploads/' + filename,
    caption,
    type,
    likes: [],
    comments: [],
    views: [],
    createdAt: Date.now()
  };

  db.posts.push(post);
  save();

  res.json(postWithUser(post));
});

// POST VIEW

app.post('/api/posts/:id/view', auth, (req, res) => {
  const post = db.posts.find(p => p.id === req.params.id);

  if (!post) {
    return res.status(404).json({ error: 'Post topilmadi.' });
  }

  post.views ||= [];

  if (!post.views.includes(req.user.id)) {
    post.views.push(req.user.id);
    save();
  }

  res.json({
    viewsCount: post.views.length,
    viewed: true
  });
});

// SINGLE POST

app.get('/api/posts/:id', auth, (req, res) => {
  const post = db.posts.find(p => p.id === req.params.id);

  if (!post) {
    return res.status(404).json({ error: 'Post topilmadi.' });
  }

  res.json(postWithUser(post));
});

// FEED

app.get('/api/feed', auth, (req, res) => {
  res.json(
    db.posts
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(postWithUser)
  );
});

// REELS

app.get('/api/reels', auth, (req, res) => {
  res.json(
    db.posts
      .filter(p => p.type === 'video')
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(postWithUser)
  );
});

// LIKE

app.post('/api/posts/:id/like', auth, (req, res) => {
  const post = db.posts.find(p => p.id === req.params.id);

  if (!post) {
    return res.status(404).json({ error: 'Post topilmadi.' });
  }

  post.likes ||= [];

  const index = post.likes.indexOf(req.user.id);

  if (index >= 0) {
    post.likes.splice(index, 1);
  } else {
    post.likes.push(req.user.id);

    notify(
      post.userId,
      req.user.id,
      'like',
      '@' + req.user.username + ' postingizga like bosdi.',
      { postId: post.id }
    );
  }

  save();

  res.json({
    likes: post.likes,
    liked: index < 0
  });
});

// COMMENTS

app.post('/api/posts/:id/comments', auth, (req, res) => {
  const post = db.posts.find(p => p.id === req.params.id);
  const text = String(req.body.text || '').trim().slice(0, 1000);

  if (!post) {
    return res.status(404).json({ error: 'Post topilmadi.' });
  }

  if (!text) {
    return res.status(400).json({
      error: 'Izoh bo‘sh bo‘lmasin.'
    });
  }

  post.comments ||= [];

  const comment = {
    id: uid(),
    userId: req.user.id,
    username: req.user.username,
    displayName: req.user.displayName,
    text,
    createdAt: Date.now()
  };

  post.comments.push(comment);

  notify(
    post.userId,
    req.user.id,
    'comment',
    '@' + req.user.username + ' postingizga izoh yozdi.',
    { postId: post.id }
  );

  save();
  res.json(comment);
});

// FOLLOW

app.post('/api/follow/:id', auth, (req, res) => {
  const target = db.users.find(u => u.id === req.params.id);

  if (!target) {
    return res.status(404).json({
      error: 'Foydalanuvchi topilmadi.'
    });
  }

  if (target.id === req.user.id) {
    return res.status(400).json({
      error: 'O‘zingizga obuna bo‘la olmaysiz.'
    });
  }

  req.user.following ||= [];
  target.followers ||= [];

  const index = req.user.following.indexOf(target.id);
  let following;

  if (index >= 0) {
    req.user.following.splice(index, 1);
    target.followers = target.followers.filter(id => id !== req.user.id);
    following = false;
  } else {
    req.user.following.push(target.id);
    target.followers.push(req.user.id);
    following = true;

    notify(
      target.id,
      req.user.id,
      'follow',
      '@' + req.user.username + ' sizga obuna bo‘ldi.'
    );
  }

  save();

  res.json({
    following,
    followers: target.followers.length
  });
});
// NOTIFICATIONS

app.get('/api/notifications', auth, (req, res) => {
  const items = db.notifications
    .filter(n => n.userId === req.user.id)
    .sort((a, b) => b.createdAt - a.createdAt);

  res.json(items);
});

app.post('/api/notifications/read', auth, (req, res) => {
  db.notifications.forEach(n => {
    if (n.userId === req.user.id) n.read = true;
  });

  save();
  res.json({ ok: true });
});

// PRIVATE MESSAGES

app.get('/api/messages/:id', auth, (req, res) => {
  const otherId = req.params.id;

  const messages = db.messages.filter(m =>
    (m.from === req.user.id && m.to === otherId) ||
    (m.from === otherId && m.to === req.user.id)
  );

  res.json(messages.slice(-300));
});

app.post('/api/messages/:id/read', auth, (req, res) => {
  const otherId = req.params.id;

  db.messages.forEach(m => {
    if (m.from === otherId && m.to === req.user.id) {
      m.read = true;
      m.readAt = Date.now();
    }
  });

  save();

  io.to('user:' + otherId).emit('messages-read', {
    by: req.user.id
  });

  res.json({ ok: true });
});

// CHAT LIST

app.get('/api/chats', auth, (req, res) => {
  const contacts = new Map();

  db.messages.forEach(m => {
    let otherId = null;

    if (m.from === req.user.id) otherId = m.to;
    if (m.to === req.user.id) otherId = m.from;

    if (!otherId) return;

    const previous = contacts.get(otherId);

    if (!previous || m.createdAt > previous.createdAt) {
      contacts.set(otherId, m);
    }
  });

  const result = [];

  for (const [otherId, lastMessage] of contacts) {
    const user = db.users.find(u => u.id === otherId);
    if (!user) continue;

    const unread = db.messages.filter(m =>
      m.from === otherId &&
      m.to === req.user.id &&
      !m.read
    ).length;

    result.push({
      ...pub(user),
      online: isOnline(otherId),
      unread,
      lastMessage
    });
  }

  result.sort((a, b) =>
    b.lastMessage.createdAt - a.lastMessage.createdAt
  );

  res.json(result);
});

// GLOBAL CHAT

app.get('/api/global', auth, (req, res) => {
  res.json(db.global.slice(-150));
});

// STORIES

app.get('/api/stories', auth, (req, res) => {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;

  db.stories = db.stories.filter(s =>
    s.createdAt && s.createdAt > cutoff
  );

  const audioExtensions = [
    '.mp3',
    '.wav',
    '.ogg',
    '.m4a',
    '.aac',
    '.opus',
    '.flac'
  ];

  const stories = db.stories
    .map(s => {
      const user = db.users.find(u => u.id === s.userId);
      if (!user) return null;

      const ext = path.extname(s.url || '').toLowerCase();

      const type = audioExtensions.includes(ext)
        ? 'audio'
        : ['image', 'video', 'audio'].includes(s.type)
          ? s.type
          : 'image';

      return {
        ...s,
        type,
        user: pub(user)
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.createdAt - b.createdAt);

  save();
  res.json(stories);
});

app.post('/api/stories', auth, (req, res) => {
  const url = String(req.body.url || '').trim();

  const type = ['image', 'video', 'audio'].includes(req.body.type)
    ? req.body.type
    : 'image';

  if (!url.startsWith('/uploads/')) {
    return res.status(400).json({
      error: 'Story fayli noto‘g‘ri.'
    });
  }

  const filename = path.basename(url);
  const filePath = path.join(UP, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({
      error: 'Story fayli topilmadi.'
    });
  }

  const story = {
    id: uid(),
    userId: req.user.id,
    url: '/uploads/' + filename,
    type,
    createdAt: Date.now()
  };

  db.stories.push(story);
  save();

  res.json({
    ...story,
    user: pub(req.user)
  });
});

// CHANGE PASSWORD

app.post('/api/change-password', auth, (req, res) => {
  const oldPassword = String(req.body.oldPassword || '');
  const newPassword = String(req.body.newPassword || '');

  if (req.user.password !== hash(oldPassword)) {
    return res.status(400).json({
      error: 'Eski parol noto‘g‘ri.'
    });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({
      error: 'Yangi parol kamida 6 ta belgi bo‘lsin.'
    });
  }

  req.user.password = hash(newPassword);
  save();

  res.json({ ok: true });
});
// ADMIN

function adminAuth(req, res, next) {
  const token = String(req.headers.authorization || '')
    .replace(/^Bearer\s+/i, '');

  if (!token || !adminSessions.has(token)) {
    return res.status(401).json({
      error: 'Admin sessiyasi tugagan.'
    });
  }

  next();
}

function adminLog(action, targetId = '', details = '') {
  db.adminLogs ||= [];

  db.adminLogs.push({
    id: uid(),
    action,
    targetId,
    details: String(details).slice(0, 500),
    createdAt: Date.now()
  });

  db.adminLogs = db.adminLogs.slice(-1000);
  save();
}

// ADMIN LOGIN

app.post('/api/admin/login', (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const adminPassword = String(process.env.ADMIN_PASSWORD || '');

  if (!adminPassword) {
    return res.status(500).json({
      error: 'ADMIN_PASSWORD Railway Variables da o‘rnatilmagan.'
    });
  }

  if (username !== 'admin' || password !== adminPassword) {
    return res.status(401).json({
      error: 'Admin login yoki parol noto‘g‘ri.'
    });
  }

  const token = uid();
  adminSessions.add(token);

  res.json({ token, username: 'admin' });
});

// ADMIN LOGOUT

app.post('/api/admin/logout', adminAuth, (req, res) => {
  const token = String(req.headers.authorization || '')
    .replace(/^Bearer\s+/i, '');

  adminSessions.delete(token);
  res.json({ ok: true });
});

// ADMIN STATS

app.get('/api/admin/stats', adminAuth, (req, res) => {
  res.json({
    users: db.users.length,
    online: [...online.keys()].filter(isOnline).length,
    posts: db.posts.length,
    stories: db.stories.length,
    messages: db.messages.length,
    reports: (db.reports || []).filter(r => !r.resolved).length,
    verified: db.users.filter(u => u.verified).length,
    banned: db.users.filter(u => u.banned).length
  });
});

// USERS

app.get('/api/admin/users', adminAuth, (req, res) => {
  res.json(
    db.users.map(u => ({
      ...pub(u),
      banned: !!u.banned,
      online: isOnline(u.id)
    }))
  );
});

// POSTS

app.get('/api/admin/posts', adminAuth, (req, res) => {
  res.json(
    db.posts
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(postWithUser)
  );
});

// BAN / UNBAN

app.post('/api/admin/users/:id/ban', adminAuth, (req, res) => {
  const user = db.users.find(u => u.id === req.params.id);

  if (!user) {
    return res.status(404).json({
      error: 'Foydalanuvchi topilmadi.'
    });
  }

  user.banned = !user.banned;

  if (user.banned) {
    for (const [token, id] of sessions) {
      if (id === user.id) sessions.delete(token);
    }

    const call = getCallForUser(user.id);
    if (call) clearCall(call.callId, 'user-blocked');

    for (const socket of io.sockets.sockets.values()) {
      if (socket.userId === user.id) socket.disconnect(true);
    }
  }

  adminLog(
    user.banned ? 'user-ban' : 'user-unban',
    user.id,
    user.username
  );

  save();

  res.json({
    id: user.id,
    banned: !!user.banned
  });
});

// DELETE POST

app.delete('/api/admin/posts/:id', adminAuth, (req, res) => {
  const index = db.posts.findIndex(p => p.id === req.params.id);

  if (index < 0) {
    return res.status(404).json({
      error: 'Post topilmadi.'
    });
  }

  adminLog(
    'post-delete',
    db.posts[index].id,
    db.posts[index].caption || ''
  );

  db.posts.splice(index, 1);
  save();

  res.json({ ok: true });
});

// VERIFIED

app.post('/api/admin/users/:id/verified', adminAuth, (req, res) => {
  const user = db.users.find(u => u.id === req.params.id);

  if (!user) {
    return res.status(404).json({
      error: 'Foydalanuvchi topilmadi.'
    });
  }

  user.verified = !user.verified;

  adminLog(
    user.verified ? 'verified-add' : 'verified-remove',
    user.id,
    user.username
  );

  save();

  res.json({
    id: user.id,
    verified: user.verified
  });
});

// UNIVERSAL ADMIN SEARCH

app.get('/api/admin/search', adminAuth, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();

  if (!q) return res.json({ users: [], posts: [] });

  const users = db.users.filter(u =>
    u.username.toLowerCase().includes(q) ||
    (u.displayName || '').toLowerCase().includes(q) ||
    u.id.toLowerCase().includes(q)
  ).slice(0, 50).map(pub);

  const posts = db.posts.filter(p =>
    (p.caption || '').toLowerCase().includes(q) ||
    p.id.toLowerCase().includes(q) ||
    (db.users.find(u => u.id === p.userId)?.username || '')
      .toLowerCase().includes(q)
  ).slice(0, 50).map(postWithUser);

  res.json({ users, posts });
});

// ANNOUNCEMENTS

app.get('/api/admin/announcements', adminAuth, (req, res) => {
  res.json(
    (db.announcements || [])
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
  );
});

app.post('/api/admin/announcements', adminAuth, (req, res) => {
  const text = String(req.body.text || '').trim().slice(0, 2000);

  if (!text) {
    return res.status(400).json({
      error: 'E’lon matni bo‘sh.'
    });
  }

  if (db.settings.announcementEnabled === false) {
    return res.status(403).json({
      error: 'E’lonlar sozlamalarda o‘chirilgan.'
    });
  }

  const announcement = {
    id: uid(),
    text,
    createdAt: Date.now()
  };

  db.announcements ||= [];
  db.announcements.push(announcement);

  db.users.forEach(user => {
    notify(
      user.id,
      null,
      'announcement',
      text,
      { announcementId: announcement.id }
    );
  });

  adminLog('announcement-create', announcement.id, text);

  save();
  res.json(announcement);
});

app.delete('/api/admin/announcements/:id', adminAuth, (req, res) => {
  const index = (db.announcements || []).findIndex(
    a => a.id === req.params.id
  );

  if (index < 0) {
    return res.status(404).json({
      error: 'E’lon topilmadi.'
    });
  }

  const item = db.announcements[index];

  adminLog('announcement-delete', item.id, item.text);

  db.announcements.splice(index, 1);
  save();

  res.json({ ok: true });
});

// ADMIN LOGS

app.get('/api/admin/logs', adminAuth, (req, res) => {
  res.json(
    (db.adminLogs || [])
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
  );
});

// SETTINGS

app.get('/api/admin/settings', adminAuth, (req, res) => {
  res.json(db.settings);
});

app.patch('/api/admin/settings', adminAuth, (req, res) => {
  const banner = String(req.body.banner || '').slice(0, 1000);

  const announcementEnabled =
    req.body.announcementEnabled !== false;

  db.settings.banner = banner;
  db.settings.announcementEnabled = announcementEnabled;

  adminLog('settings-update', '', 'Platform sozlamalari yangilandi');

  save();
  res.json(db.settings);
});

// PUBLIC SETTINGS

app.get('/api/settings', (req, res) => {
  res.json({
    banner: db.settings.banner || ''
  });
});

// ANALYTICS

app.get('/api/admin/analytics', adminAuth, (req, res) => {
  const now = Date.now();

  function countDays(days, list) {
    const start = now - days * 86400000;

    return list.filter(item =>
      item.createdAt >= start
    ).length;
  }

  res.json({
    daily: {
      users: countDays(7, db.users),
      posts: countDays(7, db.posts)
    },
    weekly: {
      users: countDays(30, db.users),
      posts: countDays(30, db.posts)
    },
    monthly: {
      users: countDays(90, db.users),
      posts: countDays(90, db.posts)
    }
  });
});

// REPORTS

app.get('/api/admin/reports', adminAuth, (req, res) => {
  res.json(
    (db.reports || [])
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
  );
});

app.post('/api/admin/reports/:id/resolve', adminAuth, (req, res) => {
  const report = (db.reports || []).find(
    r => r.id === req.params.id
  );

  if (!report) {
    return res.status(404).json({
      error: 'Shikoyat topilmadi.'
    });
  }

  report.resolved = true;
  report.resolvedAt = Date.now();

  adminLog('report-resolve', report.id, report.reason || '');

  save();
  res.json({ ok: true });
});

// USER REPORTS

app.post('/api/reports', auth, (req, res) => {
  const targetType = String(req.body.targetType || '');
  const targetId = String(req.body.targetId || '');
  const reason = String(req.body.reason || '').trim().slice(0, 500);

  if (
    !['user', 'post'].includes(targetType) ||
    !targetId ||
    !reason
  ) {
    return res.status(400).json({
      error: 'Shikoyat ma’lumotlari to‘liq emas.'
    });
  }

  const exists = targetType === 'user'
    ? db.users.some(u => u.id === targetId)
    : db.posts.some(p => p.id === targetId);

  if (!exists) {
    return res.status(404).json({
      error: 'Obyekt topilmadi.'
    });
  }

  db.reports ||= [];

  const report = {
    id: uid(),
    reporterId: req.user.id,
    targetType,
    targetId,
    reason,
    resolved: false,
    createdAt: Date.now()
  };

  db.reports.push(report);
  save();

  res.json(report);
});
// SOCKET.IO

io.on('connection', socket => {

  // SOCKET AUTH

  socket.on('auth', (token, ack) => {
    const userId = sessions.get(token);
    const user = db.users.find(u => u.id === userId);

    if (!userId || !user || user.banned) {
      if (typeof ack === 'function') {
        ack({
          ok: false,
          error: 'Sessiya tugagan. Qayta kiring.'
        });
      }
      return;
    }

    socket.userId = userId;
    socket.join('user:' + userId);

    const wasOnline = isOnline(userId);

    if (!online.has(userId)) {
      online.set(userId, new Set());
    }

    online.get(userId).add(socket.id);

    if (!wasOnline) {
      io.emit('presence', {
        id: userId,
        online: true
      });
    }

    if (typeof ack === 'function') {
      ack({ ok: true, userId });
    }
  });

  // PRIVATE MESSAGE

  socket.on('private-message', payload => {
    if (!socket.userId) return;

    const to = String(payload?.to || '');
    const text = String(payload?.text || '')
      .trim()
      .slice(0, 3000);

    const postId = payload?.postId || null;
    const audioUrl = payload?.audioUrl || null;

    const target = db.users.find(u => u.id === to);

    if (!target || to === socket.userId || target.banned) return;
    if (!text && !postId && !audioUrl) return;

    if (postId && !db.posts.some(p => p.id === postId)) return;

    if (audioUrl && !String(audioUrl).startsWith('/uploads/')) return;

    const message = {
      id: uid(),
      from: socket.userId,
      to,
      text,
      postId,
      audioUrl,
      read: false,
      createdAt: Date.now()
    };

    db.messages.push(message);
    save();

    io.to('user:' + socket.userId).emit(
      'private-message',
      message
    );

    io.to('user:' + to).emit(
      'private-message',
      message
    );

    const sender = db.users.find(u => u.id === socket.userId);

    notify(
      to,
      socket.userId,
      'message',
      '@' + (sender?.username || 'user') + ' sizga xabar yubordi.'
    );
  });

  // GLOBAL MESSAGE

  socket.on('global-message', payload => {
    if (!socket.userId) return;

    const text = String(payload?.text || '')
      .trim()
      .slice(0, 1000);

    if (!text) return;

    const user = db.users.find(u => u.id === socket.userId);

    const message = {
      id: uid(),
      userId: socket.userId,
      username: user?.username || 'user',
      displayName: user?.displayName || user?.username || 'user',
      avatar: user?.avatar || '',
      text,
      createdAt: Date.now()
    };

    db.global.push(message);
    db.global = db.global.slice(-500);

    save();
    io.emit('global-message', message);
  });

  // TYPING

  socket.on('typing', payload => {
    if (!socket.userId) return;

    const to = String(payload?.to || '');

    if (!db.users.some(u => u.id === to)) return;

    io.to('user:' + to).emit('typing', {
      from: socket.userId,
      typing: !!payload.typing
    });
  });

  // CALL START

  socket.on('call-user', payload => {
    if (!socket.userId) return;

    const to = String(payload?.to || '');
    const type = payload?.type === 'video' ? 'video' : 'audio';

    if (!to || to === socket.userId) return;

    const target = db.users.find(u => u.id === to);

    if (!target || target.banned) return;

    if (userCalls.has(socket.userId) || userCalls.has(to)) {
      socket.emit('call-error', {
        message: 'Foydalanuvchilardan biri boshqa qo‘ng‘iroqda.'
      });
      return;
    }

    const callId = uid();

    const call = {
      callId,
      from: socket.userId,
      to,
      type,
      status: 'ringing',
      createdAt: Date.now()
    };

    activeCalls.set(callId, call);
    userCalls.set(socket.userId, callId);
    userCalls.set(to, callId);

    const caller = db.users.find(u => u.id === socket.userId);

    io.to('user:' + to).emit('incoming-call', {
      callId,
      from: socket.userId,
      caller: pub(caller),
      type,
      createdAt: call.createdAt
    });

    socket.emit('call-started', {
      callId,
      to,
      type
    });
  });

  // CALL ACCEPT

  socket.on('call-accept', payload => {
    if (!socket.userId) return;

    const callId = String(payload?.callId || '');
    const call = activeCalls.get(callId);

    if (!call || call.to !== socket.userId) return;
    if (call.status !== 'ringing') return;

    call.status = 'accepted';

    io.to('user:' + call.from).emit('call-accepted', {
      callId,
      by: socket.userId,
      type: call.type
    });

    io.to('user:' + call.to).emit('call-accepted', {
      callId,
      by: socket.userId,
      type: call.type
    });
  });

  // CALL REJECT

  socket.on('call-reject', payload => {
    if (!socket.userId) return;

    const callId = String(payload?.callId || '');
    const call = activeCalls.get(callId);

    if (!call || call.to !== socket.userId) return;

    io.to('user:' + call.from).emit('call-rejected', {
      callId,
      by: socket.userId
    });

    clearCall(callId, 'rejected');
  });

  // CALL END

  socket.on('call-end', payload => {
    if (!socket.userId) return;

    const callId = String(payload?.callId || '');
    const call = activeCalls.get(callId);

    if (!call) return;

    if (call.from !== socket.userId && call.to !== socket.userId) {
      return;
    }

    clearCall(callId, 'ended');
  });

  // WEBRTC OFFER

  socket.on('webrtc-offer', payload => {
    if (!socket.userId) return;

    const callId = String(payload?.callId || '');
    const call = activeCalls.get(callId);

    if (!call || call.status !== 'accepted') return;
    if (call.from !== socket.userId) return;

    io.to('user:' + call.to).emit('webrtc-offer', {
      callId,
      offer: payload.offer
    });
  });

  // WEBRTC ANSWER

  socket.on('webrtc-answer', payload => {
    if (!socket.userId) return;

    const callId = String(payload?.callId || '');
    const call = activeCalls.get(callId);

    if (!call || call.status !== 'accepted') return;
    if (call.to !== socket.userId) return;

    io.to('user:' + call.from).emit('webrtc-answer', {
      callId,
      answer: payload.answer
    });
  });

  // WEBRTC ICE

  socket.on('webrtc-ice', payload => {
    if (!socket.userId) return;

    const callId = String(payload?.callId || '');
    const call = activeCalls.get(callId);

    if (!call || call.status !== 'accepted') return;

    const targetId =
      call.from === socket.userId ? call.to :
      call.to === socket.userId ? call.from :
      null;

    if (!targetId) return;

    io.to('user:' + targetId).emit('webrtc-ice', {
      callId,
      candidate: payload.candidate
    });
  });

  // DISCONNECT

  socket.on('disconnect', () => {
    if (!socket.userId) return;

    const call = getCallForUser(socket.userId);

    if (call) {
      clearCall(call.callId, 'disconnected');
    }

    const sockets = online.get(socket.userId);
    if (!sockets) return;

    sockets.delete(socket.id);

    if (sockets.size === 0) {
      online.delete(socket.userId);

      io.emit('presence', {
        id: socket.userId,
        online: false
      });
    }
  });
});

// HOME

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// START

server.listen(PORT, '0.0.0.0', () => {
  console.log('ROVAGRAM server ishga tushdi: ' + PORT);
});
