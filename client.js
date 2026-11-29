/* =========================================
   ROVAGRAM CLIENT.JS
   PART 1 — CORE, API, AUTH, NAVIGATION
========================================= */

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

const token = () => localStorage.getItem('vyroToken');

let me = null;
let mode = 'login';
let socket = null;
let feedCache = [];
let globalSeen = new Set();

const api = async (url, opts = {}) => {
  const headers = {
    ...(opts.headers || {}),
    Authorization: 'Bearer ' + (token() || '')
  };

  if (!(opts.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    ...opts,
    headers
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.error || data.message || 'Server error');
  }

  return data;
};

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c]));

const fmtDate = date => {
  try {
    return new Date(date).toLocaleString();
  } catch {
    return '';
  }
};

function toast(message) {
  let el = $('#rvToast');

  if (!el) {
    el = document.createElement('div');
    el.id = 'rvToast';
    document.body.appendChild(el);
  }

  el.textContent = message;
  el.classList.add('show');

  clearTimeout(el._timer);

  el._timer = setTimeout(() => {
    el.classList.remove('show');
  }, 3000);
}

function title(text) {
  const el = $('#pageTitle');

  if (el) el.textContent = text;
}

function showView(html) {
  const view = $('#view');

  if (view) view.innerHTML = html;
}

function loading(text = 'Loading...') {
  showView(`
    <div class="rv-loading">
      <div class="rv-spinner"></div>
      <p>${esc(text)}</p>
    </div>
  `);
}

function empty(text) {
  return `
    <div class="rv-empty">
      <p>${esc(text)}</p>
    </div>
  `;
}

/* =========================================
   AUTH SCREEN
========================================= */

function authScreen() {
  document.body.classList.remove('authenticated');

  document.body.innerHTML = `
    <div class="rv-auth">
      <div class="rv-auth-card">

        <div class="rv-logo">
          <img src="logo.png" alt="ROVAGRAM">
        </div>

        <h1>ROVAGRAM</h1>
        <p class="rv-auth-sub">
          Zamonaviy ijtimoiy tarmoq
        </p>

        <div class="rv-auth-tabs">
          <button id="loginTab" class="active">
            Kirish
          </button>

          <button id="registerTab">
            Ro'yxatdan o'tish
          </button>
        </div>

        <form id="authForm">

          <div id="nameField" hidden>
            <input
              name="name"
              placeholder="Ismingiz"
              autocomplete="name"
            >
          </div>

          <input
            name="username"
            placeholder="Username"
            autocomplete="username"
            required
          >

          <input
            name="password"
            type="password"
            placeholder="Parol"
            autocomplete="current-password"
            required
          >

          <button
            type="submit"
            id="authSubmit"
          >
            Kirish
          </button>

        </form>

        <div id="authError"></div>

      </div>
    </div>
  `;

  mode = 'login';

  $('#loginTab').onclick = () => setAuthMode('login');
  $('#registerTab').onclick = () => setAuthMode('register');

  $('#authForm').onsubmit = authSubmit;
}

function setAuthMode(newMode) {
  mode = newMode;

  $('#loginTab').classList.toggle(
    'active',
    mode === 'login'
  );

  $('#registerTab').classList.toggle(
    'active',
    mode === 'register'
  );

  $('#nameField').hidden = mode === 'login';

  $('#authSubmit').textContent =
    mode === 'login' ? 'Kirish' : "Ro'yxatdan o'tish";

  const passwordInput = $('#authForm input[name="password"]');

  if (passwordInput) {
    passwordInput.autocomplete =
      mode === 'login'
        ? 'current-password'
        : 'new-password';
  }

  $('#authError').textContent = '';
}

