// Only meaningful, explicit replacement/destruction/semantic confirmation.
// Routine capture and estimate actions use inline consent, not this dialog.
let current=null;
// Presentation only. The action and confirmation/rejection behavior are unchanged.
const destructiveLabels=new Set(['Discard draft','Delete meal','Remove favorite','Clear targets','Clear expenditure','Replace values']);
export function askConfirmation(message,label='Continue'){
 if(current||typeof globalThis.document?.createElement!=='function')return Promise.resolve(false);
 const dialog=document.createElement('dialog');
 if(typeof dialog.showModal!=='function')return Promise.resolve(false);
 dialog.className='confirm-dialog';
 dialog.setAttribute('aria-labelledby','confirm-title');
 const h=document.createElement('h2');h.id='confirm-title';h.textContent=label;
 const p=document.createElement('p');p.textContent=message;
 const row=document.createElement('div');row.className='confirm-actions';
 const cancel=document.createElement('button');cancel.type='button';cancel.className='secondary';cancel.dataset.confirmCancel='';cancel.textContent='Cancel';
 const confirm=document.createElement('button');confirm.type='button';confirm.className=destructiveLabels.has(label)?'danger':'primary';confirm.dataset.confirmOk='';confirm.textContent=label;
 row.append(cancel,confirm);dialog.append(h,p,row);document.body.append(dialog);
 const origin=document.activeElement;
 return new Promise(resolve=>{
  let finished=false;
  const finish=ok=>{if(finished)return;finished=true;current=null;try{dialog.close();}catch{}dialog.remove();if(origin?.isConnected)origin.focus({preventScroll:true});resolve(ok);};
  current=()=>finish(false);
  cancel.addEventListener('click',()=>finish(false));confirm.addEventListener('click',()=>finish(true));
  dialog.addEventListener('cancel',event=>{event.preventDefault();finish(false);});
  dialog.addEventListener('close',()=>finish(false));
  dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)finish(false);}});
  try{dialog.showModal();cancel.focus({preventScroll:true});}catch{finish(false);}
 });
}
export function cancelConfirmation(){current?.();}
export const confirmationOpen=()=>current!==null;
