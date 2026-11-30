const $ = s => document.querySelector(s);

let token = localStorage.getItem('rovagramAdminToken') || '';
let users = [];
let posts = [];
let reports = [];
let currentSection = 'dashboard';

async function api(url, options = {}) {
  const headers = {
    ...(options.headers || {}),
    Authorization: 'Bearer ' + token
  };

  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) throw new Error(data.error || 'Xatolik yuz berdi');
  return data;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;',
    '<':'&lt;',
    '>':'&gt;',
    '"':'&quot;',
    "'":'&#39;'
  }[c]));
}

function date(v) {
  return v ? new Date(v).toLocaleString() : '-';
}

async function login() {
  try {
    const data = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: $('#loginUsername').value.trim(),
        password: $('#loginPassword').value
      })
    }).then(r => r.json());

    if (!data.token) throw new Error(data.error || 'Login xato');

    token = data.token;
    localStorage.setItem('rovagramAdminToken', token);
    $('#loginError').textContent = '';
    showPanel();
  } catch (e) {
    $('#loginError').textContent = e.message;
  }
}

function showPanel() {
  $('#login').style.display = 'none';
  $('#panel').style.display = 'block';
  loadAll();
}

async function logout() {
  try {
    await api('/api/admin/logout', { method: 'POST' });
  } catch {}

  localStorage.removeItem('rovagramAdminToken');
  token = '';
  $('#panel').style.display = 'none';
  $('#login').style.display = 'block';
}

async function loadAll() {
  try {
    const [stats, u, p, r] = await Promise.all([
      api('/api/admin/stats'),
      api('/api/admin/users'),
      api('/api/admin/posts'),
      api('/api/admin/reports')
    ]);

    users = u;
    posts = p;
    reports = r;

    $('#statUsers').textContent = stats.users;
    $('#statOnline').textContent = stats.online;
    $('#statPosts').textContent = stats.posts;
    $('#statStories').textContent = stats.stories;
    $('#statReports').textContent = stats.reports;

    renderUsers();
    renderPosts();
    renderReports();

    await Promise.all([
      loadAnalytics(),
      loadAnnouncements(),
      loadLogs(),
      loadSettings()
    ]);
  } catch (e) {
    alert(e.message);
    if (/sessiya/i.test(e.message)) logout();
  }
}

// NAVIGATION

document.querySelectorAll('[data-section]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));

    const id = btn.dataset.section;
    $('#' + id).classList.add('active');
    $('#sectionTitle').textContent = btn.textContent;
    currentSection = id;
  });
});

// USERS

function renderUsers() {
  const q = ($('#userSearch')?.value || '').toLowerCase();

  const list = users.filter(u =>
    u.username.toLowerCase().includes(q) ||
    (u.displayName || '').toLowerCase().includes(q)
  );

  $('#usersList').innerHTML = list.map(u => `
    <div class="item">
      <strong>${esc(u.displayName)}</strong>
      <div class="muted">@${esc(u.username)}</div>
      <div style="margin:10px 0">
        ${u.online ? '<span class="badge green">ONLINE</span>' : '<span class="badge gray">OFFLINE</span>'}
        ${u.banned ? '<span class="badge danger">BLOCKED</span>' : ''}
        ${u.verified ? '<span class="badge">VERIFIED ✓</span>' : ''}
      </div>
      <div class="muted">ID: ${esc(u.id)}</div>
      <div class="muted">Followers: ${u.followers?.length || 0}</div>
      <div class="row">
        <button onclick="toggleBan('${u.id}')" class="${u.banned ? 'green' : 'danger'}">
          ${u.banned ? 'Unban' : 'Ban'}
        </button>
        <button onclick="toggleVerified('${u.id}')" class="gray">
  ${u.verified ? 'Verifikatsiyani olib tashlash' : '✓ Verified Badge berish'}
</button>
          ${u.verified ? 'Verifikatsiyani olib tashlash' : 'Verify'}
        </button>
      </div>
    </div>
  `).join('') || '<p class="muted">Foydalanuvchi topilmadi.</p>';
}

async function toggleBan(id) {
  if (!confirm('Foydalanuvchi holatini o‘zgartirasizmi?')) return;

  try {
    await api('/api/admin/users/' + id + '/ban', { method: 'POST' });
    await loadAll();
  } catch (e) {
    alert(e.message);
  }
}

async function toggleVerified(id) {
  try {
    await api('/api/admin/users/' + id + '/verified', { method: 'POST' });
    await loadAll();
  } catch (e) {
    alert(e.message);
  }
}

// POSTS

function renderPosts() {
  const q = ($('#postSearch')?.value || '').toLowerCase();

  const list = posts.filter(p =>
    (p.caption || '').toLowerCase().includes(q) ||
    (p.user?.username || '').toLowerCase().includes(q)
  );

  $('#postsList').innerHTML = list.map(p => `
    <div class="item">
      <strong>@${esc(p.user?.username || 'unknown')}</strong>
      <p>${esc(p.caption || '')}</p>
      <div class="muted">
        ${p.type} | Likes: ${p.likes?.length || 0} | Views: ${p.viewsCount || 0}
      </div>
      <a href="${esc(p.url)}" target="_blank" style="color:#60a5fa">Media</a>
      <button class="danger" onclick="deletePost('${p.id}')">Postni o‘chirish</button>
    </div>
  `).join('') || '<p class="muted">Post topilmadi.</p>';
}

async function deletePost(id) {
  if (!confirm('Postni o‘chirishga rozimisiz?')) return;

  try {
    await api('/api/admin/posts/' + id, { method: 'DELETE' });
    await loadAll();
  } catch (e) {
    alert(e.message);
  }
}

