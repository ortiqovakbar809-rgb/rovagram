
const $ = s => document.querySelector(s);

const params = new URLSearchParams(location.search);
const token = localStorage.getItem('vyroToken');
const id = params.get('with');
const shareId = params.get('share');
const noteReply = params.get('noteReply');
let noteReplySent = false;

let socket;
let me;
let profile;
let recorder = null;
let audioChunks = [];
let recording = false;

/* CALL VARIABLES */

let callId = null;
let callType = 'audio';
let peer = null;
let localStream = null;
let remoteStream = null;
let incoming = false;
let isCaller = false;
let accepted = false;
let muted = false;
let cameraOff = false;
let pendingOffer = null;
let pendingCandidates = [];

/* API */

const api = async (url, options = {}) => {
  const headers = {
    ...(options.headers || {}),
    Authorization: 'Bearer ' + token
  };

  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(url, { ...options, headers });
  const data = await response.json();

  if (!response.ok) throw Error(data.error || 'Xatolik');
  return data;
};

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c]));

const time = date => new Date(date).toLocaleTimeString('uz-UZ', {
  hour: '2-digit',
  minute: '2-digit'
});

/* LAST SEEN */

function lastSeenText(timestamp) {
  if (!timestamp) return 'Offline';

  const diff = Math.max(0, Date.now() - Number(timestamp));
  const minutes = Math.floor(diff / 60000);

  if (minutes < 1) return 'Oxirgi faollik: hozirgina';

  if (minutes < 60) {
    return `Oxirgi faollik: ${minutes} daqiqa oldin`;
  }

  const hours = Math.floor(minutes / 60);

  if (hours < 24) {
    return `Oxirgi faollik: ${hours} soat oldin`;
  }

  const days = Math.floor(hours / 24);

  if (days < 7) {
    return `Oxirgi faollik: ${days} kun oldin`;
  }

  return 'Oxirgi faollik: ' +
    new Date(Number(timestamp)).toLocaleDateString('uz-UZ');
}

function updateChatStatus(online, lastSeen) {
  const status = $('#chatOnline');
  if (!status) return;

  status.textContent = online
    ? '● Online'
    : '○ ' + lastSeenText(lastSeen);

  status.style.color = online ? '#35d68a' : '#999';
}

/* STYLES */

