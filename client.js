const $ = s => document.querySelector(s);
const token = () => localStorage.getItem('vyroToken');

let me = null;
let mode = 'login';
let socket = null;
let feedCache = [];
let globalSeen = new Set();
let storyGroups = [];
let activeStoryGroup = null;
let activeStoryIndex = 0;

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
    rvRememberAccount(me, token());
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
        x.classList.toggle('active', x.dataset.tab === mode);
      });
    };
  });

  $('#authForm').onsubmit = async e => {
    e.preventDefault();

    const f = new FormData(e.target);
    const errorBox = $('#authError');

    errorBox.textContent = '';

    try {
      let deviceId = localStorage.getItem('rovagramDeviceId');

      if (!deviceId) {
        deviceId = crypto.randomUUID();
        localStorage.setItem('rovagramDeviceId', deviceId);
      }

      const response = await fetch('/api/' + mode, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          username: f.get('username'),
          password: f.get('password'),
          deviceId: deviceId
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw Error(data.error || 'Xatolik yuz berdi');
      }

      if (!data.token) {
        throw Error('Server token yubormadi.');
      }

      localStorage.setItem('vyroToken', data.token);

      location.href = '/';

    } catch (error) {
      errorBox.textContent = error.message;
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

  if (localStorage.getItem('rovagramTheme') === 'light') {
    document.body.classList.add('light');
  }

  startSidebarFix();
  ensureNavigation();
  setupAccountSwitcher();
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
    // Profil tugmasining boshqaruvi Account Switcher'da
    if (b.dataset.view === 'profile') return;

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

  ensureStoryStyles();
  loadStories();
  loadFeed();

  $('#addStory').onclick = addStory;
}

// STORIES

// STORIES — GROUPED + VIP

async function loadStories() {
  const box = $('#stories');
  if (!box) return;

  try {
    const list = await api('/api/stories');

    if (!Array.isArray(list)) {
      throw Error('Story ma’lumotlari noto‘g‘ri');
    }

    const grouped = new Map();

    list.forEach(story => {
      const userId = String(story.userId || story.user?.id || '');
      if (!userId || !story.user) return;

      if (!grouped.has(userId)) {
        grouped.set(userId, {
          user: story.user,
          stories: []
        });
      }

      grouped.get(userId).stories.push(story);
    });

    storyGroups = [...grouped.values()];

    // Eng eski Story birinchi bo‘lib ochiladi
    storyGroups.forEach(group => {
      group.stories.sort((a, b) => a.createdAt - b.createdAt);
      group.vip = group.stories.some(s => s.vip === true);
    });

    const ownGroup = storyGroups.find(
      g => String(g.user.id) === String(me.id)
    );

    const otherGroups = storyGroups.filter(
      g => String(g.user.id) !== String(me.id)
    );

    const ownButton = `
      <button class="story" id="ownStoryButton" type="button">
        <span class="story-ring ${ownGroup?.vip ? 'vip-story' : ''}">
          <img src="${esc(img(me.avatar))}" alt="Sizning avataringiz">
        </span>
        <small>${ownGroup ? 'Mening Storyim' : 'Story qo‘shish'}</small>
      </button>
    `;

    box.innerHTML = ownButton + otherGroups.map((group, index) => `
      <button
        class="story"
        type="button"
        data-story-group="${index}">

        <span class="story-ring ${group.vip ? 'vip-story' : ''}">
          <img
            src="${esc(img(group.user.avatar))}"
            alt="${esc(group.user.username || 'user')}">
        </span>

        <small>${esc(group.user.username || 'user')}</small>
      </button>
    `).join('');

    $('#ownStoryButton').onclick = () => {
      if (ownGroup) {
        openStoryGroup(ownGroup);
      } else {
        addStory();
      }
    };

    box.querySelectorAll('[data-story-group]').forEach(button => {
      button.onclick = () => {
        const group = otherGroups[Number(button.dataset.storyGroup)];
        if (group) openStoryGroup(group);
      };
    });

  } catch (e) {
    console.error('Story xatosi:', e);

    if ($('#stories')) {
      box.innerHTML = `
        <div class="empty">Storylarni yuklab bo‘lmadi</div>
      `;
    }
  }
}


// STORY JOYLASH

async function addStory() {
  const f = document.createElement('input');
  f.type = 'file';
  f.accept = 'image/*,video/*,audio/*';

  f.onchange = async () => {
    const file = f.files?.[0];
    if (!file) return;

    // Faqat Verified akkaunt VIP tanlay oladi
    let vip = false;

    if (me?.verified === true) {
      vip = confirm(
        'VIP Story joylamoqchimisiz?\n\n' +
        'OK — VIP Story\n' +
        'Cancel — Oddiy Story'
      );
    }

    try {
      const fd = new FormData();
      fd.append('media', file);

      const up = await api('/api/upload', {
        method: 'POST',
        body: fd
      });

      const mimetype = String(up.mimetype || '');

      let type = 'image';

      if (mimetype.startsWith('video/')) {
        type = 'video';
      } else if (mimetype.startsWith('audio/')) {
        type = 'audio';
      }

      await api('/api/stories', {
        method: 'POST',
        body: JSON.stringify({
          url: up.url,
          type,
          vip
        })
      });

      await loadStories();

      alert(
        vip
          ? 'VIP Story muvaffaqiyatli joylandi! ⭐'
          : 'Story muvaffaqiyatli joylandi!'
      );

    } catch (e) {
      alert(e.message);
    }
  };

  f.click();
}


// STORY GURUHINI OCHISH

function openStoryGroup(group, startIndex = 0) {
  if (!group?.stories?.length) return;

  activeStoryGroup = group;
  activeStoryIndex = Math.max(
    0,
    Math.min(startIndex, group.stories.length - 1)
  );

  renderActiveStory();
}


// STORY KO‘RISH

function renderActiveStory() {
  const viewer = $('#storyViewer');

  if (!viewer || !activeStoryGroup) return;

  const stories = activeStoryGroup.stories;
  const s = stories[activeStoryIndex];

  if (!s) return;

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
      <img src="${esc(s.url)}" alt="Story">
    `;
  }

  const progress = stories.map((story, index) => `
    <span class="story-progress-part">
      <i class="${index < activeStoryIndex ? 'completed' : ''}"></i>
    </span>
  `).join('');

  viewer.innerHTML = `
    <div class="story-backdrop" id="storyBackdrop"></div>

    <div class="story-box">

      <div class="story-progress">
        ${progress}
      </div>

      <div class="story-owner">
        <img src="${esc(img(s.user?.avatar))}" alt="">
        <span>@${esc(s.user?.username || 'user')}</span>
        ${s.vip ? '<b class="story-vip-label">★ VIP</b>' : ''}
      </div>

      <button class="story-close" id="closeStory" type="button">×</button>

      <button
        class="story-nav story-prev"
        id="prevStory"
        type="button"
        aria-label="Oldingi Story">‹</button>

      <div class="story-content">
        ${media}
      </div>

      <button
        class="story-nav story-next"
        id="nextStory"
        type="button"
        aria-label="Keyingi Story">›</button>

      <div class="story-counter">
        ${activeStoryIndex + 1} / ${stories.length}
      </div>

    </div>
  `;

  const close = () => {
    const audio = viewer.querySelector('audio');
    const video = viewer.querySelector('video');

    audio?.pause();
    video?.pause();

    viewer.hidden = true;
    viewer.innerHTML = '';

    activeStoryGroup = null;
    activeStoryIndex = 0;
  };

  const move = direction => {
    const next = activeStoryIndex + direction;

    if (next < 0) return;

    if (next >= stories.length) {
      close();
      return;
    }

    renderStoryAt(next);
  };

  $('#closeStory').onclick = close;
  $('#storyBackdrop').onclick = close;
  $('#prevStory').onclick = () => move(-1);
  $('#nextStory').onclick = () => move(1);
}


// STORY INDEXINI O‘ZGARTIRISH

function renderStoryAt(index) {
  if (!activeStoryGroup) return;

  const stories = activeStoryGroup.stories;

  if (index < 0 || index >= stories.length) return;

  const viewer = $('#storyViewer');
  const oldAudio = viewer?.querySelector('audio');
  const oldVideo = viewer?.querySelector('video');

  oldAudio?.pause();
  oldVideo?.pause();

  activeStoryIndex = index;
  renderActiveStory();
}


// STORY CSS

function ensureStoryStyles() {
  if ($('#vipStoryStyles')) return;

  const style = document.createElement('style');
  style.id = 'vipStoryStyles';

  style.textContent = `
    .story-ring.vip-story {
      padding: 3px;
      background: conic-gradient(
        #fff1a6,
        #d6a52b,
        #fff0a0,
        #a66b08,
        #fff1a6
      );
      box-shadow: 0 0 13px rgba(234,179,8,.35);
    }

    .story-ring.vip-story img {
      border: 2px solid #111;
    }

    .story-viewer[hidden] {
      display: none !important;
    }

    .story-viewer {
      position: fixed;
      inset: 0;
      z-index: 99999;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 12px;
    }

    .story-backdrop {
      position: absolute;
      inset: 0;
      background: rgba(0,0,0,.94);
      backdrop-filter: blur(12px);
    }

    .story-box {
      position: relative;
      z-index: 1;
      width: min(100%, 430px);
      height: min(90dvh, 780px);
      background: #111;
      border-radius: 20px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      box-shadow: 0 20px 80px #0009;
    }

    .story-progress {
      position: absolute;
      top: 12px;
      left: 12px;
      right: 12px;
      z-index: 5;
      display: flex;
      gap: 4px;
    }

    .story-progress-part {
      flex: 1;
      height: 3px;
      border-radius: 5px;
      background: #ffffff55;
      overflow: hidden;
    }

    .story-progress-part i {
      display: block;
      width: 0;
      height: 100%;
      background: white;
    }

    .story-progress-part i.completed {
      width: 100%;
    }

    .story-owner {
      position: absolute;
      top: 25px;
      left: 14px;
      right: 60px;
      z-index: 5;
      display: flex;
      align-items: center;
      gap: 9px;
      color: white;
      font-size: 13px;
      font-weight: 600;
    }

    .story-owner img {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      object-fit: cover;
    }

    .story-vip-label {
      color: #ffd45c;
      font-size: 11px;
      padding: 4px 7px;
      border: 1px solid #d6a52b;
      border-radius: 20px;
    }

    .story-close {
      position: absolute;
      z-index: 8;
      top: 20px;
      right: 14px;
      width: 35px;
      height: 35px;
      border: 0;
      border-radius: 50%;
      color: white;
      background: #ffffff25;
      font-size: 25px;
      cursor: pointer;
    }

    .story-content {
      flex: 1;
      min-height: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #080808;
    }

    .story-content img,
    .story-content video {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    .story-music-player {
      width: 100%;
      padding: 25px;
      text-align: center;
      color: white;
    }

    .story-music-player audio {
      width: 100%;
      margin-top: 20px;
    }

    .music-icon {
      font-size: 75px;
      color: #e9bd4d;
    }

    .story-nav {
      position: absolute;
      z-index: 6;
      top: 50%;
      transform: translateY(-50%);
      width: 38px;
      height: 55px;
      border: 0;
      border-radius: 12px;
      color: white;
      background: #0006;
      font-size: 32px;
      cursor: pointer;
    }

    .story-prev { left: 8px; }
    .story-next { right: 8px; }

    .story-counter {
      position: absolute;
      z-index: 5;
      bottom: 12px;
      right: 15px;
      color: white;
      font-size: 12px;
      text-shadow: 0 1px 4px black;
    }

    @media(max-width: 600px) {
      .story-viewer {
        padding: 0;
      }

      .story-box {
        width: 100%;
        height: 100dvh;
        border-radius: 0;
      }
    }
  `;

  document.head.appendChild(style);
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
        if (b.disabled) return;

        const id = b.dataset.like;
        b.disabled = true;

        try {
          await api('/api/posts/' + encodeURIComponent(id) + '/like', {
            method: 'POST'
          });

          const updated = await api('/api/posts/' + encodeURIComponent(id));
          const post = feedCache.find(p => String(p.id) === String(id));

          if (post) post.likes = updated.likes || [];

          b.textContent = '♥ ' + (updated.likes || []).length;

          const liked = (updated.likes || []).some(x =>
            String(x) === String(me.id) ||
            String(x?.userId) === String(me.id)
          );

          b.classList.toggle('liked', liked);

        } catch (e) {
          alert(e.message);
        } finally {
          b.disabled = false;
        }
      };
    });

    f.querySelectorAll('[data-comment]').forEach(b => {
      b.onclick = () => commentPost(b.dataset.comment);
    });

    f.querySelectorAll('[data-share]').forEach(b => {
      b.onclick = () => sharePost(b.dataset.share);
    });

    f.querySelectorAll('[data-repost]').forEach(b => {
      b.onclick = () => repostPost(b.dataset.repost, b);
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


      // Faqat layk sonini yangilash
      const updated = await api('/api/posts/' + encodeURIComponent(postId));

      post.likes = updated.likes || [];

      b.innerHTML = `♥ ${post.likes.length}`;

    } catch (e) {
      alert(e.message);
    } finally {
      b.disabled = false;
    }
  };
});
    });

    f.querySelectorAll('[data-comment]').forEach(b => {
      b.onclick = () => commentPost(b.dataset.comment);
    });

    f.querySelectorAll('[data-share]').forEach(b => {
      b.onclick = () => sharePost(b.dataset.share);
    });
    f.querySelectorAll('[data-repost]').forEach(b => {
  b.onclick = () => repostPost(b.dataset.repost, b);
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
    ? `<video class="feed-media" src="${url}" controls playsinline preload="metadata"></video>`
    : `<img class="feed-media" src="${url}" loading="lazy" alt="Post rasmi">`;

  const userId = esc(p.user?.id || '');
  const avatar = esc(img(p.user?.avatar));
  const username = esc(p.user?.username || 'user');
  const displayName = esc(p.user?.displayName || p.user?.username || 'user');

  return `
    <article class="feed-card panel" data-view-post="${esc(p.id)}">

      <button type="button" class="feed-author" data-user="${userId}"
        style="display:flex;align-items:center;gap:10px;width:100%;padding:12px;border:0;background:transparent;color:inherit;text-align:left;cursor:pointer">

        <img src="${avatar}" alt="${username}"
          style="width:38px!important;height:38px!important;min-width:38px;max-width:38px;border-radius:50%;object-fit:cover;flex-shrink:0">

        <span style="display:flex;flex-direction:column">
          <b>${displayName}</b>
          <small>@${username}</small>
        </span>
      </button>

      <div class="feed-media-wrap">${media}</div>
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

        <button class="small-btn" data-repost="${esc(p.id)}">
          ↻ Repost
        </button>

        <span class="post-views">👁 ${p.viewsCount || 0}</span>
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
  try {
    const post = await api('/api/posts/' + encodeURIComponent(id));

    openCommentsModal(post);
  } catch (e) {
    alert(e.message);
  }
}

function openCommentsModal(post) {
  document.querySelector('#commentsModal')?.remove();

  const modal = document.createElement('div');
  modal.id = 'commentsModal';
  modal.className = 'rv-comments-modal';

  modal.innerHTML = `
    <div class="rv-comments-backdrop"></div>

    <section class="rv-comments-box">
      <header class="rv-comments-header">
        <h3>Izohlar</h3>
        <button class="rv-comments-close">×</button>
      </header>

      <div class="rv-comments-list"></div>

      <form class="rv-comment-form">
        <img src="${esc(img(me?.avatar))}" alt="">
        <input type="text" maxlength="500"
          placeholder="Izoh yozing..." required>
        <button type="submit">Yuborish</button>
      </form>
    </section>
  `;

  document.body.appendChild(modal);

  const close = () => modal.remove();

  modal.querySelector('.rv-comments-close').onclick = close;
  modal.querySelector('.rv-comments-backdrop').onclick = close;

  const list = modal.querySelector('.rv-comments-list');
  const form = modal.querySelector('.rv-comment-form');
  const input = form.querySelector('input');
  const submit = form.querySelector('button');

  function renderComments(comments) {
    list.innerHTML = comments.length
      ? comments.map(comment => `
          <div class="rv-comment">
            <img src="${esc(img(comment.avatar))}" alt="">
            <div class="rv-comment-content">
              <div class="rv-comment-user">
                <b>${esc(comment.displayName || comment.username || 'user')}</b>
                <small>@${esc(comment.username || 'user')}</small>
              </div>
              <p>${esc(comment.text || '')}</p>
            </div>
          </div>
        `).join('')
      : '<div class="rv-comments-empty">Hozircha izohlar yo‘q. Birinchi izohni yozing!</div>';

    list.scrollTop = list.scrollHeight;
  }

  renderComments(Array.isArray(post.comments) ? post.comments : []);

  form.onsubmit = async e => {
    e.preventDefault();

    const text = input.value.trim();
    if (!text || submit.disabled) return;

    submit.disabled = true;
    submit.textContent = '...';

    try {
      await api('/api/posts/' + encodeURIComponent(post.id) + '/comments', {
        method: 'POST',
        body: JSON.stringify({ text })
      });

      const updated = await api(
        '/api/posts/' + encodeURIComponent(post.id)
      );

      post = updated;

      const comments = Array.isArray(updated.comments)
        ? updated.comments
        : [];

      renderComments(comments);

      const cached = feedCache.find(p =>
        String(p.id) === String(updated.id)
      );

      if (cached) cached.comments = comments;

      document.querySelectorAll('[data-comment]').forEach(btn => {
        if (btn.dataset.comment === String(updated.id)) {
          btn.textContent = 'Comment · ' + comments.length;
        }
      });

      document.querySelectorAll('[data-reel-comment]').forEach(btn => {
        if (btn.dataset.reelComment === String(updated.id)) {
          const count = btn.querySelector('small');
          if (count) count.textContent = comments.length;
        }
      });

      input.value = '';
      input.focus();

    } catch (err) {
      alert(err.message);
    } finally {
      submit.disabled = false;
      submit.textContent = 'Yuborish';
    }
  };

  input.focus();
}


async function repostPost(id, button) {
  if (!id || !button || button.disabled) return;

  button.disabled = true;

  try {
    const result = await api(
      '/api/posts/' + encodeURIComponent(id) + '/repost',
      { method: 'POST' }
    );

    const cancelled = result.reposted === false;

    button.classList.toggle('reposted', !cancelled);
    button.innerHTML = cancelled
      ? '↻ Repost'
      : '✓ Reposted';

  } catch (e) {
    alert(e.message);
  } finally {
    button.disabled = false;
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


// REELS — INSTAGRAM STYLE

let reelsObserver = null;

async function reels() {
  title('Reels');

  if (reelsObserver) {
    reelsObserver.disconnect();
    reelsObserver = null;
  }

  $('#view').innerHTML = `
    <div class="reels-page">

      <div class="reels-topbar">
        <div>
          <h2>Reels</h2>
          <p>Qisqa videolar olamiga xush kelibsiz</p>
        </div>

        <button class="reels-refresh" id="reelsRefresh">
          ↻ Yangilash
        </button>
      </div>

      <div class="reels-feed" id="reelsFeed">
        <div class="empty">Videolar yuklanmoqda...</div>
      </div>

    </div>
  `;

  $('#reelsRefresh').onclick = loadReels;

  await loadReels();
}

async function loadReels() {
  const box = $('#reelsFeed');
  if (!box) return;

  if (reelsObserver) {
    reelsObserver.disconnect();
    reelsObserver = null;
  }

  box.innerHTML = `
    <div class="empty">Videolar yuklanmoqda...</div>
  `;

  try {
    const list = await api('/api/reels');

    if (!Array.isArray(list)) {
      throw Error('Reels ma’lumotlari noto‘g‘ri');
    }

    if (!$('#reelsFeed')) return;

    box.innerHTML = list.map((p, index) => {
      const username = esc(p.user?.username || 'user');
      const avatar = esc(img(p.user?.avatar));
      const userId = esc(p.user?.id || '');
      const videoUrl = esc(p.url || '');
      const caption = esc(p.caption || '');
      const id = esc(p.id);

      const liked = Array.isArray(p.likes) &&
        p.likes.some(x =>
          String(x) === String(me.id) ||
          String(x?.userId) === String(me.id)
        );

      return `
        <article class="reel-card" data-reel-card>

          <video
            class="reel-video"
            src="${videoUrl}"
            playsinline
            webkit-playsinline
            loop
            muted
            preload="${index === 0 ? 'auto' : 'metadata'}"
            data-reel-video>
          </video>

          <div class="reel-tap-layer" data-reel-toggle></div>

          <div class="reel-top-gradient"></div>
          <div class="reel-bottom-gradient"></div>

          <div class="reel-center-play" data-reel-play>
            ▶
          </div>

          <div class="reel-header">
            <span>ROVAGRAM</span>
            <button class="reel-sound" data-reel-sound>
              <span>🔇</span>
            </button>
          </div>

          <div class="reel-info">

            <button class="reel-author"
              data-reel-user="${userId}">

              <img src="${avatar}" alt="${username}">

              <span>@${username}</span>
            </button>

            ${caption ? `
              <p class="reel-caption">${caption}</p>
            ` : ''}

          </div>

          <div class="reel-actions">

            <button class="reel-action ${liked ? 'liked' : ''}"
              data-reel-like="${id}">

              <span class="reel-action-icon">♥</span>
              <small>${(p.likes || []).length}</small>
            </button>

            <button class="reel-action"
              data-reel-comment="${id}">

              <span class="reel-action-icon">●</span>
              <small>${(p.comments || []).length}</small>
            </button>

            <button class="reel-action"
              data-reel-share="${id}">

              <span class="reel-action-icon">↗</span>
              <small>Ulashish</small>
            </button>
            <button class="reel-action"
  data-reel-repost="${id}">

  <span class="reel-action-icon">↻</span>
  <small>Repost</small>
</button>

          </div>

          <div class="reel-progress">
            <span></span>
          </div>

        </article>
      `;
    }).join('') || `
      <div class="reels-empty">
        <div>▶</div>
        <h3>Hozircha Reels yo‘q</h3>
        <p>Birinchi qisqa videoni joylang!</p>
      </div>
    `;

    setupReelVideos(box);
    setupReelButtons(box);

  } catch (e) {
    box.innerHTML = `
      <div class="empty">${esc(e.message)}</div>
    `;
  }
}

// VIDEO AUTOPLAY / PAUSE

function setupReelVideos(box) {
  const cards = [...box.querySelectorAll('[data-reel-card]')];

  if (!cards.length) return;

  const pauseAll = except => {
    cards.forEach(card => {
      const video = card.querySelector('video');

      if (video && video !== except) {
        video.pause();
      }
    });
  };

  cards.forEach(card => {
    const video = card.querySelector('video');
    const toggle = card.querySelector('[data-reel-toggle]');
    const playIcon = card.querySelector('[data-reel-play]');
    const sound = card.querySelector('[data-reel-sound]');
    const progress = card.querySelector('.reel-progress span');

    if (!video) return;

    video.muted = true;

    const updatePlayIcon = () => {
      playIcon.classList.toggle('visible', video.paused);
    };

    toggle.onclick = () => {
      if (video.paused) {
        pauseAll(video);
        video.play().catch(() => {});
      } else {
        video.pause();
      }

      updatePlayIcon();
    };

    sound.onclick = e => {
      e.stopPropagation();

      video.muted = !video.muted;

      sound.innerHTML = video.muted
        ? '<span>🔇</span>'
        : '<span>🔊</span>';
    };

    video.addEventListener('play', updatePlayIcon);
    video.addEventListener('pause', updatePlayIcon);

    video.addEventListener('timeupdate', () => {
      if (!video.duration) return;

      progress.style.width =
        (video.currentTime / video.duration * 100) + '%';
    });

    video.addEventListener('ended', () => {
      progress.style.width = '0%';
    });
  });

  if ('IntersectionObserver' in window) {
    reelsObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        const card = entry.target;
        const video = card.querySelector('video');

        if (!video) return;

        if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
          pauseAll(video);
          video.play().catch(() => {});
        } else {
          video.pause();
        }
      });
    }, {
      threshold: [0, 0.25, 0.65, 1]
    });

    cards.forEach(card => reelsObserver.observe(card));
  } else if (cards[0]) {
    cards[0].querySelector('video')?.play().catch(() => {});
  }
}

