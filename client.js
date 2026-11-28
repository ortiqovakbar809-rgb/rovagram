
const $ = s => document.querySelector(s);
const token = () => localStorage.getItem('vyroToken');

let me = null, mode = 'login', socket = null, feedCache = [];
let globalSeen = new Set();

const api = async (url, opts = {}) => {
  opts.headers = {
    ...(opts.headers || {}),
    Authorization: 'Bearer ' + token(),
    ...(opts.body instanceof FormData ? {} : {'Content-Type':'application/json'})
  };

  const r = await fetch(url, opts);
  const d = await r.json();

  if (!r.ok) throw Error(d.error || 'Xatolik');
  return d;
};

const img = u => u || '/logo.png';

const esc = s => String(s ?? '').replace(/[&<>'"]/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[c]));

window.addEventListener('load', () => {
  setTimeout(() => {
    $('#loader')?.classList.add('done');
    setTimeout(() => $('#loader')?.remove(), 400);
    boot();
  }, 500);
});

// ================= TELEGRAM SIDEBAR FIX =================

function removeSidebarTelegram() {
  document.querySelectorAll('.sidebar a, .sidebar button').forEach(el => {
    const text = el.textContent.trim().toLowerCase();
    const href = el.getAttribute('href') || '';

    if (
      text === 'telegram' ||
      href.includes('t.me/rovagram_uz')
    ) {
      el.remove();
    }
  });
}

// Boshqa kod Telegram tugmasini keyinroq qo‘shsa ham olib tashlaydi
const sidebarObserver = new MutationObserver(() => {
  removeSidebarTelegram();
});

function startSidebarFix() {
  const sidebar = $('.sidebar');
  if (!sidebar) return;

  removeSidebarTelegram();

  sidebarObserver.observe(sidebar, {
    childList: true,
    subtree: true
  });
}

// ================= BOOT =================

async function boot() {
  if (!token()) return showAuth();

  try {
    me = await api('/api/me');
    showApp();

    socket = io();

    socket.on('connect', () => {
      socket.emit('auth', token(), r => {
        if (!r?.ok) {
          localStorage.removeItem('vyroToken');
          location.href = '/';
        }
      });
    });

    home();
  } catch {
    localStorage.removeItem('vyroToken');
    showAuth();
  }
}

// ================= AUTH =================

function showAuth() {
  $('#auth').hidden = false;
  $('#app').hidden = true;

  document.querySelectorAll('[data-tab]').forEach(b => {
    b.onclick = () => {
      mode = b.dataset.tab;

      document.querySelectorAll('[data-tab]').forEach(x => {
        x.classList.toggle('active', x === b);
      });
    };
  });

  $('#authForm').onsubmit = async e => {
    e.preventDefault();

    const f = new FormData(e.target);
    $('#authError').textContent = '';

    try {
      const r = await fetch('/api/' + mode, {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({
          username: f.get('username'),
          password: f.get('password')
        })
      });

      const d = await r.json();
      if (!r.ok) throw Error(d.error);

      localStorage.setItem('vyroToken', d.token);
      location.href = '/';
    } catch (x) {
      $('#authError').textContent = x.message;
    }
  };
}

// ================= SHOW APP =================

function showApp() {
  $('#auth').hidden = true;
  $('#app').hidden = false;

  $('#myName').textContent = '@' + me.username;
  $('#myAvatar').src = img(me.avatar);

  document.querySelectorAll('[data-view]').forEach(b => {
    b.onclick = () => {
      document.querySelectorAll('[data-view]').forEach(x => {
        x.classList.toggle('active', x === b);
      });

      ({
        home,
        search: people,
        chats,
        global: globalChat,
        profile: myProfileView
      })[b.dataset.view]();
    };
  });

  $('#topProfile').onclick = myProfileView;

  const saved = localStorage.getItem('rovagramTheme');
  if (saved === 'light') document.body.classList.add('light');

  // Eski Telegram menyusini olib tashlash
  startSidebarFix();

  // POST JOYLASH TUGMASI
  if (!$('#createPostNav')) {
    const createBtn = document.createElement('button');
    createBtn.className = 'nav';
    createBtn.id = 'createPostNav';
    createBtn.innerHTML = '<span class="nav-symbol">＋</span><span>Post joylash</span>';

    createBtn.onclick = () => {
      document.querySelectorAll('[data-view]').forEach(x => x.classList.remove('active'));
      createPost();
    };

    $('.sidebar').appendChild(createBtn);
  }

  removeSidebarTelegram();
}

function title(t) {
  $('#pageTitle').textContent = t;
}

// ================= HOME =================

function home() {
  title('Bosh sahifa');

  $('#view').innerHTML = `
    <div class="stories-wrap">
      <div class="stories" id="stories"></div>
      <button class="small-btn story-add" id="addStory">＋ Story</button>
    </div>
    <div id="storyViewer" class="story-viewer" hidden></div>
    <div class="feed" id="feed">
      <div class="empty">Postlar yuklanmoqda...</div>
    </div>
  `;

  loadStories();
  loadFeed();
  $('#addStory').onclick = addStory;
}

async function loadStories() {
  try {
    const list = await api('/api/stories');
    const own = {id:'own', user:me, own:true};

    $('#stories').innerHTML = [own, ...list].map(s => `
      <button class="story" data-story="${s.id}" data-own="${s.own ? '1' : '0'}">
        <span class="story-ring">
          <img src="${esc(img(s.user.avatar))}">
        </span>
        <small>${s.own ? 'Story qo‘shish' : esc(s.user.username)}</small>
      </button>
    `).join('');

    $('#stories').querySelectorAll('[data-story]').forEach(b => {
      b.onclick = () => b.dataset.own === '1'
        ? addStory()
        : viewStory(list.find(x => x.id === b.dataset.story));
    });
  } catch {}
}

async function addStory() {
  const f = document.createElement('input');
  f.type = 'file';
  f.accept = 'image/*,video/*';

  f.onchange = async () => {
    const file = f.files[0];
    if (!file) return;

    try {
      const fd = new FormData();
      fd.append('media', file);

      const up = await api('/api/upload', {
        method: 'POST',
        body: fd
      });

      await api('/api/stories', {
        method: 'POST',
        body: JSON.stringify({
          url: up.url,
          type: up.mimetype.startsWith('video') ? 'video' : 'image'
        })
      });

      loadStories();
    } catch (e) {
      alert(e.message);
    }
  };

  f.click();
}

function viewStory(s) {
  if (!s) return;

  const v = $('#storyViewer');
  v.hidden = false;

  v.innerHTML = `
    <div class="story-back" data-close></div>
    <section class="story-box">
      <button class="modal-close" data-close>×</button>
      <div class="story-user">
        <img src="${esc(img(s.user.avatar))}">
        <b>@${esc(s.user.username)}</b>
      </div>
      ${s.type === 'video'
        ? `<video src="${esc(s.url)}" autoplay controls></video>`
        : `<img src="${esc(s.url)}">`}
      <small>24 soatlik story</small>
    </section>
  `;

  v.querySelectorAll('[data-close]').forEach(x => {
    x.onclick = () => v.hidden = true;
  });
}

// ================= FEED =================

async function loadFeed() {
  try {
    feedCache = await api('/api/feed');

    const f = $('#feed');
    if (!f) return;

    f.innerHTML = feedCache.map(postHTML).join('') ||
      '<div class="empty panel">Hozircha postlar yo‘q. Post joylang!</div>';

    f.querySelectorAll('[data-like]').forEach(b => {
      b.onclick = async () => {
        await api('/api/posts/' + b.dataset.like + '/like', {method:'POST'});
        loadFeed();
      };
    });

    f.querySelectorAll('[data-comment]').forEach(b => {
      b.onclick = () => commentPost(b.dataset.comment);
    });

    f.querySelectorAll('[data-share]').forEach(b => {
      b.onclick = () => sharePost(b.dataset.share);
    });

    f.querySelectorAll('[data-user]').forEach(b => {
      b.onclick = () => location.href = '/profile.html?id=' + b.dataset.user;
    });
  } catch (e) {
    if ($('#feed')) $('#feed').innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

function postHTML(p) {
  const media = p.type === 'video'
    ? `<video class="feed-media" src="${esc(p.url)}" controls playsinline></video>`
    : `<img class="feed-media" src="${esc(p.url)}" loading="lazy">`;

  return `
    <article class="feed-card panel">
      <button class="feed-author" data-user="${p.user.id}">
        <img src="${esc(img(p.user.avatar))}">
        <span>
          <b>${esc(p.user.displayName || p.user.username)}</b>
          <small>@${esc(p.user.username)}</small>
        </span>
      </button>
      ${media}
      <p class="caption">${esc(p.caption || '')}</p>
      <div class="feed-actions">
        <button class="small-btn" data-like="${p.id}">♥ ${p.likes.length}</button>
        <button class="small-btn" data-comment="${p.id}">Comment · ${p.comments.length}</button>
        <button class="small-btn" data-share="${p.id}">↗ Uzatish</button>
      </div>
    </article>
  `;
}

async function commentPost(id) {
  const text = prompt('Izoh:');
  if (!text?.trim()) return;

  try {
    await api('/api/posts/' + id + '/comments', {
      method: 'POST',
      body: JSON.stringify({text})
    });
    loadFeed();
  } catch (e) {
    alert(e.message);
  }
}

async function sharePost(id) {
  try {
    const users = await api('/api/users');
    const names = users.map(u => '@' + u.username).join(', ');
    const who = prompt('Postni qaysi nikga yuboramiz?\n' + names);
    if (!who) return;

    const u = users.find(x =>
      x.username.toLowerCase() === who.replace(/^@/, '').toLowerCase()
    );

    if (!u) {
      alert('Nik topilmadi');
      return;
    }

    location.href = '/chat.html?with=' + u.id + '&share=' + id;
  } catch (e) {
    alert(e.message);
  }
}

// ================= CREATE POST =================

function createPost() {
  title('Post joylash');

  $('#view').innerHTML = `
    <div class="panel" style="max-width:550px;margin:auto;padding:22px;border-radius:22px">
      <h2 style="margin-top:0">＋ Yangi post</h2>
      <input id="postMedia" type="file" accept="image/*,video/*" style="width:100%">
      <div id="postPreview" style="margin-top:15px"></div>
      <textarea id="postCaption" maxlength="500"
        placeholder="Nimalar bilan bo‘lishmoqchisiz?"
        style="width:100%;min-height:120px;margin-top:16px;padding:14px;border-radius:15px;resize:vertical"></textarea>
      <button class="primary" id="publishPost" style="width:100%;margin-top:15px">
        Postni joylash
      </button>
      <p id="postStatus"></p>
    </div>
  `;

  const media = $('#postMedia');
  const preview = $('#postPreview');
  const publish = $('#publishPost');
  const status = $('#postStatus');

  media.onchange = () => {
    const file = media.files[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    preview.innerHTML = '';

    if (file.type.startsWith('video/')) {
      const video = document.createElement('video');
      video.src = url;
      video.controls = true;
      video.style.cssText = 'width:100%;max-height:400px;border-radius:15px';
      preview.appendChild(video);
    } else {
      const image = document.createElement('img');
      image.src = url;
      image.style.cssText = 'width:100%;max-height:400px;object-fit:contain;border-radius:15px';
      preview.appendChild(image);
    }
  };

  publish.onclick = async () => {
    const file = media.files[0];

    if (!file) {
      status.textContent = 'Rasm yoki video tanlang';
      return;
    }

    publish.disabled = true;
    status.textContent = 'Yuklanmoqda...';

    try {
      const fd = new FormData();
      fd.append('media', file);

      const up = await api('/api/upload', {
        method: 'POST',
        body: fd
      });

      await api('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          url: up.url,
          caption: $('#postCaption').value,
          type: up.mimetype.startsWith('video/') ? 'video' : 'image'
        })
      });

      status.textContent = 'Post muvaffaqiyatli joylandi!';

      document.querySelectorAll('[data-view]').forEach(b => {
        b.classList.toggle('active', b.dataset.view === 'home');
      });

      home();
    } catch (e) {
      status.textContent = e.message;
    } finally {
      publish.disabled = false;
    }
  };
}

// ================= SEARCH =================

function search() {
  people();
}

function people() {
  title('Qidiruv');

  $('#view').innerHTML = `
    <input class="search" id="searchUsers" placeholder="Nik yoki ism qidirish...">
    <div class="grid" id="peopleGrid" style="margin-top:18px"></div>
  `;

  loadUsers();
  $('#searchUsers').oninput = e => loadUsers(e.target.value);
}

async function loadUsers(q = '') {
  try {
    const users = await api('/api/users?q=' + encodeURIComponent(q));

    $('#peopleGrid').innerHTML = users.map(u => `
      <article class="user-card">
        <img class="avatar" src="${esc(img(u.avatar))}">
        <div class="meta">
          <b>${esc(u.displayName)}</b>
          <span class="muted">@${esc(u.username)}</span>
        </div>
        <button class="small-btn" onclick="location.href='/profile.html?id=${u.id}'">Profil</button>
      </article>
    `).join('') || '<div class="empty">Foydalanuvchi topilmadi</div>';
  } catch (e) {
    $('#peopleGrid').textContent = e.message;
  }
}

// ================= CHATS =================

async function chats() {
  title('Chatlar');

  $('#view').innerHTML = `
    <div id="chatList" class="chat-list">
      <div class="empty">Chatlar yuklanmoqda...</div>
    </div>
  `;

  try {
    const list = await api('/api/chats');

    $('#chatList').innerHTML = list.map(x => `
      <a class="chat-item" href="/chat.html?with=${x.user.id}">
        <img src="${esc(img(x.user.avatar))}">
        <span>
          <b>${esc(x.user.displayName)}</b>
          <small>@${esc(x.user.username)}</small>
          <p>${esc(x.last?.text || '')}</p>
        </span>
      </a>
    `).join('') || '<div class="empty">Hali shaxsiy chat yo‘q</div>';
  } catch (e) {
    $('#chatList').textContent = e.message;
  }
}

// ================= GLOBAL CHAT =================

function globalChat() {
  title('Global chat');

  globalSeen = new Set();

  $('#view').innerHTML = `
    <div class="chat-shell" style="display:flex;flex-direction:column;height:calc(100dvh - 150px);min-height:400px">
      <div class="chat-head">ROVAGRAM Global</div>
      <div id="globalStatus" class="muted" style="padding:8px 14px">Ulanmoqda...</div>
      <div class="messages" id="globalMessages" style="flex:1;overflow:auto;display:flex;flex-direction:column;gap:14px;padding:16px"></div>
      <form class="composer" id="globalForm">
        <input id="globalInput" placeholder="Global chatga yozing..." maxlength="2000" autocomplete="off">
        <button class="primary" id="globalSend">➤</button>
      </form>
    </div>
  `;

  const status = $('#globalStatus');
  const send = $('#globalSend');
  const box = $('#globalMessages');

  if (!socket) return;

  socket.off('global-message', addGlobal);
  socket.on('global-message', addGlobal);

  socket.off('connect', globalConnected);
  socket.on('connect', globalConnected);

  function globalConnected() {
    socket.emit('auth', token(), r => {
      if (r?.ok) {
        status.textContent = '● Online';
        send.disabled = false;
      } else {
        status.textContent = 'Qayta login qiling';
        send.disabled = true;
      }
    });
  }

  if (socket.connected) globalConnected();

  api('/api/global').then(ms => {
    box.innerHTML = '';
    globalSeen.clear();
    ms.forEach(addGlobal);
  }).catch(e => status.textContent = e.message);

  $('#globalForm').onsubmit = e => {
    e.preventDefault();

    const input = $('#globalInput');
    const value = input.value.trim();
    if (!value) return;

    send.disabled = true;

    socket.emit('global-message', value, r => {
      send.disabled = false;

      if (r?.ok) {
        input.value = '';
        input.focus();
      } else {
        status.textContent = r?.error || 'Xatolik';
      }
    });
  };
}

function addGlobal(m) {
  const box = $('#globalMessages');
  if (!box || !m.user) return;

  if (m.id && globalSeen.has(m.id)) return;
  if (m.id) globalSeen.add(m.id);

  const mine = m.user.id === me.id;
  const row = document.createElement('div');

  row.className = 'global-row';
  row.style.cssText = `
    display:flex;
    align-items:flex-end;
    gap:9px;
    max-width:100%;
    ${mine ? 'justify-content:flex-end;' : 'justify-content:flex-start;'}
  `;

  const profile = '/profile.html?id=' + encodeURIComponent(m.user.id);

  const avatar = document.createElement('a');
  avatar.href = profile;
  avatar.style.cssText = 'flex-shrink:0;text-decoration:none';

  if (m.user.avatar) {
    const im = document.createElement('img');
    im.src = m.user.avatar;
    im.style.cssText = 'width:38px;height:38px;border-radius:50%;object-fit:cover';
    avatar.appendChild(im);
  } else {
    const fallback = document.createElement('div');
    fallback.textContent = (m.user.displayName || m.user.username || '?').charAt(0).toUpperCase();
    fallback.style.cssText = 'width:38px;height:38px;border-radius:50%;background:#292438;color:#c4b5fd;display:flex;align-items:center;justify-content:center;font-weight:bold';
    avatar.appendChild(fallback);
  }

  const content = document.createElement('div');
  content.style.cssText = 'max-width:min(75%,450px);min-width:0';

  const name = document.createElement('a');
  name.href = profile;
  name.textContent = (m.user.displayName || m.user.username) + ' (@' + m.user.username + ')';
  name.style.cssText = 'display:block;font-size:12px;color:#b9a0ff;text-decoration:none;margin:0 4px 5px';

  const bubble = document.createElement('div');
  bubble.textContent = m.text;
  bubble.style.cssText = `
    padding:12px 15px;
    border-radius:18px;
    word-break:break-word;
    white-space:pre-wrap;
    color:inherit;
    background:${mine ? '#7449bd' : 'var(--panel,#20202b)'};
  `;

  const time = document.createElement('small');
  time.textContent = new Date(m.createdAt).toLocaleTimeString('uz-UZ', {
    hour:'2-digit',
    minute:'2-digit'
  });
  time.style.cssText = 'display:block;opacity:.6;font-size:10px;margin:5px 4px';

  content.append(name, bubble, time);

  if (mine) row.append(content, avatar);
  else row.append(avatar, content);

  box.appendChild(row);
  box.scrollTop = box.scrollHeight;
}

// ================= PROFILE =================

function myProfileView() {
  location.href = '/profile.html?id=' + me.id;
}
