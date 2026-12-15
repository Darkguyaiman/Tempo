import { showToast, dismissToast } from './toast.js';
import { confirmAction } from './confirmation.js';
let sequence=0;
const pending=new WeakSet();
const invalidFocus=new WeakSet();
const actionUrl=form=>new URL(form.getAttribute('action')||location.href,location.href);
const eligible=form=>form instanceof HTMLFormElement&&(form.getAttribute('method')||'get').toLowerCase()==='post'&&!form.matches('[data-upload],[data-profile-photo],[data-native-submit]')&&actionUrl(form).origin===location.origin;
const fieldControl=field=>field.closest('.custom-select')?.querySelector('[role=combobox]')||(field.classList.contains('date-native')?field.closest('.date-control')?.querySelector('[data-date-display]'):null)||field;

function summary(form,message){
  const validation=message==='Check the highlighted fields. Your entries have been kept.';
  const box=showToast({title:validation?'Check the highlighted fields':message,description:validation?'Your entries have been kept.':''});
  box.dataset.formMessage='';
  return box;
}
function clearField(field){
  const errorId=field.dataset.fieldError;
  if(!errorId)return;
  document.getElementById(errorId)?.remove();
  for(const control of [field,fieldControl(field)]){
    control.removeAttribute('aria-invalid');
    const ids=(control.getAttribute('aria-describedby')||'').split(/\s+/).filter(id=>id&&id!==errorId);
    if(ids.length)control.setAttribute('aria-describedby',ids.join(' '));else control.removeAttribute('aria-describedby');
  }
  delete field.dataset.fieldError;
}
function fieldError(field,message){
  clearField(field);
  const error=document.createElement('p');error.id='field-error-'+(++sequence);error.className='field-error';error.textContent=message;
  const host=field.closest('.field,.filter-field')||field.parentElement;
  host.append(error);field.dataset.fieldError=error.id;
  for(const control of [field,fieldControl(field)]){
    control.setAttribute('aria-invalid','true');
    const ids=new Set((control.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean));ids.add(error.id);control.setAttribute('aria-describedby',[...ids].join(' '));
  }
}
document.addEventListener('invalid',event=>{
  const field=event.target;if(!(field.form instanceof HTMLFormElement))return;
  event.preventDefault();fieldError(field,field.validationMessage);
  summary(field.form,'Check the highlighted fields. Your entries have been kept.');
  if(!invalidFocus.has(field.form)){
    const form=field.form;invalidFocus.add(form);
    queueMicrotask(()=>{fieldControl(field).focus();invalidFocus.delete(form);});
  }
},true);
for(const type of ['input','change'])document.addEventListener(type,event=>{
  if(event.target.form)clearField(event.target);
});

document.addEventListener('submit',async event=>{
  const form=event.target;
  if(event.defaultPrevented||!eligible(form))return;
  event.preventDefault();if(pending.has(form))return;
  const submitter=event.submitter;
  pending.add(form);
  if(submitter?.dataset.confirm){
    const accepted=await confirmAction(submitter.dataset.confirm,{title:submitter.getAttribute('aria-label')||submitter.textContent.trim()||'Confirm action',destructive:/delete|remove|reject|deactivate|disable/i.test(submitter.dataset.confirm+' '+(submitter.getAttribute('aria-label')||submitter.textContent))});
    if(!accepted||!form.isConnected){pending.delete(form);return;}
  }
  form.querySelectorAll('[data-field-error]').forEach(clearField);
  dismissToast();
  const fields=new FormData(form,submitter);
  const body=form.enctype==='multipart/form-data'?fields:new URLSearchParams(fields);
  pending.add(form);if(submitter){submitter.disabled=true;submitter.setAttribute('aria-busy','true');}
  try{
    const response=await fetch(submitter?.hasAttribute('formaction')?submitter.formAction:actionUrl(form),{method:'POST',body,credentials:'same-origin',headers:{Accept:'application/json','x-form-submit':'1','x-csrf-token':document.querySelector('meta[name=csrf-token]')?.content||''}});
    let result;
    if(response.headers.get('content-type')?.includes('application/json'))result=await response.json();
    else {
      const doc=new DOMParser().parseFromString(await response.text(),'text/html');
      result={message:doc.querySelector('.signin-alert,.error-page>p:last-of-type')?.textContent.trim()||'The form could not be submitted. Check your entries and try again.'};
    }
    if(response.ok&&result.redirect){const target=new URL(result.redirect,location.origin);if(target.origin!==location.origin)throw Error('Unexpected redirect');location.assign(target.href);return;}
    if(response.ok&&response.redirected){location.assign(response.url);return;}
    const errors=result.errors||[];
    for(const error of errors){const field=form.elements.namedItem(error.field);if(field instanceof HTMLElement)fieldError(field,error.message);}
    summary(form,errors.length?'Check the highlighted fields. Your entries have been kept.':result.message||'Check your entries and try again.');
    const first=errors.map(error=>form.elements.namedItem(error.field)).find(field=>field instanceof HTMLElement);
    if(first)fieldControl(first).focus();
  }catch{
    summary(form,'Unable to complete the request. Your entries are still here. Check your connection and whether the record was saved before trying again.');
  }finally{
    pending.delete(form);if(submitter){submitter.disabled=false;submitter.removeAttribute('aria-busy');}
  }
});
