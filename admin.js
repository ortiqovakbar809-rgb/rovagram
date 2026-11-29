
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

  if (!res.ok) {
    throw new Error(data.error || 'Xatolik yuz berdi');
  }

  return data;
}

async function login() {
  const msg = $('#msg');
  if (msg) msg.textContent = '';

  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: $('#username').value,
        password: $('#password').value
      })
    });

    const data = await res.json();

    if (!res.ok) throw new Error(data.error || 'Login xato');

    token = data.token;
    localStorage.setItem('rovagramAdminToken', token);

    await refreshAll();
  } catch (e) {
    if (msg) msg.textContent = e.message;
    else alert(e.message);
  }
}


async function refreshAll() {
  try {
    const [s, u, p, r] = await Promise.all([
      api('/api/admin/stats'),
      api('/api/admin/users'),
      api('/api/admin/posts'),
      api('/api/admin/reports')
    ]);

    users = u;
    posts = p;
    reports = r;

    $('#loginBox').classList.add('hidden');
    $('#dashboard').classList.remove('hidden');

    renderStats(s);
    renderUsers();
    renderPosts();
    renderReports();
  } catch (e) {
    logout(false);

    const msg = $('#msg');
    if (msg) msg.textContent = e.message;

    $('#loginBox').classList.remove('hidden');
  }
}


function renderStats(s) {
  $('#stats').innerHTML = `
    <div class="stat">Foydalanuvchilar
      <strong>${s.users}</strong>
    </div>
    <div class="stat">Online
      <strong>${s.online}</strong>
    </div>
    <div class="stat">Postlar
      <strong>${s.posts}</strong>
    </div>
    <div class="stat">Storylar
      <strong>${s.stories}</strong>
    </div>
    <div class="stat">Shikoyatlar
      <strong>${s.reports}</strong>
    </div>
  `;
}

function renderUsers() {
  const q = ($('#userSearch')?.value || '').toLowerCase();

  const filtered = users.filter(u =>
    String(u.username || '').toLowerCase().includes(q) ||
    String(u.displayName || '').toLowerCase().includes(q)
  );

  $('#users').innerHTML = filtered.map(u => `
    <div class="item">
      <div>
        <strong>@${esc(u.username)}</strong>
        <div class="muted">${esc(u.displayName || '')}</div>
        <div class="muted">
          ${u.online ? '🟢 Online' : '⚪ Offline'}
          · ${u.banned ? '🚫 Bloklangan' : '✅ Faol'}
        </div>
      </div>
      <button class="${u.banned ? '' : 'danger'}"
        onclick="toggleBan('${u.id}')">
        ${u.banned ? 'Blokdan chiqarish' : 'Bloklash'}
      </button>
    </div>
  `).join('') || '<p class="muted">Foydalanuvchilar topilmadi.</p>';
}

function renderPosts() {
  $('#posts').innerHTML = posts.map(p => `
    <div class="item">
      <div>
        <strong>@${esc(p.user?.username || 'user')}</strong>
        <div>${esc(p.caption || '')}</div>
        <div class="muted">
          ❤️ ${(p.likes || []).length}
          · 💬 ${(p.comments || []).length}
        </div>
      </div>
      <button class="danger"
        onclick="deletePost('${p.id}')">
        O‘chirish
      </button>
    </div>
  `).join('') || '<p class="muted">Postlar yo‘q.</p>';
}

function renderReports() {
  $('#reports').innerHTML = reports.map(r => {
    const reporter = users.find(u => u.id === r.reporterId);
    const target = users.find(u => u.id === r.targetId);

    return `
      <div class="item">
        <div>
          <strong>${esc(r.targetType || 'Shikoyat')}</strong>
          <div>Sabab: ${esc(r.reason || '')}</div>
          <div class="muted">
            Yuboruvchi: @${esc(reporter?.username || 'unknown')}
          </div>
          <div class="muted">
            Nishon: @${esc(target?.username || r.targetId || '')}
          </div>
          <div>${r.resolved ? '✅ Hal qilingan' : '🟠 Ochiq'}</div>
        </div>

        ${r.resolved ? '' : `
          <button onclick="resolveReport('${r.id}')">
            Hal qilish
          </button>
        `}
      </div>
    `;
  }).join('') || '<p class="muted">Shikoyatlar yo‘q.</p>';
}

async function toggleBan(id) {
  if (!confirm('Foydalanuvchini bloklash yoki blokdan chiqarish?')) return;

  try {
    await api('/api/admin/users/' + id + '/ban', {
      method: 'POST'
    });

    await refreshAll();
  } catch (e) {
    alert(e.message);
  }
}

async function deletePost(id) {
  if (!confirm('Ushbu postni o‘chirasizmi?')) return;

  try {
    await api('/api/admin/posts/' + id, {
      method: 'DELETE'
    });

    await refreshAll();
  } catch (e) {
    alert(e.message);
  }
}

async function resolveReport(id) {
  try {
    await api('/api/admin/reports/' + id + '/resolve', {
      method: 'POST'
    });

    await refreshAll();
  } catch (e) {
    alert(e.message);
  }
}

async function logout(send = true) {
  if (send && token) {
    try {
      await api('/api/admin/logout');
    } catch {}
  }

  token = '';
  localStorage.removeItem('rovagramAdminToken');

  $('#dashboard')?.classList.add('hidden');
  $('#loginBox')?.classList.remove('hidden');
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  await login();
});

$('#logoutBtn')?.addEventListener('click', () => logout());

$('#userSearch')?.addEventListener('input', renderUsers);
$('#statusFilter')?.addEventListener('change', renderUsers);
$('#postSearch')?.addEventListener('input', renderPosts);

if (token) {
  refreshAll();
}
