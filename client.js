const $ = s => document.querySelector(s);
const token = () => localStorage.getItem('vyroToken');

let me = null;
let mode = 'login';
let socket = null;
let feedCache = [];
let globalSeen = new Set();

const api = async (url, opts = {}) => {
  opts.headers = {
    ...(opts.headers || {}),
    Authorization: 'Bearer ' + token(),
    ...(opts.body instanceof FormData
      ? {}
      : {'Content-Type':'application/json'})
  };

  const r = await fetch(url, opts);

  let d;
  try {
    d = await r.json();
  } catch {
    d = {};
  }

  if (!r.ok) throw Error(d.error || 'Xatolik');
  return d;
};

const img = u => u || '/logo.png';

const esc = s => String(s ?? '').replace(/[&<>'"]/g, c => ({
  '&':'&amp;',
  '<':'&lt;',
  '>':'&gt;',
  '"':'&quot;',
  "'":'&#39;'
}[c]));

const icon = name => ({
  home:'<svg viewBox="0 0 24 24"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></svg>',
  search:'<svg viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg>',
  global:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  chats:'<svg viewBox="0 0 24 24"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6.5A7.5 7.5 0 1 1 20 11.5Z"/><path d="M8 10h8M8 14h5"/></svg>',
  reels:'<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="m10 8 6 4-6 4zM3.5 8h17M8 3l4 5M15 3l4 5"/></svg>',
  add:'<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  profile:'<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>'
})[name] || '';

window.addEventListener('load', () => {
  setTimeout(() => {
    $('#loader')?.classList.add('done');
    setTimeout(() => $('#loader')?.remove(), 400);
    boot();
  }, 500);
});

// TELEGRAM SIDEBAR FIX

function removeSidebarTelegram() {
  document.querySelectorAll('.sidebar a, .sidebar button').forEach(el => {
    const text = el.textContent.trim().toLowerCase();
    const href = el.getAttribute('href') || '';

    if (text === 'telegram' || href.includes('t.me/rovagram_uz')) {
      el.remove();
    }
  });
}

const sidebarObserver = new MutationObserver(() => {
  removeSidebarTelegram();
});

function startSidebarFix() {
  const sidebar = $('.sidebar');
  if (!sidebar) return;

  removeSidebarTelegram();

  sidebarObserver.observe(sidebar, {
    childList:true,
    subtree:true
  });
}

// BOOT

async function boot() {
  if (!token()) return showLanding();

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
  } catch (e) {
    console.error('Boot xatosi:', e);
    localStorage.removeItem('vyroToken');
    showLanding();
  }
}

// LANDING

function showLanding() {
  if ($('#landing')) $('#landing').hidden = false;

  $('#auth').hidden = true;
  $('#app').hidden = true;

  document.querySelectorAll('[data-open-auth]').forEach(btn => {
    btn.onclick = () => {
      showAuth(btn.dataset.openAuth);
    };
  });
}

// AUTH

function showAuth(selectedMode = 'login') {
  mode = selectedMode;

  if ($('#landing')) $('#landing').hidden = true;

  $('#auth').hidden = false;
  $('#app').hidden = true;

  document.querySelectorAll('[data-tab]').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === mode);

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
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          username: f.get('username'),
          password: f.get('password')
        })
      });

      const d = await r.json();

      if (!r.ok) throw Error(d.error || 'Xatolik');

      localStorage.setItem('vyroToken', d.token);
      location.href = '/';

    } catch (x) {
      $('#authError').textContent = x.message;
    }
  };
}

// NAVIGATION

function showApp() {
  $('#auth').hidden = true;
  $('#landing').hidden = true;
  $('#app').hidden = false;

  $('#myName').textContent = '@' + me.username;
  $('#myAvatar').src = img(me.avatar);

  setupNavigation();
  $('#topProfile').onclick = myProfileView;

  if (localStorage.getItem('rovagramTheme') === 'light') {
    document.body.classList.add('light');
  }

  startSidebarFix();
  ensureNavigation();
  removeSidebarTelegram();
}

function setupNavigation() {
  ensureNavigation();
}

function setActiveNav(view) {
  document.querySelectorAll('.sidebar .nav').forEach(b => {
    b.classList.toggle(
      'active',
      b.dataset.view === view ||
      (view === 'create' && b.id === 'createPostNav')
    );
  });
}

function navigate(view) {
  setActiveNav(view);

  const actions = {
    home,
    search:people,
    global:globalChat,
    chats,
    reels,
    profile:myProfileView,
    create:createPost
  };

  (actions[view] || home)();
}

function title(t) {
  const el = $('#pageTitle');
  if (el) el.textContent = t;
}

