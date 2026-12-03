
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
  reposts: [],
deviceAccounts: {},
  users: [],
  messages: [],
  posts: [],
  global: [],
  stories: [],
  notes: [],
  notifications: [],
  reports: [],
  announcements: [],
  adminLogs: [],
  settings: {
    banner: '',
    announcementEnabled: true
  }
};

let db = { ...defaults };

try {
  if (fs.existsSync(dbFile)) {
    db = {
      ...defaults,
      ...JSON.parse(fs.readFileSync(dbFile, 'utf8'))
    };
  }
} catch (e) {
  console.error('DB xatosi:', e);
}

db.users ||= [];
db.reposts ||= [];
db.deviceAccounts ||= {};
db.messages ||= [];
db.posts ||= [];
db.global ||= [];
db.stories ||= [];
db.notes ||= [];
db.notifications ||= [];
db.reports ||= [];
db.announcements ||= [];
db.adminLogs ||= [];
db.settings ||= {
  banner: '',
  announcementEnabled: true
};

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

const allowedMimeTypes = [
  // Rasmlar
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',

  // Video
  'video/mp4',
  'video/webm',
  'video/quicktime',

  // Audio
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
  'audio/mp4',
  'audio/aac',

  // Hujjatlar
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'application/x-zip-compressed'
];

const upload = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    if (allowedMimeTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Bu fayl turini yuborish mumkin emas.'));
    }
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
    verified: !!user.verified,
    lastSeen: user.lastSeen || null,
    privateAccount: !!user.privateAccount
  };
}

function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const userId = sessions.get(token);

  if (!userId) {
    return res.status(401).json({ error: 'Sessiya tugagan. Qayta kiring.' });
  }

  req.user = db.users.find(u => u.id === userId);

  if (!req.user) {
    return res.status(401).json({ error: 'Foydalanuvchi topilmadi.' });
  }

  if (req.user.banned) {
    sessions.delete(token);
    return res.status(403).json({ error: 'Hisobingiz bloklangan.' });
  }

  next();
}
function getDeviceId(req) {
  return String(
    req.get('X-Device-ID') ||
    req.body?.deviceId ||
    ''
  ).trim().slice(0, 100);
}


function checkDeviceAccount(req, res, user) {
  const deviceId = getDeviceId(req);

  if (!deviceId) {
    res.status(400).json({
      error: 'Qurilma ID topilmadi.'
    });
    return false;
  }

  db.deviceAccounts ||= {};

  const accounts = db.deviceAccounts[deviceId] ||= [];

  // Takroriy akkaunt IDlarini tozalash
  const uniqueAccounts = [...new Set(accounts)];

  db.deviceAccounts[deviceId] = uniqueAccounts;

  // Qurilmaga bog‘langan akkauntlar orasida Verified bormi?
  const hasVerifiedAccount =
    user.verified === true ||
    user.verified === 1 ||
    user.verified === 'true' ||
    uniqueAccounts.some(id => {
      const account = db.users.find(u => u.id === id);

      return account && (
        account.verified === true ||
        account.verified === 1 ||
        account.verified === 'true'
      );
    });

  // Verified qurilma: 10 ta, oddiy qurilma: 3 ta
  const limit = hasVerifiedAccount ? 10 : 3;

  const alreadyAdded = uniqueAccounts.includes(user.id);

  if (!alreadyAdded && uniqueAccounts.length >= limit) {
    return res.status(403).json({
      error: `Maksimal ${limit} ta akkauntga ruxsat berilgan.`
    });
  }

  if (!alreadyAdded) {
    uniqueAccounts.push(user.id);
  }

  save();
  return true;
}

