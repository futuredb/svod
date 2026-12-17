import {projectBase} from '../scope';
import {useEffect,useState} from 'react';
import {saveInProject, type ProjectTranscript} from '../project';

type Note = {
  id:number; kind:'summary'|'task'|'question'|'decision'; title:string; body:string;
  target:number; destination:string; published:number; refs:{quote:string;time?:string}[];
};
type Report = {id:number; status:'queued'|'running'|'ready'|'error'; error:string; notes:Note[]};
const kindLabels={summary:'Сводка',task:'Задача',question:'Вопрос',decision:'Решение'};

function openWorkspace(){
  window.parent.postMessage({type:'review-workspace'},location.origin);
}

export function ProjectImport({result,demo}:{result:ProjectTranscript;demo:boolean}){
  const [source,setSource]=useState(0);
  const [report,setReport]=useState<Report|null>(null);
  const [error,setError]=useState('');
  const [attempt,setAttempt]=useState(0);

  useEffect(()=>{
    let current=true;
    let timer:ReturnType<typeof setTimeout>;
    let reportId=0;
    const updates=new BroadcastChannel('sloy-materials'+projectBase);
    const controller=new AbortController();
    setSource(0);setReport(null);setError('');
    async function read(){
      clearTimeout(timer);
      try{
        const response=await fetch(projectBase+'/api/reports/'+reportId,{signal:controller.signal});
        if(!response.ok)throw Error('Не удалось загрузить сводку.');
        const value:Report=await response.json();
        if(!current)return;
        setReport(value);setError('');
        window.parent.postMessage({type:'review-report-status',status:value.status},location.origin);
        if(value.status==='queued'||value.status==='running')timer=setTimeout(read,1500);
      }catch{
        if(current){setError('Нет связи со «Сводом». Пробуем подключиться…');timer=setTimeout(read,3000)}
      }
    }
    updates.onmessage=({data})=>{
      if(data?.type==='note-changed' && data.report===reportId)void read();
    };
    saveInProject(result,demo,attempt>0).then(saved=>{
      if(!current)return;
      setSource(saved.source);reportId=saved.report;void read();
    }).catch(e=>{if(current)setError(e.message||'Не удалось передать расшифровку в проект.')});
    return ()=>{current=false;clearTimeout(timer);controller.abort();updates.close()};
  },[result,demo,attempt]);

  const summary=report?.notes.find(n=>n.kind==='summary');
  const comments=report?.notes.filter(n=>n.kind!=='summary')||[];
  const groups=new Map<number,Note[]>();
  for(const n of comments){
    if(!groups.has(n.target))groups.set(n.target,[]);
    groups.get(n.target)!.push(n);
  }
  return <section className="meeting-review">
    <header><h2>Сводка встречи</h2>{source>0 && <a target="sloy-workspace" href={projectBase+'/?source='+source} onClick={openWorkspace}>Расшифровка ↗</a>}</header>
    {demo && <small>Демонстрационная встреча</small>}
    {result.isDraftTranscript && <small>По черновой расшифровке</small>}
    {error && <p role="alert">{error}</p>}
    {!error && !source && <p role="status">Сохраняем расшифровку в проект…</p>}
    {source>0 && (!report || report.status==='running' || report.status==='queued') && <p role="status">
      {report?.status==='queued'?'Расшифровка сохранена. Сводка в очереди.':'Codex читает расшифровку и подбирает экраны для комментариев…'}
    </p>}
    {report?.status==='error' && <p role="alert">{report.error}</p>}
    {(report?.status==='error'||(!source && error)) && <button className="text-button" onClick={()=>setAttempt(n=>n+1)}>Повторить</button>}
    {report?.status==='ready' && <>
      <p className="meeting-summary">{summary?.body}</p>
      <h3>Комментарии для карты <span>{comments.length}</span></h3>
      {groups.size===0 && <p>В разговоре не зафиксированы изменения или вопросы для карты.</p>}
      {[...groups.values()].map(items=><section className="meeting-group" key={items[0].target}>
        <h4>{items[0].destination}</h4>
        {items.map(n=><article key={n.id}>
          <small>{kindLabels[n.kind]}{n.published?' · На карте':''}</small>
          <strong>{n.title}</strong><p>{n.body}</p>
          <details><summary>Основание в разговоре</summary>{n.refs.map((r,i)=><blockquote key={i}>{r.time && <time>{r.time} </time>}«{r.quote}»</blockquote>)}</details>
          <a target="sloy-workspace" href={projectBase+'/?note='+n.id} onClick={openWorkspace}>{n.published?'Открыть комментарий':'Проверить и перенести'} →</a>
        </article>)}
      </section>)}
      <a target="sloy-workspace" href={projectBase+'/?report='+report.id} onClick={openWorkspace}>Открыть сводку в проекте ↗</a>
    </>}
  </section>;
}