function ensureNavigation() {
  const sidebar = $('.sidebar');
  if (!sidebar) return;

  const defs = [
    ['home','Bosh sahifa'],
    ['search','Qidiruv'],
    ['global','Global chat'],
    ['chats','Chatlar'],
    ['reels','Reels']
  ];

  // Eski va takroriy tugmalarni olib tashlash
  const allowed = [...defs.map(x => x[0]), 'profile'];

  sidebar.querySelectorAll('[data-view]').forEach(el => {
    if (!allowed.includes(el.dataset.view)) {
      el.remove();
    }
  });

  // Takroriy Post joylash tugmalarini tozalash
  const createButtons = sidebar.querySelectorAll('#createPostNav');

  createButtons.forEach((el, index) => {
    if (index > 0) el.remove();
  });

  // Asosiy navigatsiya tugmalari
  defs.forEach(([key, label]) => {
    let b = sidebar.querySelector(`[data-view="${key}"]`);

    if (!b) {
      b = document.createElement('button');
      b.className = 'nav';
      b.dataset.view = key;
    }

    b.type = 'button';
    b.className = 'nav';
    b.dataset.view = key;

    b.innerHTML = `
      <span class="nav-symbol">${icon(key)}</span>
      <span>${label}</span>
    `;

    sidebar.appendChild(b);
  });

  // Bitta Post joylash tugmasi
  let create = $('#createPostNav');

  if (!create) {
    create = document.createElement('button');
    create.id = 'createPostNav';
    create.className = 'nav';
  }

  create.type = 'button';
  create.className = 'nav';

  create.innerHTML = `
    <span class="nav-symbol">${icon('add')}</span>
    <span>Post joylash</span>
  `;

  sidebar.appendChild(create);

  // Profil tugmasi
  let profile = sidebar.querySelector('[data-view="profile"]');

  if (!profile) {
    profile = document.createElement('button');
    profile.className = 'nav';
    profile.dataset.view = 'profile';
  }

  profile.type = 'button';
  profile.className = 'nav';
  profile.dataset.view = 'profile';

  profile.innerHTML = `
    <span class="nav-symbol">${icon('profile')}</span>
    <span>Profil</span>
  `;

  sidebar.appendChild(profile);

  removeSidebarTelegram();
  setupNavigationHandlers();
}

function setupNavigationHandlers() {
  document.querySelectorAll('.sidebar [data-view]').forEach(b => {
    b.onclick = () => navigate(b.dataset.view);
  });

  const create = $('#createPostNav');

  if (create) {
    create.onclick = () => {
      setActiveNav('create');
      createPost();
    };
  }
}

// HOME