function addChatStyles() {
  if ($('#chatExtraStyles')) return;

  const style = document.createElement('style');
  style.id = 'chatExtraStyles';

  style.textContent = `
    .chat-head {
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:12px;
    }

    .chat-status {
      display:block;
      max-width:220px;
      overflow:hidden;
      text-overflow:ellipsis;
      white-space:nowrap;
      font-size:11px;
      margin-top:4px;
    }

    .chat-tools {
      display:flex;
      align-items:center;
      gap:8px;
    }

    .chat-tools button {
      border:1px solid var(--line);
      background:#201a34;
      color:white;
      padding:11px 14px;
      border-radius:11px;
      cursor:pointer;
    }

    .chat-tools button:hover {
      border-color:#9872ff;
    }

    .chat-wallpaper-btn {
      border:1px solid var(--line);
      background:#201a34;
      color:white;
      padding:11px 14px;
      border-radius:11px;
      cursor:pointer;
    }

    .voice-player {
      width:min(260px,100%);
      display:block;
      margin-top:6px;
    }

    .shared-media video,.shared-media img {
      width:100%;
      max-height:260px;
      object-fit:contain;
      border-radius:10px;
      background:#05060c;
    }

    .typing-indicator {
      color:#a78bfa;
      font-size:12px;
      padding:0 18px 8px;
    }

    .message-status {
      font-size:10px;
      opacity:.7;
      text-align:right;
      margin-top:5px;
    }

    .message-reactions {
      display:flex;
      flex-wrap:wrap;
      gap:5px;
      margin-top:9px;
    }

    .reaction-button {
      border:1px solid #ffffff20;
      background:#252139;
      color:white;
      border-radius:20px;
      padding:4px 8px;
      cursor:pointer;
      font-size:14px;
      transition:.2s;
    }

    .reaction-button:hover {
      transform:scale(1.12);
      border-color:#9872ff;
    }

    .reaction-button.active {
      background:#49336e;
      border-color:#a78bfa;
    }

    .reaction-count {
      font-size:11px;
      margin-left:3px;
    }

    .recording-active {
      background:#9d3150!important;
      border-color:#ff7898!important;
      animation:recordPulse 1s infinite alternate;
    }

    @keyframes recordPulse {
      from {box-shadow:0 0 0 #ff4b7a00}
      to {box-shadow:0 0 15px #ff4b7a88}
    }

    .chat-empty {
      text-align:center;
      color:var(--muted);
      padding:30px;
    }

    /* WALLPAPER */

    #chatWallpaperPanel {
      position:fixed;
      inset:0;
      z-index:99990;
      background:rgba(0,0,0,.65);
      display:none;
      align-items:center;
      justify-content:center;
      padding:20px;
    }

    .wallpaper-box {
      width:min(400px,100%);
      background:#151321;
      color:white;
      padding:22px;
      border:1px solid #39314f;
      border-radius:20px;
      box-shadow:0 20px 60px #0008;
    }

    .wallpaper-colors {
      display:grid;
      grid-template-columns:repeat(4,1fr);
      gap:10px;
      margin:15px 0;
    }

    .wallpaper-color {
      height:48px;
      border:2px solid #ffffff30;
      border-radius:12px;
      cursor:pointer;
      transition:.2s;
    }

    .wallpaper-color:hover {
      transform:scale(1.06);
      border-color:white;
    }

    .wallpaper-actions {
      display:flex;
      flex-direction:column;
      gap:10px;
    }

    .wallpaper-actions button,
    .wallpaper-actions label {
      padding:12px;
      border-radius:12px;
      border:1px solid #39314f;
      background:#252139;
      color:white;
      text-align:center;
      cursor:pointer;
    }

    #wallpaperUpload {
      display:none;
    }

    /* CALL UI */

    #rovCallOverlay {
      position:fixed;
      inset:0;
      z-index:99999;
      background:rgba(5,5,12,.96);
      display:none;
      align-items:center;
      justify-content:center;
      padding:15px;
    }

    .rov-call-window {
      width:min(650px,100%);
      min-height:400px;
      background:#11111c;
      border:1px solid #30294a;
      border-radius:24px;
      padding:20px;
      color:white;
      display:flex;
      flex-direction:column;
      gap:20px;
    }

    .rov-call-top {
      text-align:center;
    }

    .rov-call-top h2 {
      margin:0 0 8px;
    }

    #rovCallStatus {
      color:#a78bfa;
      font-size:14px;
    }

    .rov-call-videos {
      position:relative;
      min-height:280px;
      background:#070710;
      border-radius:18px;
      overflow:hidden;
      display:flex;
      align-items:center;
      justify-content:center;
    }

    #rovRemoteVideo {
      width:100%;
      height:100%;
      max-height:450px;
      object-fit:contain;
      display:none;
    }

    #rovLocalVideo {
      position:absolute;
      right:12px;
      bottom:12px;
      width:120px;
      height:160px;
      object-fit:cover;
      background:#222;
      border:2px solid #6651a7;
      border-radius:14px;
      display:none;
    }

    #rovCallAvatar {
      display:flex;
      align-items:center;
      justify-content:center;
      color:white;
      text-align:center;
      font-size:18px;
      padding:20px;
    }

    #rovCallAvatar img {
      width:85px;
      height:85px;
      object-fit:cover;
      border-radius:50%;
    }

    .rov-call-controls {
      display:flex;
      align-items:center;
      justify-content:center;
      flex-wrap:wrap;
      gap:15px;
    }

    .rov-call-controls button {
      width:58px;
      height:58px;
      border:1px solid #39314f;
      border-radius:50%;
      background:#252139;
      color:white;
      font-size:22px;
      cursor:pointer;
    }

    .rov-call-controls button:hover {
      border-color:#9b80ff;
    }

    #rovEndCall {
      background:#d83d55;
      border-color:#d83d55;
    }

    #rovAcceptCall {
      background:#26a269;
      border-color:#26a269;
    }

    @media(max-width:600px) {
      .chat-tools button {padding:10px}
      .chat-shell {height:calc(100vh - 90px)}
      .rov-call-window {min-height:350px}
      .rov-call-videos {min-height:250px}
      #rovLocalVideo {width:90px;height:125px}
    }
  `;

  document.head.append(style);
}

/* WALLPAPER */

function wallpaperKey() {
  return 'rovagramWallpaper_' + id;
}

function applyWallpaper(value) {
  const messages = $('#messages');
  if (!messages) return;

  messages.style.backgroundImage = '';
  messages.style.backgroundColor = '';
  messages.style.backgroundSize = '';
  messages.style.backgroundPosition = '';
  messages.style.backgroundRepeat = '';

  if (!value) return;

  if (value.startsWith('#')) {
    messages.style.backgroundColor = value;
  } else {
    messages.style.backgroundImage = `url("${value}")`;
    messages.style.backgroundSize = 'cover';
    messages.style.backgroundPosition = 'center';
    messages.style.backgroundRepeat = 'no-repeat';
  }
}