async function authSubmit(e) {
  e.preventDefault();

  const form = e.target;
  const username = form.username.value.trim();
  const password = form.password.value;
  const name = form.name?.value?.trim() || username;

  const error = $('#authError');
  const submit = $('#authSubmit');

  error.textContent = '';
  submit.disabled = true;

  try {
    const endpoint =
      mode === 'login'
        ? '/api/login'
        : '/api/register';

    const payload =
      mode === 'login'
        ? { username, password }
        : { username, password, name };

    const result = await api(endpoint, {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    const receivedToken =
      result.token ||
      result.accessToken;

    if (!receivedToken) {
      throw new Error('Token topilmadi');
    }

    localStorage.setItem(
      'vyroToken',
      receivedToken
    );

    await boot();

  } catch (err) {
    error.textContent = err.message;
  } finally {
    submit.disabled = false;
  }
}

/* =========================================
   LOGOUT
========================================= */

function logout() {
  localStorage.removeItem('vyroToken');

  if (socket) {
    socket.disconnect();
    socket = null;
  }

  me = null;

  authScreen();
}

/* =========================================
   NAVIGATION
========================================= */

function navigate(page) {
  const routes = {
    home,
    reels,
    search,
    chats,
    globalChat,
    profile
  };

  if (routes[page]) {
    routes[page]();
  }
}

function bindNavigation() {
  $$('[data-page]').forEach(btn => {
    btn.onclick = () => {
      const page = btn.dataset.page;

      $$('.nav-item').forEach(el => {
        el.classList.remove('active');
      });

      btn.classList.add('active');

      navigate(page);
    };
  });
}

/* =========================================
   START
========================================= */

async function boot() {
  try {
    const result = await api('/api/me');

    me = result.user || result;

    if (!me) {
      logout();
      return;
    }

    document.body.classList.add('authenticated');

    if (typeof renderApp === 'function') {
      renderApp();
    }

    if (typeof bindNavigation === 'function') {
      bindNavigation();
    }

    home();

  } catch (err) {
    localStorage.removeItem('vyroToken');
    authScreen();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (token()) {
    boot();
  } else {
    authScreen();
  }
});
/* =========================================
   PART 2 — APP UI + FEED
========================================= */

function renderApp() {
  document.body.innerHTML = `
    <div class="rov-app">

      <header class="rov-header">
        <div class="rov-brand">
          <img src="logo.png" alt="">
          <span>ROVAGRAM</span>
        </div>

        <h2 id="pageTitle">Home</h2>

        <div class="rov-header-actions">
          <button data-page="chats">✉</button>
          <button id="rvLogout">⎋</button>
        </div>
      </header>

      <aside class="rov-sidebar">

        <button class="nav-item active" data-page="home">
          <span>⌂</span> Home
        </button>

        <button class="nav-item" data-page="search">
          <span>⌕</span> Search
        </button>

        <button class="nav-item" data-page="reels">
          <span>▶</span> Reels
        </button>

        <button class="nav-item" data-page="chats">
          <span>✉</span> Messages
        </button>

        <button class="nav-item" data-page="globalChat">
          <span>◉</span> Global chat
        </button>

        <button class="nav-item" data-page="profile">
          <span>◎</span> Profile
        </button>

        <button id="rvCreatePost">
          + Create post
        </button>

      </aside>

      <main id="view"></main>

      <nav class="rov-mobile-nav">
        <button data-page="home">⌂</button>
        <button data-page="search">⌕</button>
        <button data-page="reels">▶</button>
        <button data-page="chats">✉</button>
        <button data-page="profile">◎</button>
      </nav>

    </div>
  `;

  bindNavigation();

  $('#rvLogout').onclick = logout;

  $('#rvCreatePost').onclick = createPost;

  rvInitialize();
}

/* =========================================
   HOME
========================================= */

async function home() {
  title('Home');

  loading('Loading feed...');

  try {
    const result = await api('/api/posts');

    feedCache = Array.isArray(result)
      ? result
      : result.posts || [];

    renderFeed(feedCache);

  } catch (err) {
    showView(empty(err.message));
  }
}

/* =========================================
   FEED
========================================= */

function renderFeed(posts) {
  showView(`
    <div class="rv-feed">

      <div class="rv-feed-heading">
        <h2>Feed</h2>

        <button id="rvFeedRefresh">
          ↻
        </button>
      </div>

      <div id="rvStories"></div>

      <div id="rvPosts">
        ${
          posts.length
            ? posts.map(renderPost).join('')
            : empty('No posts yet')
        }
      </div>

    </div>
  `);

  $('#rvFeedRefresh').onclick = home;

  bindPostActions();

  loadStories();
}

/* =========================================
   POST CARD
========================================= */

function renderPost(p) {
  const id = p._id || p.id;

  const username =
    p.username ||
    p.user?.username ||
    'user';

  const avatar =
    p.avatar ||
    p.user?.avatar ||
    'logo.png';

  const media = p.image || p.media || p.video || '';

  const isVideo =
    p.video ||
    (media && /\.(mp4|webm|ogg)(\?.*)?$/i.test(media));

  return `
    <article class="rv-post" data-post-id="${esc(id)}">

      <div class="rv-post-header">

        <img
          class="rv-avatar"
          src="${esc(avatar)}"
          alt=""
        >

        <div>
          <strong>${esc(username)}</strong>

          <small>
            ${esc(fmtDate(p.createdAt))}
          </small>
        </div>

      </div>

      ${
        media
          ? isVideo
            ? `
              <video
                class="rv-post-media"
                src="${esc(media)}"
                controls
                preload="metadata"
                playsinline
              ></video>
            `
            : `
              <img
                class="rv-post-media"
                src="${esc(media)}"
                alt=""
              >
            `
          : ''
      }

      <div class="rv-post-actions">

        <button data-like="${esc(id)}">
          ♥
        </button>

        <button data-comment="${esc(id)}">
          ◌
        </button>

        <button data-share="${esc(id)}">
          ↗
        </button>

      </div>

      <div class="rv-post-info">

        <strong>
          ${Number(p.likesCount || p.likes?.length || 0)}
          likes
        </strong>

        <p>
          <strong>${esc(username)}</strong>
          ${esc(p.caption || p.text || '')}
        </p>

      </div>

      <div class="rv-comments" data-comments="${esc(id)}">
      </div>

      <form class="rv-comment-form" data-form-comment="${esc(id)}">

        <input
          name="comment"
          placeholder="Write a comment..."
          autocomplete="off"
        >

        <button type="submit">
          Send
        </button>

      </form>

    </article>
  `;
}

/* =========================================
   POST ACTIONS
========================================= */

function bindPostActions() {

  $$('[data-like]').forEach(btn => {
    btn.onclick = async () => {
      const id = btn.dataset.like;

      try {
        await api(`/api/posts/${encodeURIComponent(id)}/like`, {
          method: 'POST'
        });

        home();

      } catch (err) {
        toast(err.message);
      }
    };
  });

  $$('[data-comment]').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.comment;

      const input = $(
        `[data-form-comment="${CSS.escape(id)}"] input`
      );

      input?.focus();
    };
  });

  $$('[data-share]').forEach(btn => {
    btn.onclick = async () => {
      const id = btn.dataset.share;

      try {
        await navigator.clipboard.writeText(
          location.origin + '/post.html?id=' + encodeURIComponent(id)
        );

        toast('Link copied');

      } catch {
        toast('Link copy failed');
      }
    };
  });

  $$('[data-form-comment]').forEach(form => {
    form.onsubmit = async e => {
      e.preventDefault();

      const id = form.dataset.formComment;
      const input = form.querySelector('input');
      const text = input.value.trim();

      if (!text) return;

      try {
        await api(`/api/posts/${encodeURIComponent(id)}/comments`, {
          method: 'POST',
          body: JSON.stringify({ text })
        });

        input.value = '';

        home();

      } catch (err) {
        toast(err.message);
      }
    };
  });
}

/* =========================================
   CREATE POST
========================================= */

function createPost() {
  showView(`
    <div class="rv-create">

      <h2>Create post</h2>

      <form id="rvPostForm">

        <textarea
          name="caption"
          placeholder="What's on your mind?"
        ></textarea>

        <input
          type="file"
          name="media"
          accept="image/*,video/*"
        >

        <button type="submit">
          Publish
        </button>

        <button
          type="button"
          id="rvCancelPost"
        >
          Cancel
        </button>

      </form>

    </div>
  `);

  $('#rvCancelPost').onclick = home;

  $('#rvPostForm').onsubmit = async e => {
    e.preventDefault();

    const form = e.target;

    const data = new FormData();

    data.append(
      'caption',
      form.caption.value.trim()
    );

    if (form.media.files[0]) {
      data.append(
        'media',
        form.media.files[0]
      );
    }

    try {
      await api('/api/posts', {
        method: 'POST',
        body: data
      });

      toast('Post published');

      home();

    } catch (err) {
      toast(err.message);
    }
  };
}
/* =========================================
   PART 3 — STORIES, REELS, SEARCH
========================================= */

/* =========================================
   STORIES
========================================= */