// REELS BUTTONS


function setupReelButtons(box) {
  box.querySelectorAll('[data-reel-user]').forEach(btn => {
    btn.onclick = () => {
      location.href = '/profile.html?id=' +
        encodeURIComponent(btn.dataset.reelUser);
    };
  });

  box.querySelectorAll('[data-reel-repost]').forEach(btn => {
    btn.onclick = () => {
      repostPost(btn.dataset.reelRepost, btn);
    };
  });

  box.querySelectorAll('[data-reel-like]').forEach(btn => {
    btn.onclick = async () => {
      const id = btn.dataset.reelLike;
      if (btn.disabled) return;

      btn.disabled = true;

      try {
        await api('/api/posts/' + encodeURIComponent(id) + '/like', {
          method: 'POST'
        });

        const updated = await api('/api/posts/' + encodeURIComponent(id));
        const likes = updated.likes || [];

        const count = btn.querySelector('small');
        if (count) count.textContent = likes.length;

        const liked = likes.some(x =>
          String(x) === String(me.id) ||
          String(x?.userId) === String(me.id)
        );

        btn.classList.toggle('liked', liked);

      } catch (e) {
        alert(e.message);
      } finally {
        btn.disabled = false;
      }
    };
  });

  box.querySelectorAll('[data-reel-comment]').forEach(btn => {
    btn.onclick = () => commentPost(btn.dataset.reelComment);
  });

  box.querySelectorAll('[data-reel-share]').forEach(btn => {
    btn.onclick = () => sharePost(btn.dataset.reelShare);
  });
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


/* ROVAGRAM THEME SETTINGS */

/* THEME */

function rvSetTheme(theme) {
  document.body.classList.toggle('light', theme === 'light');

  localStorage.setItem('rovagramTheme', theme);

  const btn = document.querySelector('#rvTheme');

  if (btn) {
    btn.textContent = theme === 'light' ? '☀️' : '🌙';
  }
}

function rvToggleTheme() {
  const next = document.body.classList.contains('light')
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
  `;

  header.appendChild(box);

  document.querySelector('#rvTheme').onclick = rvToggleTheme;
}

/* INITIALIZATION */

function rvInitialize() {
  rvSetTheme(
    localStorage.getItem('rovagramTheme') || 'dark'
  );

  rvCreateSettings();
}

/* DYNAMIC SETTINGS */

const rvObserver = new MutationObserver(() => {
  rvCreateSettings();
});

rvObserver.observe(document.body, {
  childList: true,
  subtree: true
});

document.addEventListener('DOMContentLoaded', rvInitialize);
window.addEventListener('load', rvInitialize);

/* ROVAGRAM ACCOUNT SWITCHER */

const RV_ACCOUNTS_KEY = 'rovagramAccounts';

let rvLongPressTimer = null;
let rvLongPressTriggered = false;

function rvGetAccounts() {
  try {
    const list = JSON.parse(
      localStorage.getItem(RV_ACCOUNTS_KEY) || '[]'
    );

    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function rvSaveAccounts(list) {
  localStorage.setItem(
    RV_ACCOUNTS_KEY,
    JSON.stringify(list)
  );
}

function rvRememberAccount(user, token) {
  let accounts = rvGetAccounts();

  // Bir xil akkauntni qayta qo‘shmaslik
  accounts = accounts.filter(a =>
    String(a.id) !== String(user.id) &&
    String(a.username).toLowerCase() !==
    String(user.username).toLowerCase()
  );

  accounts.push({
    id: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    avatar: user.avatar || '',
    token
  });

  localStorage.setItem('rovagramAccounts', JSON.stringify(accounts));
}

function setupAccountSwitcher() {
  const button = document.querySelector(
    '.sidebar [data-view="profile"]'
  );

  if (!button || button.dataset.rvSwitchReady === '1') return;

  button.dataset.rvSwitchReady = '1';

  let timer = null;
  let longPressed = false;

  button.addEventListener('pointerdown', () => {
    longPressed = false;

    clearTimeout(timer);

    timer = setTimeout(() => {
      longPressed = true;
      rvShowAccounts();
    }, 600);
  });

  const cancelTimer = () => {
    clearTimeout(timer);
  };

  button.addEventListener('pointerup', cancelTimer);
  button.addEventListener('pointerleave', cancelTimer);
  button.addEventListener('pointercancel', cancelTimer);

  button.addEventListener('click', e => {
    if (longPressed) {
      e.preventDefault();
      e.stopPropagation();
      longPressed = false;
      return;
    }

    myProfileView();
  });
}

function rvShowAccounts() {
  document.querySelector('#rvAccountModal')?.remove();

  const accounts = rvGetAccounts();
  const currentLimit = me?.verified ? 10 : 3;

  const modal = document.createElement('div');
  modal.id = 'rvAccountModal';

  modal.innerHTML = `
    <div class="rv-account-backdrop"></div>

    <section class="rv-account-box">

      <button class="rv-account-close">×</button>

      <h2>Akkauntlar</h2>
      <p class="rv-account-subtitle">
        Akkauntlar orasida tez almashing
      </p>

      <div class="rv-account-list">
        ${accounts.map(a => `
          <button
            class="rv-account-item"
            data-account-id="${esc(a.id)}">

            <img src="${esc(img(a.avatar))}">

            <span>
              <b>${esc(a.displayName || a.username)}</b>
              <small>@${esc(a.username)}</small>
            </span>

            ${a.id === me?.id
              ? '<i class="rv-account-current">Faol</i>'
              : '<span class="rv-account-arrow">›</span>'}
          </button>
        `).join('')}
      </div>

      <button class="rv-account-add">
        <span>＋</span>
        Akkaunt qo‘shish
      </button>

      <small class="rv-account-limit">
        ${accounts.length}/${currentLimit} ta akkaunt
      </small>

    </section>
  `;

  document.body.appendChild(modal);

  const close = () => modal.remove();

  modal.querySelector('.rv-account-close').onclick = close;
  modal.querySelector('.rv-account-backdrop').onclick = close;

  modal.querySelectorAll('[data-account-id]').forEach(btn => {
    btn.onclick = () => {
      const selected = accounts.find(
        a => a.id === btn.dataset.accountId
      );

      if (!selected || selected.id === me?.id) {
        close();
        return;
      }

      localStorage.setItem('vyroToken', selected.token);
      location.reload();
    };
  });

  modal.querySelector('.rv-account-add').onclick = () => {
    if (accounts.length >= currentLimit) {
      alert(
        `Sizning limitingiz ${currentLimit} ta akkaunt.`
      );
      return;
    }

    close();
    rvShowAddAccount();
  };
}


function rvShowAddAccount() {
  document.querySelector('#rvAddAccountModal')?.remove();

  const modal = document.createElement('div');
  modal.id = 'rvAddAccountModal';

  let authMode = 'login';

  modal.innerHTML = `
    <div class="rv-account-backdrop"></div>

    <section class="rv-account-box">
      <button class="rv-account-close">×</button>

      <h2>Akkaunt qo‘shish</h2>

      <p class="rv-account-subtitle">
        Mavjud akkauntga kiring yoki yangi akkaunt yarating
      </p>

      <div style="display:flex;gap:8px;margin-bottom:18px">
        <button type="button" id="rvLoginTab"
          class="rv-account-submit" style="margin:0">
          Kirish
        </button>

        <button type="button" id="rvRegisterTab"
          class="rv-account-submit"
          style="margin:0;background:#302b40">
          Ro‘yxatdan o‘tish
        </button>
      </div>

      <form id="rvAddAccountForm">
        <input name="username"
          placeholder="Nickname"
          autocomplete="username"
          required>

        <input name="password"
          type="password"
          placeholder="Parol"
          autocomplete="new-password"
          required>

        <p id="rvAddAccountError"></p>

        <button type="submit" class="rv-account-submit">
          Akkauntga kirish
        </button>
      </form>
    </section>
  `;

  document.body.appendChild(modal);

  const close = () => modal.remove();

  modal.querySelector('.rv-account-close').onclick = close;
  modal.querySelector('.rv-account-backdrop').onclick = close;

  const loginTab = modal.querySelector('#rvLoginTab');
  const registerTab = modal.querySelector('#rvRegisterTab');
const submit = modal.querySelector('#rvAddAccountForm button[type="submit"]');
  function setMode(next) {
    authMode = next;

    loginTab.style.background =
      next === 'login' ? 'linear-gradient(110deg,#7046c9,#3979e8)' : '#302b40';

    registerTab.style.background =
      next === 'register' ? 'linear-gradient(110deg,#7046c9,#3979e8)' : '#302b40';

    submit.textContent =
      next === 'login' ? 'Akkauntga kirish' : 'Akkaunt yaratish';
  }

  loginTab.onclick = () => setMode('login');
  registerTab.onclick = () => setMode('register');

  modal.querySelector('#rvAddAccountForm').onsubmit = async e => {
    e.preventDefault();

    const form = new FormData(e.target);
    const error = modal.querySelector('#rvAddAccountError');

    submit.disabled = true;
    submit.textContent = 'Tekshirilmoqda...';
    error.textContent = '';

   try {
  let deviceId = localStorage.getItem('rovagramDeviceId');

  if (!deviceId) {
    deviceId = crypto.randomUUID();
    localStorage.setItem('rovagramDeviceId', deviceId);
  }

  const response = await fetch('/api/' + authMode, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      username: form.get('username'),
      password: form.get('password'),
      deviceId: deviceId
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw Error(data.error || 'Xatolik yuz berdi');
  }

  if (!data.token) {
    throw Error('Server token qaytarmadi.');
  }

  const userResponse = await fetch('/api/me', {
    headers: {
      Authorization: 'Bearer ' + data.token
    }
  });

  const user = await userResponse.json();

  if (!userResponse.ok || !user.id) {
    throw Error('Akkaunt ma’lumotlarini olishda xatolik.');
  }

  if (accounts.some(a => String(a.id) === String(user.id))) {
    throw Error('Bu akkaunt allaqachon qo‘shilgan.');
  }

  rvRememberAccount(user, data.token);
  localStorage.setItem('vyroToken', data.token);

  location.reload();

} catch (err) {
  error.textContent = err.message;
  submit.disabled = false;
  setMode(authMode);
}
};
}

/* ACCOUNT SWITCHER STYLES */

(function rvAccountStyles() {
  if (document.querySelector('#rvAccountStyles')) return;

  const style = document.createElement('style');
  style.id = 'rvAccountStyles';

  style.textContent = `
    #rvAccountModal,
    #rvAddAccountModal {
      position: fixed;
      inset: 0;
      z-index: 999999;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }

    .rv-account-backdrop {
      position: absolute;
      inset: 0;
      background: rgba(0,0,0,.75);
      backdrop-filter: blur(8px);
    }

    .rv-account-box {
      position: relative;
      width: min(100%, 390px);
      max-height: 85dvh;
      overflow-y: auto;
      padding: 25px;
      border: 1px solid #343047;
      border-radius: 23px;
      background: #15131f;
      color: white;
      box-shadow: 0 20px 70px #0009;
    }

    .rv-account-box h2 {
      margin: 0 35px 7px 0;
      font-size: 23px;
    }

    .rv-account-subtitle {
      color: #aaa3bd;
      font-size: 13px;
      margin: 0 0 20px;
    }

    .rv-account-close {
      position: absolute;
      top: 13px;
      right: 14px;
      width: 35px;
      height: 35px;
      border: 0;
      border-radius: 50%;
      background: #ffffff12;
      color: white;
      font-size: 24px;
      cursor: pointer;
    }

    .rv-account-list {
      display: flex;
      flex-direction: column;
      gap: 9px;
      max-height: 350px;
      overflow-y: auto;
    }

    .rv-account-item {
      display: flex;
      align-items: center;
      gap: 12px;
      width: 100%;
      padding: 11px;
      border: 1px solid #ffffff12;
      border-radius: 14px;
      background: #ffffff08;
      color: white;
      text-align: left;
      cursor: pointer;
    }

    .rv-account-item img {
      width: 43px;
      height: 43px;
      border-radius: 50%;
      object-fit: cover;
    }

    .rv-account-item span:nth-child(2) {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .rv-account-item small {
      color: #aaa3bd;
    }

    .rv-account-current {
      color: #a78bfa;
      font-size: 12px;
      font-style: normal;
    }

    .rv-account-arrow {
      font-size: 23px;
      color: #a78bfa;
    }

    .rv-account-add,
    .rv-account-submit {
      width: 100%;
      margin-top: 17px;
      padding: 13px;
      border: 0;
      border-radius: 13px;
      background: linear-gradient(110deg,#7046c9,#3979e8);
      color: white;
      font-weight: 700;
      cursor: pointer;
    }

    .rv-account-add span {
      font-size: 19px;
      margin-right: 7px;
    }

    .rv-account-limit {
      display: block;
      margin-top: 13px;
      color: #aaa3bd;
      text-align: center;
    }

    #rvAddAccountForm input {
      display: block;
      box-sizing: border-box;
      width: 100%;
      margin: 12px 0;
      padding: 14px;
      border: 1px solid #393449;
      border-radius: 12px;
      outline: none;
      background: #211e2c;
      color: white;
    }

    #rvAddAccountError {
      color: #ff7777;
      font-size: 13px;
    }

    .rv-account-submit:disabled {
      opacity: .6;
      cursor: wait;
    }
  `;

  document.head.appendChild(style);
})();
