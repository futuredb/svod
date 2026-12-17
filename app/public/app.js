
'use strict';
const $ = id => document.getElementById(id);
const esc = input => String(input??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels = {task:'Задача',question:'Вопрос',decision:'Решение',summary:'Сводка'};
const types = {'Созвон':'mic','Чат':'chat','Письмо':'mail','Документ':'file','Скриншот':'pic'};
let state,view=location.pathname.match(/\/preview\/(prototype|presentation)$/)?.[1]||'overview',filter='all',report=null,timer,noticeTimer;
let sourceBack=null;
const tile = icon=>`<span class="tile ${icon}">${ico(icon)}</span>`;
const btn = (act,content,cls='btn',more='')=>`<button class="${cls}" data-act="${act}" ${more}>${content}</button>`;
const screen = id=>state.screens.find(s=>s.id===Number(id));
const source = id=>state.sources.find(s=>s.id===Number(id));
const note = id=>state.notes.find(n=>n.id===Number(id));
const screenName = id=>id?(screen(id).code+' · '+screen(id).title):'О проекте';
const mapLink = id=>projectBase+'/map/map.html?'+(id?'screen='+id:'panel=project');
const chosen = ()=>state.runs.find(r=>r.id===report);
const notes = ()=>state.notes.filter(n=>n.report===report);
const modal = $('dialog');
function show(title,body,foot=''){
 $('modal').innerHTML=`<div class="modalhead"><h2>${esc(title)}</h2>${btn('close',ico('close'),'iconbtn','aria-label="Закрыть"')}</div><div class="modalbody">${body}<div id="error" class="error" role="alert" hidden></div></div>${foot?`<div class="modalfoot">${foot}</div>`:''}`;
 modal.setAttribute('aria-label',title);
 if(!modal.open) modal.showModal();
 modal.scrollTop=0;
}
function toast(msg,href){
 $('toast').hidden=false;$('toast').textContent=msg;
 if(href){const a=document.createElement('a');a.href=href;if(state.hasMapCanvas)a.target='_blank';a.rel='noopener';a.textContent='Открыть на карте →';$('toast').append(' ',a)}
 clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('toast').hidden=true,4500)}