function adminAuth(req, res, next) {
  const token = String(req.headers.authorization || '')
    .replace(/^Bearer\s+/i, '');

  if (!token || !adminSessions.has(token)) {
    return res.status(401).json({ error: 'Admin sessiyasi tugagan.' });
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

function notify(userId, fromId, type, text, extra = {}) {
  if (!userId || userId === fromId) return;

  db.notifications ||= [];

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

function clearCall(callId, reason, notifyUsers = true) {
  const call = activeCalls.get(callId);
  if (!call) return;

  activeCalls.delete(callId);
  userCalls.delete(call.from);
  userCalls.delete(call.to);

  if (notifyUsers) {
    io.to('user:' + call.from).emit('call-ended', { callId, reason });
    io.to('user:' + call.to).emit('call-ended', { callId, reason });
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

  if (db.users.some(u =>
    u.username.toLowerCase() === username.toLowerCase()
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
    createdAt: Date.now()
  };

  if (!checkDeviceAccount(req, res, user)) return;

  db.users.push(user);

  const token = uid();
  sessions.set(token, user.id);

  save();

  res.json({
    token,
    user: pub(user)
  });
});

app.post('/api/login', (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');

  const user = db.users.find(u =>
    u.username.toLowerCase() === username.toLowerCase()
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

  // Qurilma limitini login paytida ham tekshirish
  if (!checkDeviceAccount(req, res, user)) return;

  const token = uid();
  sessions.set(token, user.id);

  res.json({
    token,
    user: pub(user)
  });
});

app.get('/api/me', auth, (req, res) => {
  res.json(pub(req.user));
});


// USERS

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
    u.id === req.params.id ||
    u.username === req.params.id
  );

  if (!user) {
    return res.status(404).json({ error: 'Profil topilmadi.' });
  }

  const own = user.id === req.user.id;
  const isFollower = (user.followers || []).includes(req.user.id);
  const canView = own || !user.privateAccount || isFollower;

  const posts = canView
    ? db.posts
        .filter(p => p.userId === user.id)
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(postWithUser)
    : [];

  db.reposts ||= [];

  const reposts = canView
    ? db.reposts
        .filter(r => r.userId === user.id)
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(r => {
          const post = db.posts.find(p => p.id === r.postId);
          if (!post || !canViewPost(req.user.id, post)) return null;

          return {
            ...postWithUser(post),
            repostId: r.id,
            repostedAt: r.createdAt,
            repostedBy: pub(user)
          };
        })
        .filter(Boolean)
    : [];

  res.json({
    ...pub(user),
    online: isOnline(user.id),
    posts,
    reposts,
    canView,
    followRequested: (user.followRequests || []).includes(req.user.id)
  });
});

app.patch('/api/profile', auth, (req, res) => {
  const displayName = String(req.body.displayName || '').trim().slice(0, 40);
  const bio = String(req.body.bio || '').trim().slice(0, 250);
  const avatar = String(req.body.avatar || '').slice(0, 500);

  if (displayName) req.user.displayName = displayName;
  req.user.bio = bio;

  if (avatar.startsWith('/uploads/')) req.user.avatar = avatar;

  save();
  res.json(pub(req.user));
});

// UPLOAD

app.post('/api/upload', auth, upload.single('media'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      error: 'Fayl tanlanmagan.'
    });
  }

  res.json({
    url: '/uploads/' + req.file.filename,
    mimetype: req.file.mimetype,
    size: req.file.size,
    filename: path.basename(req.file.originalname)
  });
});

// POSTS