async function loadStories() {
  const box = $('#rvStories');
  if (!box) return;

  try {
    const result = await api('/api/stories');

    const stories = Array.isArray(result)
      ? result
      : result.stories || [];

    box.innerHTML = `
      <div class="rv-stories">

        <button class="rv-story-add" id="rvStoryAdd">
          <div class="rv-story-circle">
            +
          </div>
          <small>My story</small>
        </button>

        ${stories.map(s => `
          <button
            class="rv-story-item"
            data-story-id="${esc(s._id || s.id)}"
          >
            <div class="rv-story-circle">
              <img
                src="${esc(s.avatar || s.user?.avatar || 'logo.png')}"
                alt=""
              >
            </div>

            <small>
              ${esc(s.username || s.user?.username || 'user')}
            </small>
          </button>
        `).join('')}

      </div>
    `;

    $('#rvStoryAdd').onclick = createStory;

    $$('.rv-story-item').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.storyId;
        viewStory(id, stories);
      };
    });

  } catch (err) {
    box.innerHTML = '';
  }
}

/* =========================================
   CREATE STORY
========================================= */

function createStory() {
  const modal = document.createElement('div');

  modal.className = 'rv-modal';

  modal.innerHTML = `
    <div class="rv-modal-box">

      <h2>Create story</h2>

      <form id="rvStoryForm">

        <input
          type="file"
          name="media"
          accept="image/*,video/*"
          required
        >

        <button type="submit">
          Publish story
        </button>

        <button
          type="button"
          id="rvStoryCancel"
        >
          Cancel
        </button>

      </form>

    </div>
  `;

  document.body.appendChild(modal);

  $('#rvStoryCancel').onclick = () => modal.remove();

  $('#rvStoryForm').onsubmit = async e => {
    e.preventDefault();

    const file = e.target.media.files[0];

    if (!file) return;

    const data = new FormData();

    data.append('media', file);

    try {
      await api('/api/stories', {
        method: 'POST',
        body: data
      });

      modal.remove();

      toast('Story published');

      loadStories();

    } catch (err) {
      toast(err.message);
    }
  };
}

/* =========================================
   VIEW STORY
========================================= */

function viewStory(id, stories) {
  const story = stories.find(
    s => String(s._id || s.id) === String(id)
  );

  if (!story) return;

  const media =
    story.image ||
    story.video ||
    story.media ||
    '';

  const isVideo =
    /\.(mp4|webm|ogg)(\?.*)?$/i.test(media);

  const modal = document.createElement('div');

  modal.className = 'rv-story-viewer';

  modal.innerHTML = `
    <button class="rv-story-close">
      ✕
    </button>

    <div class="rv-story-content">

      ${
        isVideo
          ? `
            <video
              src="${esc(media)}"
              autoplay
              controls
              playsinline
            ></video>
          `
          : `
            <img
              src="${esc(media)}"
              alt=""
            >
          `
      }

      <div class="rv-story-user">
        ${esc(story.username || story.user?.username || '')}
      </div>

    </div>
  `;

  document.body.appendChild(modal);

  modal.querySelector('.rv-story-close').onclick =
    () => modal.remove();

  modal.onclick = e => {
    if (e.target === modal) modal.remove();
  };
}

/* =========================================
   REELS PAGE
========================================= */

async function reels() {
  title('Reels');

  showView(`
    <div class="rv-reels-page">

      <div class="rv-reels-heading">

        <h2>Reels</h2>

        <button id="reelsRefresh">
          ↻ Refresh
        </button>

      </div>

      <div
        class="reels-feed"
        id="reelsFeed"
      >
      </div>

    </div>
  `);

  $('#reelsRefresh').onclick = loadReels;

  await loadReels();
}

/* =========================================
   LOAD REELS
========================================= */

async function loadReels() {
  const box = $('#reelsFeed');

  if (!box) return;

  box.innerHTML = `
    <div class="rv-loading">
      Loading Reels...
    </div>
  `;

  try {
    const result = await api('/api/reels');

    const list = Array.isArray(result)
      ? result
      : result.reels || [];

    if (!list.length) {
      box.innerHTML = empty('No reels yet');
      return;
    }

    box.innerHTML = list.map(p => {
      const id = p._id || p.id;

      const video =
        p.video ||
        p.media ||
        p.image ||
        '';

      const username =
        p.username ||
        p.user?.username ||
        'user';

      const avatar =
        p.avatar ||
        p.user?.avatar ||
        'logo.png';

      return `
        <article
          class="reel-card"
          data-reel-id="${esc(id)}"
        >

          <video
            class="rv-reel-video"
            src="${esc(video)}"
            controls
            loop
            playsinline
            preload="metadata"
          ></video>

          <div class="reel-overlay">

            <div class="rv-reel-author">

              <img
                src="${esc(avatar)}"
                alt=""
              >

              <strong>
                ${esc(username)}
              </strong>

            </div>

            <p>
              ${esc(p.caption || p.text || '')}
            </p>

            <div class="reel-actions">

              <button data-like="${esc(id)}">
                ♥ Like
              </button>

              <button data-comment="${esc(id)}">
                ◌ Comment
              </button>

              <button data-share="${esc(id)}">
                ↗ Share
              </button>

            </div>

            <div
              class="rv-comments"
              data-comments="${esc(id)}"
            ></div>

            <form
              class="rv-comment-form"
              data-form-comment="${esc(id)}"
            >

              <input
                name="comment"
                placeholder="Write a comment..."
                autocomplete="off"
              >

              <button type="submit">
                Send
              </button>

            </form>

          </div>

        </article>
      `;
    }).join('');

    bindPostActions();

  } catch (err) {
    box.innerHTML = `
      <div class="rv-error">
        ${esc(err.message)}
      </div>
    `;
  }
}

/* =========================================
   SEARCH
========================================= */

async function search() {
  title('Search');

  showView(`
    <div class="rv-search-page">

      <h2>Search users</h2>

      <div class="rv-search-box">

        <input
          id="rvSearchInput"
          placeholder="Search users..."
          autocomplete="off"
        >

        <button id="rvSearchButton">
          Search
        </button>

      </div>

      <div id="rvSearchResults"></div>

    </div>
  `);

  $('#rvSearchButton').onclick = performSearch;

  $('#rvSearchInput').onkeydown = e => {
    if (e.key === 'Enter') {
      performSearch();
    }
  };
}

/* =========================================
   SEARCH USERS
========================================= */