async function api(path,data){
 const res=await fetch(projectBase+'/api/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});
 if(!res.ok){let reason;try{reason=(await res.json()).error}catch{}throw Error(reason||'Не удалось сохранить данные. Проверьте локальный сервер.')}
 return res.json();
}
async function refresh(){
 state=await api('state');
 if(!chosen())report=state.runs.find(r=>['ready','demo'].includes(r.status))?.id;
 render();
 clearTimeout(timer);
 if(state.runs.some(r=>['running','queued'].includes(r.status)))timer=setTimeout(poll,1700);
}
async function poll(){
 const job=state.runs.find(r=>['running','queued'].includes(r.status));
 try{await refresh();
 if(job){const result=state.runs.find(r=>r.id===job.id);if(result?.status==='ready'){report=result.id;filter='all';render();toast('Сводка готова')} }
 }catch{toast('Нет связи с локальным сервером. Повторяем подключение.');timer=setTimeout(poll,4000)}
}
function materialRow(s){
 const code=types[s.type];
 return `<button class="sourcerow" data-act="source" data-id="${s.id}">${tile(code)}<span><strong>${esc(s.name)}</strong><small>${esc(s.type)}${s.demo?' · пример':''}</small></span>${ico('next')}</button>`;
}
function noteRow(n){
 return `<button class="entry" data-act="note" data-id="${n.id}">${tile(n.kind)}<span><strong>${esc(n.title)}</strong><span class="subtitle">${labels[n.kind]} · ${esc(screenName(n.target))}${n.published?' · На карте':''}</span></span>${ico('next')}</button>`;
}
const mapTarget=()=>state.hasMapCanvas?'target="_blank" rel="noopener"':'';
const buildViews={
 prototype:{name:'Прототип',availability:'hasPrototype',empty:'Прототип ещё не собран',done:'Прототип готов',build:'Собрать прототип',open:'Открыть прототип',busy:'Собираем прототип…',description:'Codex соберёт кликабельный сценарий по сводке и материалам этого проекта.'},
 presentation:{name:'Презентация',availability:'hasPresentation',empty:'Презентация ещё не собрана',done:'Презентация готова',build:'Собрать презентацию',open:'Открыть презентацию',busy:'Собираем презентацию…',description:'Codex соберёт презентацию живого прототипа с настройками устройства, фона и режима показа.'}
};
let buildJob={status:'loading'},buildTimer;
function renderBuild(){
 const config=buildViews[view],ready=state[config.availability],running=buildJob.status==='running';
 const needsPrototype=view==='presentation'&&!state.hasPrototype;
 const status=buildJob.error||(running?'Сборка продолжается. Можно вернуться к проекту позже.':'');
 const action=ready?'<a class="btn primary" href="'+projectBase+'/preview/'+view+'" target="_blank" rel="noopener">'+config.open+' ↗</a>':
  btn('build-artifact',running?config.busy:config.build,'btn primary',(!state.studio||needsPrototype||running||buildJob.status==='loading')?'disabled':'');
 const prerequisite=needsPrototype?'<p>Для презентации нужен живой сценарий. <a class="textbtn" href="'+projectBase+'/preview/prototype">Перейти к прототипу</a></p>':'';
 $('workspace').innerHTML='<div class="heading"><h1>'+config.name+'</h1></div><section class="panel map-onboarding"><h2>'+
  (ready?config.done:config.empty)+'</h2>'+(ready?'':'<p>'+config.description+'</p>'+prerequisite)+action+
  '<p id="buildStatus" role="status">'+esc(state.studio?status:'Для сборки нужен локальный комплект «Свод Studio».')+'</p></section>';
}
async function checkBuild(start=false){
 const kind=view;
 clearTimeout(buildTimer);
 if(start){buildJob={status:'running'};renderBuild()}
 try{
  buildJob=await api(kind+'-build',start?{}:undefined);
  if(buildJob.status==='running')buildTimer=setTimeout(checkBuild,2500);
  if(buildJob.status==='ready'){
   await refresh();
   if(state[buildViews[kind].availability])materialUpdates.postMessage({type:kind+'-ready'});
  }
 }catch(e){buildJob={status:'error',error:e.message}}
 if(view===kind)renderBuild();
}
let workspaceMessage='';
function render(){
 document.title=state.project.name+' · Свод';
 setProjectTabs(state,view);
 $('export').disabled=!chosen();
 if(buildViews[view]){renderBuild();return}
 const building=state.runs.some(r=>['running','queued'].includes(r.status));
 const last=state.runs[0];
 const progress=building?'<div class="status" role="status">Codex изучает материалы и сверяет выводы с картой…</div>':last?.status==='error'?`<div class="status" role="alert">${esc(last.error)} ${btn('build','Повторить сборку','textbtn')}</div>`:'';
 const review='<a class="btn" href="'+projectBase+'/review.html?view='+view+(report?'&amp;report='+report:'')+'" data-review>'+ico('mic')+'Записать ревью</a>';
 const build=btn('build',ico('sparkle')+'Собрать сводку','btn primary',building||!state.sources.length?'disabled':'');
 if(view==='materials'){
  const files=state.studio?`<section class="panel pad project-files"><h2>Файлы проекта</h2><div class="studio-actions">${btn('workspace','Подготовить папку Codex','btn primary')}${state.project.bundledMap?'':btn('sync-map','Обновить экраны в Своде','btn')}<a class="btn" href="${projectBase}/map/map.html" ${mapTarget()}>Открыть карту прототипа ↗</a></div><p id="studioResult" role="status">${esc(workspaceMessage)}</p></section>`:'';
  $('workspace').innerHTML=`<div class="heading"><h1>Материалы</h1><div class="actions">${review}${btn('add',ico('plus')+'Добавить','btn primary')}</div></div><p class="hint">Источники проекта. Выберите нужные материалы при сборке сводки.</p>${progress}<div class="panel library">${state.sources.map(materialRow).join('')}</div><div style="margin-top:16px">${build}</div>${files}`;
  return;
 }
 const list=notes();
 const summary=list.find(n=>n.kind==='summary');
 const items=list.filter(n=>n.kind!=='summary');
 const counts=Object.fromEntries(['task','question','decision'].map(k=>[k,items.filter(n=>n.kind===k).length]));
 const reports=state.runs.filter(r=>r.status==='ready'||r.status==='demo');
 const history=!reports.length?'':reports.length>1?`<select id="history" class="history" aria-label="Версия сводки">${reports.map(r=>`<option value="${r.id}" ${r.id===report?'selected':''}>${r.status==='demo'?'Пример':'Сборка №'+r.id}</option>`).join('')}</select>`:`<span class="badge">${chosen()?.status==='demo'?'Пример':'Сборка №'+report}</span>`;
 const filters=[['all','Все',items.length],['task','Задачи',counts.task],['question','Вопросы',counts.question],['decision','Решения',counts.decision]];
 const files=chosen()?.selection.map(source).filter(Boolean)||[];
 $('workspace').innerHTML=`<div class="heading"><h1>${esc(state.project.name)}</h1><div class="actions">${review}${build}</div></div>${progress}
 ${state.project.description?`<p class="project-description">${esc(state.project.description)}</p>`:''}
 <div class="columns"><div class="stack">
 <section class="panel pad"><div class="sectionhead"><h2 class="icoTitle">${ico('layers')}Краткая сводка</h2>${history}</div><p class="summarytext">${esc(summary?.body||'Добавьте материалы, чтобы собрать сводку.')}</p>
 <div class="foot"><small class="muted">${ico('link')} Источников в сборке · ${files.length}</small>${summary?btn('note',summary.published?'Редактировать сводку':'Проверить сводку '+ico('arrow'),'textbtn',`data-id="${summary.id}"`):''}</div></section>
 <section class="panel"><div class="blockhead"><div class="sectionhead"><h2>Разбор материалов</h2></div><div class="filters">${filters.map(([k,t,c])=>btn('filter',`${t} ${c}`,'filter '+(filter===k?'active':''),`data-key="${k}" aria-pressed="${filter===k}"`)).join('')}</div></div>
 <div class="notelist">${items.filter(n=>filter==='all'||n.kind===filter).map(noteRow).join('')||'<p class="empty">В этой категории пока нет выводов.</p>'}</div></section>
 </div><div class="stack"><section class="panel pad"><div class="sectionhead"><h2>Материалы <span class="count">${state.sources.length}</span></h2>${btn('materials','Все '+ico('arrow'),'textbtn')}</div><div class="sourcelist">${state.sources.slice(0,3).reverse().map(materialRow).join('')}</div>${btn('add',ico('plus')+'Добавить материал','btn add')}</section>
 <a href="${projectBase}/map/map.html" ${mapTarget()} class="panel mapcard"><div class="plates" aria-hidden="true">${(state.project.bundledMap??(state.project.id===1))?['01','14','26'].map(n=>`<img src="${projectBase}/map/map-shots/${n}.png" alt="">`).join(''):state.screens.filter(s=>s.mime).slice(0,3).map(s=>`<img src="${projectBase}/api/screen-image/${s.id}" alt="">`).join('')}</div><div class="mapbody"><div class="line"><h3>Карта экранов</h3><span>↗</span></div><p>Экранов · ${state.screens.length} · Комментариев ${state.notes.filter(n=>n.published).length}</p></div></a></div></div>`;
}
function noteDialog(id){
 const n=note(id);
 show(labels[n.kind],`<label class="field">Заголовок<input id="ntitle" value="${esc(n.title)}" maxlength="400"></label><label class="field">Текст для карты<textarea id="nbody" rows="3" maxlength="5000">${esc(n.body)}</textarea></label><label class="field">Куда перенести<select id="ntarget" ${n.kind==='summary'?'disabled':''}><option value="0">О проекте</option>${state.screens.map(s=>`<option value="${s.id}" ${n.target===s.id?'selected':''}>${esc(screenName(s.id))}</option>`).join('')}</select></label>
 <div class="field">Основания в источниках</div><div class="quotes">${n.refs.map((r,i)=>`<button class="refbtn" data-act="evidence" data-id="${id}" data-i="${i}"><b>${ico('link')} ${esc(source(r.source).name)}${r.time?' · '+esc(r.time):''} ↗</b><p>${esc(r.quote)}</p></button>`).join('')}</div>`,
 `${n.published?`<a class="textbtn" href="${mapLink(n.target)}" ${mapTarget()}>Открыть на карте ↗</a>${btn('unpublish','Снять с карты','btn small',`data-id="${id}"`)}`:btn('draft','Сохранить черновик','btn',`data-id="${id}"`)}${btn('publish',n.published?'Сохранить изменения':'Перенести на карту','btn primary',`data-id="${id}"`)}`);
 $('modal').dataset.rev=n.rev;
}
function sourceDialog(id,quote){
 const s=source(id);
 let body=esc(s.text);
 if(quote&&s.text){
  const pattern=quote.trim().split(/\s+/).map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('\\s+');
  const m=new RegExp(pattern).exec(s.text);
  if(m)body=esc(s.text.slice(0,m.index))+'<mark>'+esc(m[0])+'</mark>'+esc(s.text.slice(m.index+m[0].length));
 }
 show(s.name,`<div><span class="badge">${esc(s.type)}${s.demo?' · демонстрационный материал':''}</span></div>${s.mime?`<img class="sourceimg" src="${projectBase}/api/image/${s.id}" alt="${esc(s.name)}">${quote?`<p class="hint">Фрагмент изображения · ${esc(quote)}</p>`:''}`:`<div class="original">${body}</div>`}`,sourceBack?btn('back','Вернуться к выводу'):'');
 $('modal').querySelector('mark')?.scrollIntoView({block:'nearest'});
}
function addDialog(mode='text'){
 const upload=mode==='file';
 show('Добавить материал',`<div class="modebar">${btn('text','Вставить текст','filter '+(!upload?'active':''))}${btn('file','Загрузить файлы','filter '+(upload?'active':''))}</div>
 ${upload?`<label class="filedrop">${ico('upload')} Выберите один или несколько файлов<input type="file" id="files" multiple accept=".txt,.md,.csv,.vtt,.srt,.json,.log,.eml,.png,.jpg,.jpeg"></label><p class="hint">Скриншоты PNG и JPEG, письма EML, расшифровки и текстовые файлы UTF-8. До 8 МБ на файл.</p>`:`<label class="field">Название<input id="sname" maxlength="200" placeholder="Например, созвон по онбордингу"></label>`}
 <label class="field">Тип материала<select id="stype">${['Документ','Созвон','Чат','Письмо','Скриншот'].filter(t=>upload||t!=='Скриншот').map(t=>`<option>${t}</option>`).join('')}</select></label>
 ${upload?'':'<label class="field">Текст<textarea id="stext" rows="7" maxlength="80000" placeholder="Вставьте фрагмент переписки, письмо или расшифровку"></textarea></label>'}`,
 btn('saveSource','Добавить в материалы','btn primary'));
}
function buildDialog(onlySource){
 const hasOwn=state.sources.some(s=>!s.demo);
 const failed=state.runs[0]?.status==='error'?state.runs[0].selection:null;
 show('Собрать сводку',`<p class="hint">Codex CLI обработает выбранные тексты и изображения через ваш аккаунт. Результат появится на вкладке «Сводка».</p>
 ${state.sources.map(s=>`<label class="chooser"><input type="checkbox" name="selection" value="${s.id}" ${(onlySource?s.id===onlySource:(failed?failed.includes(s.id):(!hasOwn||!s.demo)))?'checked':''}>${tile(types[s.type])}<span>${esc(s.name)}<small class="muted"> · ${esc(s.type)}${s.demo?' · пример':''}</small></span></label>`).join('')}`,btn('analyze',ico('sparkle')+'Собрать сводку','btn primary'));
}
function fileData(file){
 if(file.size>8*1024*1024)throw Error('Файл превышает 8 МБ.');
 return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error('Не удалось прочитать файл.'));reader.readAsDataURL(file)});
}
let uploaded=new Set();
function exportMd(){
 const lines=['# '+state.project.name+' · сводка проекта','',chosen().status==='demo'?'Демонстрационные материалы':'Сборка №'+report,''];
 for(const n of notes()){
  lines.push(`## ${labels[n.kind]} · ${n.title}`,'',n.body,'',`Назначение — [${screenName(n.target)}](${location.origin}${mapLink(n.target)})`,n.published?'Статус — на карте':'Статус — черновик','');
  for(const r of n.refs)lines.push(`- [${source(r.source).name}](${location.origin}${projectBase}/?source=${r.source})${r.time?' · '+r.time:''} — «${r.quote}»`);
  lines.push('');
 }
 const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/markdown;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=state.project.name+' — сводка '+report+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function restoreDraft(){
 if(!sourceBack)return;
 const prev=sourceBack;sourceBack=null;noteDialog(prev.id);
 $('ntitle').value=prev.title;$('nbody').value=prev.body;$('ntarget').value=prev.target;$('modal').dataset.rev=prev.rev;
}
async function act(b){
 const a=b.dataset.act,id=Number(b.dataset.id);
 if(a==='build-artifact'){await checkBuild(true);return}
 if(a==='workspace'||a==='sync-map'){
  b.disabled=true;
  try{const value=await api(a,{});workspaceMessage=(a==='workspace'?'Откройте в Codex папку ':'Обновлено экранов: '+value.count+'. Папка проекта: ')+value.folder;await refresh()}
  catch(e){workspaceMessage=e.message;if($('studioResult'))$('studioResult').textContent=workspaceMessage}finally{b.disabled=false}return
 }
 if(a==='close'){modal.close();return}
 if(a==='materials'){view='materials';render();return}
 if(a==='add'||a==='file'||a==='text'){uploaded=new Set();addDialog(a);return}
 if(a==='build'){buildDialog();return}
 if(a==='filter'){filter=b.dataset.key;render();return}
 if(a==='note'){sourceBack=null;noteDialog(id);return}
 if(a==='source'){sourceBack=null;sourceDialog(id);return}
 if(a==='back'){restoreDraft();return}
 if(a==='evidence'){
  sourceBack={id,title:$('ntitle').value,body:$('nbody').value,target:$('ntarget').value,rev:$('modal').dataset.rev};
  const r=note(id).refs[Number(b.dataset.i)];sourceDialog(r.source,r.quote);return;
 }
 b.disabled=true;
 try{
  if(['draft','publish','unpublish'].includes(a)){
   await api('note',{id,rev:Number($('modal').dataset.rev),title:$('ntitle').value,body:$('nbody').value,target:Number($('ntarget').value),published:a==='publish'});
   materialUpdates.postMessage({type:'note-changed',report:note(id).report});
   modal.close();await refresh();toast(a==='publish'?'Комментарий сохранён':a==='unpublish'?'Комментарий снят с карты':'Черновик сохранён',a==='publish'?mapLink(note(id).target):null);
  }else if(a==='saveSource'){
   if($('files')){
    const fs=[...$('files').files];if(!fs.length)throw Error('Выберите файл.');
    for(const f of fs){
     const key=[f.name,f.size,f.lastModified].join('/');
     if(uploaded.has(key))continue;
     await api('source',{name:f.name,type:$('stype').value,file:await fileData(f)});uploaded.add(key);
    }
   }else await api('source',{name:$('sname').value,type:$('stype').value,text:$('stext').value});
   modal.close();await refresh();toast('Материалы добавлены');
  }else if(a==='analyze'){
   const ids=[...document.querySelectorAll('[name=selection]:checked')].map(el=>Number(el.value));
   const {id:rid}=await api('analyze',{ids});view='overview';modal.close();await refresh();
   if(state.runs.find(r=>r.id===rid)?.status==='ready'){report=rid;filter='all';render();toast('Открыта готовая сводка по этой подборке')}
  }
 }catch(err){if($('error')&&modal.open){$('error').hidden=false;$('error').textContent=err.message}else toast(err.message)}
 finally{b.disabled=false}
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]');if(b){act(b);return}
 const nav=e.target.closest('[data-view]');if(nav){view=nav.dataset.view;render();window.scrollTo(0,0)}
});
document.addEventListener('change',e=>{if(e.target.id==='history'){report=Number(e.target.value);filter='all';render()}});
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=ico(el.dataset.icon));
modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}});
$('export').onclick=()=>{if(state)exportMd()};
refresh().then(()=>{
 const params=new URLSearchParams(location.search);
 if(buildViews[view]&&state.studio&&!state[buildViews[view].availability])checkBuild();
 if(params.get('view')==='materials')view='materials';
 const selected=state.runs.find(r=>r.id===Number(params.get('report')) && ['ready','demo'].includes(r.status));
 if(selected)report=selected.id;
 render();
 const review=source(params.get('review'));if(review)buildDialog(review.id);
 if(source(params.get('source')))sourceDialog(Number(params.get('source')));
 const linked=note(params.get('note'));if(linked){report=linked.report;render();noteDialog(linked.id)}
}).catch(()=>{$('workspace').textContent='Не удалось загрузить проект. Обновите страницу после запуска локального сервера.'});


const materialUpdates=new BroadcastChannel('sloy-materials'+projectBase);
materialUpdates.onmessage=()=>{if(state)refresh().catch(()=>toast('Обновите страницу, чтобы увидеть материалы встречи.'))};
