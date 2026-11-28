
const $ = s => document.querySelector(s);

const params = new URLSearchParams(location.search);
const token = localStorage.getItem('vyroToken');
const id = params.get('with');
const shareId = params.get('share');

let socket;
let me;
let profile;
let recorder = null;
let audioChunks = [];
let recording = false;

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
      color:#35d68a;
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
    @media(max-width:600px) {
      .chat-tools button {padding:10px}
      .chat-shell {height:calc(100vh - 90px)}
    }
  `;

  document.head.append(style);
}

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

function showTyping(text) {
  const el = $('#typingIndicator');
  if (!el) return;

  el.textContent = text;
  el.hidden = !text;
}

function scrollBottom() {
  const messages = $('#messages');
  messages.scrollTop = messages.scrollHeight;
}

async function loadChat() {
  if (!token || !id) {
    location.href = '/';
    return;
  }

  addChatStyles();

  me = await api('/api/me');
  profile = await api('/api/profile/' + encodeURIComponent(id));

  $('#chatHead').innerHTML = `
    <a class="chat-profile-link" href="/profile.html?id=${encodeURIComponent(profile.id)}">
      <img src="${esc(profile.avatar || '/logo.png')}">
      <span>
        <b>${esc(profile.displayName || profile.username)}</b>
        <small>@${esc(profile.username)}</small>
        <small class="chat-status" id="chatOnline">
          ${profile.online ? '● Online' : 'Offline'}
        </small>
      </span>
    </a>
  `;

  const messages = await api('/api/messages/' + encodeURIComponent(id));

  $('#messages').innerHTML = '';

  for (const message of messages) {
    await render(message);
  }

  await api('/api/messages/' + encodeURIComponent(id) + '/read', {
    method: 'POST'
  });

  addChatTools();

  socket = io();

  socket.on('connect', () => {
    socket.emit('auth', token, async result => {
      if (!result?.ok) {
        $('#chatHead').textContent = 'Sessiya tugagan. Qayta kiring.';
        return;
      }

      if (shareId) {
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

  socket.on('presence', data => {
    if (data.id !== id) return;

    const status = $('#chatOnline');
    if (status) status.textContent = data.online ? '● Online' : 'Offline';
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
}

async function sendSharedPost(postId) {
  try {
    const post = await api('/api/posts/' + encodeURIComponent(postId));

    socket.emit('private-message', {
      to: id,
      text: 'Post ulashildi',
      postId: post.id
    });

    history.replaceState({}, '', '/chat.html?with=' + encodeURIComponent(id));
  } catch (e) {
    console.error(e);
    toast(e.message);
  }
}

async function render(message) {
  if (document.querySelector(`[data-message-id="${message.id}"]`)) return;

  const item = document.createElement('div');
  item.className = 'bubble' + (message.from === me.id ? ' mine' : '');
  item.dataset.messageId = message.id;

  if (message.postId) {
    try {
      const post = await api('/api/posts/' + encodeURIComponent(message.postId));

      const media = post.type === 'video'
        ? `<video src="${esc(post.url)}" controls playsinline></video>`
        : `<img src="${esc(post.url)}">`;

      item.innerHTML = `
        <a class="shared-post" href="/profile.html?id=${encodeURIComponent(post.userId)}">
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
  } else if (message.audioUrl) {
    item.innerHTML = `
      <div>🎙 Ovozli xabar</div>
      <audio class="voice-player" controls preload="metadata"
        src="${esc(message.audioUrl)}"></audio>
      <small>${time(message.createdAt)}</small>
    `;
  } else {
    item.innerHTML = `
      ${esc(message.text)}
      <small>${time(message.createdAt)}</small>
    `;
  }

  if (message.from === me.id) {
    const status = document.createElement('div');
    status.className = 'message-status';
    status.textContent = message.read ? 'Ko‘rildi ✓✓' : 'Yuborildi ✓';
    item.append(status);
  }

  $('#messages').append(item);
  scrollBottom();
}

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

function toast(text) {
  let el = $('#chatToast');

  if (!el) {
    el = document.createElement('div');
    el.id = 'chatToast';
    el.style.cssText = `
      position:fixed;bottom:25px;left:50%;transform:translateX(-50%);
      z-index:9999;background:#25213a;border:1px solid #8064c7;
      color:white;padding:13px 20px;border-radius:13px;
    `;
    document.body.append(el);
  }

  el.textContent = text;
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.remove(), 2600);
}

window.addEventListener('beforeunload', () => {
  if (recorder && recorder.state === 'recording') recorder.stop();
});

loadChat().catch(e => {
  $('#chatHead').textContent = e.message || 'Chatni ochib bo‘lmadi.';
});