function createWallpaperUI() {
  if ($('#chatWallpaperPanel')) return;

  const panel = document.createElement('div');
  panel.id = 'chatWallpaperPanel';

  panel.innerHTML = `
    <div class="wallpaper-box">
      <h2>Chat fonini sozlash</h2>
      <p>Chat uchun fon tanlang</p>

      <div class="wallpaper-colors">
        <button class="wallpaper-color" data-color="#11111c" style="background:#11111c"></button>
        <button class="wallpaper-color" data-color="#182b46" style="background:#182b46"></button>
        <button class="wallpaper-color" data-color="#263b2e" style="background:#263b2e"></button>
        <button class="wallpaper-color" data-color="#44233b" style="background:#44233b"></button>
        <button class="wallpaper-color" data-color="#302044" style="background:#302044"></button>
        <button class="wallpaper-color" data-color="#493325" style="background:#493325"></button>
        <button class="wallpaper-color" data-color="#202b35" style="background:#202b35"></button>
        <button class="wallpaper-color" data-color="#000000" style="background:#000000"></button>
      </div>

      <div class="wallpaper-actions">
        <label for="wallpaperUpload">🖼 Galereyadan rasm tanlash</label>
        <input type="file" id="wallpaperUpload" accept="image/*">
        <button id="wallpaperReset">↩ Asl holatiga qaytarish</button>
        <button id="wallpaperClose">✕ Yopish</button>
      </div>
    </div>
  `;

  document.body.append(panel);

  panel.querySelectorAll('[data-color]').forEach(button => {
    button.onclick = () => {
      const color = button.dataset.color;

      localStorage.setItem(wallpaperKey(), color);
      applyWallpaper(color);

      panel.style.display = 'none';
      toast('Chat foni saqlandi!');
    };
  });

  $('#wallpaperUpload').onchange = e => {
    const file = e.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith('image/')) {
      return toast('Rasm faylini tanlang.');
    }

    if (file.size > 5 * 1024 * 1024) {
      return toast('Rasm 5 MB dan kichik bo‘lishi kerak.');
    }

    const reader = new FileReader();

    reader.onload = () => {
      const value = reader.result;

      try {
        localStorage.setItem(wallpaperKey(), value);
      } catch {
        return toast('Rasmni saqlash uchun xotira yetarli emas.');
      }

      applyWallpaper(value);
      panel.style.display = 'none';
      toast('Chat foni saqlandi!');
    };

    reader.readAsDataURL(file);
  };

  $('#wallpaperReset').onclick = () => {
    localStorage.removeItem(wallpaperKey());
    applyWallpaper(null);
    panel.style.display = 'none';
    toast('Chat foni tiklandi.');
  };

  $('#wallpaperClose').onclick = () => {
    panel.style.display = 'none';
  };

  panel.onclick = e => {
    if (e.target === panel) panel.style.display = 'none';
  };
}

function openWallpaper() {
  createWallpaperUI();
  $('#chatWallpaperPanel').style.display = 'flex';
}

function loadWallpaper() {
  applyWallpaper(localStorage.getItem(wallpaperKey()));
}

/* CREATE CALL INTERFACE */

function createCallUI() {
  if ($('#rovCallOverlay')) return;

  const overlay = document.createElement('div');
  overlay.id = 'rovCallOverlay';

  overlay.innerHTML = `
    <div class="rov-call-window">
      <div class="rov-call-top">
        <h2 id="rovCallTitle">ROVAGRAM Call</h2>
        <div id="rovCallStatus">Qo'ng'iroq...</div>
      </div>

      <div class="rov-call-videos">
        <div id="rovCallAvatar">
          <div>
            <img src="/logo.png" alt="">
            <p id="rovCallName">ROVAGRAM</p>
          </div>
        </div>

        <video id="rovRemoteVideo" autoplay playsinline></video>
        <video id="rovLocalVideo" autoplay muted playsinline></video>
      </div>

      <div class="rov-call-controls">
        <button id="rovMute" title="Mikrofon">🎙</button>
        <button id="rovCamera" title="Kamera">📷</button>
        <button id="rovAcceptCall" title="Qabul qilish">✓</button>
        <button id="rovRejectCall" title="Rad etish">✕</button>
        <button id="rovEndCall" title="Tugatish">📞</button>
      </div>
    </div>
  `;

  document.body.append(overlay);

  $('#rovAcceptCall').onclick = acceptCall;
  $('#rovRejectCall').onclick = rejectCall;
  $('#rovEndCall').onclick = endCall;
  $('#rovMute').onclick = toggleMute;
  $('#rovCamera').onclick = toggleCamera;

  resetCallUI();
}

/* CHAT TOOLS */

function addChatTools() {
  const composer = $('#composer');
  if (!composer || $('#voiceButton')) return;

  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'voiceButton';
  button.textContent = '🎙';
  button.title = 'Ovozli xabar yozish';
  button.style.cssText = `
    border:1px solid var(--line);
    background:#201a34;
    color:white;
    border-radius:12px;
    padding:0 16px;
    cursor:pointer;
  `;

  composer.insertBefore(button, composer.querySelector('button'));
  button.onclick = toggleRecording;

  const status = document.createElement('div');
  status.id = 'typingIndicator';
  status.className = 'typing-indicator';
  status.hidden = true;

  composer.parentNode.insertBefore(status, composer);
}

/* FILE ATTACHMENTS */

function setupAttachments() {
  const attachBtn = $('#attachBtn');
  const fileInput = $('#attachmentInput');
  const preview = $('#attachmentPreview');

  if (!attachBtn || !fileInput) {
    console.error('Fayl biriktirish elementlari topilmadi.');
    return;
  }

  attachBtn.onclick = () => fileInput.click();

  fileInput.onchange = () => {
    const file = fileInput.files?.[0];
    if (!file) return;

    if (file.size > 30 * 1024 * 1024) {
      toast('Fayl hajmi 30 MB dan oshmasin.');
      fileInput.value = '';
      return;
    }

    preview.textContent =
      '📎 ' + file.name + ' (' +
      (file.size / 1024 / 1024).toFixed(2) + ' MB)';

    sendAttachment(file);
  };
}