app.post('/api/posts', auth, (req, res) => {
  const url = String(req.body.url || '');
  const caption = String(req.body.caption || '').slice(0, 2000);
  const type = req.body.type === 'video' ? 'video' : 'image';

  if (!url.startsWith('/uploads/')) {
    return res.status(400).json({ error: 'Media manzili noto‘g‘ri.' });
  }

  const filename = path.basename(url);

  if (!fs.existsSync(path.join(UP, filename))) {
    return res.status(404).json({ error: 'Media fayli topilmadi.' });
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

app.get('/api/feed', auth, (req, res) => {
  res.json(
    db.posts
      .filter(p => canViewPost(req.user.id, p))
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(postWithUser)
  );
});

app.get('/api/reels', auth, (req, res) => {
  res.json(
    db.posts
      .filter(p => p.type === 'video')
      .filter(p => canViewPost(req.user.id, p))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(postWithUser)
  );
});

app.get('/api/posts/:id', auth, (req, res) => {
  const post = db.posts.find(p => p.id === req.params.id);

  if (!post) {
    return res.status(404).json({ error: 'Post topilmadi.' });
  }

  if (!canViewPost(req.user.id, post)) {
    return res.status(403).json({ error: 'Bu post yopiq profilga tegishli.' });
  }

  res.json(postWithUser(post));
});
app.post('/api/posts/:id/view', auth, (req, res) => {
  const post = db.posts.find(p => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Post topilmadi.' });

  post.views ||= [];

  if (!post.views.includes(req.user.id)) {
    post.views.push(req.user.id);
    save();
  }

  res.json({ viewsCount: post.views.length, viewed: true });
});

app.post('/api/posts/:id/like', auth, (req, res) => {
  const post = db.posts.find(p => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Post topilmadi.' });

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
  res.json({ likes: post.likes, liked: index < 0 });
});

app.post('/api/posts/:id/comments', auth, (req, res) => {
  const post = db.posts.find(p => p.id === req.params.id);
  const text = String(req.body.text || '').trim().slice(0, 1000);

  if (!post) return res.status(404).json({ error: 'Post topilmadi.' });
  if (!text) return res.status(400).json({ error: 'Izoh bo‘sh bo‘lmasin.' });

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
// REPOST API

app.post('/api/posts/:id/repost', auth, (req, res) => {
  const post = db.posts.find(p => p.id === req.params.id);

  if (!post) {
    return res.status(404).json({ error: 'Post topilmadi.' });
  }

  if (!canViewPost(req.user.id, post)) {
    return res.status(403).json({ error: 'Bu post yopiq.' });
  }

  db.reposts ||= [];

  const existing = db.reposts.find(r =>
    r.userId === req.user.id &&
    r.postId === post.id
  );

  if (existing) {
    db.reposts = db.reposts.filter(r => r.id !== existing.id);
    save();

    return res.json({
      reposted: false,
      repostCount: db.reposts.filter(r => r.postId === post.id).length
    });
  }

  const repost = {
    id: uid(),
    userId: req.user.id,
    postId: post.id,
    createdAt: Date.now()
  };

  db.reposts.push(repost);

  notify(
    post.userId,
    req.user.id,
    'repost',
    '@' + req.user.username + ' postingizni repost qildi.',
    { postId: post.id }
  );

  save();

  res.json({
    reposted: true,
    repostCount: db.reposts.filter(r => r.postId === post.id).length
  });
});

// PRIVATE ACCOUNT SETTINGS

app.patch('/api/profile/privacy', auth, (req, res) => {
  req.user.privateAccount = !!req.body.privateAccount;
  req.user.followRequests ||= [];

  save();

  res.json({
    privateAccount: req.user.privateAccount
  });
});

// FOLLOW + FOLLOW REQUESTS

app.post('/api/follow/:id', auth, (req, res) => {
  const target = db.users.find(u => u.id === req.params.id);

  if (!target) {
    return res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });
  }

  if (target.id === req.user.id) {
    return res.status(400).json({ error: 'O‘zingizga obuna bo‘la olmaysiz.' });
  }

  req.user.following ||= [];
  target.followers ||= [];
  target.followRequests ||= [];

  const alreadyFollowing = target.followers.includes(req.user.id);

  if (alreadyFollowing) {
    req.user.following = req.user.following.filter(id => id !== target.id);
    target.followers = target.followers.filter(id => id !== req.user.id);

    save();
    return res.json({ following: false, requested: false });
  }

  if (target.privateAccount) {
    if (target.followRequests.includes(req.user.id)) {
      return res.json({ following: false, requested: true });
    }

    target.followRequests.push(req.user.id);

    notify(
      target.id,
      req.user.id,
      'follow-request',
      '@' + req.user.username + ' sizga obuna bo‘lishni so‘radi.'
    );

    save();

    return res.json({ following: false, requested: true });
  }

  req.user.following.push(target.id);
  target.followers.push(req.user.id);

  notify(
    target.id,
    req.user.id,
    'follow',
    '@' + req.user.username + ' sizga obuna bo‘ldi.'
  );

  save();

  res.json({ following: true, requested: false });
});

// SO'ROVLARNI KO'RISH

app.get('/api/follow-requests', auth, (req, res) => {
  const requests = req.user.followRequests || [];

  res.json(
    requests.map(id => {
      const user = db.users.find(u => u.id === id);
      return user ? pub(user) : null;
    }).filter(Boolean)
  );
});

// SO'ROVNI QABUL QILISH / RAD ETISH

app.post('/api/follow-requests/:id', auth, (req, res) => {
  const requesterId = req.params.id;
  const action = String(req.body.action || '');

  req.user.followRequests ||= [];

  if (!req.user.followRequests.includes(requesterId)) {
    return res.status(404).json({ error: 'So‘rov topilmadi.' });
  }

  const requester = db.users.find(u => u.id === requesterId);

  req.user.followRequests = req.user.followRequests.filter(
    id => id !== requesterId
  );

  if (action === 'accept' && requester) {
    req.user.followers ||= [];
    requester.following ||= [];

    if (!req.user.followers.includes(requesterId)) {
      req.user.followers.push(requesterId);
    }

    if (!requester.following.includes(req.user.id)) {
      requester.following.push(req.user.id);
    }

    notify(
      requesterId,
      req.user.id,
      'follow-accepted',
      '@' + req.user.username + ' obuna so‘rovingizni qabul qildi.'
    );
  } else if (action !== 'reject') {
    return res.status(400).json({ error: 'Noto‘g‘ri amal.' });
  }

  save();

  res.json({ ok: true, action });
});
// NOTIFICATIONS

app.get('/api/notifications', auth, (req, res) => {
  res.json(
    db.notifications
      .filter(n => n.userId === req.user.id)
      .sort((a, b) => b.createdAt - a.createdAt)
  );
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

  res.json(
    db.messages.filter(m =>
      (m.from === req.user.id && m.to === otherId) ||
      (m.from === otherId && m.to === req.user.id)
    ).slice(-300)
  );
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

  io.to('user:' + otherId).emit('messages-read', { by: req.user.id });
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
      m.from === otherId && m.to === req.user.id && !m.read
    ).length;

    result.push({
      ...pub(user),
      online: isOnline(otherId),
      unread,
      lastMessage
    });
  }

  result.sort((a, b) => b.lastMessage.createdAt - a.lastMessage.createdAt);
  res.json(result);
});


// GLOBAL CHAT

app.get('/api/global', auth, (req, res) => {
  res.json(db.global.slice(-150));
});

// NOTES — 24 SOATLIK YOZUVLAR

app.get('/api/notes', auth, (req, res) => {
  const cutoff = Date.now() - 86400000;

  db.notes = (db.notes || []).filter(
    n => n.createdAt > cutoff
  );

  const result = db.notes.map(note => {
    const user = db.users.find(u => u.id === note.userId);
    if (!user) return null;

    return {
      ...note,
      user: pub(user),
      mine: note.userId === req.user.id
    };
  }).filter(Boolean);

  save();
  res.json(result);
});

app.post('/api/notes', auth, (req, res) => {
  const text = String(req.body.text || '').trim();

  if (!text) {
    return res.status(400).json({ error: 'Note matni bo‘sh bo‘lmasin.' });
  }

  if (text.length > 60) {
    return res.status(400).json({ error: 'Note 60 ta belgidan oshmasin.' });
  }

  db.notes ||= [];

  // Har bir foydalanuvchiga bittadan faol Note
  db.notes = db.notes.filter(n => n.userId !== req.user.id);

  const note = {
    id: uid(),
    userId: req.user.id,
    text,
    createdAt: Date.now()
  };

  db.notes.push(note);
  save();

  const result = {
    ...note,
    user: pub(req.user),
    mine: true
  };

  io.emit('notes-updated');

  res.json(result);
});

app.delete('/api/notes/:id', auth, (req, res) => {
  const note = db.notes.find(
    n => n.id === req.params.id && n.userId === req.user.id
  );

  if (!note) {
    return res.status(404).json({ error: 'Note topilmadi.' });
  }

  db.notes = db.notes.filter(n => n.id !== note.id);

  save();
  io.emit('notes-updated');

  res.json({ ok: true });
});


// STORIES — ODDIY VA VIP STORY

app.get('/api/stories', auth, (req, res) => {
  const cutoff = Date.now() - 86400000;

  db.stories = db.stories.filter(
    s => s.createdAt && s.createdAt > cutoff
  );

  const audioExtensions = [
    '.mp3', '.wav', '.ogg', '.m4a',
    '.aac', '.opus', '.flac'
  ];

  const stories = db.stories.map(s => {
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
      vip: !!s.vip,
      user: pub(user)
    };
  }).filter(Boolean).sort((a, b) => a.createdAt - b.createdAt);

  save();
  res.json(stories);
});

app.post('/api/stories', auth, (req, res) => {
  const url = String(req.body.url || '').trim();

  const type = ['image', 'video', 'audio'].includes(req.body.type)
    ? req.body.type
    : 'image';

  const vip = req.body.vip === true;

  // VIP Story uchun tasdiqlangan profil shart
  if (vip && !req.user.verified) {
    return res.status(403).json({
      error: 'VIP Story joylash uchun Verified Badge kerak.'
    });
  }

  if (!url.startsWith('/uploads/')) {
    return res.status(400).json({
      error: 'Story fayli noto‘g‘ri.'
    });
  }

  const filename = path.basename(url);

  if (!fs.existsSync(path.join(UP, filename))) {
    return res.status(404).json({
      error: 'Story fayli topilmadi.'
    });
  }

  const story = {
    id: uid(),
    userId: req.user.id,
    url: '/uploads/' + filename,
    type,
    vip,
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
    return res.status(400).json({ error: 'Eski parol noto‘g‘ri.' });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'Yangi parol kamida 6 ta belgi bo‘lsin.' });
  }

  req.user.password = hash(newPassword);
  save();
  res.json({ ok: true });
});