function home() {
  title('Bosh sahifa');

  $('#view').innerHTML = `
    <div class="stories-wrap">
      <div class="stories" id="stories">
        <div class="empty">Storylar yuklanmoqda...</div>
      </div>

      <button class="small-btn story-add" id="addStory">
        <span class="inline-icon">${icon('add')}</span>
        Story
      </button>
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

// STORIES

async function loadStories() {
  const box = $('#stories');
  if (!box) return;

  try {
    const list = await api('/api/stories');

    if (!Array.isArray(list)) {
      throw Error('Story ma’lumotlari noto‘g‘ri');
    }

    const stories = [
      {id:'own', user:me, own:true},
      ...list
    ];

    box.innerHTML = stories.map(s => `
      <button class="story"
        data-story="${esc(s.id)}"
        data-own="${s.own ? '1' : '0'}">

        <span class="story-ring">
          <img src="${esc(img(s.user?.avatar))}">
        </span>

        <small>
          ${s.own ? 'Story qo‘shish' : esc(s.user?.username || 'user')}
        </small>
      </button>
    `).join('');

    box.querySelectorAll('[data-story]').forEach(b => {
      b.onclick = () => {
        if (b.dataset.own === '1') {
          addStory();
        } else {
          const story = list.find(
            x => String(x.id) === String(b.dataset.story)
          );

          viewStory(story);
        }
      };
    });

  } catch (e) {
    console.error('Story xatosi:', e);

    if ($('#stories')) {
      box.innerHTML = `
        <div class="empty">
          Storylarni yuklab bo‘lmadi
        </div>
      `;
    }
  }
}


async function addStory() {
  const f = document.createElement('input');
  f.type = 'file';
  f.accept = 'image/*,video/*,audio/*';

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

      let type = 'image';

      if (up.mimetype.startsWith('video/')) {
        type = 'video';
      } else if (up.mimetype.startsWith('audio/')) {
        type = 'audio';
      }

      await api('/api/stories', {
        method: 'POST',
        body: JSON.stringify({
          url: up.url,
          type
        })
      });

      await loadStories();
      alert('Story muvaffaqiyatli joylandi!');
    } catch (e) {
      alert(e.message);
    }
  };

  f.click();
}
function viewStory(s) {
  if (!s) return;

  const viewer = $('#storyViewer');
  if (!viewer) return;

  viewer.hidden = false;

  let media = '';

  if (s.type === 'audio') {
    media = `
      <div class="story-music-player">
        <div class="music-icon">♫</div>
        <h3>Musiqa</h3>
        <p>@${esc(s.user?.username || 'user')}</p>

        <audio
          src="${esc(s.url)}"
          controls
          autoplay
          preload="auto">
        </audio>
      </div>
    `;
  } else if (s.type === 'video') {
    media = `
      <video
        src="${esc(s.url)}"
        controls
        autoplay
        playsinline>
      </video>
    `;
  } else {
    media = `
      <img
        src="${esc(s.url)}"
        alt="Story">
    `;
  }

  viewer.innerHTML = `
    <div class="story-backdrop" id="storyBackdrop"></div>

    <div class="story-box">
      <button class="story-close" id="closeStory">×</button>

      <div class="story-owner">
        @${esc(s.user?.username || 'user')}
      </div>

      <div class="story-content">
        ${media}
      </div>
    </div>
  `;

  const close = () => {
    const audio = viewer.querySelector('audio');
    const video = viewer.querySelector('video');

    if (audio) audio.pause();
    if (video) video.pause();

    viewer.hidden = true;
    viewer.innerHTML = '';
  };

  $('#closeStory').onclick = close;
  $('#storyBackdrop').onclick = close;
}


// FEED

async function loadFeed() {
  try {
    feedCache = await api('/api/feed');

    const f = $('#feed');
    if (!f) return;

    f.innerHTML = feedCache.map(postHTML).join('') ||
      '<div class="empty panel">Postlar yo‘q. Post joylang!</div>';

    f.querySelectorAll('[data-like]').forEach(b => {
      b.onclick = async () => {
        try {
          await api('/api/posts/' + b.dataset.like + '/like', {
            method:'POST'
          });

          loadFeed();
        } catch (e) {
          alert(e.message);
        }
      };
    });

    f.querySelectorAll('[data-comment]').forEach(b => {
      b.onclick = () => commentPost(b.dataset.comment);
    });

    f.querySelectorAll('[data-share]').forEach(b => {
      b.onclick = () => sharePost(b.dataset.share);
    });

    f.querySelectorAll('[data-user]').forEach(b => {
      b.onclick = () => {
        location.href = '/profile.html?id=' +
          encodeURIComponent(b.dataset.user);
      };
    });

    observePostViews(f);

  } catch (e) {
    if ($('#feed')) {
      $('#feed').innerHTML =
        `<div class="empty">${esc(e.message)}</div>`;
    }
  }
}


function postHTML(p) {
  const url = esc(p.url || '');

  const media = p.type === 'video'
    ? `<video class="feed-media"
        src="${url}"
        controls
        playsinline
        preload="metadata"></video>`
    : `<img class="feed-media"
        src="${url}"
        loading="lazy"
        alt="Post rasmi">`;

  const userId = esc(p.user?.id || '');
  const avatar = esc(img(p.user?.avatar));
  const username = esc(p.user?.username || 'user');
  const displayName = esc(
    p.user?.displayName || p.user?.username || 'user'
  );

  return `
    <article class="feed-card panel" data-view-post="${esc(p.id)}">

      <button
        type="button"
        class="feed-author"
        data-user="${userId}"
        style="
          display:flex;
          align-items:center;
          gap:10px;
          width:100%;
          padding:12px;
          border:0;
          background:transparent;
          color:inherit;
          text-align:left;
          cursor:pointer;
        ">

        <img
          src="${avatar}"
          alt="${username}"
          style="
            width:38px !important;
            height:38px !important;
            min-width:38px;
            max-width:38px;
            border-radius:50%;
            object-fit:cover;
            flex-shrink:0;
          ">

        <span style="display:flex;flex-direction:column">
          <b>${displayName}</b>
          <small>@${username}</small>
        </span>

      </button>

      <div class="feed-media-wrap">
        ${media}
      </div>

      <p class="caption">${esc(p.caption || '')}</p>

      <div class="feed-actions">

        <button class="small-btn" data-like="${esc(p.id)}">
          ♥ ${p.likes?.length || 0}
        </button>

        <button class="small-btn" data-comment="${esc(p.id)}">
          Comment · ${p.comments?.length || 0}
        </button>

        <button class="small-btn" data-share="${esc(p.id)}">
          ↗ Uzatish
        </button>

        <span class="post-views">
          👁 ${p.viewsCount || 0}
        </span>

      </div>
    </article>
  `;
}

// POST VIEWS OBSERVER

function observePostViews(container) {
  if (!container) return;

  const cards = container.querySelectorAll('[data-view-post]');

  if (!('IntersectionObserver' in window)) {
    cards.forEach(card => countPostView(card));
    return;
  }

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;

      const card = entry.target;

      observer.unobserve(card);
      countPostView(card);
    });
  }, {
    threshold:0.5
  });

  cards.forEach(card => observer.observe(card));
}

async function countPostView(card) {
  if (card.dataset.viewCounted === '1') return;

  card.dataset.viewCounted = '1';

  const postId = card.dataset.viewPost;

  try {
    const result = await api(
      '/api/posts/' + encodeURIComponent(postId) + '/view',
      {method:'POST'}
    );

    const count = card.querySelector('[data-view-count]');

    if (count) {
      count.textContent = result.viewsCount;
    }
  } catch (e) {
    card.dataset.viewCounted = '0';
    console.error('Post view xatosi:', e.message);
  }
}

// COMMENT

async function commentPost(id) {
  const text = prompt('Izoh:');
  if (!text?.trim()) return;

  try {
    await api('/api/posts/' + id + '/comments', {
      method:'POST',
      body:JSON.stringify({text})
    });

    if ($('#reelsFeed')) {
      loadReels();
    } else {
      loadFeed();
    }
  } catch (e) {
    alert(e.message);
  }
}

// SHARE POST / REEL

async function sharePost(id) {
  try {
    const list = await api('/api/chats');

    let modal = $('#reelShareModal');

    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'reelShareModal';
      modal.className = 'share-modal';
      document.body.append(modal);
    }

    modal.hidden = false;

    modal.innerHTML = `
      <div class="share-backdrop" data-share-close></div>

      <section class="share-content">

        <button class="modal-close"
          data-share-close
          aria-label="Yopish">×</button>

        <h3>Kimga yuboramiz?</h3>

        <p class="muted">
          Avval yozishgan foydalanuvchilaringiz
        </p>

        <div class="share-contacts">

          ${
            list.map(u => `
              <button class="share-contact"
                data-share-user="${esc(u.id)}">

                <img src="${esc(img(u.avatar))}">

                <span>
                  <b>${esc(u.displayName || u.username)}</b>
                  <small>@${esc(u.username)}</small>
                </span>

                <span class="share-arrow">›</span>
              </button>
            `).join('') ||
            '<div class="empty">Hali chatlaringiz yo‘q</div>'
          }

        </div>
      </section>
    `;

    modal.querySelectorAll('[data-share-close]').forEach(x => {
      x.onclick = () => modal.hidden = true;
    });

    modal.querySelectorAll('[data-share-user]').forEach(x => {
      x.onclick = () => {
        location.href =
          '/chat.html?with=' +
          encodeURIComponent(x.dataset.shareUser) +
          '&share=' +
          encodeURIComponent(id);
      };
    });

  } catch (e) {
    alert(e.message);
  }
}

// CREATE POST

function createPost() {
  title('Post joylash');

  $('#view').innerHTML = `
    <div class="panel"
      style="max-width:550px;margin:auto;padding:22px;border-radius:22px">

      <h2 style="margin-top:0">
        <span class="inline-icon">${icon('add')}</span>
        Yangi post
      </h2>

      <input id="postMedia"
        type="file"
        accept="image/*,video/*"
        style="width:100%">

      <div id="postPreview" style="margin-top:15px"></div>

      <textarea id="postCaption"
        maxlength="500"
        placeholder="Nimalar bilan bo‘lishmoqchisiz?"
        style="width:100%;min-height:120px;margin-top:16px;padding:14px;border-radius:15px;resize:vertical"></textarea>

      <button class="primary"
        id="publishPost"
        style="width:100%;margin-top:15px">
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

      video.style.cssText =
        'width:100%;max-height:400px;border-radius:15px';

      preview.appendChild(video);
    } else {
      const image = document.createElement('img');
      image.src = url;

      image.style.cssText =
        'width:100%;max-height:400px;object-fit:contain;border-radius:15px';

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
        method:'POST',
        body:fd
      });

      await api('/api/posts', {
        method:'POST',
        body:JSON.stringify({
          url:up.url,
          caption:$('#postCaption').value,
          type:up.mimetype.startsWith('video/')
            ? 'video'
            : 'image'
        })
      });

      status.textContent = 'Post muvaffaqiyatli joylandi!';

      setActiveNav('home');
      home();

    } catch (e) {
      status.textContent = e.message;
    } finally {
      publish.disabled = false;
    }
  };
}

