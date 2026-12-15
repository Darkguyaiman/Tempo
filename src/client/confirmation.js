const dialog = document.createElement('dialog');
dialog.className = 'confirmation-modal';
dialog.setAttribute('role', 'alertdialog');
dialog.setAttribute('aria-labelledby', 'confirmation-title');
dialog.setAttribute('aria-describedby', 'confirmation-description');
dialog.innerHTML = '<div class="confirmation-content"><h2 id="confirmation-title"></h2><p id="confirmation-description"></p></div><div class="confirmation-actions"><button type="button" class="button" data-confirm-cancel autofocus>Cancel</button><button type="button" class="button button-primary" data-confirm-accept>Confirm</button></div>';
document.body.append(dialog);
let settle;
function finish(accepted) {
 const resolve = settle;
 settle = null;
 if (dialog.open) dialog.close();
 resolve?.(accepted);
}
dialog.querySelector('[data-confirm-cancel]').addEventListener('click', () => finish(false));
dialog.querySelector('[data-confirm-accept]').addEventListener('click', () => finish(true));
dialog.addEventListener('cancel', event => { event.preventDefault(); finish(false); });
dialog.addEventListener('keydown', event => {
 if(event.key !== 'Tab') return;
 const first=dialog.querySelector('[data-confirm-cancel]');
 const last=dialog.querySelector('[data-confirm-accept]');
 if(event.shiftKey && document.activeElement===first){event.preventDefault();last.focus();}
 else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first.focus();}
});
dialog.addEventListener('close', () => { if (!dialog.open) finish(false); });

export function confirmAction(message, {title = 'Confirm action', destructive = false} = {}) {
 if (settle) return Promise.resolve(false);
 dialog.querySelector('h2').textContent = title;
 dialog.querySelector('p').textContent = message;
 dialog.querySelector('[data-confirm-accept]').className = 'button ' + (destructive ? 'button-danger' : 'button-primary');
 const origin = document.activeElement;
 return new Promise(resolve => {
  settle = accepted => {
   if (origin?.isConnected && !origin.disabled) origin.focus({preventScroll:true});
   resolve(accepted);
  };
  dialog.showModal();
 });
}