// ADMIN LOGIN

app.post('/api/admin/login', (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const adminPassword = String(process.env.ADMIN_PASSWORD || '');

  if (!adminPassword) {
    return res.status(500).json({ error: 'ADMIN_PASSWORD o‘rnatilmagan.' });
  }

  if (username !== 'admin' || password !== adminPassword) {
    return res.status(401).json({ error: 'Admin login yoki parol noto‘g‘ri.' });
  }

  const token = uid();
  adminSessions.add(token);
  res.json({ token, username: 'admin' });
});

app.post('/api/admin/logout', adminAuth, (req, res) => {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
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
    reports: db.reports.filter(r => !r.resolved).length
  });
});

// ADMIN USERS

app.get('/api/admin/users', adminAuth, (req, res) => {
  res.json(db.users.map(u => ({
    ...pub(u),
    banned: !!u.banned,
    online: isOnline(u.id)
  })));
});

// ADMIN POSTS

app.get('/api/admin/posts', adminAuth, (req, res) => {
  res.json(
    db.posts.slice()
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(postWithUser)
  );
});
function canViewUserPosts(viewerId, ownerId) {
  const owner = db.users.find(u => u.id === ownerId);

  if (!owner) return false;
  if (owner.id === viewerId) return true;
  if (!owner.privateAccount) return true;

  return (owner.followers || []).includes(viewerId);
}

