import { showToast } from './toast.js';

// Register the service worker so browsers treat the app as installable and can show the offline page.
if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {}); });
}

// The browser's install event is single-use and shared by every install action.
const buttons = [...document.querySelectorAll('[data-install-app]')];
const help = document.getElementById('install-help');
if (buttons.length && help) {
  const appName = document.querySelector('meta[name="application-name"]')?.content || 'the app';
  const message = help.querySelector('[data-install-message]');
  const steps = help.querySelector('[data-install-steps]');
  const retry = help.querySelector('[data-install-retry]');
  const displayMode = matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)');
  let deferredPrompt;
  let installed = false;
  let pending = false;
  let activeButton;

  const agent = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(agent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const iosSafari = ios && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(agent);
  const android = /Android/.test(agent);
  const macSafari = !ios && /Safari/.test(agent) && !/Chrome|Chromium|Edg|OPR/.test(agent);

  function update() {
    const hidden = installed || displayMode.matches || navigator.standalone === true;
    for (const button of buttons) {
      button.hidden = hidden;
      button.disabled = pending;
      button.setAttribute('aria-busy', String(pending));
      const container = button.closest('[data-install-container]');
      if (container) container.hidden = hidden;
    }
    retry.disabled = pending;
    retry.hidden = !deferredPrompt;
    if (hidden && help.matches(':popover-open')) help.hidePopover();
  }

  // Returns an intro sentence and the numbered steps for this device.
  function instructions() {
    if (!window.isSecureContext) return [`Open ${appName} using its HTTPS address to install it. Installing also works on localhost during development.`, []];
    if (iosSafari) return [`Add ${appName} to your Home Screen to open it full screen, like an app:`, ['Tap the Share button in Safari’s toolbar (the square with an arrow).', 'Scroll down and tap Add to Home Screen.', 'Tap Add. The app icon appears on your Home Screen.']];
    if (ios) return [`On iPhone and iPad, apps are installed from Safari:`, ['Open this page in Safari.', 'Tap Share, then Add to Home Screen.', 'Tap Add.']];
    if (android && deferredPrompt) return [`Install ${appName} on this device. It opens in its own window and appears with your other apps.`, []];
    if (android) return [`Install ${appName} from your browser menu:`, ['Tap the ⋮ menu in the top corner of Chrome.', 'Tap Install app or Add to Home screen.', 'Tap Install to confirm.']];
    if (macSafari) return ['In Safari on Mac:', ['Open the File menu.', 'Choose Add to Dock.']];
    if (deferredPrompt) return [`Install ${appName} on this computer. It opens in its own window and can be pinned to your taskbar or dock.`, []];
    return ['In Chrome or Edge:', ['Click the install icon at the right of the address bar, or open the browser menu.', 'Choose Install app (in Edge: Apps, then Install this site as an app).']];
  }

  function positionHelp() {
    if (!activeButton) return;
    const bounds = activeButton.getBoundingClientRect();
    const { clientWidth: width, clientHeight: height } = document.documentElement;
    const gutter = 12;
    const helpWidth = Math.min(340, width - gutter * 2);
    const sidebar = activeButton.closest('.sidebar');
    const right = sidebar?.getBoundingClientRect().right + 8;
    const beside = width > 850 && sidebar && right + helpWidth <= width - gutter;
    Object.assign(help.style, {
      width: `${helpWidth}px`,
      maxHeight: `${height - gutter * 2}px`,
      left: `${Math.max(gutter, Math.min(beside ? right : bounds.left, width - helpWidth - gutter))}px`,
      bottom: 'auto',
      right: 'auto',
    });
    const helpHeight = help.offsetHeight;
    const top = beside ? bounds.bottom - helpHeight : bounds.top - helpHeight - 8;
    help.style.top = `${Math.max(gutter, Math.min(top, height - helpHeight - gutter))}px`;
  }

  function showHelp() {
    const [intro, list] = instructions();
    message.textContent = intro;
    steps.replaceChildren(...list.map(text => Object.assign(document.createElement('li'), { textContent: text })));
    steps.hidden = !list.length;
    retry.hidden = !deferredPrompt;
    help.showPopover();
    positionHelp();
    help.querySelector('[popovertargetaction="hide"]').focus({ preventScroll: true });
    activeButton?.setAttribute('aria-expanded', 'true');
  }

  async function install(button) {
    if (pending || button.hidden) return;
    activeButton = button;
    if (!deferredPrompt) { showHelp(); return; }
    const prompt = deferredPrompt;
    deferredPrompt = undefined;
    pending = true;
    update();
    if (help.matches(':popover-open')) help.hidePopover();
    try {
      // Called straight from the click so the browser keeps the user activation.
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') installed = true;
      else showToast({ title: 'Installation cancelled', description: 'You can install later from your browser menu.', type: 'info' });
    } catch {
      showToast({ title: 'Could not open installation', description: 'Try your browser’s install option, or reload this page and try again.', type: 'error' });
      if (!installed) showHelp();
    } finally {
      pending = false;
      update();
    }
  }

  window.addEventListener('beforeinstallprompt', event => {
    if (!window.isSecureContext || installed || displayMode.matches || navigator.standalone === true) return;
    event.preventDefault();
    deferredPrompt = event;
    update();
    if (help.matches(':popover-open')) positionHelp();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferredPrompt = undefined;
    update();
    showToast({ title: 'App installed', description: `Open ${appName} from your device’s apps.`, type: 'success' });
  });
  displayMode.addEventListener('change', update);
  window.addEventListener('pageshow', update);
  window.addEventListener('resize', () => { if (help.matches(':popover-open')) positionHelp(); });
  window.addEventListener('scroll', () => { if (help.matches(':popover-open')) positionHelp(); }, { capture: true, passive: true });
  document.querySelector('[data-collapse-sidebar]')?.addEventListener('click', () => { if (help.matches(':popover-open')) help.hidePopover(); });
  help.addEventListener('toggle', event => {
    const open = event.newState === 'open';
    for (const button of buttons) button.setAttribute('aria-expanded', String(open && button === activeButton));
    if (open) positionHelp();
    else if (help.contains(document.activeElement) || document.activeElement === document.body) activeButton?.focus({ preventScroll: true });
  });
  for (const button of buttons) button.addEventListener('click', () => install(button));
  retry.addEventListener('click', () => install(activeButton));
  update();
}