async function sendAttachment(file) {
  const attachBtn = $('#attachBtn');
  const preview = $('#attachmentPreview');

  try {
    if (!socket?.connected) {
      throw Error('Server bilan aloqa yo‘q.');
    }

    attachBtn.disabled = true;
    preview.textContent = 'Fayl yuklanmoqda...';

    const form = new FormData();
    form.append('media', file, file.name);

    const uploaded = await api('/api/upload', {
      method: 'POST',
      body: form
    });

    socket.emit('private-message', {
      to: id,
      text: '',
      attachment: {
        url: uploaded.url,
        filename: file.name,
        mimetype: uploaded.mimetype,
        size: uploaded.size
      }
    });

    preview.textContent = '✓ Fayl yuborildi';
    toast('Fayl yuborildi!');
  } catch (e) {
    preview.textContent = '';
    toast(e.message || 'Fayl yuborilmadi.');
  } finally {
    attachBtn.disabled = false;
    $('#attachmentInput').value = '';

    setTimeout(() => {
      if (preview) preview.textContent = '';
    }, 2500);
  }
}


function showTyping(text) {
  const el = $('#typingIndicator');
  if (!el) return;

  el.textContent = text;
  el.hidden = !text;
}

function scrollBottom() {
  const messages = $('#messages');
  if (messages) messages.scrollTop = messages.scrollHeight;
}

/* MESSAGE REACTIONS */




function renderReactions(item, message) {
  let container = item.querySelector('.message-reactions');

  if (!container) {
    container = document.createElement('div');
    container.className = 'message-reactions';
    item.append(container);
  }

  container.innerHTML = '';

  const reactions = message.reactions || [];
  const emojis = ['❤️', '😂', '🔥', '👍', '😮', '😢'];

  emojis.forEach(emoji => {
    const users = reactions.filter(r => r.emoji === emoji);
    if (!users.length) return;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'reaction-button';

    if (users.some(r => r.userId === me.id)) {
      button.classList.add('active');
    }

    button.textContent = emoji + ' ' + users.length;

    container.append(button);
  });

  if (!container.children.length) {
    container.remove();
  }
}

let messageMenuTimer = null;
let activeMessageMenu = null;

function closeMessageMenu() {
  document.querySelector('.message-action-menu')?.remove();
  activeMessageMenu = null;
}

function showMessageMenu(item, message) {
  closeMessageMenu();

  const menu = document.createElement('div');
  menu.className = 'message-action-menu';

  const emojis = ['❤️', '😂', '🔥', '👍', '😮', '😢'];

  const reactionRow = document.createElement('div');
  reactionRow.className = 'action-reactions';

  emojis.forEach(emoji => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = emoji;

    btn.onclick = () => {
      socket.emit('message-reaction', {
        messageId: message.id,
        emoji
      });
      closeMessageMenu();
    };

    reactionRow.append(btn);
  });

  menu.append(reactionRow);

if (
    message.from === me.id &&
    !message.postId &&
    !message.audioUrl &&
    !message.attachment
  ) {
    const editButton = document.createElement('button');
    editButton.className = 'action-edit';
    editButton.textContent = '✏️  Tahrirlash';

    editButton.onclick = () => {
      closeMessageMenu();

      const newText = prompt(
        'Xabarni tahrirlang:',
        message.text || ''
      );

      if (newText === null || !newText.trim()) return;

      socket.emit('edit-message', {
        messageId: message.id,
        text: newText.trim()
      });
    };

    menu.append(editButton);
  }

  document.body.append(menu);

  const rect = item.getBoundingClientRect();

  menu.style.left = Math.max(
    12,
    Math.min(rect.left, window.innerWidth - menu.offsetWidth - 12)
  ) + 'px';

  let top = rect.bottom + 8;

  if (top + menu.offsetHeight > window.innerHeight - 12) {
    top = rect.top - menu.offsetHeight - 8;
  }

  menu.style.top = Math.max(12, top) + 'px';

  activeMessageMenu = menu;
}

function enableMessageHold(item, message) {
  if (item.dataset.holdEnabled) return;
  item.dataset.holdEnabled = 'true';

  let timer;

  item.addEventListener('pointerdown', e => {
    if (e.target.closest('button, a, audio, video')) return;

    clearTimeout(timer);

    timer = setTimeout(() => {
      showMessageMenu(item, message);
    }, 500);
  });

  ['pointerup', 'pointerleave', 'pointercancel'].forEach(event => {
    item.addEventListener(event, () => clearTimeout(timer));
  });

  item.addEventListener('contextmenu', e => {
    e.preventDefault();
    showMessageMenu(item, message);
  });
}