function canViewPost(viewerId, post) {
  return canViewUserPosts(viewerId, post.userId);
}

// BAN / UNBAN

app.post('/api/admin/users/:id/ban', adminAuth, (req, res) => {
  const user = db.users.find(u => u.id === req.params.id);

  if (!user) return res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });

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

  adminLog(user.banned ? 'user-ban' : 'user-unban', user.id, user.username);
  save();

  res.json({ id: user.id, banned: !!user.banned });
});

// DELETE POST

app.delete('/api/admin/posts/:id', adminAuth, (req, res) => {
  const index = db.posts.findIndex(p => p.id === req.params.id);

  if (index < 0) return res.status(404).json({ error: 'Post topilmadi.' });

  adminLog('post-delete', db.posts[index].id, db.posts[index].caption || '');
  db.posts.splice(index, 1);
  save();

  res.json({ ok: true });
});

// VERIFIED USERS

app.post('/api/admin/users/:id/verified', adminAuth, (req, res) => {
  const user = db.users.find(u => u.id === req.params.id);

  if (!user) return res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });

  user.verified = !user.verified;
  adminLog('verification-toggle', user.id, user.username + ': ' + user.verified);
  save();

  res.json({ verified: user.verified });
});

// REPORTS

app.post('/api/reports', auth, (req, res) => {
  const targetType = String(req.body.targetType || '');
  const targetId = String(req.body.targetId || '');
  const reason = String(req.body.reason || '').trim().slice(0, 500);

  if (!['user', 'post'].includes(targetType) || !targetId || !reason) {
    return res.status(400).json({ error: 'Shikoyat ma’lumotlari to‘liq emas.' });
  }

  const exists = targetType === 'user'
    ? db.users.some(u => u.id === targetId)
    : db.posts.some(p => p.id === targetId);

  if (!exists) return res.status(404).json({ error: 'Obyekt topilmadi.' });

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

app.get('/api/admin/reports', adminAuth, (req, res) => {
  res.json(
    db.reports.slice().sort((a, b) => b.createdAt - a.createdAt)
  );
});

app.post('/api/admin/reports/:id/resolve', adminAuth, (req, res) => {
  const report = db.reports.find(r => r.id === req.params.id);

  if (!report) return res.status(404).json({ error: 'Shikoyat topilmadi.' });

  report.resolved = true;
  report.resolvedAt = Date.now();

  adminLog('report-resolve', report.id, report.reason || '');
  save();

  res.json({ ok: true });
});

// ADMIN UNIVERSAL SEARCH

app.get('/api/admin/search', adminAuth, (req, res) => {
  const q = String(req.query.q || '').toLowerCase().trim();

  if (!q) return res.json({ users: [], posts: [] });

  const users = db.users.filter(u =>
    u.username.toLowerCase().includes(q) ||
    (u.displayName || '').toLowerCase().includes(q) ||
    u.id.toLowerCase().includes(q)
  ).map(u => ({ ...pub(u), banned: !!u.banned }));

  const posts = db.posts.filter(p =>
    (p.caption || '').toLowerCase().includes(q) ||
    p.id.toLowerCase().includes(q)
  ).map(postWithUser);

  res.json({ users, posts });
});

// ANNOUNCEMENTS

app.get('/api/admin/announcements', adminAuth, (req, res) => {
  res.json(
    db.announcements.slice().sort((a, b) => b.createdAt - a.createdAt)
  );
});

app.post('/api/admin/announcements', adminAuth, (req, res) => {
  const text = String(req.body.text || '').trim().slice(0, 2000);

  if (!text) return res.status(400).json({ error: 'E’lon matni bo‘sh.' });

  if (db.settings.announcementEnabled === false) {
    return res.status(403).json({ error: 'E’lonlar o‘chirilgan.' });
  }

  const announcement = {
    id: uid(),
    text,
    createdAt: Date.now()
  };

  db.announcements.push(announcement);

  db.users.forEach(user => {
    const item = {
      id: uid(),
      userId: user.id,
      fromId: 'admin',
      type: 'announcement',
      text,
      read: false,
      createdAt: Date.now(),
      announcementId: announcement.id
    };

    db.notifications.push(item);
    io.to('user:' + user.id).emit('notification', item);
  });

  adminLog('announcement-create', announcement.id, text);
  save();

  res.json(announcement);
});

app.delete('/api/admin/announcements/:id', adminAuth, (req, res) => {
  const index = db.announcements.findIndex(a => a.id === req.params.id);

  if (index < 0) return res.status(404).json({ error: 'E’lon topilmadi.' });

  adminLog(
    'announcement-delete',
    db.announcements[index].id,
    db.announcements[index].text
  );

  db.announcements.splice(index, 1);
  save();

  res.json({ ok: true });
});

// PUBLIC SETTINGS

app.get('/api/settings', (req, res) => {
  res.json({
    banner: db.settings.banner || '',
    announcementEnabled: db.settings.announcementEnabled !== false
  });
});

// ADMIN SETTINGS

app.get('/api/admin/settings', adminAuth, (req, res) => {
  res.json(db.settings);
});

app.patch('/api/admin/settings', adminAuth, (req, res) => {
  if (typeof req.body.banner === 'string') {
    db.settings.banner = req.body.banner.slice(0, 2000);
  }

  if (typeof req.body.announcementEnabled === 'boolean') {
    db.settings.announcementEnabled = req.body.announcementEnabled;
  }

  adminLog('settings-update', '', JSON.stringify(db.settings));
  save();

  res.json(db.settings);
});

// ADMIN LOGS

app.get('/api/admin/logs', adminAuth, (req, res) => {
  res.json(
    db.adminLogs.slice().sort((a, b) => b.createdAt - a.createdAt)
  );
});

// ADMIN ANALYTICS

app.get('/api/admin/analytics', adminAuth, (req, res) => {
  const now = Date.now();

  function count(days, type) {
    const cutoff = now - days * 86400000;
    const items = type === 'users' ? db.users : db.posts;

    return items.filter(x => x.createdAt >= cutoff).length;
  }

  res.json({
    users: {
      daily: count(1, 'users'),
      weekly: count(7, 'users'),
      monthly: count(30, 'users')
    },
    posts: {
      daily: count(1, 'posts'),
      weekly: count(7, 'posts'),
      monthly: count(30, 'posts')
    }
  });
});

// SOCKET.IO

io.on('connection', socket => {

 // AUTH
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
      online: true,
      lastSeen: user.lastSeen || null
    });
  }

  if (typeof ack === 'function') {
    ack({ ok: true });
  }
});
 // PRIVATE MESSAGE
