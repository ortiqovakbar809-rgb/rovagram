
const $ = s => document.querySelector(s);
const token = () => localStorage.getItem('vyroToken');

let me = null;
let socket = null;
let feedCache = [];
let globalSeen = new Set();
let storiesCache = [];
let notificationCache = [];
let currentView = 'home';

const api = async (url, opts = {}) => {
  const headers = {
    ...(opts.headers || {}),
    Authorization: 'Bearer ' + token()
  };

  if (!(opts.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(url, { ...opts, headers });
  const data = await response.json();

  if (!response.ok) throw Error(data.error || 'Xatolik yuz berdi');
  return data;
};

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c]));

const avatar = user => esc(user?.avatar || '/logo.png');
const username = user => esc(user?.username || 'user');
const displayName = user => esc(user?.displayName || user?.username || 'User');

const time = date => new Date(date).toLocaleTimeString('uz-UZ', {
  hour: '2-digit',
  minute: '2-digit'
});

function toast(message) {
  let el = $('#rvToast');

  if (!el) {
    el = document.createElement('div');
    el.id = 'rvToast';
    el.style.cssText = `
      position:fixed;bottom:25px;left:50%;transform:translateX(-50%);
      z-index:9999;background:#25213a;border:1px solid #8064c7;
      color:white;padding:13px 20px;border-radius:13px;
      box-shadow:0 10px 35px #0009;font-size:13px;
    `;
    document.body.append(el);
  }

  el.textContent = message;
  el.hidden = false;
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.hidden = true, 2600);
}

function addExtraNavigation() {
  const sidebar = $('.sidebar');
  if (!sidebar) return;

  if (!$('[data-view="reels"]')) {
    const btn = document.createElement('button');
    btn.className = 'nav';
    btn.dataset.view = 'reels';
    btn.innerHTML = '<span class="nav-symbol">▶</span><span>Reels</span>';
    sidebar.append(btn);
  }

  if (!$('[data-view="notifications"]')) {
    const btn = document.createElement('button');
    btn.className = 'nav';
    btn.dataset.view = 'notifications';
    btn.innerHTML = `
      <span class="nav-symbol">♧</span>
      <span>Bildirishnomalar</span>
      <b id="notificationBadge" hidden></b>
    `;
    sidebar.append(btn);
  }

  if (!$('.telegram-nav')) {
    const link = document.createElement('a');
    link.className = 'nav telegram-nav';
    link.href = 'https://t.me/rovagram_uz';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.innerHTML = '<span class="nav-symbol">✈</span><span>Telegram</span>';
    sidebar.append(link);
  }

  if (!$('#createPostNav')) {
    const btn = document.createElement('button');
    btn.id = 'createPostNav';
    btn.className = 'nav';
    btn.innerHTML = '<span class="nav-symbol">＋</span><span>Post joylash</span>';
    btn.onclick = createPost;
    sidebar.append(btn);
  }
}

function setTitle(title) {
  if ($('#pageTitle')) $('#pageTitle').textContent = title;
}

function setActive(view) {
  document.querySelectorAll('.nav[data-view]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
}

function showAuth() {
  $('#loader')?.classList.add('done');
  if ($('#auth')) $('#auth').hidden = false;
  if ($('#app')) $('#app').hidden = true;

  const form = $('#authForm');
  if (!form || form.dataset.bound) return;
  form.dataset.bound = '1';

  let mode = 'login';

  document.querySelectorAll('[data-tab]').forEach(btn => {
    btn.onclick = () => {
      mode = btn.dataset.tab;
      document.querySelectorAll('[data-tab]').forEach(b =>
        b.classList.toggle('active', b === btn)
      );
      form.querySelector('button').textContent =
        mode === 'login' ? 'Davom etish' : 'Hisob yaratish';
    };
  });

  form.onsubmit = async e => {
    e.preventDefault();
    const username = form.username.value.trim();
    const password = form.password.value;
    const error = $('#authError');

    if (error) error.textContent = '';

    try {
      const result = await fetch('/api/' + mode, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });

      const data = await result.json();
      if (!result.ok) throw Error(data.error || 'Xatolik');

      localStorage.setItem('vyroToken', data.token);
      location.reload();
    } catch (err) {
      if (error) error.textContent = err.message;
    }
  };
}