document.addEventListener('pointerdown', e => {
  if (
    !e.target.closest('.message-action-menu') &&
    !e.target.closest('.bubble')
  ) {
    closeMessageMenu();
  }
});



/* CHAT */

async function loadChat() {
  if (!token || !id) {
    location.href = '/';
    return;
  }

  addChatStyles();
  createCallUI();
  createWallpaperUI();

  me = await api('/api/me');
  profile = await api('/api/profile/' + encodeURIComponent(id));

  $('#chatHead').innerHTML = `
    <a class="chat-profile-link"
       href="/profile.html?id=${encodeURIComponent(profile.id)}">
      <img src="${esc(profile.avatar || '/logo.png')}">
      <span>
        <b>${esc(profile.displayName || profile.username)}</b>
        <small>@${esc(profile.username)}</small>
        <small class="chat-status" id="chatOnline">
          ${profile.online ? '● Online' : esc(lastSeenText(profile.lastSeen))}
        </small>
      </span>
    </a>

    <div class="chat-tools">
      <button type="button" id="chatAudioCall"
        title="Audio qo'ng'iroq">☎</button>

      <button type="button" id="chatVideoCall"
        title="Video qo'ng'iroq">▣</button>

      <button type="button" id="chatWallpaperButton"
        class="chat-wallpaper-btn"
        title="Chat fonini sozlash">🎨</button>
    </div>
  `;

  $('#chatWallpaperButton').onclick = openWallpaper;

  loadWallpaper();

  $('#rovCallName').textContent =
    profile.displayName || profile.username;

  $('#chatAudioCall').onclick = () => startCall('audio');
  $('#chatVideoCall').onclick = () => startCall('video');

  const messages = await api('/api/messages/' + encodeURIComponent(id));

  $('#messages').innerHTML = '';

  for (const message of messages) {
    await render(message);
  }

  await api('/api/messages/' + encodeURIComponent(id) + '/read', {
    method: 'POST'
  });

  addChatTools();
  setupAttachments();

  socket = io();

  socket.on('connect', () => {
    socket.emit('auth', token, async result => {
      if (!result?.ok) {
        $('#chatHead').textContent = 'Sessiya tugagan. Qayta kiring.';
        return;
      }

      if (noteReply && !noteReplySent) {
        const reply = noteReply.trim();

        if (reply) {
          socket.emit('private-message', {
            to: id,
            text: reply
          });

          noteReplySent = true;

          history.replaceState(
            {},
            '',
            '/chat.html?with=' + encodeURIComponent(id)
          );
        }
      } else if (shareId) {
        await sendSharedPost(shareId);
      }
    });
  });

  socket.on('private-message', async message => {
    if (
      (message.from === me.id && message.to === id) ||
      (message.from === id && message.to === me.id)
    ) {
      await render(message);

      if (message.from === id) {
        await api('/api/messages/' + encodeURIComponent(id) + '/read', {
          method: 'POST'
        });
      }
    }
  });
  // EDITED MESSAGE
socket.on('message-edited', update => {
  const item = document.querySelector(
    `[data-message-id="${update.messageId}"]`
  );

  if (!item) return;

  const text = item.querySelector('.message-text');
  if (text) {
    text.textContent = update.text;
  }

  let label = item.querySelector('.edited-label');

  if (!label) {
    label = document.createElement('small');
    label.className = 'edited-label';

    if (text) text.after(label);
  }

  if (label) {
    label.textContent = '(tahrirlandi)';
  }
});

  /* ONLINE / LAST SEEN */

  socket.on('presence', data => {
    if (data.id !== id) return;

    updateChatStatus(data.online, data.lastSeen);
  });

  /* REACTION UPDATES */

  socket.on('message-reaction-updated', data => {
    const item = document.querySelector(
      `[data-message-id="${data.messageId}"]`
    );

    if (!item) return;

    renderReactions(item, {
      id: data.messageId,
      reactions: data.reactions || []
    });
  });

  socket.on('typing', data => {
    if (data.from !== id) return;
    showTyping(data.typing ? 'Yozmoqda...' : '');
  });

  socket.on('messages-read', data => {
    if (data.by !== id) return;

    document.querySelectorAll('.message-status').forEach(el => {
      el.textContent = 'Ko‘rildi ✓✓';
    });
  });

  $('#composer').onsubmit = e => {
    e.preventDefault();

    const input = $('#messageInput');
    const text = input.value.trim();

    if (!text) return;

    if (!socket?.connected) {
      toast('Server bilan aloqa yo‘q.');
      return;
    }

    socket.emit('private-message', {
      to: id,
      text
    });

    input.value = '';
  };

  $('#messageInput').addEventListener('input', () => {
    socket.emit('typing', {
      to: id,
      typing: !!$('#messageInput').value.trim()
    });
  });

  $('#messageInput').addEventListener('blur', () => {
    socket.emit('typing', {
      to: id,
      typing: false
    });
  });

  setupCalls();
}

