const projectBase='/p/'+Number(location.pathname.split('/')[2]);

function showProjectList(data){
 const rail=document.querySelector('.project-rail');
 if(!rail||!data.user)return;
 rail.replaceChildren();
 const head=document.createElement('div');head.className='rail-head';
 const brand=document.createElement('a');brand.className='brand';brand.href='/';brand.innerHTML='<img src="/svod-logo.png" width="104" height="32" alt="Свод">';
 const toggle=document.createElement('button');toggle.type='button';toggle.className='rail-toggle';toggle.textContent='Проекты';
 toggle.setAttribute('aria-controls','rail-body');toggle.setAttribute('aria-expanded','false');
 toggle.onclick=()=>{const open=rail.classList.toggle('open');toggle.setAttribute('aria-expanded',String(open))};
 head.append(brand,toggle);
 const body=document.createElement('div');body.className='rail-body';body.id='rail-body';
 const add=document.createElement('a');add.className='rail-new';add.href='/projects.html?create=1';add.textContent='＋　Новый проект';
 const list=document.createElement('nav');list.className='rail-list';list.setAttribute('aria-label','Мои проекты');
 for(const p of data.projects){
  const link=document.createElement('a');link.href='/p/'+p.id+'/';link.textContent=p.name;
  if(location.pathname.startsWith('/p/'+p.id+'/'))link.setAttribute('aria-current','page');
  list.append(link);
 }
 const account=document.createElement('a');account.href='/projects.html';account.className='rail-account';
 const name=document.createElement('b');name.textContent=data.user.name;
 const role=document.createElement('small');role.textContent='Дизайнер';account.append(name,role);
 body.append(add,list,account);rail.append(head,body);
 if(window.self!==window.top)rail.querySelectorAll('a').forEach(a=>{a.target='_blank';a.rel='noopener'});
}

let railRequest;
function setProjectTabs(state,view){
 const nav=document.querySelector('.project-tabs');if(!nav)return;
 const pages=[['Сводка',projectBase+'/','overview'],['Материалы',projectBase+'/?view=materials','materials'],['Прототип',projectBase+'/preview/prototype','prototype'],['Презентация',projectBase+'/preview/presentation','presentation'],['Карта экранов',projectBase+'/map/map.html','map']];
 const previous=nav.contains(document.activeElement)?document.activeElement.closest('a')?.href:null;
 nav.replaceChildren();
 for(const [label,url,key] of pages){
  const a=document.createElement('a');a.href=url;a.textContent=label;
  if(key===view)a.setAttribute('aria-current','page');
  if(key==='materials'){const count=document.createElement('em');count.textContent=state.sources.length;a.append(count)}
  if((key==='prototype'&&state.hasPrototype)||(key==='presentation'&&state.hasPresentation)||(key==='map'&&state.hasMapCanvas)){
   a.target='_blank';a.rel='noopener';
   a.title=label+' · открыть в новой вкладке';
  }
  nav.append(a);if(a.href===previous)a.focus({preventScroll:true});
 }
 if(!railRequest){
  railRequest=fetch('/api/portfolio').then(r=>{if(!r.ok)throw Error();return r.json()}).then(showProjectList).catch(()=>{
   railRequest=null;
   const fallback=document.createElement('a');fallback.href='/projects.html';fallback.textContent='Мои проекты';document.querySelector('.project-rail').replaceChildren(fallback);
  });
 }
}
