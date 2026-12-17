import {projectBase} from './scope';
import type {MeetingDraft, MeetingResult} from './lib/types';
import {MAX_CONTEXT_CHARS_PER_FILE} from './lib/context-files';

type Screen = {id:number; code:string; title:string; description:string};
type Project = {
  project:{name:string;description:string};
  screens:Screen[];
  notes:{report:number; kind:string; title:string; body:string; target:number}[];
  runs:{id:number;status:string;selection:number[]}[];
  sources:{id:number;name:string;demo:number;text:string}[];
};
let screens:Screen[]=[];
let startScreen=0;
export function initialDraft(project:Project):MeetingDraft {
  screens=project.screens;
  const params=new URLSearchParams(location.search);
  const target=screens.find(s=>s.id===Number(params.get('screen')));
  startScreen=target?.id || 0;
  const reports=project.runs.filter(r=>r.status==='ready' || r.status==='demo');
  const report=reports.find(r=>r.id===Number(params.get('report'))) ||
    reports.find(r=>r.status==='ready') || (!project.sources.some(s=>!s.demo) ? reports[0] : undefined);
  const notes=project.notes.filter(n=>n.report===report?.id);
  const relevant=notes.filter(n=>!target || !n.target || n.target===target.id);
  const questions=relevant.filter(n=>n.kind==='question').map(n=>n.title);
  const focus=target ? 'Экран '+target.code+' · '+target.title : 'Ревью проекта «'+project.project.name+'»';
  const context=[focus,project.project.description, target?.description || 'Экранов на карте: '+screens.length];
  if(report?.status==='demo')context.push('Демонстрационная сводка «Свода» (пример).');
  const summary=notes.find(n=>n.kind==='summary');
  if(summary)context.push('Сводка проекта. '+summary.body.slice(0,1900));
  const sections=[['question','Открытые вопросы'],['task','Задачи'],['decision','Решения']];
  for(const [kind,heading] of sections){
    const rows=relevant.filter(n=>n.kind===kind).slice(0,8);
    if(rows.length)context.push(heading+'\n'+rows.map(n=>n.title+' — '+n.body).join('\n').slice(0,1150));
  }
  if(report){
    const names=project.sources.filter(s=>report.selection.includes(s.id)).map(s=>s.name);
    if(names.length)context.push('Материалы сводки: '+names.join(', ').slice(0,650));
  }else{
    for(const source of project.sources.filter(s=>!s.demo).slice(0,4)){
      context.push('Материал «'+source.name+'»\n'+source.text.slice(0,900));
    }
  }
  const text=context.join('\n\n').slice(0,MAX_CONTEXT_CHARS_PER_FILE);
  return {
    title:(project.project.name+' · '+(target?.title||'ревью')).slice(0,100),
    agenda:[focus,...questions.slice(0,5)].join('\n').slice(0,1200),
    userRole:'designer',customRole:'',
    contextFiles:[{id:crypto.randomUUID(),name:'Контекст из Свода.md',size:new Blob([text]).size,context:text}],
  };
}
type Mark={at:number;screen:number};
const key=(id:string)=>'sloy-review-marks:'+(projectBase==='/p/1'?'':projectBase+':')+id;
function marks(id:string):Mark[]{
  try{return JSON.parse(localStorage.getItem(key(id))||'[]')}catch{return []}
}
export function trackScreens(id:string,startedAt:number){
  const list=marks(id);
  const add=(at:number,screen:number)=>{
    if(screen && !screens.some(s=>s.id===screen))return;
    if(list.length && list[list.length-1].screen===screen)return;
    list.push({at,screen});
    try{localStorage.setItem(key(id),JSON.stringify(list))}catch{/* Recording can continue without map context. */}
  };
  if(!list.length)add(0,startScreen);
  const channel=new BroadcastChannel('sloy-review-map'+projectBase);
  channel.onmessage=({data})=>{
    if(data && Number.isInteger(data.screen))add(Math.max(0,(Date.now()-startedAt)/1000),data.screen);
  };
  return ()=>channel.close();
}
function stamp(seconds:number){
  const s=Math.max(0,Math.floor(seconds));
  return [Math.floor(s/60),s%60].map(n=>String(n).padStart(2,'0')).join(':');
}
export type ProjectTranscript=Pick<MeetingResult,"meetingId"|"title"|"segments"|"isDraftTranscript"|"demo">;
export async function saveInProject(result:ProjectTranscript,demo:boolean,retry=false){
  const entries=result.segments.filter(s=>s.text.trim()).map(s=>({at:s.start,order:1,
    line:'['+stamp(s.start)+'] '+s.speakerId+': '+s.text}));
  if(!entries.length)throw new Error('В расшифровке пока нет реплик. Повторите обработку записи.');
  for(const m of marks(result.meetingId)){
    const s=screens.find(s=>s.id===m.screen);
    entries.push({at:m.at,order:0,line:'['+stamp(m.at)+'] [Карта] '+(s?s.code+' · '+s.title:'Обзор проекта')});
  }
  entries.sort((a,b)=>a.at-b.at || a.order-b.order);
  const response=await fetch(projectBase+'/api/meeting-source',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({meeting:result.meetingId,name:result.title,text:entries.map(e=>e.line).join('\n\n'),demo,retry,draft:!!result.isDraftTranscript})});
  const payload=await response.json();
  if(!response.ok)throw new Error(payload.error || 'Не удалось сохранить расшифровку.');
  const channel=new BroadcastChannel('sloy-materials'+projectBase);channel.postMessage('added');channel.close();
  if (!Number.isInteger(payload.report)) throw new Error('Обновите локальный сервер для автоматической сборки сводки.');
  return {source:Number(payload.id),report:Number(payload.report)};
}