function showApp() {
  $('#loader')?.classList.add('done');
  if ($('#auth')) $('#auth').hidden = true;
  if ($('#app')) $('#app').hidden = false;

  if ($('#myAvatar')) $('#myAvatar').src = avatar(me);
  if ($('#myName')) $('#myName').textContent = me.displayName || me.username;

  $('#topProfile')?.addEventListener('click', myProfileView);

  addExtraNavigation();

  document.querySelectorAll('[data-view]').forEach(btn => {
    btn.onclick = () => openView(btn.dataset.view);
  });

  const savedTheme = localStorage.getItem('rovagramTheme');
  if (savedTheme === 'light') document.body.classList.add('light');

  openView('home');
}

async function boot() {
  if (!token()) return showAuth();

  try {
    me = await api('/api/me');
    showApp();

    socket = io();

    socket.on('connect', () => {
      socket.emit('auth', token(), result => {
        if (!result?.ok) {
          toast('Sessiya tugagan. Qayta kiring.');
          localStorage.removeItem('vyroToken');
          setTimeout(() => location.reload(), 1000);
        }
      });
    });

    socket.on('presence', data => {
      document.querySelectorAll(`[data-user-online="${data.id}"]`).forEach(el => {
        el.classList.toggle('is-online', !!data.online);
        el.title = data.online ? 'Online' : 'Offline';
      });

      if (currentView === 'chats') chats();
    });

    socket.on('notification', item => {
      notificationCache.unshift(item);
      updateNotificationBadge();
      toast(item.text || 'Yangi bildirishnoma');

      if (currentView === 'notifications') notifications();
    });

    socket.on('private-message', message => {
      if (currentView === 'chats') chats();
    });

    socket.on('global-message', message => {
      if (currentView === 'global') addGlobal(message);
    });

    await loadNotificationCount();
  } catch (e) {
    localStorage.removeItem('vyroToken');
    showAuth();
  }
}

