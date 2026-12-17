const byId=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mapChannel=new BroadcastChannel('sloy-review-map'+projectBase);
const updates=new BroadcastChannel('sloy-materials'+projectBase);
let state,selected=Number(new URLSearchParams(location.search).get('screen'))||0;
function select(id,notify){
 const screen=state.screens.find(s=>s.id===id);selected=screen?.id||0;
 const query=selected?'?screen='+selected:'?panel=project';
 history.replaceState(null,'',location.pathname+query);
 byId('record').href=projectBase+'/review.html?view=map'+(selected?'&screen='+selected:'');
 byId('screens').value=String(selected);
 byId('details').hidden=state.hasMapCanvas||(!selected&&!state.notes.some(n=>n.published&&!n.target));
 const notes=state.notes.filter(n=>n.published&&n.target===selected);
 byId('details').innerHTML=`<div class="panel pad"><h2>${esc(screen?screen.code+' · '+screen.title:'Комментарии к проекту')}</h2><p>${esc(screen?.description||'')}</p>${screen?'<h3>Комментарии</h3>':''}${notes.map(n=>`<article><h4>${esc(n.title)}</h4><p>${esc(n.body)}</p>${n.refs.map(r=>`<p><a href="${projectBase}/?source=${r.source}">${esc(state.sources.find(s=>s.id===r.source)?.name)} ↗</a> · «${esc(r.quote)}»</p>`).join('')}<a href="${projectBase}/?note=${n.id}">Редактировать ↗</a></article>`).join('')||'<p>Здесь появятся комментарии, которые вы перенесёте из сводки.</p>'}</div>`;
 if(notify)mapChannel.postMessage({screen:selected});
}
async function load(){
 const res=await fetch(projectBase+'/api/state');if(!res.ok)throw Error('Не удалось открыть карту проекта.');
 state=await res.json();document.title=state.project.name+' · Карта экранов';
 setProjectTabs(state,'map');
 const empty=!state.hasMapCanvas;
 byId('mapOnboarding').hidden=false;
 byId('buildMap').hidden=!empty;
 byId('buildDescription').hidden=!empty;
 byId('add').hidden=!empty;
 if(!empty)byId('emptyTitle').textContent='Карта экранов готова';
 byId('add').classList.toggle('primary',!empty);
 byId('details').hidden=empty&&!state.notes.some(n=>n.published&&!n.target);
 byId('openCanvas').hidden=!state.hasMapCanvas;
 byId('openCanvas').href=projectBase+'/map/map.html';
 byId('screens').hidden=state.hasMapCanvas||!state.screens.length;
 if(empty&&state.screens.length)byId('emptyTitle').textContent='Холст карты ещё не собран';
 if(empty&&!state.studio){
  byId('buildMap').disabled=true;
  byId('buildStatus').textContent='Для сборки нужен локальный комплект «Свод Studio».';
 }
 byId('screens').replaceChildren(new Option('Комментарии к проекту','0'),...state.screens.map(s=>new Option(s.code+' · '+s.title,s.id)));
 select(selected,false);
}
updates.onmessage=()=>load().catch(e=>byId('message').textContent=e.message);
byId('screens').onchange=e=>select(Number(e.target.value),true);
byId('add').onclick=()=>byId('screenDialog').showModal();byId('cancel').onclick=()=>byId('screenDialog').close();
byId('newScreen').onsubmit=async e=>{
 e.preventDefault();const form=e.target, b=e.submitter;b.disabled=true;
 try{const shot=form.elements.shot.files[0];let file='';
 if(shot){if(shot.size>8*1024*1024)throw Error('Выберите файл до 8 МБ.');file=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error('Не удалось прочитать файл.'));reader.readAsDataURL(shot)})}
 const res=await fetch(projectBase+'/api/screens',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:form.elements.title.value,description:form.elements.description.value,file})});
 const data=await res.json();if(!res.ok)throw Error(data.error);
 selected=data.id;await load();mapChannel.postMessage({screen:selected});byId('screenDialog').close();form.reset();
 }catch(err){form.querySelector('.error').textContent=err.message}finally{b.disabled=false}
};
let buildTimer;
async function checkBuild(start=false){
 clearTimeout(buildTimer);
 const button=byId('buildMap'),status=byId('buildStatus');
 if(start){button.disabled=true;status.textContent='Подготавливаем проект…'}
 try{
  const response=await fetch(projectBase+'/api/map-build',start?{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}:{});
  const job=await response.json();
  if(!response.ok)throw Error(job.error||'Не удалось запустить сборку.');
  if(job.status==='running'){
   button.disabled=true;button.textContent='Собираем карту…';
   status.textContent='Codex проверяет прототип. Можно закрыть вкладку и вернуться позже.';
   buildTimer=setTimeout(checkBuild,2500);return;
  }
  if(job.status==='error')throw Error(job.error);
  if(job.status==='ready'){
   await load();
   updates.postMessage({type:'map-built'});
  }
  button.disabled=false;button.textContent='Собрать карту экранов';status.textContent='';
 }catch(err){
  button.disabled=false;button.textContent='Собрать карту экранов';
  status.textContent=err.message||'Не удалось получить состояние сборки. Повторите попытку.';
 }
}
byId('buildMap').onclick=()=>checkBuild(true);
load().then(()=>{if(!state.hasMapCanvas&&state.studio)return checkBuild()}).catch(e=>byId('message').textContent=e.message);