// REELS

async function reels() {
  title('Reels');

  $('#view').innerHTML = `
    <div class="reels-toolbar">
      <div>
        <h3>Reels</h3>
        <p>Qisqa videolar lentasi</p>
      </div>

      <button class="small-btn" id="reelsRefresh">
        Yangilash
      </button>
    </div>

    <div class="reels-feed" id="reelsFeed">
      <div class="empty">Videolar yuklanmoqda...</div>
    </div>
  `;

  $('#reelsRefresh').onclick = loadReels;
  await loadReels();
}

async function loadReels() {
  const box = $('#reelsFeed');
  if (!box) return;

  try {
    const list = await api('/api/reels');

    box.innerHTML = list.map(p => `
      <article class="reel-card">

        <video
          src="${esc(p.url)}"
          controls
          playsinline
          preload="metadata">
        </video>

        <div class="reel-overlay">

          <button class="reel-author"
            data-reel-user="${esc(p.user?.id || '')}">
            @${esc(p.user?.username || 'user')}
          </button>

          <p>${esc(p.caption || '')}</p>

          <div class="reel-actions">

            <button data-reel-like="${esc(p.id)}">
              ♥ ${(p.likes || []).length}
            </button>

            <button data-reel-comment="${esc(p.id)}">
              Izoh ${(p.comments || []).length}
            </button>

            <button data-reel-share="${esc(p.id)}">
              Ulashish
            </button>

          </div>
        </div>
      </article>
    `).join('') ||
      '<div class="empty panel">Hozircha Reels videolari yo‘q. Video post joylang!</div>';

    box.querySelectorAll('[data-reel-user]').forEach(b => {
      b.onclick = () => {
        location.href = '/profile.html?id=' +
          encodeURIComponent(b.dataset.reelUser);
      };
    });

    box.querySelectorAll('[data-reel-like]').forEach(b => {
      b.onclick = async () => {
        try {
          await api('/api/posts/' + b.dataset.reelLike + '/like', {
            method:'POST'
          });

          loadReels();
        } catch (e) {
          alert(e.message);
        }
      };
    });

    box.querySelectorAll('[data-reel-comment]').forEach(b => {
      b.onclick = () => commentPost(b.dataset.reelComment);
    });

    box.querySelectorAll('[data-reel-share]').forEach(b => {
      b.onclick = () => sharePost(b.dataset.reelShare);
    });

  } catch (e) {
    box.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

// SEARCH

function search() {
  people();
}

function people() {
  title('Qidiruv');

  $('#view').innerHTML = `
    <input class="search"
      id="searchUsers"
      placeholder="Nik yoki ism qidirish...">

    <div class="grid"
      id="peopleGrid"
      style="margin-top:18px">
    </div>
  `;

  loadUsers();

  $('#searchUsers').oninput = e => {
    loadUsers(e.target.value);
  };
}

async function loadUsers(q = '') {
  try {
    const users = await api(
      '/api/users?q=' + encodeURIComponent(q)
    );

    const grid = $('#peopleGrid');
    if (!grid) return;

    grid.innerHTML = users.map(u => `
      <article class="user-card">

        <img class="avatar"
          src="${esc(img(u.avatar))}">

        <div class="meta">
          <b>${esc(u.displayName)}</b>
          <span class="muted">@${esc(u.username)}</span>
        </div>

        <button class="small-btn"
          data-open-user="${esc(u.id)}">
          Profil
        </button>

      </article>
    `).join('') ||
      '<div class="empty">Foydalanuvchi topilmadi</div>';

    grid.querySelectorAll('[data-open-user]').forEach(b => {
      b.onclick = () => {
        location.href = '/profile.html?id=' +
          encodeURIComponent(b.dataset.openUser);
      };
    });

  } catch (e) {
    if ($('#peopleGrid')) {
      $('#peopleGrid').textContent = e.message;
    }
  }
}

// CHATS

async function chats() {
  title('Chatlar');

  $('#view').innerHTML = `
    <section class="notes-section">
      <div class="notes-heading">
        <div>
          <h3>Notes</h3>
          <p>24 soatlik qisqa yozuvlar</p>
        </div>

        <button class="small-btn" id="addNote">
          + Note yozish
        </button>
      </div>

      <div class="notes-list" id="notesList">
        <div class="empty">Notes yuklanmoqda...</div>
      </div>
    </section>

    <h3 class="chat-section-title">Xabarlar</h3>

    <div id="chatList" class="chat-list">
      <div class="empty">Chatlar yuklanmoqda...</div>
    </div>
  `;

  $('#addNote').onclick = createNote;

  await loadNotes();

  if (socket) {
    socket.off('notes-updated');
    socket.on('notes-updated', () => {
      if ($('#notesList')) loadNotes();
    });
  }

  try {
    const list = await api('/api/chats');
    const box = $('#chatList');

    if (!box) return;

    box.innerHTML = list.map(x => `
      <a class="chat-item"
        href="/chat.html?with=${encodeURIComponent(x.id)}">

        <img src="${esc(img(x.avatar))}">

        <span>
          <b>${esc(x.displayName)}</b>
          <small>@${esc(x.username)}</small>

          <p>
            ${esc(
              x.lastMessage?.text ||
              (x.lastMessage?.postId
                ? 'Post yuborildi'
                : x.lastMessage?.audioUrl
                  ? 'Ovozli xabar'
                  : '')
            )}
          </p>
        </span>

        ${x.unread
          ? `<b class="unread-count">${x.unread}</b>`
          : ''
        }

        <i class="${x.online ? 'online-dot' : ''}"></i>
      </a>
    `).join('') ||
      '<div class="empty">Hali shaxsiy chat yo‘q</div>';

  } catch (e) {
    if ($('#chatList')) {
      $('#chatList').textContent = e.message;
    }
  }
}

async function loadNotes() {
  const box = $('#notesList');
  if (!box) return;

  try {
    const notes = await api('/api/notes');

    if (!$('#notesList')) return;

    box.innerHTML = `
      <button class="note-card note-create"
        id="noteCreateCard">
        <img src="${esc(img(me.avatar))}">
        <span>+ Note qo‘shish</span>
      </button>

      ${notes.map(n => `
        <button class="note-card"
          data-note-id="${esc(n.id)}"
          data-note-user="${esc(n.userId)}">

          <img src="${esc(img(n.user?.avatar))}">

          <span>
            <b>@${esc(n.user?.username || 'user')}</b>
            <small>${esc(n.text)}</small>
          </span>

          ${n.mine ? '<i>O‘zingizniki</i>' : ''}
        </button>
      `).join('')}
    `;

    $('#noteCreateCard').onclick = createNote;

    box.querySelectorAll('[data-note-id]').forEach(b => {
      b.onclick = () => openNote(b.dataset.noteId);
    });

  } catch (e) {
    box.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

async function createNote() {
  const text = prompt('Note matnini yozing (60 ta belgigacha):');

  if (!text?.trim()) return;

  try {
    await api('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ text: text.trim() })
    });

    await loadNotes();
  } catch (e) {
    alert(e.message);
  }
}

async function openNote(id) {
  try {
    const notes = await api('/api/notes');
    const note = notes.find(n => n.id === id);

    if (!note) {
      alert('Note topilmadi yoki muddati tugagan.');
      return;
    }

    if (note.mine) {
      if (confirm('O‘z Note’ingizni o‘chirmoqchimisiz?')) {
        await api('/api/notes/' + id, {
          method: 'DELETE'
        });

        await loadNotes();
      }

      return;
    }

    const answer = prompt(
      '@' + note.user.username + ': ' + note.text +
      '\\n\\nJavob yozish uchun matn kiriting:'
    );

    if (!answer?.trim()) return;

    location.href =
      '/chat.html?with=' +
      encodeURIComponent(note.userId) +
      '&noteReply=' +
      encodeURIComponent(answer.trim());

  } catch (e) {
    alert(e.message);
  }
}

// GLOBAL CHAT

function globalChat() {
  title('Global chat');
  globalSeen = new Set();

  $('#view').innerHTML = `
    <div class="chat-shell"
      style="display:flex;flex-direction:column;height:calc(100dvh - 150px);min-height:400px">

      <div class="chat-head">
        ROVAGRAM Global
      </div>

      <div id="globalStatus"
        class="muted"
        style="padding:8px 14px">
        Ulanmoqda...
      </div>

      <div id="globalMessages"
        class="messages"
        style="flex:1;overflow:auto;display:flex;flex-direction:column;gap:14px;padding:16px">
      </div>

      <form class="composer" id="globalForm">

        <input id="globalInput"
          placeholder="Global chatga yozing..."
          maxlength="1000"
          autocomplete="off">

        <button class="primary"
          id="globalSend"
          type="submit"
          aria-label="Yuborish">

          <svg viewBox="0 0 24 24"
            width="20"
            height="20">

            <path
              d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"/>
          </svg>

        </button>
      </form>
    </div>
  `;

  const status = $('#globalStatus');
  const send = $('#globalSend');
  const box = $('#globalMessages');

  if (!socket) return;

  socket.off('global-message');
  socket.on('global-message', addGlobal);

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

  socket.off('connect', globalConnected);
  socket.on('connect', globalConnected);

  if (socket.connected) {
    globalConnected();
  }

  api('/api/global').then(ms => {
    if (!$('#globalMessages')) return;

    box.innerHTML = '';
    globalSeen.clear();

    ms.forEach(addGlobal);
  }).catch(e => {
    status.textContent = e.message;
  });

  $('#globalForm').onsubmit = e => {
    e.preventDefault();

    const input = $('#globalInput');
    const value = input.value.trim();

    if (!value || !socket.connected) return;

    send.disabled = true;
    socket.emit('global-message', {text:value});

    input.value = '';
    input.focus();

    send.disabled = false;
  };
}

function addGlobal(m) {
  const box = $('#globalMessages');
  if (!box || !m) return;

  if (m.id && globalSeen.has(m.id)) return;
  if (m.id) globalSeen.add(m.id);

  const userId = m.userId || m.user?.id;
  const username = m.username || m.user?.username || 'user';
  const displayName =
    m.displayName || m.user?.displayName || username;

  const avatarUrl = m.avatar || m.user?.avatar || '';
  const mine = userId === me.id;

  const row = document.createElement('div');

  row.className = 'global-row';

  row.style.cssText = `
    display:flex;
    align-items:flex-end;
    gap:9px;
    max-width:100%;
    ${mine ? 'justify-content:flex-end;' : 'justify-content:flex-start;'}
  `;

  const profile =
    '/profile.html?id=' + encodeURIComponent(userId || '');

  const avatar = document.createElement('a');
  avatar.href = profile;
  avatar.style.cssText = 'flex-shrink:0;text-decoration:none';

  if (avatarUrl) {
    const im = document.createElement('img');
    im.src = avatarUrl;

    im.style.cssText =
      'width:38px;height:38px;border-radius:50%;object-fit:cover';

    avatar.appendChild(im);
  } else {
    const fallback = document.createElement('div');

    fallback.textContent =
      displayName.charAt(0).toUpperCase();

    fallback.style.cssText =
      'width:38px;height:38px;border-radius:50%;background:#292438;color:#c4b5fd;display:flex;align-items:center;justify-content:center;font-weight:bold';

    avatar.appendChild(fallback);
  }

  const content = document.createElement('div');

  content.style.cssText =
    'max-width:min(75%,450px);min-width:0';

  const name = document.createElement('a');
  name.href = profile;
  name.textContent =
    displayName + ' (@' + username + ')';

  name.style.cssText =
    'display:block;font-size:12px;color:#b9a0ff;text-decoration:none;margin:0 4px 5px';

  const bubble = document.createElement('div');
  bubble.textContent = m.text || '';

  bubble.style.cssText = `
    padding:12px 15px;
    border-radius:18px;
    word-break:break-word;
    white-space:pre-wrap;
    color:inherit;
    background:${mine ? '#7449bd' : 'var(--panel,#20202b)'};
  `;

  const stamp = document.createElement('small');

  stamp.textContent = new Date(
    m.createdAt || Date.now()
  ).toLocaleTimeString('uz-UZ', {
    hour:'2-digit',
    minute:'2-digit'
  });

  stamp.style.cssText =
    'display:block;opacity:.6;font-size:10px;margin:5px 4px';

  content.append(name, bubble, stamp);

  if (mine) {
    row.append(content, avatar);
  } else {
    row.append(avatar, content);
  }

  box.appendChild(row);
  box.scrollTop = box.scrollHeight;
}

// PROFILE

function myProfileView() {
  if (!me?.id) return;

  location.href =
    '/profile.html?id=' + encodeURIComponent(me.id);
}

/* ================================
   ROVAGRAM THEME + LANGUAGE
================================ */

const rvLangs = {
  uz: {
    'Bosh sahifa':'Bosh sahifa',
    'Qidiruv':'Qidiruv',
    'Global chat':'Global chat',
    'Chatlar':'Chatlar',
    'Reels':'Reels',
    'Post joylash':'Post joylash',
    'Profil':'Profil',
    'Yangi post':'Yangi post',
    'Postni joylash':'Postni joylash',
    'Postlar yo‘q. Post joylang!':'Postlar yo‘q. Post joylang!',
    'Story qo‘shish':'Story qo‘shish',
    'Storylar yuklanmoqda...':'Storylar yuklanmoqda...',
    'Postlar yuklanmoqda...':'Postlar yuklanmoqda...',
    'Story':'Story',
    'Kimga yuboramiz?':'Kimga yuboramiz?',
    'Yopish':'Yopish',
    'Uzatish':'Uzatish',
    'Ulashish':'Ulashish',
    'Izoh':'Izoh',
    'Yangilash':'Yangilash',
    'Nimalar bilan bo‘lishmoqchisiz?':'Nimalar bilan bo‘lishmoqchisiz?',
    'Nik yoki ism qidirish...':'Nik yoki ism qidirish...',
    'Foydalanuvchi topilmadi':'Foydalanuvchi topilmadi',
    'Hali shaxsiy chat yo‘q':'Hali shaxsiy chat yo‘q',
    'Global chatga yozing...':'Global chatga yozing...',
    'Yuborish':'Yuborish',
    'Musiqa':'Musiqa',
    'Post muvaffaqiyatli joylandi!':'Post muvaffaqiyatli joylandi!',
    'Rasm yoki video tanlang':'Rasm yoki video tanlang',
    'Yuklanmoqda...':'Yuklanmoqda...',
    'Story muvaffaqiyatli joylandi!':'Story muvaffaqiyatli joylandi!',
    'Storylarni yuklab bo‘lmadi':'Storylarni yuklab bo‘lmadi',
    'Hali chatlaringiz yo‘q':'Hali chatlaringiz yo‘q',
    'Qisqa videolar lentasi':'Qisqa videolar lentasi',
    'Post yuborildi':'Post yuborildi',
    'Ovozli xabar':'Ovozli xabar',
    'Avval yozishgan foydalanuvchilaringiz':'Avval yozishgan foydalanuvchilaringiz',
    'Online':'Online',
    'Yangi post':'Yangi post'
  },

  ru: {
    'Bosh sahifa':'Главная',
    'Qidiruv':'Поиск',
    'Global chat':'Глобальный чат',
    'Chatlar':'Чаты',
    'Reels':'Рилсы',
    'Post joylash':'Создать пост',
    'Profil':'Профиль',
    'Yangi post':'Новый пост',
    'Postni joylash':'Опубликовать',
    'Postlar yo‘q. Post joylang!':'Постов нет. Создайте пост!',
    'Story qo‘shish':'Добавить историю',
    'Storylar yuklanmoqda...':'Загрузка историй...',
    'Postlar yuklanmoqda...':'Загрузка постов...',
    'Story':'История',
    'Kimga yuboramiz?':'Кому отправить?',
    'Yopish':'Закрыть',
    'Uzatish':'Отправить',
    'Ulashish':'Поделиться',
    'Izoh':'Комментарий',
    'Yangilash':'Обновить',
    'Nimalar bilan bo‘lishmoqchisiz?':'Чем хотите поделиться?',
    'Nik yoki ism qidirish...':'Поиск имени или ника...',
    'Foydalanuvchi topilmadi':'Пользователь не найден',
    'Hali shaxsiy chat yo‘q':'Личных чатов пока нет',
    'Global chatga yozing...':'Напишите в глобальный чат...',
    'Yuborish':'Отправить',
    'Musiqa':'Музыка',
    'Post muvaffaqiyatli joylandi!':'Пост успешно опубликован!',
    'Rasm yoki video tanlang':'Выберите фото или видео',
    'Yuklanmoqda...':'Загрузка...',
    'Story muvaffaqiyatli joylandi!':'История успешно опубликована!',
    'Storylarni yuklab bo‘lmadi':'Не удалось загрузить истории',
    'Hali chatlaringiz yo‘q':'Чатов пока нет',
    'Qisqa videolar lentasi':'Лента коротких видео',
    'Post yuborildi':'Пост отправлен',
    'Ovozli xabar':'Голосовое сообщение',
    'Avval yozishgan foydalanuvlaringiz':'Ваши контакты',
    'Avval yozishgan foydalanuvlaringiz':'Пользователи, с которыми вы общались',
    'Online':'В сети',
    'Hozircha Reels videolari yo‘q. Video post joylang!':'Рилсов пока нет. Опубликуйте видео!'
  },

  en: {
    'Bosh sahifa':'Home',
    'Qidiruv':'Search',
    'Global chat':'Global chat',
    'Chatlar':'Chats',
    'Reels':'Reels',
    'Post joylash':'Create post',
    'Profil':'Profile',
    'Yangi post':'New post',
    'Postni joylash':'Publish post',
    'Postlar yo‘q. Post joylang!':'No posts yet. Create a post!',
    'Story qo‘shish':'Add story',
    'Storylar yuklanmoqda...':'Loading stories...',
    'Postlar yuklanmoqda...':'Loading posts...',
    'Story':'Story',
    'Kimga yuboramiz?':'Send to whom?',
    'Yopish':'Close',
    'Uzatish':'Send',
    'Ulashish':'Share',
    'Izoh':'Comment',
    'Yangilash':'Refresh',
    'Nimalar bilan bo‘lishmoqchisiz?':'What would you like to share?',
    'Nik yoki ism qidirish...':'Search name or username...',
    'Foydalanuvchi topilmadi':'User not found',
    'Hali shaxsiy chat yo‘q':'No private chats yet',
    'Global chatga yozing...':'Write in global chat...',
    'Yuborish':'Send',
    'Musiqa':'Music',
    'Post muvaffaqiyatli joylandi!':'Post published successfully!',
    'Rasm yoki video tanlang':'Choose an image or video',
    'Yuklanmoqda...':'Uploading...',
    'Story muvaffaqiyatli joylandi!':'Story published successfully!',
    'Storylarni yuklab bo‘lmadi':'Could not load stories',
    'Hali chatlaringiz yo‘q':'No chats yet',
    'Qisqa videolar lentasi':'Short video feed',
    'Post yuborildi':'Post shared',
    'Ovozli xabar':'Voice message',
    'Avval yozishgan foydalanuvlaringiz':'Your previous contacts',
    'Online':'Online',
    'Hozircha Reels videolari yo‘q. Video post joylang!':'No Reels yet. Publish a video!'
  }
};

function rvGetLang() {
  return localStorage.getItem('rovagramLang') || 'uz';
}

function rvSetLang(lang) {
  localStorage.setItem('rovagramLang', lang);
  rvTranslatePage();
}

function rvTranslateText(text) {
  const lang = rvGetLang();
  return rvLangs[lang]?.[text] || text;
}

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
    if (!node.__rvOriginal) {
      node.__rvOriginal = node.nodeValue;
    }

    const original = node.__rvOriginal.trim();

    if (!original) return;

    const translated = rvTranslateText(original);

    if (translated !== original) {
      node.nodeValue = node.nodeValue.replace(
        original,
        translated
      );
    } else if (
      Object.values(rvLangs).some(
        dict => Object.values(dict).includes(original)
      )
    ) {
      node.nodeValue = node.nodeValue.replace(
        original,
        original
      );
    }
  });

  document.querySelectorAll(
    'input[placeholder],textarea[placeholder]'
  ).forEach(el => {
    if (!el.dataset.rvOriginal) {
      el.dataset.rvOriginal = el.placeholder;
    }

    el.placeholder =
      rvTranslateText(el.dataset.rvOriginal);
  });

  const langButton = document.querySelector('#rvLanguage');

  if (langButton) {
  langButton.value = lang;
  }
}