socket.on('private-message', payload => {
  if (!socket.userId) return;

  const to = String(payload?.to || '');
  const text = String(payload?.text || '').trim().slice(0, 3000);
  const postId = payload?.postId || null;
  const audioUrl = payload?.audioUrl || null;

  let attachment = null;

  const target = db.users.find(u => u.id === to);

  if (!target || to === socket.userId || target.banned) return;

  if (postId && !db.posts.some(p => p.id === postId)) return;

  if (audioUrl) {
    if (
      typeof audioUrl !== 'string' ||
      !audioUrl.startsWith('/uploads/') ||
      path.basename(audioUrl) !== audioUrl.slice('/uploads/'.length) ||
      !fs.existsSync(path.join(UP, path.basename(audioUrl)))
    ) return;
  }

  if (payload?.attachment) {
    const file = payload.attachment;

    if (
      typeof file.url !== 'string' ||
      !file.url.startsWith('/uploads/')
    ) return;

    const filename = path.basename(file.url);

    if (
      !filename ||
      filename !== file.url.slice('/uploads/'.length) ||
      !fs.existsSync(path.join(UP, filename))
    ) return;

    const stats = fs.statSync(path.join(UP, filename));

    if (!stats.isFile() || stats.size > 30 * 1024 * 1024) return;

    if (!allowedMimeTypes.includes(file.mimetype)) return;

    attachment = {
      url: '/uploads/' + filename,
      filename: path.basename(String(file.filename || 'Fayl')).slice(0, 150),
      mimetype: file.mimetype,
      size: stats.size
    };
  }

  if (!text && !postId && !audioUrl && !attachment) return;

  const message = {
    reactions: [],
    id: uid(),
    from: socket.userId,
    to,
    text,
    postId,
    audioUrl,
    attachment,
    read: false,
    createdAt: Date.now()
  };

  db.messages.push(message);
  save();

  io.to('user:' + socket.userId).emit('private-message', message);
  io.to('user:' + to).emit('private-message', message);

  const sender = db.users.find(u => u.id === socket.userId);

  notify(
    to,
    socket.userId,
    'message',
    '@' + (sender?.username || 'user') + ' sizga xabar yubordi.'
  );
});
  // MESSAGE REACTIONS