async function openView(view) {
  currentView = view;
  setActive(view);

  const viewEl = $('#view');
  if (!viewEl) return;

  viewEl.innerHTML = '<div class="empty">Yuklanmoqda...</div>';

  const titles = {
    home: 'Bosh sahifa',
    search: 'Qidiruv',
    chats: 'Chatlar',
    global: 'Global chat',
    profile: 'Profil',
    reels: 'ROVAGRAM Reels',
    notifications: 'Bildirishnomalar'
  };

  setTitle(titles[view] || 'ROVAGRAM');

  try {
    if (view === 'home') await home();
    else if (view === 'search') people();
    else if (view === 'chats') await chats();
    else if (view === 'global') await globalChat();
    else if (view === 'profile') myProfileView();
    else if (view === 'reels') await reels();
    else if (view === 'notifications') await notifications();
  } catch (e) {
    viewEl.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

// HOME AND STORIES

async function home() {
  const view = $('#view');

  view.innerHTML = `
    <div class="stories-wrap">
      <div class="stories" id="stories">
        <div class="empty">Stories yuklanmoqda...</div>
      </div>
    </div>
    <div class="feed" id="feed">
      <div class="empty">Postlar yuklanmoqda...</div>
    </div>
  `;

  await Promise.all([loadStories(), loadFeed()]);
}

async function loadStories() {
  const stories = await api('/api/stories');
  storiesCache = stories;

  const el = $('#stories');
  if (!el) return;

  el.innerHTML = `
    <button class="story" onclick="addStory()">
      <span class="story-ring"><img src="${avatar(me)}"></span>
      <small>＋ Story</small>
    </button>
    ${stories.map(s => `
      <button class="story" onclick="viewStory('${s.id}')">
        <span class="story-ring">
          <img src="${avatar(s.user)}">
        </span>
        <small>${username(s.user)}</small>
      </button>
    `).join('')}
  `;
}

async function addStory() {
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = 'image/*,video/*';

  file.onchange = async () => {
    const selected = file.files[0];
    if (!selected) return;

    try {
      const data = new FormData();
      data.append('media', selected);

      const uploaded = await api('/api/upload', {
        method: 'POST',
        body: data
      });

      await api('/api/stories', {
        method: 'POST',
        body: JSON.stringify({
          url: uploaded.url,
          type: selected.type.startsWith('video/') ? 'video' : 'image'
        })
      });

      toast('Story joylandi!');
      await loadStories();
    } catch (e) {
      toast(e.message);
    }
  };

  file.click();
}

function viewStory(id) {
  const story = storiesCache.find(s => s.id === id);
  if (!story) return;

  const media = story.type === 'video'
    ? `<video src="${esc(story.url)}" controls autoplay></video>`
    : `<img src="${esc(story.url)}">`;

  const modal = document.createElement('div');
  modal.className = 'story-viewer';
  modal.innerHTML = `
    <div class="story-back"></div>
    <div class="story-box">
      <div class="story-user">
        <img src="${avatar(story.user)}">
        <b>${username(story.user)}</b>
        <button class="modal-close">×</button>
      </div>
      ${media}
      <small>${time(story.createdAt)}</small>
    </div>
  `;

  document.body.append(modal);
  modal.querySelector('.story-back').onclick = () => modal.remove();
  modal.querySelector('.modal-close').onclick = () => modal.remove();
}

// FEED

async function loadFeed() {
  feedCache = await api('/api/feed');
  renderFeed();
}

function renderFeed() {
  const el = $('#feed');
  if (!el) return;

  if (!feedCache.length) {
    el.innerHTML = '<div class="empty">Hali postlar yo‘q. Birinchi postni joylang!</div>';
    return;
  }

  el.innerHTML = feedCache.map(postHTML).join('');
}

function postHTML(post) {
  const media = post.type === 'video'
    ? `<video class="feed-media" src="${esc(post.url)}" controls playsinline></video>`
    : `<img class="feed-media" src="${esc(post.url)}" loading="lazy">`;

  const liked = (post.likes || []).includes(me.id);

  return `
    <article class="post-card feed-card">
      <button class="feed-author" onclick="openProfile('${post.userId}')">
        <img src="${avatar(post.user)}">
        <span>
          <b>${displayName(post.user)}</b>
          <small>@${username(post.user)}</small>
        </span>
      </button>
      ${media}
      ${post.caption ? `<p class="caption">${esc(post.caption)}</p>` : ''}
      <div class="feed-actions">
        <button class="small-btn" onclick="likePost('${post.id}')">
          ${liked ? '♥' : '♡'} ${post.likes?.length || 0}
        </button>
        <button class="small-btn" onclick="commentPost('${post.id}')">
          ◌ Izoh ${post.comments?.length || 0}
        </button>
        <button class="small-btn" onclick="sharePost('${post.id}')">↗ Ulashish</button>
      </div>
    </article>
  `;
}

async function likePost(id) {
  try {
    await api('/api/posts/' + id + '/like', { method: 'POST' });
    await loadFeed();
  } catch (e) {
    toast(e.message);
  }
}

async function commentPost(id) {
  const text = prompt('Izohingizni yozing:');
  if (!text?.trim()) return;

  try {
    await api('/api/posts/' + id + '/comments', {
      method: 'POST',
      body: JSON.stringify({ text })
    });

    toast('Izoh yuborildi!');
    await loadFeed();
  } catch (e) {
    toast(e.message);
  }
}

// CREATE POST

async function createPost() {
  const modal = document.createElement('div');
  modal.className = 'post-modal';
  modal.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="post-dialog" style="display:block;width:min(500px,95vw);padding:25px">
      <button class="modal-close">×</button>
      <h2>Yangi post</h2>
      <p class="muted">Rasm yoki video joylang</p>
      <input id="newPostFile" type="file" accept="image/*,video/*">
      <div id="newPostPreview" style="margin:15px 0"></div>
      <textarea id="newPostCaption" placeholder="Post haqida..." rows="4"
        style="width:100%;padding:13px;background:#090b14;color:white;border:1px solid var(--line);border-radius:12px"></textarea>
      <button class="primary" id="publishPost" style="width:100%;margin-top:15px">
        Postni joylash
      </button>
    </div>
  `;

  document.body.append(modal);

  const close = () => modal.remove();
  modal.querySelector('.modal-backdrop').onclick = close;
  modal.querySelector('.modal-close').onclick = close;

  const input = $('#newPostFile');
  input.onchange = () => {
    const file = input.files[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    $('#newPostPreview').innerHTML = file.type.startsWith('video/')
      ? `<video src="${url}" controls style="width:100%;max-height:250px"></video>`
      : `<img src="${url}" style="width:100%;max-height:250px;object-fit:contain">`;
  };

  $('#publishPost').onclick = async () => {
    const file = input.files[0];
    if (!file) return toast('Avval rasm yoki video tanlang.');

    const button = $('#publishPost');
    button.disabled = true;
    button.textContent = 'Yuklanmoqda...';

    try {
      const form = new FormData();
      form.append('media', file);

      const uploaded = await api('/api/upload', {
        method: 'POST',
        body: form
      });

      await api('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          url: uploaded.url,
          caption: $('#newPostCaption').value,
          type: file.type.startsWith('video/') ? 'video' : 'image'
        })
      });

      close();
      toast('Post muvaffaqiyatli joylandi!');
      openView('home');
    } catch (e) {
      button.disabled = false;
      button.textContent = 'Postni joylash';
      toast(e.message);
    }
  };
}

// SEARCH PEOPLE

function people() {
  $('#view').innerHTML = `
    <input class="search" id="peopleSearch" placeholder="Nickname yoki ism qidiring...">
    <div class="grid" id="peopleResults" style="margin-top:20px"></div>
  `;

  const input = $('#peopleSearch');
  let timer;

  const search = async () => {
    try {
      const users = await api('/api/users?q=' + encodeURIComponent(input.value));
      $('#peopleResults').innerHTML = users.map(user => `
        <div class="user-card">
          <img class="avatar" src="${avatar(user)}">
          <div class="meta">
            <b>${displayName(user)}</b>
            <div class="muted">@${username(user)}</div>
            <div class="muted">${user.online ? '● Online' : 'Offline'}</div>
          </div>
          <button class="small-btn" onclick="openProfile('${user.id}')">Ko‘rish</button>
        </div>
      `).join('') || '<div class="empty">Foydalanuvchi topilmadi.</div>';
    } catch (e) {
      toast(e.message);
    }
  };

  input.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(search, 250);
  };

  search();
}

// CHATS

async function chats() {
  const list = await api('/api/chats');

  $('#view').innerHTML = `
    <div class="chat-list">
      ${list.map(user => `
        <a class="chat-item" href="/chat.html?with=${encodeURIComponent(user.id)}">
          <div style="position:relative">
            <img src="${avatar(user)}">
            <i data-user-online="${user.id}"
              class="${user.online ? 'is-online' : ''}"
              style="position:absolute;right:0;bottom:2px;width:12px;height:12px;border-radius:50%;background:${user.online ? '#35d68a' : '#777'};border:2px solid #111321"></i>
          </div>
          <span style="flex:1">
            <b>${displayName(user)}</b>
            <small>@${username(user)}</small>
            <p>${esc(user.lastMessage?.text || (user.lastMessage?.postId ? '📷 Post' : user.lastMessage?.audioUrl ? '🎤 Ovozli xabar' : 'Xabar'))}</p>
          </span>
          ${user.unread ? `<b style="background:#895cff;border-radius:20px;padding:5px 9px">${user.unread}</b>` : ''}
        </a>
      `).join('') || '<div class="empty">Hozircha chatlar yo‘q. Qidiruvdan odam toping.</div>'}
    </div>
  `;
}

// GLOBAL CHAT

async function globalChat() {
  const messages = await api('/api/global');

  globalSeen = new Set();
  $('#view').innerHTML = `
    <div class="panel" style="max-width:800px;margin:auto">
      <h3>◎ Global chat</h3>
      <div id="globalMessages" style="height:55vh;overflow:auto;display:flex;flex-direction:column;gap:12px;margin:15px 0"></div>
      <form id="globalForm" class="composer">
        <input id="globalInput" placeholder="Hammaga xabar yozing..." autocomplete="off">
        <button class="primary">Yuborish</button>
      </form>
    </div>
  `;

  messages.forEach(addGlobal);

  $('#globalForm').onsubmit = e => {
    e.preventDefault();
    const text = $('#globalInput').value.trim();
    if (!text) return;

    socket?.emit('global-message', { text });
    $('#globalInput').value = '';
  };
}

function addGlobal(message) {
  if (globalSeen.has(message.id)) return;
  globalSeen.add(message.id);

  const list = $('#globalMessages');
  if (!list) return;

  const mine = message.userId === me.id;
  const row = document.createElement('div');

  row.style.cssText = `
    display:flex;gap:9px;align-items:flex-start;
    align-self:${mine ? 'flex-end' : 'flex-start'};
    max-width:90%;
  `;

  row.innerHTML = `
    ${!mine ? `<img src="${avatar(message)}" style="width:34px;height:34px;border-radius:50%;object-fit:cover">` : ''}
    <div class="bubble ${mine ? 'mine' : ''}">
      ${!mine ? `<button class="global-name" onclick="openProfile('${message.userId}')">@${username(message)}</button>` : ''}
      <div>${esc(message.text)}</div>
      <small>${time(message.createdAt)}</small>
    </div>
  `;

  list.append(row);
  list.scrollTop = list.scrollHeight;
}

// REELS

async function reels() {
  const posts = await api('/api/reels');

  $('#view').innerHTML = `
    <div class="reels-feed">
      ${posts.map(post => `
        <article class="reel-card">
          <video src="${esc(post.url)}" controls playsinline loop preload="metadata"></video>
          <div class="reel-info">
            <button class="feed-author" onclick="openProfile('${post.userId}')">
              <img src="${avatar(post.user)}">
              <span><b>@${username(post.user)}</b></span>
            </button>
            <p>${esc(post.caption || '')}</p>
            <div class="feed-actions">
              <button class="small-btn" onclick="likePost('${post.id}')">
                ♡ ${post.likes?.length || 0}
              </button>
              <button class="small-btn" onclick="commentPost('${post.id}')">
                ◌ Izoh
              </button>
              <button class="small-btn" onclick="sharePost('${post.id}')">
                ↗ Ulashish
              </button>
            </div>
          </div>
        </article>
      `).join('') || '<div class="empty">Hozircha Reels videolari yo‘q.</div>'}
    </div>
  `;
}

// SHARE REEL / POST

async function sharePost(postId) {
  try {
    const contacts = await api('/api/chats');

    const modal = document.createElement('div');
    modal.className = 'post-modal';

    modal.innerHTML = `
      <div class="modal-backdrop"></div>
      <div class="post-dialog" style="display:block;width:min(480px,95vw);padding:22px">
        <button class="modal-close">×</button>
        <h2>Postni ulashish</h2>
        <p class="muted">Yuborish uchun chatni tanlang</p>
        <div class="chat-list" id="shareContacts" style="max-height:55vh;overflow:auto">
          ${contacts.map(user => `
            <button class="chat-item" data-share-user="${user.id}" style="width:100%;text-align:left;color:inherit;cursor:pointer">
              <img src="${avatar(user)}">
              <span style="flex:1">
                <b>${displayName(user)}</b>
                <small>@${username(user)}</small>
              </span>
              <span>➤</span>
            </button>
          `).join('') || '<div class="empty">Hali yozishgan odamlaringiz yo‘q.</div>'}
        </div>
      </div>
    `;

    document.body.append(modal);

    const close = () => modal.remove();
    modal.querySelector('.modal-backdrop').onclick = close;
    modal.querySelector('.modal-close').onclick = close;

    modal.querySelectorAll('[data-share-user]').forEach(btn => {
      btn.onclick = () => {
        const to = btn.dataset.shareUser;
        const target = contacts.find(u => u.id === to);

        if (!target) return;

        location.href =
          '/chat.html?with=' + encodeURIComponent(to) +
          '&share=' + encodeURIComponent(postId);
      };
    });
  } catch (e) {
    toast(e.message);
  }
}

// NOTIFICATIONS

async function loadNotificationCount() {
  try {
    notificationCache = await api('/api/notifications');
    updateNotificationBadge();
  } catch (e) {
    console.error(e);
  }
}

function updateNotificationBadge() {
  const count = notificationCache.filter(n => !n.read).length;
  const badge = $('#notificationBadge');

  if (badge) {
    badge.hidden = !count;
    badge.textContent = count > 99 ? '99+' : count;
    badge.style.cssText = `
      margin-left:auto;background:#895cff;color:white;
      border-radius:20px;padding:3px 7px;font-size:11px
    `;
  }
}

async function notifications() {
  notificationCache = await api('/api/notifications');

  $('#view').innerHTML = `
    <div style="max-width:760px;margin:auto">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
        <h3 class="section-title">Bildirishnomalar</h3>
        <button class="small-btn" id="readAllNotifications">Hammasini o‘qish</button>
      </div>
      <div class="chat-list">
        ${notificationCache.map(item => `
          <div class="chat-item" style="${item.read ? 'opacity:.65' : 'border-color:#8064c7'}">
            <div style="flex:1">
              <b>${esc(item.text)}</b>
              <small>${new Date(item.createdAt).toLocaleString('uz-UZ')}</small>
            </div>
            ${!item.read ? '<span style="color:#a78bfa">●</span>' : ''}
          </div>
        `).join('') || '<div class="empty">Hozircha bildirishnomalar yo‘q.</div>'}
      </div>
    </div>
  `;

  $('#readAllNotifications').onclick = async () => {
    await api('/api/notifications/read', { method: 'POST' });
    notificationCache.forEach(n => n.read = true);
    updateNotificationBadge();
    notifications();
  };
}

// PROFILE

function openProfile(id) {
  location.href = '/profile.html?id=' + encodeURIComponent(id);
}

function myProfileView() {
  location.href = '/profile.html?id=' + encodeURIComponent(me.id);
}

// THEME

function toggleTheme() {
  document.body.classList.toggle('light');
  localStorage.setItem(
    'rovagramTheme',
    document.body.classList.contains('light') ? 'light' : 'dark'
  );
}

// START

document.addEventListener('DOMContentLoaded', boot);

window.createPost = createPost;
window.addStory = addStory;
window.viewStory = viewStory;
window.likePost = likePost;
window.commentPost = commentPost;
window.sharePost = sharePost;
window.openProfile = openProfile;
window.toggleTheme = toggleTheme;
