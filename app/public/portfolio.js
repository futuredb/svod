const byId=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let register=false,first=false,hasDemo=false;
async function request(path,body){
 const res=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 const data=await res.json();if(!res.ok)throw Error(data.error||'Запрос не выполнен.');return data;
}
function authMode(){
 byId('authTitle').textContent=register?'Профиль дизайнера':'Вход в Свод';
 byId('submitAuth').textContent=register?'Создать профиль':'Войти';
 byId('welcome').textContent=register?(first&&hasDemo?'Вашему профилю будет принадлежать существующий проект «Маскот».':'В профиле можно создать несколько проектов.'):'Введите имя и пароль своего профиля.';
 byId('signin').elements.password.minLength=register?8:1;
 byId('signin').elements.password.autocomplete=register?'new-password':'current-password';
 byId('mode').textContent=register?'Уже есть профиль? Войти':'Создать профиль дизайнера';
}
async function load(){
 const data=await request('portfolio');first=data.firstRun;hasDemo=data.hasDemo;
 const logged=!!data.user;
 document.querySelector('.account').hidden=!logged;byId('portfolio').hidden=!logged;byId('auth').hidden=logged;
 document.getElementById('directoryLayout').classList.toggle('work-shell',logged);
 document.querySelector('.project-rail').hidden=!logged;
 if(!logged){register=first;authMode();return}
 showProjectList(data);
 const next=new URLSearchParams(location.search).get('next');
 if(next){const url=new URL(next,location.origin);if(url.origin===location.origin&&data.projects.some(p=>url.pathname.startsWith('/p/'+p.id+'/'))){location.replace(url.href);return}
 history.replaceState(null,'','/projects.html')}
 if(new URLSearchParams(location.search).has('create')){
  history.replaceState(null,'','/projects.html');
  if(!byId('createDialog').open)byId('createDialog').showModal();
 }
 byId('designer').textContent=data.user.name+' · дизайнер';
 byId('projects').innerHTML=data.projects.map(p=>`<a class="projectcard" href="/p/${p.id}/"><span class="monogram">${esc(p.name[0])}</span><h2>${esc(p.name)}</h2><p>${esc(p.description)}</p><small>Материалов · ${p.materials}　 Сводок · ${p.reports}</small></a>`).join('')||'<p>Здесь появятся ваши проекты. Создайте первый, чтобы добавить экраны и записать ревью.</p>';
}
byId('mode').onclick=()=>{register=!register;byId('message').textContent='';authMode()};
byId('signin').onsubmit=async e=>{e.preventDefault();const b=byId('submitAuth');b.disabled=true;try{await request(register?'register':'login',Object.fromEntries(new FormData(e.target)));e.target.reset();byId('message').textContent='';await load()}catch(err){byId('message').textContent=err.message}finally{b.disabled=false}};
byId('logout').onclick=async()=>{try{await request('logout',{});location.replace('/')}catch(e){byId('message').textContent=e.message}};
byId('create').onclick=()=>byId('createDialog').showModal();
byId('cancel').onclick=()=>byId('createDialog').close();
byId('newProject').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const p=await request('projects',Object.fromEntries(new FormData(e.target)));location.assign('/p/'+p.id+'/')}catch(err){e.target.querySelector('.error').textContent=err.message}finally{b.disabled=false}};
load().catch(e=>byId('message').textContent=e.message);