async function sendSharedPost(postId) {
  try {
    const post = await api('/api/posts/' + encodeURIComponent(postId));

    socket.emit('private-message', {
      to: id,
      text: 'Post ulashildi',
      postId: post.id
    });

    history.replaceState(
      {},
      '',
      '/chat.html?with=' + encodeURIComponent(id)
    );
  } catch (e) {
    console.error(e);
    toast(e.message);
  }
}

/* RENDER MESSAGE */


async function render(message) {
  let item = document.querySelector(
    `[data-message-id="${message.id}"]`
  );

  const isNew = !item;

  if (!item) {
    item = document.createElement('div');
    item.className =
      'bubble' + (message.from === me.id ? ' mine' : '');
    item.dataset.messageId = message.id;
  }

  if (message.postId) {
    try {
      const post = await api(
        '/api/posts/' + encodeURIComponent(message.postId)
      );

      const media = post.type === 'video'
        ? `<video src="${esc(post.url)}" controls playsinline></video>`
        : `<img src="${esc(post.url)}">`;

      item.innerHTML = `
        <a class="shared-post"
           href="/profile.html?id=${encodeURIComponent(post.userId)}">
          <div class="shared-media">${media}</div>
          <b>@${esc(post.user?.username || 'user')}</b>
          <p>${esc(post.caption || 'Post')}</p>
          <small>Postni ko‘rish ↗</small>
        </a>
        <small>${time(message.createdAt)}</small>
      `;
    } catch {
      item.textContent = 'Ulashilgan post mavjud emas.';
    }
    
} else if (message.attachment) {
  const file = message.attachment;
  const url = esc(file.url);
  const name = esc(file.filename || 'Fayl');
  const type = String(file.mimetype || '');
  const size = (Number(file.size || 0) / 1024 / 1024).toFixed(2);

  let content = '';

  if (type.startsWith('image/')) {
    content = `<img src="${url}" alt="${name}" loading="lazy">`;
  } else if (type.startsWith('video/')) {
    content = `<video src="${url}" controls playsinline></video>`;
  } else if (type.startsWith('audio/')) {
    content = `<audio src="${url}" controls></audio>`;
  } else {
    content = `
      <a href="${url}" target="_blank"
         rel="noopener noreferrer" download="${name}">
        📄 ${name}
      </a>
    `;
  }

  item.innerHTML = `
    <div class="shared-media">${content}</div>
    <small>${name} · ${size} MB</small>
    <small>${time(message.createdAt)}</small>
  `;

  } else if (message.audioUrl) {
    item.innerHTML = `
      <div>🎙 Ovozli xabar</div>
      <audio class="voice-player" controls preload="metadata"
        src="${esc(message.audioUrl)}"></audio>
      <small>${time(message.createdAt)}</small>
    `;
  } else {
    item.innerHTML = `
      <span class="message-text">${esc(message.text)}</span>
      ${message.edited ? '<small class="edited-label">(tahrirlandi)</small>' : ''}
      <small>${time(message.createdAt)}</small>
    `;
      }

  if (message.from === me.id) {
    let status = item.querySelector('.message-status');

    if (!status) {
      status = document.createElement('div');
      status.className = 'message-status';
      item.append(status);
    }

    status.textContent = message.read
      ? 'Ko‘rildi ✓✓'
      : 'Yuborildi ✓';
  }

 renderReactions(item, message);
enableMessageHold(item, message);

  if (isNew) {
    $('#messages').append(item);
    scrollBottom();
  }
}


/* VOICE MESSAGE */

async function toggleRecording() {
  const button = $('#voiceButton');

  if (recording) {
    recorder?.stop();
    button.classList.remove('recording-active');
    button.textContent = '🎙';
    recording = false;
    return;
  }

  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    return toast('Brauzeringiz ovoz yozishni qo‘llab-quvvatlamaydi.');
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true
    });

    let mimeType = '';

    if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
      mimeType = 'audio/webm;codecs=opus';
    } else if (MediaRecorder.isTypeSupported('audio/webm')) {
      mimeType = 'audio/webm';
    }

    recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {});
    audioChunks = [];

    recorder.ondataavailable = e => {
      if (e.data.size > 0) audioChunks.push(e.data);
    };

    recorder.onstop = async () => {
      stream.getTracks().forEach(track => track.stop());

      const blob = new Blob(audioChunks, {
        type: recorder.mimeType || 'audio/webm'
      });

      if (!blob.size) return toast('Ovoz yozilmadi.');

      try {
        button.disabled = true;
        button.textContent = '...';

        const form = new FormData();
        form.append('media', blob, 'voice-message.webm');

        const uploaded = await api('/api/upload', {
          method: 'POST',
          body: form
        });

        socket.emit('private-message', {
          to: id,
          text: '',
          audioUrl: uploaded.url
        });

        toast('Ovozli xabar yuborildi!');
      } catch (e) {
        toast(e.message);
      } finally {
        button.disabled = false;
        button.textContent = '🎙';
      }
    };

    recorder.start();
    recording = true;
    button.textContent = '■';
    button.classList.add('recording-active');

    toast('Ovoz yozilmoqda. Tugatish uchun ■ ni bosing.');
  } catch (e) {
    toast('Mikrofonga ruxsat berilmadi.');
  }
}

