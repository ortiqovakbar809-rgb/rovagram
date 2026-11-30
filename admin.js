
const $ = s => document.querySelector(s);

let token = localStorage.getItem('rovagramAdminToken') || '';
let users = [];
let posts = [];
let reports = [];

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

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function showLogin() {
  $('#loginBox').classList.remove('hidden');
  $('#dashboard').classList.add('hidden');
}

function showPanel() {
  $('#loginBox').classList.add('hidden');
  $('#dashboard').classList.remove('hidden');
  loadAll();
}

async function login() {
  const msg = $('#msg');
  msg.textContent = '';

  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: $('#username').value.trim(),
        password: $('#password').value
      })
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok || !data.token) {
      throw new Error(data.error || 'Login yoki parol noto‘g‘ri');
    }

    token = data.token;
    localStorage.setItem('rovagramAdminToken', token);
    $('#password').value = '';
    showPanel();
  } catch (error) {
    msg.textContent = error.message;
  }
}

async function logout() {
  try {
    await api('/api/admin/logout', { method: 'POST' });
  } catch {}

  localStorage.removeItem('rovagramAdminToken');
  token = '';
  showLogin();
}

async function loadAll() {
  try {
    const [stats, userData, postData, reportData] = await Promise.all([
      api('/api/admin/stats'),
      api('/api/admin/users'),
      api('/api/admin/posts'),
      api('/api/admin/reports')
    ]);

    users = Array.isArray(userData) ? userData : userData.users || [];
    posts = Array.isArray(postData) ? postData : postData.posts || [];
    reports = Array.isArray(reportData) ? reportData : reportData.reports || [];

    $('#totalUsers').textContent = stats.users ?? users.length;
    $('#totalPosts').textContent = stats.posts ?? posts.length;
    $('#onlineUsers').textContent = stats.online ?? 0;
    $('#totalReports').textContent = stats.reports ?? reports.length;

    renderUsers();
    renderPosts();
    renderReports();
  } catch (error) {
    alert(error.message);

    if (/sessiya|token|unauthorized/i.test(error.message)) {
      await logout();
    }
  }
}

// USERS

function renderUsers() {
  const q = ($('#userSearch').value || '').toLowerCase();
  const filter = $('#statusFilter').value;

  const list = users.filter(user => {
    const matchesSearch =
      (user.username || '').toLowerCase().includes(q) ||
      (user.displayName || '').toLowerCase().includes(q) ||
      String(user.id).toLowerCase().includes(q);

    const matchesFilter =
      filter === 'all' ||
      (filter === 'online' && user.online) ||
      (filter === 'banned' && user.banned);

    return matchesSearch && matchesFilter;
  });

  $('#users').innerHTML = list.map(user => `
    <div class="item">
      <h3>
        ${esc(user.displayName || user.username)}
        ${user.verified
          ? '<span style="color:#38bdf8">✓</span>'
          : ''}
      </h3>

      <p>@${esc(user.username)}</p>

      <div style="margin:10px 0">
        ${user.online
          ? '<span class="admin-badge">ONLINE</span>'
          : '<span class="admin-badge">OFFLINE</span>'}

        ${user.banned
          ? '<span style="color:#ff6474;font-weight:800">BLOCKED</span>'
          : ''}

        ${user.verified
          ? '<span style="color:#38bdf8;font-weight:800">✓ VERIFIED</span>'
          : ''}
      </div>

      <p>ID: ${esc(user.id)}</p>
      <p>Followers: ${user.followers?.length || 0}</p>

      <button
        class="${user.banned ? 'green' : 'danger'}"
        onclick="toggleBan('${esc(user.id)}')">
        ${user.banned ? 'Unban' : 'Ban'}
      </button>

      <button
        onclick="toggleVerified('${esc(user.id)}')"
        style="border-color:#38bdf8;color:#38bdf8">
        ${user.verified
          ? '✓ Galichkani olib tashlash'
          : '✓ Verified Badge berish'}
      </button>
    </div>
  `).join('') || '<div class="empty">Foydalanuvchi topilmadi.</div>';
}

