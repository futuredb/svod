document.querySelectorAll('[data-review-icon]').forEach(icon=>icon.outerHTML=ico('mic'));
// A second click in the workspace brings the existing recorder back into view.
if(window.parent!==window){
 document.addEventListener('click',event=>{
   const link=event.target.closest('a[data-review]');
   if(!link)return;
   event.preventDefault();
   window.parent.postMessage({type:'show-review',url:link.href},location.origin);
 });
}