/* CALLS */

function setupCalls() {
  if (!socket) return;

  socket.on('call-started', data => {
    callId = data.callId;
    isCaller = true;
    callStatus('Qo‘ng‘iroq qilinmoqda...');
  });

  socket.on('incoming-call', data => {
    if (callId) {
      socket.emit('call-reject', { callId: data.callId });
      return;
    }

    callId = data.callId;
    callType = data.type || 'audio';
    incoming = true;
    isCaller = false;
    accepted = false;

    showCall();
    callTitle();

    $('#rovCallStatus').textContent = 'Kiruvchi qo‘ng‘iroq';
    $('#rovAcceptCall').style.display = 'inline-flex';
    $('#rovRejectCall').style.display = 'inline-flex';
    $('#rovEndCall').style.display = 'none';
    $('#rovMute').style.display = 'none';
    $('#rovCamera').style.display = 'none';
  });

  socket.on('call-accepted', async data => {
    if (data.callId !== callId) return;

    accepted = true;

    $('#rovAcceptCall').style.display = 'none';
    $('#rovRejectCall').style.display = 'none';

    if (isCaller) {
      try {
        await startMedia();
        createPeer();
        addTracks();

        showControls();
        callStatus('Ulanmoqda...');

        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);

        socket.emit('webrtc-offer', {
          callId,
          offer: peer.localDescription
        });
      } catch (e) {
        console.error(e);
        toast('Mikrofon yoki kamera ishlamadi.');
        endCall();
      }
    } else {
      showControls();
      callStatus('Ulanmoqda...');
    }
  });

  socket.on('webrtc-offer', async data => {
    if (data.callId !== callId) return;

    pendingOffer = data.offer;

    if (!peer || !accepted) return;

    await processOffer(data.offer);
  });

  socket.on('webrtc-answer', async data => {
    if (!peer || data.callId !== callId) return;

    try {
      await peer.setRemoteDescription(data.answer);
      await flushCandidates();
    } catch (e) {
      console.error('Answer error:', e);
    }
  });

  socket.on('webrtc-ice', async data => {
    if (data.callId !== callId || !data.candidate) return;

    if (!peer || !peer.remoteDescription) {
      pendingCandidates.push(data.candidate);
      return;
    }

    try {
      await peer.addIceCandidate(data.candidate);
    } catch (e) {
      console.error('ICE error:', e);
    }
  });

  socket.on('call-rejected', () => {
    callStatus('Qo‘ng‘iroq rad etildi');
    cleanupCall();
  });

  socket.on('call-ended', () => {
    cleanupCall();
  });

  socket.on('call-busy', () => {
    toast('Foydalanuvchi band.');
    cleanupCall();
  });
}

function callTitle() {
  $('#rovCallTitle').textContent =
    callType === 'video' ? 'Video qo‘ng‘iroq' : 'Audio qo‘ng‘iroq';
}

function callStatus(text) {
  const el = $('#rovCallStatus');
  if (el) el.textContent = text;
}

function showCall() {
  $('#rovCallOverlay').style.display = 'flex';
}

function hideCall() {
  $('#rovCallOverlay').style.display = 'none';
}

function resetCallUI() {
  if (!$('#rovCallOverlay')) return;

  $('#rovCallOverlay').style.display = 'none';
  $('#rovRemoteVideo').style.display = 'none';
  $('#rovLocalVideo').style.display = 'none';
  $('#rovCallAvatar').style.display = 'flex';

  $('#rovAcceptCall').style.display = 'none';
  $('#rovRejectCall').style.display = 'none';
  $('#rovEndCall').style.display = 'none';
  $('#rovMute').style.display = 'none';
  $('#rovCamera').style.display = 'none';

  $('#rovMute').textContent = '🎙';
  $('#rovCamera').textContent = '📷';
}

async function startCall(type) {
  if (callId) {
    toast('Hozir qo‘ng‘iroq davom etmoqda.');
    return;
  }

  callType = type;
  isCaller = true;
  incoming = false;
  accepted = false;

  callTitle();
  showCall();

  callStatus('Qo‘ng‘iroq qilinmoqda...');
  $('#rovCallAvatar').style.display = 'flex';
  $('#rovEndCall').style.display = 'inline-flex';

  socket.emit('call-user', {
    to: id,
    type
  });
}

async function startMedia() {
  if (localStream) return;

  localStream = await navigator.mediaDevices.getUserMedia({
    audio: true,
    video: callType === 'video'
  });

  if (callType === 'video') {
    const video = $('#rovLocalVideo');
    video.srcObject = localStream;
    video.style.display = 'block';
  }
}