async function toggleBan(id) {
  if (!confirm('Foydalanuvchi holatini o‘zgartirasizmi?')) return;

  try {
    await api('/api/admin/users/' + encodeURIComponent(id) + '/ban', {
      method: 'POST'
    });

    await loadAll();
  } catch (error) {
    alert(error.message);
  }
}

async function toggleVerified(id) {
  const user = users.find(u => String(u.id) === String(id));
  if (!user) return;

  const action = user.verified
    ? 'galichkani olib tashlash'
    : 'Verified Badge berish';

  if (!confirm(`Ushbu foydalanuvchiga ${action}ni tasdiqlaysizmi?`)) {
    return;
  }

  try {
    await api('/api/admin/users/' + encodeURIComponent(id) + '/verified', {
      method: 'POST'
    });

    await loadAll();
  } catch (error) {
    alert(error.message);
  }
}

// POSTS

function renderPosts() {
  const q = ($('#postSearch').value || '').toLowerCase();

  const list = posts.filter(post =>
    (post.caption || '').toLowerCase().includes(q) ||
    (post.user?.username || '').toLowerCase().includes(q)
  );

  $('#posts').innerHTML = list.map(post => `
    <div class="item">
      <h3>@${esc(post.user?.username || 'unknown')}</h3>
      <p>${esc(post.caption || '')}</p>

      <p>
        ${esc(post.type || 'post')} |
        Likes: ${post.likes?.length || 0} |
        Views: ${post.viewsCount || 0}
      </p>

      ${post.url
        ? `<a href="${esc(post.url)}" target="_blank"
             rel="noopener noreferrer"
             style="color:#38bdf8;display:inline-block;margin-top:10px">
             Media
           </a>`
        : ''}

      <br>

      <button class="danger"
        onclick="deletePost('${esc(post.id)}')">
        Postni o‘chirish
      </button>
    </div>
  `).join('') || '<div class="empty">Post topilmadi.</div>';
}

async function deletePost(id) {
  if (!confirm('Postni o‘chirishga rozimisiz?')) return;

  try {
    await api('/api/admin/posts/' + encodeURIComponent(id), {
      method: 'DELETE'
    });

    await loadAll();
  } catch (error) {
    alert(error.message);
  }
}

// REPORTS

function renderReports() {
  $('#reports').innerHTML = reports.map(report => `
    <div class="item">
      <h3>${esc(report.targetType)}</h3>
      <p>${esc(report.reason)}</p>
      <p>Target ID: ${esc(report.targetId)}</p>
      <p>Reporter: ${esc(report.reporterId)}</p>
      <p>${report.createdAt
        ? new Date(report.createdAt).toLocaleString()
        : '-'}</p>

      ${report.resolved
        ? '<span style="color:#22c55e">Hal qilingan</span>'
        : `<button onclick="resolveReport('${esc(report.id)}')">
             Hal qilish
           </button>`}
    </div>
  `).join('') || '<div class="empty">Shikoyatlar yo‘q.</div>';
}

async function resolveReport(id) {
  try {
    await api('/api/admin/reports/' + encodeURIComponent(id) + '/resolve', {
      method: 'POST'
    });

    await loadAll();
  } catch (error) {
    alert(error.message);
  }
}

// SEARCH

$('#userSearch').addEventListener('input', renderUsers);
$('#statusFilter').addEventListener('change', renderUsers);
$('#postSearch').addEventListener('input', renderPosts);

// LOGIN / LOGOUT

$('#loginForm').addEventListener('submit', event => {
  event.preventDefault();
  login();
});

$('#logoutBtn').addEventListener('click', logout);

// START

if (token) {
  showPanel();
} else {
  showLogin();
}