// REPORTS

function renderReports() {
  $('#reportsList').innerHTML = reports.map(r => `
    <div class="item">
      <strong>${esc(r.targetType)}</strong>
      <p>${esc(r.reason)}</p>
      <div class="muted">Target ID: ${esc(r.targetId)}</div>
      <div class="muted">Reporter: ${esc(r.reporterId)}</div>
      <div class="muted">${date(r.createdAt)}</div>
      ${r.resolved
        ? '<span class="badge green">Resolved</span>'
        : `<button class="green" onclick="resolveReport('${r.id}')">Hal qilish</button>`
      }
    </div>
  `).join('') || '<p class="muted">Shikoyatlar yo‘q.</p>';
}

async function resolveReport(id) {
  try {
    await api('/api/admin/reports/' + id + '/resolve', { method: 'POST' });
    await loadAll();
  } catch (e) {
    alert(e.message);
  }
}

// ANALYTICS

async function loadAnalytics() {
  const a = await api('/api/admin/analytics');

  $('#analytics').innerHTML = `
    <h3>Foydalanuvchilar</h3>
    <div class="item">
      Bugun: <b>${a.users.daily}</b><br>
      7 kun: <b>${a.users.weekly}</b><br>
      30 kun: <b>${a.users.monthly}</b>
    </div>
    <h3>Postlar</h3>
    <div class="item">
      Bugun: <b>${a.posts.daily}</b><br>
      7 kun: <b>${a.posts.weekly}</b><br>
      30 kun: <b>${a.posts.monthly}</b>
    </div>
  `;
}

// ANNOUNCEMENTS

async function loadAnnouncements() {
  const items = await api('/api/admin/announcements');

  $('#announcementsList').innerHTML = items.map(a => `
    <div class="item">
      <p>${esc(a.text)}</p>
      <div class="muted">${date(a.createdAt)}</div>
      <button class="danger" onclick="deleteAnnouncement('${a.id}')">O‘chirish</button>
    </div>
  `).join('') || '<p class="muted">E’lonlar yo‘q.</p>';
}

async function sendAnnouncement() {
  const text = $('#announcementText').value.trim();
  if (!text) return alert('E’lon matnini kiriting.');

  try {
    await api('/api/admin/announcements', {
      method: 'POST',
      body: JSON.stringify({ text })
    });

    $('#announcementText').value = '';
    await loadAnnouncements();
    alert('E’lon yuborildi.');
  } catch (e) {
    alert(e.message);
  }
}

async function deleteAnnouncement(id) {
  if (!confirm('E’lonni o‘chirasizmi?')) return;

  try {
    await api('/api/admin/announcements/' + id, { method: 'DELETE' });
    await loadAnnouncements();
  } catch (e) {
    alert(e.message);
  }
}

// LOGS

async function loadLogs() {
  const items = await api('/api/admin/logs');

  $('#logsList').innerHTML = items.map(l => `
    <div class="item">
      <strong>${esc(l.action)}</strong>
      <p>${esc(l.details)}</p>
      <div class="muted">Target: ${esc(l.targetId)}</div>
      <div class="muted">${date(l.createdAt)}</div>
    </div>
  `).join('') || '<p class="muted">Loglar yo‘q.</p>';
}

// SETTINGS

async function loadSettings() {
  const s = await api('/api/admin/settings');

  $('#banner').value = s.banner || '';
  $('#announcementEnabled').checked = s.announcementEnabled !== false;
}

async function saveSettings() {
  try {
    await api('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        banner: $('#banner').value,
        announcementEnabled: $('#announcementEnabled').checked
      })
    });

    alert('Sozlamalar saqlandi.');
  } catch (e) {
    alert(e.message);
  }
}

// SEARCH

let searchTimer;

async function universalSearch() {
  const q = $('#universalSearch').value.trim();

  if (!q) {
    $('#searchResults').innerHTML = 'Qidiruv uchun yuqoridagi maydondan foydalaning.';
    return;
  }

  try {
    const data = await api('/api/admin/search?q=' + encodeURIComponent(q));

    const html = `
      <h3>Foydalanuvchilar (${data.users.length})</h3>
      ${data.users.map(u => `
        <div class="item">
          <b>@${esc(u.username)}</b>
          ${u.banned ? '<span class="badge danger">BLOCKED</span>' : ''}
          ${u.verified ? '<span class="badge">✓</span>' : ''}
          <div class="muted">${esc(u.id)}</div>
        </div>
      `).join('')}

      <h3>Postlar (${data.posts.length})</h3>
      ${data.posts.map(p => `
        <div class="item">
          <b>@${esc(p.user?.username || '')}</b>
          <p>${esc(p.caption || '')}</p>
          <div class="muted">${esc(p.id)}</div>
        </div>
      `).join('')}
    `;

    $('#searchResults').innerHTML = html;
    $('#fullSearchResults').innerHTML = html;
  } catch (e) {
    $('#searchResults').textContent = e.message;
  }
}

// EVENTS

$('#loginForm').addEventListener('submit', e => {
  e.preventDefault();
  login();
});

$('#logoutBtn').addEventListener('click', logout);

$('#userSearch').addEventListener('input', renderUsers);
$('#postSearch').addEventListener('input', renderPosts);

$('#sendAnnouncement').addEventListener('click', sendAnnouncement);
$('#saveSettings').addEventListener('click', saveSettings);

$('#universalSearch').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(universalSearch, 350);
});

// START

if (token) {
  showPanel();
}