async function performSearch() {
  const input = $('#rvSearchInput');

  const results = $('#rvSearchResults');

  if (!input || !results) return;

  const query = input.value.trim();

  if (!query) {
    results.innerHTML = '';
    return;
  }

  results.innerHTML = `
    <div class="rv-loading">
      Searching...
    </div>
  `;

  try {
    const result = await api(
      '/api/users?q=' + encodeURIComponent(query)
    );

    const users = Array.isArray(result)
      ? result
      : result.users || [];

    if (!users.length) {
      results.innerHTML = empty('Users not found');
      return;
    }

    results.innerHTML = `
      <div class="rv-users-list">

        ${users.map(u => `
          <button
            class="rv-user-card"
            data-user-id="${esc(u._id || u.id)}"
          >

            <img
              src="${esc(u.avatar || 'logo.png')}"
              alt=""
            >

            <div>

              <strong>
                ${esc(u.username || '')}
              </strong>

              <small>
                ${esc(u.name || '')}
              </small>

            </div>

          </button>
        `).join('')}

      </div>
    `;

    $$('.rv-user-card').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.userId;

        if (typeof openUserProfile === 'function') {
          openUserProfile(id);
        } else {
          toast('Profile function is not loaded yet');
        }
      };
    });

  } catch (err) {
    results.innerHTML = `
      <div class="rv-error">
        ${esc(err.message)}
      </div>
    `;
  }
}
/* =========================================
   PART 4 — CHATS, GLOBAL CHAT, NOTES, PROFILE
========================================= */

/* =========================================
   PRIVATE CHATS
========================================= */

async function chats() {
  title('Messages');

  showView(`
    <div class="rv-chat-page">

      <h2>Messages</h2>

      <div id="rvChatsList">
        Loading...
      </div>

    </div>
  `);

  await loadChats();
}

async function loadChats() {
  const box = $('#rvChatsList');

  if (!box) return;

  try {
    const result = await api('/api/chats');

    const list = Array.isArray(result)
      ? result
      : result.chats || [];

    if (!list.length) {
      box.innerHTML = empty('No chats yet');
      return;
    }

    box.innerHTML = list.map(c => {
      const id = c._id || c.id;

      const user =
        c.user ||
        c.partner ||
        c.otherUser ||
        {};

      return `
        <button
          class="rv-chat-item"
          data-chat-id="${esc(id)}"
        >

          <img
            src="${esc(user.avatar || c.avatar || 'logo.png')}"
            alt=""
          >

          <div>

            <strong>
              ${esc(user.username || c.username || 'User')}
            </strong>

            <small>
              ${esc(c.lastMessage || c.lastMessageText || '')}
            </small>

          </div>

        </button>
      `;
    }).join('');

    $$('.rv-chat-item').forEach(btn => {
      btn.onclick = () => {
        openChat(btn.dataset.chatId);
      };
    });

  } catch (err) {
    box.innerHTML = `
      <div class="rv-error">
        ${esc(err.message)}
      </div>
    `;
  }
}

/* =========================================
   OPEN CHAT
========================================= */

