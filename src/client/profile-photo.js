import { showToast } from './toast.js';
import { gaze } from 'blobatar/gaze';

// When the account has no uploaded photo, /account/photo returns its Blobatar as SVG.
// Inline it so the eyes can follow the pointer.
async function mountAvatars() {
  const images = [...document.querySelectorAll('img[data-account-avatar]')];
  if (!images.length) return;
  const response = await fetch('/account/photo', { headers: { Accept: 'image/svg+xml' }, credentials: 'same-origin' });
  if (!response.ok || !response.headers.get('content-type')?.includes('image/svg+xml')) return;
  // Only our authenticated, server-generated Blobatar response becomes inline SVG.
  const svg = new DOMParser().parseFromString(await response.text(), 'image/svg+xml').documentElement;
  if (svg.localName !== 'svg') return;
  for (const image of images) {
    const avatar = document.importNode(svg, true);
    if (image.alt) { avatar.setAttribute('role', 'img'); avatar.setAttribute('aria-label', image.alt); }
    else avatar.setAttribute('aria-hidden', 'true');
    avatar.setAttribute('data-blobatar', '');
    const eyes = avatar.lastElementChild;
    if (eyes?.localName !== 'g') continue;
    eyes.setAttribute('data-blobatar-eyes', '');
    image.hidden = true;
    image.after(avatar);
    gaze(avatar, { target: 'pointer' });
  }
}
mountAvatars().catch(() => {});

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 5 * 1024 * 1024;
const formatSize = bytes => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

document.querySelectorAll('[data-profile-photo]').forEach(form => {
  const input = form.elements.photo;
  const status = form.querySelector('[role=status]');
  const preview = form.querySelector('.profile-photo-preview');
  const note = form.querySelector('[data-photo-note]');
  const idle = form.querySelector('[data-photo-idle]');
  const pending = form.querySelector('[data-photo-pending]');
  const choose = form.querySelector('[data-photo-choose]');
  const submit = pending.querySelector('button[type=submit]');
  const idleNote = note.textContent;

  // Idle and pending button sets share one spot; only one is interactive at a time.
  function setPending(on) {
    form.classList.toggle('is-pending', on);
    idle.inert = on;
    pending.inert = !on;
  }

  function reset() {
    input.value = '';
    setPending(false);
    note.textContent = idleNote;
    status.textContent = '';
  }

  function use(file) {
    if (!file) return;
    if (!TYPES.includes(file.type)) { reset(); showToast({ title: 'Choose a JPG, PNG or WebP picture.', type: 'error' }); return; }
    if (file.size > MAX_BYTES) { reset(); showToast({ title: 'Choose a picture up to 5 MB.', type: 'error' }); return; }
    // A data: URL, because the content security policy does not allow blob: images.
    const reader = new FileReader();
    reader.onload = () => {
      if (input.files[0] !== file) return;
      preview.src = reader.result;
      preview.alt = 'Preview of your new profile picture';
      note.textContent = `New photo, ${formatSize(file.size)}. Not saved yet.`;
      setPending(true);
      submit.focus({ preventScroll: true, focusVisible: false });
    };
    reader.readAsDataURL(file);
  }

  choose.addEventListener('click', () => input.click());
  input.addEventListener('change', () => use(input.files[0]));
  form.querySelector('[data-photo-cancel]').addEventListener('click', () => { reset(); choose.focus({ preventScroll: true }); });

  // Drop a picture anywhere on the row.
  let depth = 0;
  form.addEventListener('dragenter', event => { if ([...event.dataTransfer.types].includes('Files')) { depth++; form.classList.add('is-dragging'); } });
  form.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; form.classList.remove('is-dragging'); } });
  form.addEventListener('dragover', event => { if ([...event.dataTransfer.types].includes('Files')) event.preventDefault(); });
  form.addEventListener('drop', event => {
    event.preventDefault();
    depth = 0; form.classList.remove('is-dragging');
    const file = event.dataTransfer.files[0];
    if (!file) return;
    const transfer = new DataTransfer(); transfer.items.add(file); input.files = transfer.files;
    use(file);
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!input.files[0]) { input.click(); return; }
    submit.disabled = true; submit.setAttribute('aria-busy', 'true'); submit.textContent = 'Saving…'; status.textContent = 'Saving photo';
    try {
      const response = await fetch(form.action, {
        method: 'POST', body: new FormData(form), credentials: 'same-origin',
        headers: { Accept: 'application/json', 'x-form-submit': '1', 'x-csrf-token': document.querySelector('meta[name=csrf-token]').content },
      });
      const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : {};
      if (response.ok && data.redirect) { location.assign(data.redirect); return; }
      showToast({ title: data.message || 'Photo could not be saved. Reload and try again.', type: 'error' });
    } catch {
      showToast({ title: 'Photo could not be saved. Check your connection and try again.', type: 'error' });
    }
    submit.disabled = false; submit.removeAttribute('aria-busy'); submit.textContent = 'Save photo'; status.textContent = '';
  });
});