/* THEME */

function rvSetTheme(theme) {
  document.body.classList.toggle('light', theme === 'light');

  localStorage.setItem('rovagramTheme', theme);

  const btn = document.querySelector('#rvTheme');

  if (btn) {
    btn.textContent =
      theme === 'light' ? '☀️' : '🌙';
  }
}

function rvToggleTheme() {
  const next =
    document.body.classList.contains('light')
      ? 'dark'
      : 'light';

  rvSetTheme(next);
}

/* SETTINGS UI */

function rvCreateSettings() {
  if (document.querySelector('#rvSettings')) return;

  const header = document.querySelector('.rov-header');

  if (!header) return;

  const box = document.createElement('div');

  box.id = 'rvSettings';

  box.innerHTML = `
    <button id="rvTheme"
      class="small-btn"
      type="button"
      title="Theme">
      🌙
    </button>

    <select id="rvLanguage"
      class="small-btn"
      aria-label="Language">

      <option value="uz">UZ</option>
      <option value="ru">RU</option>
      <option value="en">EN</option>

    </select>
  `;

  header.appendChild(box);

  document.querySelector('#rvTheme').onclick =
    rvToggleTheme;

  document.querySelector('#rvLanguage').onchange =
    e => rvSetLang(e.target.value);
}

/* INITIALIZATION */