async function openChat(chatId) {
  title('Chat');

  showView(`
    <div class="rv-chat-room">

      <button id="rvBackChats">
        ← Back
      </button>

      <div
        id="rvMessages"
        class="rv-messages"
      >
        Loading...
      </div>

      <form id="rvMessageForm">

        <input
          name="message"
          placeholder="Write a message..."
          autocomplete="off"
        >

        <button type="submit">
          Send
        </button>

      </form>

    </div>
  `);

  $('#rvBackChats').onclick = chats;

  await loadMessages(chatId);

  $('#rvMessageForm').onsubmit = async e => {
    e.preventDefault();

    const input = e.target.message;

    const text = input.value.trim();

    if (!text) return;

    try {
      await api(
        `/api/chats/${encodeURIComponent(chatId)}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ text })
        }
      );

      input.value = '';

      await loadMessages(chatId);

    } catch (err) {
      toast(err.message);
    }
  };
}

/* =========================================
   LOAD MESSAGES
========================================= */

async function loadMessages(chatId) {
  const box = $('#rvMessages');

  if (!box) return;

  try {
    const result = await api(
      `/api/chats/${encodeURIComponent(chatId)}/messages`
    );

    const list = Array.isArray(result)
      ? result
      : result.messages || [];

    box.innerHTML = list.map(m => {
      const senderId =
        m.senderId ||
        m.sender?._id ||
        m.sender?.id;

      const mine =
        String(senderId) === String(me?._id || me?.id);

      return `
        <div class="rv-message ${mine ? 'mine' : 'other'}">

          <div class="rv-message-bubble">
            ${esc(m.text || m.message || '')}
          </div>

          <small>
            ${esc(fmtDate(m.createdAt))}
          </small>

        </div>
      `;
    }).join('');

    box.scrollTop = box.scrollHeight;

  } catch (err) {
    box.innerHTML = `
      <div class="rv-error">
        ${esc(err.message)}
      </div>
    `;
  }
}

/* =========================================
   GLOBAL CHAT
========================================= */

async function globalChat() {
  title('Global chat');

  showView(`
    <div class="rv-global-page">

      <h2>Global chat</h2>

      <div
        id="rvGlobalMessages"
        class="rv-global-messages"
      >
        Loading...
      </div>

      <form id="rvGlobalForm">

        <input
          name="message"
          placeholder="Write a message..."
          autocomplete="off"
        >

        <button type="submit">
          Send
        </button>

      </form>

    </div>
  `);

  await loadGlobalMessages();

  $('#rvGlobalForm').onsubmit = async e => {
    e.preventDefault();

    const input = e.target.message;

    const text = input.value.trim();

    if (!text) return;

    try {
      await api('/api/global/messages', {
        method: 'POST',
        body: JSON.stringify({ text })
      });

      input.value = '';

      await loadGlobalMessages();

    } catch (err) {
      toast(err.message);
    }
  };
}

/* =========================================
   GLOBAL CHAT MESSAGES
========================================= */

async function loadGlobalMessages() {
  const box = $('#rvGlobalMessages');

  if (!box) return;

  try {
    const result = await api('/api/global/messages');

    const list = Array.isArray(result)
      ? result
      : result.messages || [];

    box.innerHTML = list.map(m => `
      <div class="rv-global-message">

        <div class="rv-global-user">

          <img
            src="${esc(m.avatar || m.user?.avatar || 'logo.png')}"
            alt=""
          >

          <strong>
            ${esc(m.username || m.user?.username || 'User')}
          </strong>

        </div>

        <p>
          ${esc(m.text || m.message || '')}
        </p>

        <small>
          ${esc(fmtDate(m.createdAt))}
        </small>

      </div>
    `).join('');

    box.scrollTop = box.scrollHeight;

  } catch (err) {
    box.innerHTML = `
      <div class="rv-error">
        ${esc(err.message)}
      </div>
    `;
  }
}

/* =========================================
   NOTES
========================================= */

async function notes() {
  title('Notes');

  showView(`
    <div class="rv-notes-page">

      <h2>Notes</h2>

      <form id="rvNoteForm">

        <input
          name="text"
          maxlength="200"
          placeholder="Write a note..."
          required
        >

        <button type="submit">
          Publish
        </button>

      </form>

      <div id="rvNotesList">
        Loading...
      </div>

    </div>
  `);

  await loadNotes();

  $('#rvNoteForm').onsubmit = async e => {
    e.preventDefault();

    const input = e.target.text;

    const text = input.value.trim();

    if (!text) return;

    try {
      await api('/api/notes', {
        method: 'POST',
        body: JSON.stringify({ text })
      });

      input.value = '';

      await loadNotes();

    } catch (err) {
      toast(err.message);
    }
  };
}

async function loadNotes() {
  const box = $('#rvNotesList');

  if (!box) return;

  try {
    const result = await api('/api/notes');

    const list = Array.isArray(result)
      ? result
      : result.notes || [];

    box.innerHTML = list.length
      ? list.map(n => `
          <article class="rv-note">

            <strong>
              ${esc(n.username || n.user?.username || 'User')}
            </strong>

            <p>
              ${esc(n.text || '')}
            </p>

            <small>
              ${esc(fmtDate(n.createdAt))}
            </small>

          </article>
        `).join('')
      : empty('No notes yet');

  } catch (err) {
    box.innerHTML = `
      <div class="rv-error">
        ${esc(err.message)}
      </div>
    `;
  }
}

/* =========================================
   PROFILE
========================================= */

async function profile() {
  title('Profile');

  showView(`
    <div class="rv-profile-page">
      Loading profile...
    </div>
  `);

  try {
    const result = await api('/api/me');

    const user = result.user || result;

    renderProfile(user);

  } catch (err) {
    showView(`
      <div class="rv-error">
        ${esc(err.message)}
      </div>
    `);
  }
}

/* =========================================
   PROFILE RENDER
========================================= */

function renderProfile(user) {
  title('Profile');

  const posts = feedCache.filter(p => {
    const owner =
      p.userId ||
      p.user?._id ||
      p.user?.id;

    return String(owner) === String(user._id || user.id);
  });

  showView(`
    <div class="rv-profile-page">

      <div class="rv-profile-header">

        <img
          class="rv-profile-avatar"
          src="${esc(user.avatar || 'logo.png')}"
          alt=""
        >

        <div class="rv-profile-info">

          <h2>
            ${esc(user.username || 'User')}
          </h2>

          <p>
            ${esc(user.name || '')}
          </p>

          <p>
            ${esc(user.bio || '')}
          </p>

          <div class="rv-profile-stats">

            <div>
              <strong>${posts.length}</strong>
              <span>Posts</span>
            </div>

            <div>
              <strong>${Number(user.followersCount || 0)}</strong>
              <span>Followers</span>
            </div>

            <div>
              <strong>${Number(user.followingCount || 0)}</strong>
              <span>Following</span>
            </div>

          </div>

        </div>

      </div>

      <button id="rvEditProfile">
        Edit profile
      </button>

      <div class="rv-profile-posts">

        ${
          posts.length
            ? posts.map(renderPost).join('')
            : empty('No posts yet')
        }

      </div>

    </div>
  `);

  $('#rvEditProfile').onclick = editProfile;

  bindPostActions();
}

/* =========================================
   EDIT PROFILE
========================================= */

function editProfile() {
  showView(`
    <div class="rv-edit-profile">

      <h2>Edit profile</h2>

      <form id="rvProfileForm">

        <input
          name="name"
          placeholder="Name"
          value="${esc(me?.name || '')}"
        >

        <input
          name="username"
          placeholder="Username"
          value="${esc(me?.username || '')}"
        >

        <textarea
          name="bio"
          placeholder="Bio"
        >${esc(me?.bio || '')}</textarea>

        <input
          type="file"
          name="avatar"
          accept="image/*"
        >

        <button type="submit">
          Save
        </button>

        <button
          type="button"
          id="rvProfileCancel"
        >
          Cancel
        </button>

      </form>

    </div>
  `);

  $('#rvProfileCancel').onclick = profile;

  $('#rvProfileForm').onsubmit = async e => {
    e.preventDefault();

    const form = e.target;

    const data = new FormData();

    data.append('name', form.name.value.trim());

    data.append(
      'username',
      form.username.value.trim()
    );

    data.append('bio', form.bio.value.trim());

    if (form.avatar.files[0]) {
      data.append('avatar', form.avatar.files[0]);
    }

    try {
      const result = await api('/api/me', {
        method: 'PUT',
        body: data
      });

      me = result.user || result;

      toast('Profile updated');

      profile();

    } catch (err) {
      toast(err.message);
    }
  };
}

/* =========================================
   OTHER USER PROFILE
========================================= */

async function openUserProfile(id) {
  title('Profile');

  loading('Loading profile...');

  try {
    const result = await api(
      `/api/users/${encodeURIComponent(id)}`
    );

    const user = result.user || result;

    const postsResult = await api(
      `/api/users/${encodeURIComponent(id)}/posts`
    );

    const posts = Array.isArray(postsResult)
      ? postsResult
      : postsResult.posts || [];

    showView(`
      <div class="rv-profile-page">

        <button id="rvUserBack">
          ← Back
        </button>

        <div class="rv-profile-header">

          <img
            class="rv-profile-avatar"
            src="${esc(user.avatar || 'logo.png')}"
            alt=""
          >

          <div class="rv-profile-info">

            <h2>
              ${esc(user.username || 'User')}
            </h2>

            <p>
              ${esc(user.name || '')}
            </p>

            <p>
              ${esc(user.bio || '')}
            </p>

            <div class="rv-profile-stats">

              <div>
                <strong>${posts.length}</strong>
                <span>Posts</span>
              </div>

              <div>
                <strong>${Number(user.followersCount || 0)}</strong>
                <span>Followers</span>
              </div>

              <div>
                <strong>${Number(user.followingCount || 0)}</strong>
                <span>Following</span>
              </div>

            </div>

          </div>

        </div>

        <button id="rvFollow">
          Follow
        </button>

        <button id="rvStartChat">
          Message
        </button>

        <div class="rv-profile-posts">

          ${
            posts.length
              ? posts.map(renderPost).join('')
              : empty('No posts yet')
          }

        </div>

      </div>
    `);

    $('#rvUserBack').onclick = search;

    $('#rvFollow').onclick = async () => {
      try {
        await api(
          `/api/users/${encodeURIComponent(id)}/follow`,
          {
            method: 'POST'
          }
        );

        toast('Follow request sent');

      } catch (err) {
        toast(err.message);
      }
    };

    $('#rvStartChat').onclick = async () => {
      try {
        const result = await api('/api/chats', {
          method: 'POST',
          body: JSON.stringify({ userId: id })
        });

        const chatId =
          result.chat?._id ||
          result.chat?.id ||
          result._id ||
          result.id;

        if (chatId) {
          openChat(chatId);
        } else {
          chats();
        }

      } catch (err) {
        toast(err.message);
      }
    };

    bindPostActions();

  } catch (err) {
    showView(`
      <div class="rv-error">
        ${esc(err.message)}
      </div>
    `);
  }
}
/* =========================================
   PART 5 — LANGUAGE, THEME, NOTES, FINAL
========================================= */

/* =========================================
   LANGUAGE DICTIONARY
========================================= */

const rvDictionary = {
  uz: {
    'Home': 'Bosh sahifa',
    'Search': 'Qidiruv',
    'Reels': 'Reels',
    'Messages': 'Xabarlar',
    'Profile': 'Profil',
    'Global chat': 'Global chat',
    'Create post': 'Post yaratish',
    'Feed': 'Lenta',
    'Refresh': 'Yangilash',
    'Loading...': 'Yuklanmoqda...',
    'Loading feed...': 'Lenta yuklanmoqda...',
    'Loading Reels...': 'Reels yuklanmoqda...',
    'Loading profile...': 'Profil yuklanmoqda...',
    'Loading users...': 'Foydalanuvchilar yuklanmoqda...',
    'Create story': 'Story yaratish',
    'Publish story': 'Story joylash',
    'My story': 'Mening Story',
    'Write a comment...': 'Izoh yozing...',
    'Write a message...': 'Xabar yozing...',
    'Search users': 'Foydalanuvchilarni qidirish',
    'Search users...': 'Foydalanuvchilarni qidirish...',
    'Search': 'Qidirish',
    'Send': 'Yuborish',
    'Cancel': 'Bekor qilish',
    'Back': 'Orqaga',
    'Edit profile': 'Profilni tahrirlash',
    'Save': 'Saqlash',
    'Follow': 'Obuna bo‘lish',
    'Message': 'Xabar',
    'Posts': 'Postlar',
    'Followers': 'Obunachilar',
    'Following': 'Obunalar',
    'No posts yet': 'Hozircha postlar yo‘q',
    'No reels yet': 'Hozircha Reels yo‘q',
    'No chats yet': 'Hozircha chatlar yo‘q',
    'No notes yet': 'Hozircha Notes yo‘q',
    'Users not found': 'Foydalanuvchilar topilmadi',
    'Create post': 'Post yaratish',
    'Publish': 'Joylash',
    'What\'s on your mind?': 'Nimalar haqida o‘ylayapsiz?',
    'Edit': 'Tahrirlash',
    'Delete': 'O‘chirish',
    'Logout': 'Chiqish',
    'Notes': 'Notes',
    'Write a note...': 'Note yozing...',
    'Dark mode': 'Qorong‘i rejim',
    'Light mode': 'Yorug‘ rejim',
    'Settings': 'Sozlamalar',
    'Comment': 'Izoh',
    'Like': 'Like',
    'Share': 'Ulashish',
    'Global chat': 'Global chat',
    'Name': 'Ism',
    'Username': 'Username',
    'Bio': 'Bio',
    'Profile': 'Profil',
    'Loading profile...': 'Profil yuklanmoqda...',
    'Follow request sent': 'Obuna so‘rovi yuborildi',
    'Profile updated': 'Profil yangilandi',
    'Post published': 'Post joylandi',
    'Story published': 'Story joylandi',
    'Link copied': 'Link nusxalandi',
    'Link copy failed': 'Link nusxalanmadi'
  },

  ru: {
    'Home': 'Главная',
    'Search': 'Поиск',
    'Reels': 'Reels',
    'Messages': 'Сообщения',
    'Profile': 'Профиль',
    'Global chat': 'Общий чат',
    'Create post': 'Создать публикацию',
    'Feed': 'Лента',
    'Refresh': 'Обновить',
    'Loading...': 'Загрузка...',
    'Loading feed...': 'Загрузка ленты...',
    'Loading Reels...': 'Загрузка Reels...',
    'Loading profile...': 'Загрузка профиля...',
    'Loading users...': 'Загрузка пользователей...',
    'Create story': 'Создать историю',
    'Publish story': 'Опубликовать историю',
    'My story': 'Моя история',
    'Write a comment...': 'Напишите комментарий...',
    'Write a message...': 'Напишите сообщение...',
    'Search users': 'Поиск пользователей',
    'Search users...': 'Поиск пользователей...',
    'Send': 'Отправить',
    'Cancel': 'Отмена',
    'Back': 'Назад',
    'Edit profile': 'Редактировать профиль',
    'Save': 'Сохранить',
    'Follow': 'Подписаться',
    'Message': 'Сообщение',
    'Posts': 'Публикации',
    'Followers': 'Подписчики',
    'Following': 'Подписки',
    'No posts yet': 'Пока нет публикаций',
    'No reels yet': 'Пока нет Reels',
    'No chats yet': 'Пока нет чатов',
    'No notes yet': 'Пока нет Notes',
    'Users not found': 'Пользователи не найдены',
    'Publish': 'Опубликовать',
    'What\'s on your mind?': 'О чём вы думаете?',
    'Edit': 'Редактировать',
    'Delete': 'Удалить',
    'Logout': 'Выйти',
    'Notes': 'Notes',
    'Write a note...': 'Напишите заметку...',
    'Dark mode': 'Тёмная тема',
    'Light mode': 'Светлая тема',
    'Settings': 'Настройки',
    'Comment': 'Комментарий',
    'Like': 'Лайк',
    'Share': 'Поделиться',
    'Name': 'Имя',
    'Username': 'Имя пользователя',
    'Bio': 'Био',
    'Follow request sent': 'Запрос отправлен',
    'Profile updated': 'Профиль обновлён',
    'Post published': 'Публикация размещена',
    'Story published': 'История опубликована',
    'Link copied': 'Ссылка скопирована',
    'Link copy failed': 'Не удалось скопировать ссылку'
  },

  en: {}
};

/* =========================================
   LANGUAGE
========================================= */

function rvGetLang() {
  return localStorage.getItem('rovagramLang') || 'uz';
}

function rvTranslate(text) {
  const lang = rvGetLang();

  if (lang === 'en') return text;

  return rvDictionary[lang]?.[text] || text;
}

/* Preserve original text nodes */

const rvOriginalText = new WeakMap();

function rvTranslatePage() {
  const lang = rvGetLang();

  document.documentElement.lang = lang;

  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_TEXT
  );

  const nodes = [];

  while (walker.nextNode()) {
    nodes.push(walker.currentNode);
  }

  nodes.forEach(node => {
    const parent = node.parentElement;

    if (!parent) return;

    if (
      parent.closest('script,style,textarea,input,select')
    ) return;

    if (!rvOriginalText.has(node)) {
      rvOriginalText.set(node, node.nodeValue);
    }

    const original = rvOriginalText.get(node);

    const trimmed = original.trim();

    if (!trimmed) return;

    const translated = rvTranslate(trimmed);

    node.nodeValue = original.replace(
      trimmed,
      translated
    );
  });

  $$('input[placeholder],textarea[placeholder]').forEach(el => {
    if (!el.dataset.rvOriginalPlaceholder) {
      el.dataset.rvOriginalPlaceholder = el.placeholder;
    }

    el.placeholder = rvTranslate(
      el.dataset.rvOriginalPlaceholder
    );
  });

  const langSelector = $('#rvLanguage');

  if (langSelector) {
    langSelector.value = lang;
  }
}

function rvSetLang(lang) {
  if (!['uz', 'ru', 'en'].includes(lang)) return;

  localStorage.setItem('rovagramLang', lang);

  rvTranslatePage();
}

/* =========================================
   THEME
========================================= */

function rvSetTheme(theme) {
  if (!['dark', 'light'].includes(theme)) return;

  document.body.classList.toggle(
    'light',
    theme === 'light'
  );

  localStorage.setItem('rovagramTheme', theme);

  const button = $('#rvTheme');

  if (button) {
    button.textContent =
      theme === 'dark' ? '☀' : '☾';
  }
}

function rvToggleTheme() {
  const current =
    localStorage.getItem('rovagramTheme') || 'dark';

  rvSetTheme(
    current === 'dark' ? 'light' : 'dark'
  );
}

/* =========================================
   SETTINGS
========================================= */

function rvCreateSettings() {
  const header = $('.rov-header');

  if (!header || $('#rvSettings')) return;

  const settings = document.createElement('div');

  settings.id = 'rvSettings';

  settings.innerHTML = `
    <button
      id="rvTheme"
      title="Theme"
    >
      ☀
    </button>

    <select id="rvLanguage">
      <option value="uz">UZ</option>
      <option value="ru">RU</option>
      <option value="en">EN</option>
    </select>
  `;

  header.appendChild(settings);

  $('#rvTheme').onclick = rvToggleTheme;

  $('#rvLanguage').onchange = e => {
    rvSetLang(e.target.value);
  };

  rvSetTheme(
    localStorage.getItem('rovagramTheme') || 'dark'
  );
}

/* =========================================
   NOTES NAVIGATION
========================================= */

function rvAddNotesButton() {
  const sidebar = $('.rov-sidebar');

  if (!sidebar || $('#rvNotesNav')) return;

  const btn = document.createElement('button');

  btn.id = 'rvNotesNav';
  btn.className = 'nav-item';
  btn.dataset.page = 'notes';

  btn.innerHTML = `
    <span>✎</span>
    Notes
  `;

  const profileBtn = $('[data-page="profile"]');

  if (profileBtn) {
    profileBtn.before(btn);
  } else {
    sidebar.appendChild(btn);
  }

  btn.onclick = () => {
    $$('.nav-item').forEach(el => {
      el.classList.remove('active');
    });

    btn.classList.add('active');

    notes();
  };
}

/* =========================================
   FINAL INITIALIZATION
========================================= */

function rvInitialize() {
  rvSetTheme(
    localStorage.getItem('rovagramTheme') || 'dark'
  );

  rvCreateSettings();

  rvAddNotesButton();

  rvTranslatePage();
}

/* =========================================
   ADDITIONAL STYLES
========================================= */

(function rvInjectStyles() {
  if ($('#rvExtraStyles')) return;

  const style = document.createElement('style');

  style.id = 'rvExtraStyles';

  style.textContent = `
    #rvSettings {
      display:flex;
      align-items:center;
      gap:10px;
    }

    #rvSettings button,
    #rvSettings select {
      border:1px solid var(--line,#282b40);
      background:var(--panel,#111321);
      color:var(--text,#fff);
      padding:8px 12px;
      border-radius:10px;
      cursor:pointer;
    }

    .rv-stories {
      display:flex;
      gap:14px;
      overflow-x:auto;
      padding:14px;
    }

    .rv-story-item,
    .rv-story-add {
      background:none;
      border:none;
      color:inherit;
      cursor:pointer;
      display:flex;
      flex-direction:column;
      align-items:center;
      gap:6px;
      min-width:65px;
    }

    .rv-story-circle {
      width:65px;
      height:65px;
      border-radius:50%;
      padding:3px;
      border:2px solid #38bdf8;
      overflow:hidden;
    }

    .rv-story-circle img {
      width:100%;
      height:100%;
      border-radius:50%;
      object-fit:cover;
    }

    .rv-story-viewer {
      position:fixed;
      inset:0;
      background:rgba(0,0,0,.96);
      z-index:99999;
      display:flex;
      justify-content:center;
      align-items:center;
      padding:20px;
    }

    .rv-story-content {
      position:relative;
      height:90vh;
      max-width:500px;
      width:100%;
    }

    .rv-story-content img,
    .rv-story-content video {
      width:100%;
      height:100%;
      object-fit:contain;
    }

    .rv-story-close {
      position:absolute;
      top:20px;
      right:20px;
      z-index:2;
      background:#222;
      color:white;
      border:none;
      border-radius:50%;
      width:40px;
      height:40px;
      cursor:pointer;
    }

    .rv-story-user {
      position:absolute;
      top:20px;
      left:20px;
      color:white;
      background:rgba(0,0,0,.5);
      padding:8px;
      border-radius:10px;
    }

    .reels-feed {
      display:flex;
      flex-direction:column;
      align-items:center;
      gap:24px;
      width:100%;
    }

    .reel-card {
      position:relative;
      width:100%;
      max-width:430px;
      background:#080910;
      border-radius:22px;
      overflow:hidden;
      border:1px solid #282b40;
    }

    .reel-card video {
      width:100%;
      max-height:75vh;
      min-height:300px;
      object-fit:contain;
      display:block;
      background:#000;
    }

    .reel-overlay {
      padding:14px;
      color:white;
    }

    .reel-actions {
      display:flex;
      flex-wrap:wrap;
      gap:10px;
    }

    .reel-actions button {
      cursor:pointer;
    }

    .rv-reel-author {
      display:flex;
      align-items:center;
      gap:10px;
    }

    .rv-reel-author img {
      width:40px;
      height:40px;
      border-radius:50%;
      object-fit:cover;
    }

    .rv-post,
    .rv-note,
    .rv-global-message,
    .rv-chat-item,
    .rv-user-card {
      border:1px solid var(--line,#282b40);
      background:var(--panel,#111321);
      border-radius:16px;
      margin-bottom:16px;
      padding:14px;
    }

    .rv-post-header,
    .rv-global-user {
      display:flex;
      align-items:center;
      gap:10px;
      margin-bottom:10px;
    }

    .rv-avatar,
    .rv-global-user img {
      width:40px;
      height:40px;
      border-radius:50%;
      object-fit:cover;
    }

    .rv-post-media {
      width:100%;
      max-height:650px;
      object-fit:contain;
      background:#000;
      border-radius:12px;
      margin:10px 0;
    }

    .rv-post-actions {
      display:flex;
      gap:12px;
      padding:10px 0;
    }

    .rv-post-actions button {
      border:none;
      background:none;
      color:inherit;
      cursor:pointer;
      font-size:18px;
    }

    .rv-comment-form,
    #rvGlobalForm,
    #rvMessageForm,
    #rvNoteForm {
      display:flex;
      gap:10px;
      margin-top:12px;
    }

    .rv-comment-form input,
    #rvGlobalForm input,
    #rvMessageForm input,
    #rvNoteForm input {
      flex:1;
      min-width:0;
    }

    .rv-comment-form input,
    #rvGlobalForm input,
    #rvMessageForm input,
    #rvNoteForm input,
    .rv-search-box input {
      padding:12px;
      border-radius:12px;
      border:1px solid var(--line,#282b40);
      background:var(--panel2,#171a2b);
      color:var(--text,#fff);
    }

    .rv-chat-item,
    .rv-user-card {
      display:flex;
      width:100%;
      align-items:center;
      gap:12px;
      cursor:pointer;
      color:inherit;
      text-align:left;
    }

    .rv-chat-item img,
    .rv-user-card img {
      width:48px;
      height:48px;
      border-radius:50%;
      object-fit:cover;
    }

    .rv-profile-avatar {
      width:120px;
      height:120px;
      border-radius:50%;
      object-fit:cover;
    }

    .rv-profile-header {
      display:flex;
      gap:20px;
      align-items:center;
      flex-wrap:wrap;
      padding:20px;
    }

    .rv-profile-stats {
      display:flex;
      gap:20px;
      flex-wrap:wrap;
    }

    .rv-profile-stats div {
      display:flex;
      flex-direction:column;
    }

    .rv-modal {
      position:fixed;
      inset:0;
      background:rgba(0,0,0,.8);
      z-index:9999;
      display:flex;
      align-items:center;
      justify-content:center;
      padding:20px;
    }

    .rv-modal-box {
      width:100%;
      max-width:450px;
      padding:24px;
      background:var(--panel,#111321);
      border:1px solid var(--line,#282b40);
      border-radius:20px;
    }

    .rv-modal-box form {
      display:flex;
      flex-direction:column;
      gap:12px;
    }

    .rv-empty {
      padding:30px;
      text-align:center;
      opacity:.7;
    }

    .rv-loading {
      padding:30px;
      text-align:center;
    }

    .rv-error {
      padding:20px;
      color:#ff7777;
    }

    .rv-message {
      margin:10px 0;
      display:flex;
      flex-direction:column;
    }

    .rv-message.mine {
      align-items:flex-end;
    }

    .rv-message.other {
      align-items:flex-start;
    }

    .rv-message-bubble {
      max-width:80%;
      padding:12px;
      border-radius:15px;
      background:var(--panel2,#171a2b);
      word-break:break-word;
    }

    .rv-message.mine .rv-message-bubble {
      background:#0284c7;
      color:white;
    }

    .rv-global-message p {
      overflow-wrap:anywhere;
    }

    .rv-search-box {
      display:flex;
      gap:10px;
    }

    .rv-search-box input {
      flex:1;
      min-width:0;
    }

    #rvToast {
      position:fixed;
      bottom:25px;
      left:50%;
      transform:translateX(-50%);
      background:#0284c7;
      color:white;
      padding:12px 20px;
      border-radius:12px;
      z-index:999999;
      opacity:0;
      pointer-events:none;
      transition:opacity .2s;
    }

    #rvToast.show {
      opacity:1;
    }

    body.light {
      --bg:#f5f7fb;
      --panel:#ffffff;
      --panel2:#e9edf5;
      --line:#d5dbe7;
      --text:#101827;
    }

    body.light .reel-card {
      background:#111;
    }

    body.light .reel-overlay {
      color:white;
    }

    @media(max-width:700px) {
      .rv-profile-header {
        flex-direction:column;
        text-align:center;
      }

      .rv-search-box {
        flex-direction:column;
      }

      .rv-post {
        border-radius:12px;
      }

      .reel-card {
        border-radius:12px;
      }
    }
  `;

  document.head.appendChild(style);
})();

/* =========================================
   INITIALIZE
========================================= */

document.addEventListener('DOMContentLoaded', rvInitialize);

window.addEventListener('load', rvInitialize);
