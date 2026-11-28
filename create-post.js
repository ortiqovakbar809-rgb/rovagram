
const token =
 localStorage.getItem('rovagramToken') ||
 localStorage.getItem('token') ||
 localStorage.getItem('authToken');

const mediaInput=document.getElementById('media');
const preview=document.getElementById('preview');
const caption=document.getElementById('caption');
const publish=document.getElementById('publish');
const status=document.getElementById('status');

mediaInput.addEventListener('change',()=>{
  const file=mediaInput.files[0];
  if(!file)return;
  preview.src=URL.createObjectURL(file);
  preview.style.display='block';
});

publish.onclick=async()=>{
  if(!token){
    status.textContent='Avval hisobingizga kiring.';
    return;
  }

  const file=mediaInput.files[0];
  if(!file){
    status.textContent='Rasm yoki video tanlang.';
    return;
  }

  publish.disabled=true;
  status.textContent='Yuklanmoqda...';

  try{
    const form=new FormData();
    form.append('media',file);

    const upload=await fetch('/api/upload',{
      method:'POST',
      headers:{Authorization:'Bearer '+token},
      body:form
    });

    const uploaded=await upload.json();
    if(!upload.ok)throw new Error(uploaded.error||'Media yuklanmadi');

    const result=await fetch('/api/posts',{
      method:'POST',
      headers:{
        Authorization:'Bearer '+token,
        'Content-Type':'application/json'
      },
      body:JSON.stringify({
        url:uploaded.url,
        caption:caption.value,
        type:uploaded.mimetype.startsWith('video/')?'video':'image'
      })
    });

    const post=await result.json();
    if(!result.ok)throw new Error(post.error||'Post yaratilmadi');

    status.textContent='Post muvaffaqiyatli joylandi!';
    setTimeout(()=>location.href='index.html',800);

  }catch(e){
    status.textContent=e.message;
  }finally{
    publish.disabled=false;
  }
};
