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

const verifiedBadge = `
  <svg class="verified-check" viewBox="0 0 24 24"
       aria-label="Tasdiqlangan profil">
    <path fill="currentColor"
      d="M12 1.8l2.7 1.5 3.1-.1 1.2 2.8 2.5 1.8-.6 3 1 2.9-2.1 2.3-.5 3-3 .7-2.3 2-2.9-1-2.9 1-2.3-2-3-.7-.5-3-2.1-2.3 1-2.9-.6-3 2.5-1.8 1.2-2.8 3.1.1z"/>
    <path d="M7.5 12.2l3 3 6-6"
      fill="none" stroke="#fff" stroke-width="2"
      stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
`;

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
  profile.reposts = Array.isArray(profile.reposts) ? profile.reposts : [];
let activeProfileTab = 'posts';
  profile.followers = Array.isArray(profile.followers) ? profile.followers : [];
  profile.following = Array.isArray(profile.following) ? profile.following : [];

  const own = String(profile.id) === String(me.id);

  document.title = '@' + profile.username + ' — ROVAGRAM';

  users = await api('/api/users').catch(() => []);

  if (!Array.isArray(users)) users = [];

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
          <button class="profile-settings" id="menuToggle"
                  aria-label="Menyu" aria-expanded="false">
            <svg viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2"
                 stroke-linecap="round">
              <path d="M4 6h16"/>
              <path d="M4 12h16"/>
              <path d="M4 18h16"/>
            </svg>
          </button>
        ` : '<span></span>'}
      </div>

      ${own ? `
        <div class="profile-dropdown" id="profileMenu" hidden>
          <button id="editToggle">✎ Profilni tahrirlash</button>

          <button id="privacyToggle">
            🔒 Yopiq akkauntni yoqish/o‘chirish
          </button>

          <button id="requestsToggle">
            ♙ Obuna so‘rovlari
          </button>

          <button id="passwordToggle">
            ♙ Parolni o‘zgartirish
          </button>

          <button id="themeToggle">
            ◐ Mavzuni almashtirish
          </button>

          <button id="verifiedToggle">
            ${verifiedBadge}
            Verified Badge
          </button>

          <button class="logout-action" id="logout">
            Hisobdan chiqish
          </button>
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
            <h1>
              ${esc(profile.displayName || profile.username)}
              ${profile.verified ? verifiedBadge : ''}
            </h1>
            <span>@${esc(profile.username)}</span>
          </div>
        </div>

        <div class="profile-buttons">
          ${own ? `
            <button class="profile-action primary-action"
                    id="editProfileButton">
              Profilni tahrirlash
            </button>

            <button class="profile-action secondary-action"
                    id="shareProfile">
              Profilni ulashish
            </button>
          ` : `
            <button class="profile-action primary-action" id="follow">
              ${profile.followers.some(x => String(x) === String(me.id))
                ? 'Obunani bekor qilish'
                : profile.followRequested
                  ? 'So‘rov yuborilgan'
                  : profile.privateAccount
                    ? '🔒 Obuna so‘rash'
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
          <h3>
            ${esc(profile.displayName || profile.username)}
            ${profile.verified ? verifiedBadge : ''}
          </h3>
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
              <input type="file" name="media"
                     accept="image/*,video/*" required>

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

     <div class="profile-tabs">
  <button class="profile-tab active" data-profile-tab="posts">
    ▦ POSTLAR
    <span>${profile.posts.length}</span>
  </button>

  <button class="profile-tab" data-profile-tab="reposts">
    ↻ REPOSTS
    <span>${profile.reposts.length}</span>
  </button>
</div>

<div class="modern-post-grid" id="postGrid"></div>
      </div>
    </section>

    <div class="profile-post-modal" id="postModal" hidden></div>
    <div id="connectionsModal" hidden></div>

    ${own ? `
      <div class="verified-modal" id="verifiedModal" hidden>
        <div class="verified-modal-backdrop" id="verifiedBackdrop"></div>

        <section class="verified-modal-box">
          <button class="verified-close" id="verifiedClose"
                  aria-label="Yopish">×</button>

          <div class="verified-big-icon">
            ${verifiedBadge}
          </div>

          <h2>Verified Badge</h2>

          <p>
            ROVAGRAM profilingiz uchun tasdiqlangan belgi olishni
            xohlaysizmi?
          </p>

          <a class="verified-telegram-button"
             href="https://t.me/ortiqovakbar"
             target="_blank"
             rel="noopener noreferrer">
            Verified Badge olish
          </a>

          <small>
            Arizangizni admin ko‘rib chiqadi.
            Tasdiqlanganidan keyin galichka profilingizda ko‘rinadi.
          </small>
        </section>
      </div>
    ` : ''}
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
    const found = ids.map(userId =>
      users.find(u => String(u.id) === String(userId))
    );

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
          <b>
            ${esc(u.displayName || u.username)}
            ${u.verified ? verifiedBadge : ''}
          </b>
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

  } catch {
    listElement.innerHTML = `
      <div class="connections-empty">
        Ro‘yxatni yuklashda xatolik yuz berdi.
      </div>
    `;
  }
}

// CSS

function addProfileModalStyles() {
  if ($('#connectionModalStyles')) return;

  const style = document.createElement('style');
  style.id = 'connectionModalStyles';

  style.textContent = `
    .verified-check {
      display: inline-block;
      width: 19px;
      height: 19px;
      color: #2699ff;
      vertical-align: -3px;
      margin-left: 4px;
      flex-shrink: 0;
    }

    .profile-identity-info h1,
    .profile-bio h3,
    .connection-user b {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 3px;
    }

    .profile-settings svg {
      width: 24px;
      height: 24px;
    }

    .profile-dropdown button {
      display: flex;
      align-items: center;
      gap: 9px;
    }

    .profile-dropdown .verified-check {
      width: 17px;
      height: 17px;
      margin: 0;
    }

    .verified-modal[hidden] {
      display: none !important;
    }

    .verified-modal {
      position: fixed;
      inset: 0;
      z-index: 10000;
      display: grid;
      place-items: center;
      padding: 20px;
    }

    .verified-modal-backdrop {
      position: absolute;
      inset: 0;
      background: rgba(0,0,0,.75);
      backdrop-filter: blur(8px);
    }

    .verified-modal-box {
      position: relative;
      width: min(400px, 100%);
      padding: 32px 24px;
      border-radius: 24px;
      text-align: center;
      background: #111827;
      color: white;
      border: 1px solid rgba(56,189,248,.25);
      box-shadow: 0 25px 90px #0009;
    }

    .verified-close {
      position: absolute;
      top: 12px;
      right: 15px;
      border: 0;
      background: transparent;
      color: white;
      font-size: 28px;
      cursor: pointer;
    }

    .verified-big-icon {
      display: flex;
      justify-content: center;
      margin-bottom: 15px;
    }

    .verified-big-icon .verified-check {
      width: 55px;
      height: 55px;
      margin: 0;
    }

    .verified-modal-box h2 {
      font-size: 23px;
      margin-bottom: 10px;
    }

    .verified-modal-box p {
      color: #aeb8ca;
      font-size: 14px;
      line-height: 1.7;
      margin-bottom: 22px;
    }

    .verified-telegram-button {
      display: block;
      width: 100%;
      padding: 14px;
      background: linear-gradient(135deg,#168bff,#38bdf8);
      color: white;
      text-decoration: none;
      border-radius: 13px;
      font-weight: 800;
      transition: .2s;
    }

    .verified-telegram-button:hover {
      transform: translateY(-2px);
      filter: brightness(1.1);
    }

    .verified-modal-box small {
      display: block;
      color: #929db0;
      font-size: 11px;
      line-height: 1.6;
      margin-top: 17px;
    }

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
    .profile-tabs {
  display: flex;
  justify-content: center;
  gap: 35px;
  border-top: 1px solid rgba(150,150,180,.16);
  margin-top: 28px;
}

.profile-tab {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 17px 5px;
  border: 0;
  background: transparent;
  color: inherit;
  opacity: .55;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 1px;
  cursor: pointer;
}

.profile-tab.active {
  opacity: 1;
}

.profile-tab.active::before {
  content: "";
  position: absolute;
  top: -1px;
  left: 0;
  right: 0;
  height: 2px;
  background: #38bdf8;
  border-radius: 5px;
}

.profile-tab span {
  font-size: 11px;
  opacity: .7;
}

.profile-tile-wrap {
  position: relative;
  min-width: 0;
}

.repost-attribution {
  padding: 7px 9px;
  font-size: 11px;
  color: #38bdf8;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.profile-repost-button {
  display: block;
  width: 100%;
  padding: 8px;
  border: 0;
  border-top: 1px solid rgba(150,150,180,.15);
  background: rgba(56,189,248,.08);
  color: #38bdf8;
  font-weight: 700;
  cursor: pointer;
}

.profile-repost-button:disabled {
  opacity: .5;
  cursor: wait;
}

.profile-tile-wrap .modern-post-tile {
  width: 100%;
}
  `;

  document.head.appendChild(style);
}

// POST KARTASI

function postTile(p, isRepost = false) {
  const media = p.type === 'video'
    ? `<video src="${esc(p.url)}#t=0.1" muted playsinline></video>
       <span class="video-indicator">▶</span>`
    : `<img src="${esc(p.url)}" loading="lazy" alt="">`;

  const repostInfo = isRepost
    ? `<div class="repost-attribution">
         ↻ ${esc(p.repostedBy?.displayName || p.repostedBy?.username || profile.displayName || profile.username)} repost qildi
       </div>`
    : '';

  return `
    <div class="profile-tile-wrap">
      ${repostInfo}

      <button class="modern-post-tile" data-post="${esc(p.id)}">
        ${media}
        <span class="post-tile-overlay">
          ♥ ${(p.likes || []).length}
          　▢ ${(p.comments || []).length}
        </span>
      </button>

      <button class="profile-repost-button"
              data-profile-repost="${esc(p.id)}">
        ↻ Repost
      </button>
    </div>
  `;
}
function renderProfileGrid(tab = 'posts') {
  activeProfileTab = tab;

  const grid = $('#postGrid');
  if (!grid) return;

  const isRepost = tab === 'reposts';
  const items = isRepost ? profile.reposts : profile.posts;

  document.querySelectorAll('[data-profile-tab]').forEach(button => {
    button.classList.toggle(
      'active',
      button.dataset.profileTab === tab
    );
  });

  grid.innerHTML = items.length
    ? items.map(p => postTile(p, isRepost)).join('')
    : `<div class="profile-empty">
         ${isRepost
           ? 'Hozircha repostlar mavjud emas'
           : 'Hozircha postlar mavjud emas'}
       </div>`;

  grid.querySelectorAll('[data-post]').forEach(button => {
    button.onclick = () => openPost(button.dataset.post);
  });

  grid.querySelectorAll('[data-profile-repost]').forEach(button => {
    button.onclick = async () => {
      const postId = button.dataset.profileRepost;
      button.disabled = true;

      try {
        const result = await api(
          '/api/posts/' + encodeURIComponent(postId) + '/repost',
          { method: 'POST' }
        );

        alert(
          result.reposted === false
            ? 'Repost bekor qilindi!'
            : 'Post repost qilindi!'
        );

        await renderProfile();

      } catch (e) {
        alert(e.message);
      } finally {
        button.disabled = false;
      }
    };
  });
}

// PROFIL TUGMALARI

function bindProfileEvents(own) {
  if (!own) {
    const followButton = $('#follow');

    if (followButton) {
      followButton.onclick = async () => {
        try {
          const result = await api('/api/follow/' + profile.id, {
            method: 'POST'
          });

          if (result.requested) {
            alert('Obuna so‘rovi yuborildi!');
          }

          await renderProfile();

        } catch (e) {
          alert(e.message);
        }
      };
    }

  } else {
    const menu = $('#profileMenu');
    const menuToggle = $('#menuToggle');

    // MENU

    menuToggle.onclick = () => {
      menu.hidden = !menu.hidden;
      menuToggle.setAttribute('aria-expanded', String(!menu.hidden));
    };

    // YOPIQ AKKAUNT

    $('#privacyToggle').onclick = async () => {
      try {
        const next = !profile.privateAccount;

        await api('/api/profile/privacy', {
          method: 'PATCH',
          body: JSON.stringify({ privateAccount: next })
        });

        alert(next
          ? 'Akkaunt yopiq qilindi!'
          : 'Akkaunt ochiq qilindi!'
        );

        await renderProfile();

      } catch (e) {
        alert(e.message);
      }
    };

    // OBUNA SO'ROVLARI

    $('#requestsToggle').onclick = async () => {
      menu.hidden = true;

      try {
        const requests = await api('/api/follow-requests');

        const modal = $('#connectionsModal');
        modal.hidden = false;

        modal.innerHTML = `
          <div class="connections-backdrop" id="connectionsCloseBg"></div>

          <section class="connections-box">
            <header class="connections-header">
              <h3>Obuna so‘rovlari</h3>
              <button id="connectionsClose">×</button>
            </header>

            <div class="connections-list">
              ${
                requests.length
                  ? requests.map(u => `
                    <div class="connection-user">
                      <img src="${esc(img(u.avatar))}" alt="">
                      <span>
                        <b>${esc(u.displayName || u.username)}</b>
                        <small>@${esc(u.username)}</small>
                      </span>

                      <button data-accept="${esc(u.id)}">
                        ✓
                      </button>

                      <button data-reject="${esc(u.id)}">
                        ✕
                      </button>
                    </div>
                  `).join('')
                  : '<div class="connections-empty">Hozircha so‘rovlar yo‘q.</div>'
              }
            </div>
          </section>
        `;

        const close = () => modal.hidden = true;

        $('#connectionsClose').onclick = close;
        $('#connectionsCloseBg').onclick = close;

        modal.querySelectorAll('[data-accept]').forEach(btn => {
          btn.onclick = async () => {
            try {
              await api('/api/follow-requests/' + btn.dataset.accept, {
                method: 'POST',
                body: JSON.stringify({ action: 'accept' })
              });

              $('#requestsToggle').click();
            } catch (e) {
              alert(e.message);
            }
          };
        });

        modal.querySelectorAll('[data-reject]').forEach(btn => {
          btn.onclick = async () => {
            try {
              await api('/api/follow-requests/' + btn.dataset.reject, {
                method: 'POST',
                body: JSON.stringify({ action: 'reject' })
              });

              $('#requestsToggle').click();
            } catch (e) {
              alert(e.message);
            }
          };
        });

      } catch (e) {
        alert(e.message);
      }
    };

    // VERIFIED

    $('#verifiedToggle').onclick = () => {
      menu.hidden = true;
      $('#verifiedModal').hidden = false;
    };

    const closeVerified = () => {
      $('#verifiedModal').hidden = true;
    };

    $('#verifiedClose').onclick = closeVerified;
    $('#verifiedBackdrop').onclick = closeVerified;

    // EDIT

    $('#editToggle').onclick = () => {
      $('#editPanel').hidden = !$('#editPanel').hidden;
      menu.hidden = true;
    };

    $('#editProfileButton').onclick = () => {
      $('#editPanel').hidden = !$('#editPanel').hidden;
      $('#editPanel').scrollIntoView({ behavior: 'smooth' });
    };

    // PASSWORD

    $('#passwordToggle').onclick = () => {
      $('#passwordPanel').hidden = !$('#passwordPanel').hidden;
      menu.hidden = true;
    };

    // THEME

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

    // LOGOUT

    $('#logout').onclick = () => {
      localStorage.removeItem('vyroToken');
      location.href = '/';
    };

    // PROFILNI ULASHISH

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

  // POSTLARNI OCHISH

document.querySelectorAll('[data-profile-tab]').forEach(button => {
  button.onclick = () => {
    renderProfileGrid(button.dataset.profileTab);
  };
});

renderProfileGrid('posts');

} // bindProfileEvents funksiyasi shu yerda yopiladi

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
            <b>
              @${esc(p.user?.username || 'user')}
              ${p.user?.verified ? verifiedBadge : ''}
            </b>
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
