const query=new URLSearchParams(location.search);
const workspace=document.getElementById('project');
const recorder=document.getElementById('recording');
const widget=document.getElementById('widget');
const fold=document.getElementById('fold');
const closeButton=document.getElementById('close');
const workspaceUrl=new URL(projectBase+(query.get('view')==='map'||query.has('screen')?'/map/map.html':'/'),location.origin);
for(const key of ['view','screen','report'])if(query.has(key))workspaceUrl.searchParams.set(key,query.get(key));
workspace.src=workspaceUrl.href;
let phase='starting',started=0,reportStatus='';
function showStatus(){
 const label={live:'Идёт запись',starting:'Подключение',setup:'Встречи',processing:'Обработка',result:'Итоги встречи'};
 const brief={queued:'Сводка в очереди',running:'Собираем сводку',ready:'Сводка готова',error:'Ошибка сборки'};
 document.getElementById('status').textContent=((phase==='result'||phase==='processing')&&brief[reportStatus])||label[phase]||'';
}
function launch(params,start){
 const url=new URL(projectBase+'/callhelper/',location.origin);
 for(const key of ['screen','report'])if(params.has(key))url.searchParams.set(key,params.get(key));
 if(start)url.searchParams.set('record','1');
 recorder.src=url.href;
}
launch(query,!history.state?.opened);
history.replaceState({opened:true},'',location.href);
function minimize(value){
 widget.classList.toggle('folded',value);
 fold.textContent=value?'＋':'−';
 fold.setAttribute('aria-expanded',String(!value));
 fold.setAttribute('aria-label',value?'Развернуть окно встречи':'Свернуть окно встречи');
 recorder.inert=value;
}
fold.onclick=()=>minimize(!widget.classList.contains('folded'));
function clock(){
 const s=Math.max(0,Math.floor((Date.now()-started)/1000));
 document.getElementById('timer').textContent=phase==='live'?String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0'):'';
}
setInterval(clock,1000);
function guard(e){e.preventDefault();e.returnValue=''}
window.addEventListener('message',e=>{
 if(e.origin!==location.origin || !e.data)return;
 if(e.source===workspace.contentWindow && e.data.type==='show-review'){
   minimize(false);
   if(phase==='setup'||phase==='result')launch(new URL(e.data.url).searchParams,true);
 }else if(e.source===recorder.contentWindow && e.data.type==='review-report-status'){
   reportStatus=e.data.status;showStatus();
 }else if(e.source===recorder.contentWindow && e.data.type==='review-workspace'){
   minimize(true);
 }else if(e.source===recorder.contentWindow && e.data.type==='review-phase'){
   phase=e.data.phase;started=e.data.startedAt||0;widget.dataset.phase=phase;
   if(phase==='starting'||phase==='live'||phase==='setup')reportStatus='';
   showStatus();
   closeButton.hidden=phase!=='result'&&phase!=='setup';
   window.removeEventListener('beforeunload',guard);
   if(phase==='live'||phase==='processing')window.addEventListener('beforeunload',guard);
   clock();
 }
});
closeButton.onclick=()=>{if(phase==='result'||phase==='setup')location.replace(workspace.contentWindow.location.href)};