socket.on('message-reaction', payload => {
  if (!socket.userId) return;

  const messageId = String(payload?.messageId || '');
  const emoji = String(payload?.emoji || '');

  const allowed = ['❤️', '😂', '🔥', '👍', '😮', '😢'];

  if (!allowed.includes(emoji)) return;

  const message = db.messages.find(m => m.id === messageId);
  if (!message) return;

  if (
    message.from !== socket.userId &&
    message.to !== socket.userId
  ) return;

  message.reactions ||= [];

  const existing = message.reactions.find(
    r => r.userId === socket.userId
  );

  if (existing?.emoji === emoji) {
    message.reactions = message.reactions.filter(
      r => r.userId !== socket.userId
    );
  } else if (existing) {
    existing.emoji = emoji;
  } else {
    message.reactions.push({
      userId: socket.userId,
      emoji
    });
  }

  save();

  const update = {
    messageId: message.id,
    reactions: message.reactions
  };

  io.to('user:' + message.from)
    .emit('message-reaction-updated', update);

  io.to('user:' + message.to)
    .emit('message-reaction-updated', update);
});

  // EDIT PRIVATE MESSAGE
socket.on('edit-message', payload => {
  if (!socket.userId) return;

  const messageId = String(payload?.messageId || '');
  const newText = String(payload?.text || '').trim().slice(0, 3000);

  if (!messageId || !newText) return;

  const message = db.messages.find(m => m.id === messageId);

  if (!message) return;

  // Faqat xabar egasi tahrirlay oladi
  if (message.from !== socket.userId) return;

  // Faqat oddiy matnli xabarlar tahrirlanadi
 if (message.postId || message.audioUrl || message.attachment) return;

  message.text = newText;
  message.edited = true;
  message.editedAt = Date.now();

  save();

  const update = {
    messageId: message.id,
    text: message.text,
    edited: true,
    editedAt: message.editedAt
  };

  io.to('user:' + message.from)
    .emit('message-edited', update);

  io.to('user:' + message.to)
    .emit('message-edited', update);
});

  // GLOBAL MESSAGE
  socket.on('global-message', payload => {
    if (!socket.userId) return;

    const text = String(payload?.text || '').trim().slice(0, 1000);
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

  // CALL USER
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

    socket.emit('call-started', { callId, to, type });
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
    if (call.from !== socket.userId && call.to !== socket.userId) return;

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
  if (call) clearCall(call.callId, 'disconnected');

  const sockets = online.get(socket.userId);
  if (!sockets) return;

  sockets.delete(socket.id);

  if (sockets.size === 0) {
    online.delete(socket.userId);

    const user = db.users.find(u => u.id === socket.userId);

    if (user) {
      user.lastSeen = Date.now();
      save();
    }

    io.emit('presence', {
      id: socket.userId,
      online: false,
      lastSeen: user?.lastSeen || Date.now()
    });
  }
});

}); // io.on('connection') shu yerda yopiladi

// HOME
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// SERVER
server.listen(PORT, '0.0.0.0', () => {
  console.log('ROVAGRAM server ishga tushdi: ' + PORT);
});


