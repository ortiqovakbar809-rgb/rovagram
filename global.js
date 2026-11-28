
const API='';
const token =
 localStorage.getItem('rovagramToken') ||
 localStorage.getItem('token') ||
 localStorage.getItem('authToken');

const messagesEl=document.getElementById('messages');
const input=document.getElementById('text');
const form=document.getElementById('composer');
const send=document.getElementById('send');

if(!token){
  messagesEl.textContent='Avval ROVAGRAM hisobingizga kiring.';
  form.style.display='none';
}

function headers(){
  return {Authorization:'Bearer '+token,'Content-Type':'application/json'};
}

function timeFormat(t){
  return new Date(t).toLocaleTimeString('uz-UZ',{hour:'2-digit',minute:'2-digit'});
}

function addMessage(m){
  const mine=m.user?.id===myId;
  const row=document.createElement('div');
  row.className='message'+(mine?' mine':'');

  const avatarLink=document.createElement('a');
  avatarLink.href='profile.html?id='+encodeURIComponent(m.user?.id||'');
  avatarLink.className='profile';

  if(m.user?.avatar){
    const img=document.createElement('img');
    img.src=m.user.avatar;
    img.className='avatar';
    img.alt='';
    avatarLink.appendChild(img);
  }else{
    const fallback=document.createElement('div');
    fallback.className='avatarFallback';
    fallback.textContent=(m.user?.displayName||m.user?.username||'?').slice(0,1).toUpperCase();
    avatarLink.appendChild(fallback);
  }

  const content=document.createElement('div');
  const name=document.createElement('div');
  name.className='name';
  name.textContent=m.user?.displayName||m.user?.username||'Foydalanuvchi';
  name.onclick=()=>location.href='profile.html?id='+encodeURIComponent(m.user?.id||'');

  const bubble=document.createElement('div');
  bubble.className='bubble';
  bubble.textContent=m.text||'';

  const time=document.createElement('div');
  time.className='time';
  time.textContent=timeFormat(m.createdAt);

  content.append(name,bubble,time);
  row.append(avatarLink,content);
  messagesEl.appendChild(row);
  messagesEl.scrollTop=messagesEl.scrollHeight;
}

let myId=null;
let socket=null;

async function start(){
  try{
    const me=await fetch('/api/me',{headers:headers()});
    if(!me.ok)throw new Error('Login kerak');
    const user=await me.json();
    myId=user.id;

    const history=await fetch('/api/global',{headers:headers()});
    if(!history.ok)throw new Error('Chat yuklanmadi');
    const list=await history.json();
    list.forEach(addMessage);

    socket=io();
    socket.on('connect',()=>{
      socket.emit('auth',token,ack=>{
        if(!ack?.ok)alert(ack?.error||'Chatga ulanishda xatolik');
      });
    });

    socket.on('global-message',m=>addMessage(m));

  }catch(e){
    messagesEl.textContent=e.message||'Xatolik yuz berdi';
  }
}

form.addEventListener('submit',e=>{
  e.preventDefault();
  const value=input.value.trim();
  if(!value||!socket)return;
  send.disabled=true;

  socket.emit('global-message',value,result=>{
    send.disabled=false;
    if(result?.ok){
      input.value='';
      input.focus();
    }else{
      alert(result?.error||'Xabar yuborilmadi');
    }
  });
});

start();
