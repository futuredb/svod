import {projectBase} from './scope';
import {createRoot} from 'react-dom/client';
import {CallHelperApp} from './components/call-helper-app';
import './callhelper.css';
import {initialDraft} from './project';

async function start() {
  const url=new URL(location.href);
  if(window.top===window.self){
    url.pathname=projectBase+'/review.html';
    location.replace(url.href);
    return;
  }
  const autoStart=url.searchParams.get('record')==='1';
  const root=createRoot(document.getElementById('recorder')!);
  try {
    const response=await fetch(projectBase+'/api/state');
    if (!response.ok) throw new Error();
    const project=await response.json();
    const draft=initialDraft(project);
    url.searchParams.delete('record');
    history.replaceState(null,'',url.href);
    root.render(<CallHelperApp projectDraft={draft} autoStart={autoStart} />);
  } catch {
    window.parent.postMessage({type:"review-phase",phase:"setup"},location.origin);
    root.render(<main className="setup-shell"><p role="alert">Не удалось получить контекст из «Свода».</p>
      <button className="primary-button" onClick={()=>location.reload()}>Повторить запуск</button></main>);
  }
}
void start();