function createPeer() {
  if (peer) return peer;

  peer = new RTCPeerConnection({
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' }
    ]
  });

  remoteStream = new MediaStream();

  const remoteVideo = $('#rovRemoteVideo');
  remoteVideo.srcObject = remoteStream;

  peer.ontrack = event => {
    event.streams[0].getTracks().forEach(track => {
      if (!remoteStream.getTracks().some(t => t.id === track.id)) {
        remoteStream.addTrack(track);
      }
    });

    remoteVideo.srcObject = remoteStream;
    remoteVideo.style.display = callType === 'video' ? 'block' : 'none';

    $('#rovCallAvatar').style.display = 'none';

    remoteVideo.play().catch(() => {});
  };

  peer.onicecandidate = event => {
    if (event.candidate && callId) {
      socket.emit('webrtc-ice', {
        callId,
        candidate: event.candidate
      });
    }
  };

  peer.onconnectionstatechange = () => {
    if (!peer) return;

    if (peer.connectionState === 'connected') {
      callStatus('Ulandi');
    }

    if (peer.connectionState === 'failed') {
      callStatus('Aloqa muvaffaqiyatsiz');
    }

    if (peer.connectionState === 'disconnected') {
      callStatus('Aloqa uzildi');
    }
  };

  return peer;
}

function addTracks() {
  if (!peer || !localStream) return;

  localStream.getTracks().forEach(track => {
    if (!peer.getSenders().some(sender => sender.track === track)) {
      peer.addTrack(track, localStream);
    }
  });
}

async function processOffer(offer) {
  if (!peer || !accepted) return;

  try {
    if (!peer.remoteDescription) {
      await peer.setRemoteDescription(offer);
    }

    const answer = await peer.createAnswer();
    await peer.setLocalDescription(answer);

    socket.emit('webrtc-answer', {
      callId,
      answer: peer.localDescription
    });

    await flushCandidates();
  } catch (e) {
    console.error('Offer error:', e);
  }
}

async function flushCandidates() {
  if (!peer || !peer.remoteDescription) return;

  for (const candidate of pendingCandidates) {
    try {
      await peer.addIceCandidate(candidate);
    } catch (e) {
      console.error(e);
    }
  }

  pendingCandidates = [];
}

async function acceptCall() {
  if (!callId || !incoming) return;

  try {
    await startMedia();

    createPeer();
    addTracks();

    accepted = true;
    incoming = false;

    socket.emit('call-accept', { callId });

    $('#rovAcceptCall').style.display = 'none';
    $('#rovRejectCall').style.display = 'none';

    showControls();
    callStatus('Ulanmoqda...');

    if (pendingOffer) {
      await processOffer(pendingOffer);
      pendingOffer = null;
    }
  } catch (e) {
    console.error(e);
    toast('Mikrofon yoki kamera ruxsati berilmadi.');
    rejectCall();
  }
}

function showControls() {
  $('#rovMute').style.display = 'inline-flex';
  $('#rovEndCall').style.display = 'inline-flex';

  $('#rovCamera').style.display =
    callType === 'video' ? 'inline-flex' : 'none';
}

function toggleMute() {
  if (!localStream) return;

  muted = !muted;

  localStream.getAudioTracks().forEach(track => {
    track.enabled = !muted;
  });

  $('#rovMute').textContent = muted ? '🔇' : '🎙';
}

function toggleCamera() {
  if (!localStream) return;

  cameraOff = !cameraOff;

  localStream.getVideoTracks().forEach(track => {
    track.enabled = !cameraOff;
  });

  $('#rovCamera').textContent = cameraOff ? '🚫' : '📷';
}

function rejectCall() {
  if (callId) {
    socket.emit('call-reject', { callId });
  }

  cleanupCall();
}

function endCall() {
  if (callId) {
    socket.emit('call-end', { callId });
  }

  cleanupCall();
}

function cleanupCall() {
  if (peer) {
    peer.close();
    peer = null;
  }

  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
    localStream = null;
  }

  if (remoteStream) {
    remoteStream.getTracks().forEach(track => track.stop());
    remoteStream = null;
  }

  callId = null;
  incoming = false;
  isCaller = false;
  accepted = false;
  muted = false;
  cameraOff = false;
  pendingOffer = null;
  pendingCandidates = [];

  resetCallUI();
}

/* TOAST */

function toast(text) {
  let el = $('#chatToast');

  if (!el) {
    el = document.createElement('div');
    el.id = 'chatToast';

    el.style.cssText = `
      position:fixed;
      bottom:25px;
      left:50%;
      transform:translateX(-50%);
      z-index:999999;
      background:#25213a;
      border:1px solid #8064c7;
      color:white;
      padding:13px 20px;
      border-radius:13px;
    `;

    document.body.append(el);
  }

  el.textContent = text;

  clearTimeout(el._timer);

  el._timer = setTimeout(() => el.remove(), 2600);
}

/* CLEANUP */

window.addEventListener('beforeunload', () => {
  if (callId && socket) {
    socket.emit('call-end', { callId });
  }

  if (recorder && recorder.state === 'recording') {
    recorder.stop();
  }

  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
  }
});

/* START */

loadChat().catch(e => {
  console.error(e);

  const head = $('#chatHead');
  if (head) head.textContent = e.message || 'Chatni ochib bo‘lmadi.';
});
