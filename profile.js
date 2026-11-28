
const $ = s => document.querySelector(s);
const token = localStorage.getItem('vyroToken');
const id = new URLSearchParams(location.search).get('id');

const api = async (url, opts = {}) => {
  const headers = {
    ...(opts.headers || {}),
    Authorization: 'Bearer ' + token
  };

  if (!(opts.body instanceof FormData) && opts.body) {
    headers['Content-Type'] = 'application/json';
  }

  const r = await fetch(url, { ...opts, headers });
  let d;

  try {
    d = await r.json();
  } catch {
    d = { error: 'Server javobi noto‘g‘ri' };
  }

  if (!r.ok) throw Error(d.error || 'Xatolik');
  return d;
};

const esc = s => String(s ?? '').replace(/[&<>'"]/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c]));

const img = u => u || '/logo.png';

let me = null;
let profile = null;
let users = [];

(async () => {
  if (!token) {
    location.href = '/';
    return;
  }

  try {
    me = await api('/api/me');
    await renderProfile();
  } catch (e) {
    $('#profilePage').innerHTML =
      `<div class="profile-error">${esc(e.message)}</div>`;
  }
})();

async function renderProfile() {
  profile = await api('/api/profile/' + encodeURIComponent(id || me.id));

  profile.posts = Array.isArray(profile.posts) ? profile.posts : [];
  profile.followers = Array.isArray(profile.followers) ? profile.followers : [];
  profile.following = Array.isArray(profile.following) ? profile.following : [];

  const own = String(profile.id) === String(me.id);

  document.title = '@' + profile.username + ' — ROVAGRAM';

  users = await api('/api/users').catch(() => []);

  if (!Array.isArray(users)) users = [];

  // O'zimizni ham foydalanuvchilar ro'yxatiga qo'shamiz
  if (!users.some(u => String(u.id) === String(me.id))) {
    users.push(me);
  }

  $('#profilePage').innerHTML = `
    <section class="modern-profile">

      <div class="profile-topbar">
        <a href="/" class="profile-back">←</a>

        <div class="profile-brand">
          <img src="/logo.png" alt="">
          <span>ROVAGRAM</span>
        </div>

        ${own ? `
          <button class="profile-settings" id="menuToggle" aria-label="Sozlamalar">
            <svg viewBox="0 0 24 24">
              <circle cx="5" cy="12" r="1.5"/>
              <circle cx="12" cy="12" r="1.5"/>
              <circle cx="19" cy="12" r="1.5"/>
            </svg>
          </button>
        ` : '<span></span>'}
      </div>

      ${own ? `
        <div class="profile-dropdown" id="profileMenu" hidden>
          <button id="editToggle">✎ Profilni tahrirlash</button>
          <button id="passwordToggle">♙ Parolni o‘zgartirish</button>
          <button id="themeToggle">◐ Mavzuni almashtirish</button>
          <button class="logout-action" id="logout">Hisobdan chiqish</button>
        </div>
      ` : ''}

      <div class="profile-cover">
        <div class="cover-glow"></div>
        <div class="cover-label">YOUR SPACE. YOUR STORY.</div>
      </div>

      <div class="profile-main">

        <div class="profile-identity">
          <img class="modern-avatar"
               src="${esc(img(profile.avatar))}"
               alt="Avatar">

          <div class="profile-identity-info">
            <h1>${esc(profile.displayName || profile.username)}</h1>
            <span>@${esc(profile.username)}</span>
          </div>
        </div>

        <div class="profile-buttons">
          ${own ? `
            <button class="profile-action primary-action" id="editProfileButton">
              Profilni tahrirlash
            </button>

            <button class="profile-action secondary-action" id="shareProfile">
              Profilni ulashish
            </button>
          ` : `
            <button class="profile-action primary-action" id="follow">
              ${profile.followers.some(x => String(x) === String(me.id))
                ? 'Obunani bekor qilish'
                : '＋ Obuna bo‘lish'}
            </button>

            <a class="profile-action secondary-action"
               href="/chat.html?with=${encodeURIComponent(profile.id)}">
              ✉ Xabar yozish
            </a>
          `}
        </div>

        <div class="profile-stats">

          <button type="button" class="profile-stat">
            <strong>${profile.posts.length}</strong>
            <span>Postlar</span>
          </button>

          <button type="button" class="profile-stat" id="showFollowers">
            <strong>${profile.followers.length}</strong>
            <span>Obunachilar</span>
          </button>

          <button type="button" class="profile-stat" id="showFollowing">
            <strong>${profile.following.length}</strong>
            <span>Obunalar</span>
          </button>

        </div>

        <div class="profile-bio">
          <h3>${esc(profile.displayName || profile.username)}</h3>
          <p>${esc(profile.bio || 'Hozircha bio qo‘shilmagan.')}</p>
        </div>

        ${own ? `
          <section class="profile-edit-panel" id="editPanel" hidden>
            <h3>Profilni tahrirlash</h3>

            <form id="editForm">
              <label>Profil rasmi</label>
              <input type="file" id="avatarFile" accept="image/*">

              <label>Nickname</label>
              <input name="username"
                     value="${esc(profile.username)}"
                     required minlength="3">

              <label>Ism</label>
              <input name="displayName"
                     value="${esc(profile.displayName || '')}">

              <label>Bio</label>
              <textarea name="bio" maxlength="300">${esc(profile.bio || '')}</textarea>

              <button class="profile-action primary-action">
                O‘zgarishlarni saqlash
              </button>

              <small id="editStatus"></small>
            </form>
          </section>

          <section class="profile-edit-panel" id="passwordPanel" hidden>
            <h3>Parolni o‘zgartirish</h3>

            <form id="passwordForm">
              <input name="oldPassword"
                     type="password"
                     placeholder="Eski parol"
                     required>

              <input name="newPassword"
                     type="password"
                     placeholder="Yangi parol"
                     minlength="6"
                     required>

              <button class="profile-action primary-action">
                Parolni saqlash
              </button>

              <small id="passwordStatus"></small>
            </form>
          </section>

          <section class="profile-edit-panel upload-panel">
            <h3>＋ Yangi post joylash</h3>

            <form id="postForm">
              <input type="file"
                     name="media"
                     accept="image/*,video/*"
                     required>

              <input name="caption"
                     placeholder="Post haqida yozing..."
                     maxlength="500">

              <button class="profile-action primary-action">
                Postni ulashish
              </button>

              <small id="postStatus"></small>
            </form>
          </section>
        ` : ''}

        <div class="profile-post-heading">
          <span>▦</span>
          <b>POSTLAR</b>
        </div>

        <div class="modern-post-grid" id="postGrid">
          ${profile.posts.map(postTile).join('') ||
            '<div class="profile-empty">Hozircha postlar mavjud emas</div>'}
        </div>

      </div>
    </section>

    <div class="profile-post-modal" id="postModal" hidden></div>
    <div id="connectionsModal" hidden></div>
  `;

  addProfileModalStyles();
  bindProfileEvents(own);
  bindConnectionButtons();
}

// OBUNACHILAR VA OBUNALAR

function bindConnectionButtons() {
  const followersButton = $('#showFollowers');
  const followingButton = $('#showFollowing');

  if (followersButton) {
    followersButton.onclick = () => openConnections('followers');
  }

  if (followingButton) {
    followingButton.onclick = () => openConnections('following');
  }
}

async function openConnections(type) {
  const modal = $('#connectionsModal');

  const ids = type === 'followers'
    ? profile.followers
    : profile.following;

  const heading = type === 'followers'
    ? 'Obunachilar'
    : 'Obunalar';

  modal.hidden = false;

  modal.innerHTML = `
    <div class="connections-backdrop" id="connectionsCloseBg"></div>

    <section class="connections-box">
      <header class="connections-header">
        <h3>${heading}</h3>
        <button id="connectionsClose" aria-label="Yopish">×</button>
      </header>

      <div class="connections-list" id="connectionsList">
        <div class="connections-empty">Yuklanmoqda...</div>
      </div>
    </section>
  `;

  const close = () => {
    modal.hidden = true;
  };

  $('#connectionsClose').onclick = close;
  $('#connectionsCloseBg').onclick = close;

  const listElement = $('#connectionsList');

  try {
    // Avval mavjud foydalanuvchilar ro'yxatidan qidiramiz
    const found = ids.map(userId =>
      users.find(u => String(u.id) === String(userId))
    );

    // Topilmagan foydalanuvchilar profilini alohida yuklaymiz
    const missingIds = ids.filter((userId, index) => !found[index]);

    const loaded = await Promise.all(
      missingIds.map(userId =>
        api('/api/profile/' + encodeURIComponent(userId))
          .catch(() => null)
      )
    );

    const allUsers = [
      ...found.filter(Boolean),
      ...loaded.filter(Boolean)
    ];

    // Takroriy foydalanuvchilarni olib tashlaymiz
    const uniqueUsers = [
      ...new Map(
        allUsers.map(u => [String(u.id), u])
      ).values()
    ];

    if (!ids.length) {
      listElement.innerHTML = `
        <div class="connections-empty">
          Hozircha bu ro‘yxat bo‘sh.
        </div>
      `;
      return;
    }

    if (!uniqueUsers.length) {
      listElement.innerHTML = `
        <div class="connections-empty">
          Foydalanuvchilar ro‘yxati yuklanmadi.
        </div>
      `;
      return;
    }

    listElement.innerHTML = uniqueUsers.map(u => `
      <button class="connection-user"
              data-connection-user="${esc(u.id)}">

        <img src="${esc(img(u.avatar))}" alt="">

        <span>
          <b>${esc(u.displayName || u.username)}</b>
          <small>@${esc(u.username)}</small>
        </span>

        <span class="connection-arrow">›</span>
      </button>
    `).join('');

    listElement.querySelectorAll('[data-connection-user]').forEach(button => {
      button.onclick = () => {
        location.href = '/profile.html?id=' +
          encodeURIComponent(button.dataset.connectionUser);
      };
    });

  } catch (e) {
    listElement.innerHTML = `
      <div class="connections-empty">
        Ro‘yxatni yuklashda xatolik yuz berdi.
      </div>
    `;
  }
}

// MODAL DIZAYNI

function addProfileModalStyles() {
  if ($('#connectionModalStyles')) return;

  const style = document.createElement('style');
  style.id = 'connectionModalStyles';

  style.textContent = `
    .profile-stats {
      display: flex;
      align-items: center;
      gap: 0;
    }

    .profile-stat {
      flex: 1;
      border: 0;
      background: transparent;
      color: inherit;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 5px;
      padding: 12px 5px;
      border-radius: 12px;
      font: inherit;
      transition: background .2s;
    }

    .profile-stat:hover {
      background: rgba(130,100,255,.1);
    }

    .profile-stat strong {
      font-size: 21px;
      font-weight: 800;
    }

    .profile-stat span {
      font-size: 12px;
      opacity: .7;
    }

    .connections-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0,0,0,.72);
      backdrop-filter: blur(7px);
      z-index: 9998;
    }

    .connections-box {
      position: fixed;
      z-index: 9999;
      width: min(420px, calc(100% - 28px));
      max-height: min(570px, 80vh);
      left: 50%;
      top: 50%;
      transform: translate(-50%,-50%);
      border: 1px solid rgba(150,150,180,.2);
      border-radius: 20px;
      background: var(--panel, #151522);
      color: var(--text, #fff);
      overflow: hidden;
      box-shadow: 0 25px 90px rgba(0,0,0,.45);
      display: flex;
      flex-direction: column;
    }

    .connections-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 17px 20px;
      border-bottom: 1px solid rgba(150,150,180,.15);
    }

    .connections-header h3 {
      margin: 0;
      font-size: 17px;
    }

    .connections-header button {
      border: 0;
      background: transparent;
      color: inherit;
      font-size: 27px;
      cursor: pointer;
      line-height: 1;
    }

    .connections-list {
      overflow-y: auto;
      padding: 8px;
    }

    .connection-user {
      display: flex;
      align-items: center;
      gap: 12px;
      width: 100%;
      padding: 11px;
      border: 0;
      border-radius: 13px;
      color: inherit;
      background: transparent;
      text-align: left;
      cursor: pointer;
      font: inherit;
      transition: background .2s;
    }

    .connection-user:hover {
      background: rgba(130,100,255,.12);
    }

    .connection-user img {
      width: 45px;
      height: 45px;
      border-radius: 50%;
      object-fit: cover;
      background: #292638;
    }

    .connection-user span:nth-child(2) {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
      flex: 1;
    }

    .connection-user b {
      font-size: 14px;
    }

    .connection-user small {
      opacity: .65;
      font-size: 12px;
    }

    .connection-arrow {
      font-size: 24px;
      opacity: .55;
    }

    .connections-empty {
      padding: 35px 15px;
      text-align: center;
      opacity: .65;
      font-size: 13px;
    }

    @media(max-width:480px) {
      .connections-box {
        width: calc(100% - 20px);
        max-height: 75vh;
      }

      .profile-stat strong {
        font-size: 19px;
      }
    }
  `;

  document.head.appendChild(style);
}

// POST KARTASI

function postTile(p) {
  const media = p.type === 'video'
    ? `<video src="${esc(p.url)}#t=0.1" muted playsinline></video>
       <span class="video-indicator">▶</span>`
    : `<img src="${esc(p.url)}" loading="lazy" alt="">`;

  return `
    <button class="modern-post-tile" data-post="${esc(p.id)}">
      ${media}

      <span class="post-tile-overlay">
        ♥ ${(p.likes || []).length}
        　▢ ${(p.comments || []).length}
      </span>
    </button>
  `;
}

// PROFIL TUGMALARI

function bindProfileEvents(own) {
  if (!own) {
    $('#follow').onclick = async () => {
      try {
        await api('/api/follow/' + profile.id, {
          method: 'POST'
        });

        await renderProfile();
      } catch (e) {
        alert(e.message);
      }
    };

  } else {
    const menu = $('#profileMenu');

    $('#menuToggle').onclick = () => {
      menu.hidden = !menu.hidden;
    };

    $('#editToggle').onclick = () => {
      $('#editPanel').hidden = !$('#editPanel').hidden;
      menu.hidden = true;
    };

    $('#editProfileButton').onclick = () => {
      $('#editPanel').hidden = !$('#editPanel').hidden;
      $('#editPanel').scrollIntoView({ behavior: 'smooth' });
    };

    $('#passwordToggle').onclick = () => {
      $('#passwordPanel').hidden = !$('#passwordPanel').hidden;
      menu.hidden = true;
    };

    $('#themeToggle').onclick = () => {
      document.body.classList.toggle('light');

      localStorage.setItem(
        'rovagramTheme',
        document.body.classList.contains('light') ? 'light' : 'dark'
      );

      menu.hidden = true;
    };

    if (localStorage.getItem('rovagramTheme') === 'light') {
      document.body.classList.add('light');
    }

    $('#logout').onclick = () => {
      localStorage.removeItem('vyroToken');
      location.href = '/';
    };

    $('#shareProfile').onclick = async () => {
      const url = location.href;

      try {
        await navigator.clipboard.writeText(url);
        alert('Profil havolasi nusxalandi!');
      } catch {
        prompt('Profil havolasi:', url);
      }
    };

    // PROFILNI TAHRIRLASH

    $('#editForm').onsubmit = async e => {
      e.preventDefault();

      const form = new FormData(e.target);
      const status = $('#editStatus');

      status.textContent = 'Saqlanmoqda...';

      try {
        let avatar = profile.avatar;
        const file = $('#avatarFile').files[0];

        if (file) {
          const fd = new FormData();
          fd.append('media', file);

          const uploaded = await api('/api/upload', {
            method: 'POST',
            body: fd
          });

          avatar = uploaded.url;
        }

        await api('/api/profile', {
          method: 'PATCH',
          body: JSON.stringify({
            username: form.get('username'),
            displayName: form.get('displayName'),
            bio: form.get('bio'),
            avatar
          })
        });

        await renderProfile();

      } catch (err) {
        status.textContent = err.message;
      }
    };

    // PAROLNI O'ZGARTIRISH

    $('#passwordForm').onsubmit = async e => {
      e.preventDefault();

      const form = new FormData(e.target);
      const status = $('#passwordStatus');

      try {
        await api('/api/change-password', {
          method: 'POST',
          body: JSON.stringify({
            oldPassword: form.get('oldPassword'),
            newPassword: form.get('newPassword')
          })
        });

        status.textContent = 'Parol muvaffaqiyatli yangilandi!';
        e.target.reset();

      } catch (err) {
        status.textContent = err.message;
      }
    };

    // YANGI POST

    $('#postForm').onsubmit = async e => {
      e.preventDefault();

      const form = new FormData(e.target);
      const file = form.get('media');
      const status = $('#postStatus');

      if (!file || !file.size) return;

      status.textContent = 'Media yuklanmoqda...';

      try {
        const fd = new FormData();
        fd.append('media', file);

        const uploaded = await api('/api/upload', {
          method: 'POST',
          body: fd
        });

        await api('/api/posts', {
          method: 'POST',
          body: JSON.stringify({
            url: uploaded.url,
            type: uploaded.mimetype.startsWith('video')
              ? 'video'
              : 'image',
            caption: form.get('caption')
          })
        });

        await renderProfile();

      } catch (err) {
        status.textContent = err.message;
      }
    };
  }

  $('#postGrid').querySelectorAll('[data-post]').forEach(el => {
    el.onclick = () => openPost(el.dataset.post);
  });
}

// POSTNI OCHISH

async function openPost(postId) {
  try {
    const p = await api('/api/posts/' + postId);
    const modal = $('#postModal');

    modal.hidden = false;

    const media = p.type === 'video'
      ? `<video class="post-modal-media"
                src="${esc(p.url)}"
                controls autoplay playsinline></video>`
      : `<img class="post-modal-media" src="${esc(p.url)}" alt="">`;

    const likes = Array.isArray(p.likes) ? p.likes : [];
    const comments = Array.isArray(p.comments) ? p.comments : [];

    modal.innerHTML = `
      <div class="post-modal-backdrop" id="closeBackdrop"></div>

      <section class="post-modal-content">
        <button class="post-modal-close" id="closePost">×</button>

        <div class="post-modal-visual">
          ${media}
        </div>

        <div class="post-modal-details">

          <div class="post-modal-author">
            <img src="${esc(img(p.user?.avatar))}" alt="">
            <b>@${esc(p.user?.username || 'user')}</b>
          </div>

          <p>${esc(p.caption || '')}</p>

          <div class="post-modal-actions">
            <button id="likePost">
              ${likes.some(x => String(x) === String(me.id)) ? '♥' : '♡'}
              ${likes.length}
            </button>

            <button id="sharePost">↗ Ulashish</button>
          </div>

          <div class="post-comments">
            ${comments.map(c => `
              <p>
                <b>@${esc(c.username)}</b>
                ${esc(c.text)}
              </p>
            `).join('') || '<span>Hozircha izoh yo‘q</span>'}
          </div>

          <form id="commentForm">
            <input id="commentInput"
                   placeholder="Izoh yozing..."
                   maxlength="500"
                   required>

            <button class="primary-action">Yuborish</button>
          </form>

        </div>
      </section>
    `;

    const close = () => {
      modal.hidden = true;
    };

    $('#closePost').onclick = close;
    $('#closeBackdrop').onclick = close;

    $('#likePost').onclick = async () => {
      try {
        await api('/api/posts/' + postId + '/like', {
          method: 'POST'
        });

        await openPost(postId);

      } catch (e) {
        alert(e.message);
      }
    };

    $('#commentForm').onsubmit = async e => {
      e.preventDefault();

      const commentText = $('#commentInput').value.trim();
      if (!commentText) return;

      try {
        await api('/api/posts/' + postId + '/comments', {
          method: 'POST',
          body: JSON.stringify({ text: commentText })
        });

        await openPost(postId);

      } catch (err) {
        alert(err.message);
      }
    };

    $('#sharePost').onclick = () => sharePost(p);

  } catch (e) {
    alert(e.message);
  }
}

// POSTNI ULASHISH

async function sharePost(p) {
  const who = prompt('Postni qaysi foydalanuvchiga yuboramiz?');
  if (!who) return;

  const username = who.replace(/^@/, '').toLowerCase();

  let user = users.find(x =>
    String(x.username || '').toLowerCase() === username
  );

  if (!user) {
    try {
      const result = await api('/api/users?q=' + encodeURIComponent(username));
      user = Array.isArray(result)
        ? result.find(x =>
            String(x.username || '').toLowerCase() === username
          )
        : null;
    } catch {}
  }

  if (!user) {
    alert('Foydalanuvchi topilmadi');
    return;
  }

  location.href =
    `/chat.html?with=${encodeURIComponent(user.id)}&share=${encodeURIComponent(p.id)}`;
}