function rvInitialize() {
  rvSetTheme(
    localStorage.getItem('rovagramTheme') || 'dark'
  );

  rvCreateSettings();

  const language = document.querySelector('#rvLanguage');

  if (language) {
    const savedLang = localStorage.getItem('rovagramLang') || 'uz';

    language.value = savedLang;

    language.onchange = e => {
      rvSetLang(e.target.value);
    };
  }

  rvTranslatePage();
}

/* DYNAMIC CONTENT */

const rvObserver = new MutationObserver(() => {
  rvCreateSettings();
  rvTranslatePage();
});

rvObserver.observe(document.body, {
  childList:true,
  subtree:true
});

document.addEventListener('DOMContentLoaded', rvInitialize);

window.addEventListener('load', rvInitialize);
/* ROVAGRAM MULTI LANGUAGE FIX */

const translations = {
  uz: {
    home: "Bosh sahifa",
    reels: "Reels",
    messages: "Xabarlar",
    profile: "Profil",
    search: "Qidirish",
    login: "Kirish",
    register: "Ro‘yxatdan o‘tish",
    settings: "Sozlamalar"
  },
  ru: {
    home: "Главная",
    reels: "Рилс",
    messages: "Сообщения",
    profile: "Профиль",
    search: "Поиск",
    login: "Войти",
    register: "Регистрация",
    settings: "Настройки"
  },
  en: {
    home: "Home",
    reels: "Reels",
    messages: "Messages",
    profile: "Profile",
    search: "Search",
    login: "Login",
    register: "Sign up",
    settings: "Settings"
  }
};

function setLanguage(lang) {
  if (!translations[lang]) return;

  localStorage.setItem("rovagramLanguage", lang);

  document.querySelectorAll("[data-i18n]").forEach(el => {
    const key = el.dataset.i18n;

    if (translations[lang][key]) {
      el.textContent = translations[lang][key];
    }
  });

  document.querySelectorAll("[data-language]").forEach(btn => {
    btn.classList.toggle(
      "active",
      btn.dataset.language === lang
    );
  });
}

function loadLanguage() {
  const lang = localStorage.getItem("rovagramLanguage") || "uz";
  setLanguage(lang);
}

document.addEventListener("click", e => {
  const btn = e.target.closest("[data-language]");

  if (btn) {
    setLanguage(btn.dataset.language);
  }
});

loadLanguage();
