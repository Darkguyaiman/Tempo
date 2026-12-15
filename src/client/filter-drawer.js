export function setupFilterDrawers(root, signal) {
  for (const [index, form] of [...root.querySelectorAll('form.records-filters')].entries()) {
    const clear = form.querySelector('[data-clear-filters]');
    const fields = form.querySelector('.filter-fields');
    const row = form.querySelector('.filter-search-row');
    let trigger;
    const update = () => {
      const active = (control) => {
        if (!control.name || control.type === 'hidden') return false;
        const baseline = control.name === 'period' ? new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Singapore',year:'numeric',month:'2-digit'}).format(new Date()).slice(0,7) : control.name === 'span' ? '1' : '';
        return control.value.trim() !== baseline;
      };
      const controls = [...form.querySelectorAll('input[name], select[name]')];
      if (clear) clear.hidden = !controls.some(active);
      if (trigger) {
        const count = [...fields.querySelectorAll('input[name], select[name]')].filter(
          active,
        ).length;
        trigger.querySelector('span').textContent = count ? `Filters (${count})` : 'Filters';
      }
    };
    if (fields && row) {
      const dialog = document.createElement('dialog');
      dialog.className = 'records-filter-drawer';
      dialog.id = `records-filters-${index}`;
      dialog.setAttribute('aria-labelledby', `${dialog.id}-title`);
      dialog.innerHTML = `<div class="filter-drawer-layout">
        <header class="filter-drawer-header">
          <h2 id="${dialog.id}-title">Filters</h2>
          <button type="button" class="icon-button" data-close-filters aria-label="Close filters"><animate-icons name="x" size="20" aria-hidden="true"></animate-icons></button>
        </header>
        <footer class="filter-drawer-actions">
          <button type="button" class="button" data-close-filters>Cancel</button>
          <button type="submit" class="button button-primary">Apply filters</button>
        </footer>
      </div>`;
      dialog.querySelector('footer').before(fields);
      form.append(dialog);
      trigger = row.querySelector('[data-table-filter-trigger]') || document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'button';
      trigger.setAttribute('aria-haspopup', 'dialog');
      trigger.setAttribute('aria-controls', dialog.id);
      trigger.innerHTML =
        '<animate-icons name="sliders-horizontal" size="18" aria-hidden="true"></animate-icons><span>Filters</span>';
      const toolbarHost = form.hasAttribute('data-move-filter-toolbar')
        ? document.querySelector('[data-filter-toolbar-host]')
        : null;
      if (toolbarHost) {
        form.classList.add('filter-bar-toolbar-host');
        if (clear) toolbarHost.insertBefore(clear, toolbarHost.firstChild);
        toolbarHost.insertBefore(trigger, toolbarHost.firstChild);
        row.hidden = true;
      } else {
        const exportControl = row.querySelector('.export-control');
        if (exportControl) exportControl.before(trigger);
        else row.append(trigger);
        for (const link of form.querySelectorAll('[data-filter-toolbar]')) row.append(link);
      }
      let draft;
      let closing = false;
      let committing = false;
      let closeTimer;
      let finishClose;
      const closeDrawer = (afterClose) => {
        if (!dialog.open || closing) return;
        closing = true;
        dialog.classList.add('is-closing');
        finishClose = () => {
          clearTimeout(closeTimer);
          dialog.removeEventListener('animationend', onCloseAnimation);
          dialog.close();
          dialog.classList.remove('is-closing');
          closing = false;
          afterClose?.();
        };
        const onCloseAnimation = (event) => {
          if (event.target === dialog && event.animationName === 'filter-drawer-out') finishClose();
        };
        dialog.addEventListener('animationend', onCloseAnimation, { signal });
        // Also finish when animations are disabled or the browser skips animation events.
        closeTimer = setTimeout(
          finishClose,
          matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240,
        );
      };
      trigger.addEventListener(
        'click',
        () => {
          if (closing || dialog.open) return;
          committing = false;
          draft = [...fields.querySelectorAll('input[name], select[name]')].map((control) => [
            control,
            control.value,
          ]);
          fields.scrollTop = 0;
          dialog.showModal();
        },
        { signal },
      );
      // Cancel and Escape discard edits; only Apply filters submits the draft.
      dialog.addEventListener(
        'close',
        () => {
          if (committing) return;
          for (const [control, value] of draft || []) {
            control.value = value;
            control.dispatchEvent(new Event('change', { bubbles: true }));
          }
        },
        { signal },
      );
      for (const close of dialog.querySelectorAll('[data-close-filters]')) {
        close.addEventListener('click', () => closeDrawer(), { signal });
      }
      dialog.addEventListener(
        'cancel',
        (event) => {
          event.preventDefault();
          closeDrawer();
        },
        { signal },
      );
      form.addEventListener(
        'submit',
        (event) => {
          if (!dialog.open) return;
          event.preventDefault();
          if (closing) return;
          committing = true;
          closeDrawer(() => form.requestSubmit(event.submitter));
        },
        { signal },
      );
      dialog.addEventListener(
        'click',
        (event) => {
          const bounds = dialog.getBoundingClientRect();
          if (
            event.target === dialog &&
            (event.clientX < bounds.left ||
              event.clientX > bounds.right ||
              event.clientY < bounds.top ||
              event.clientY > bounds.bottom)
          )
            closeDrawer();
        },
        { signal },
      );
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(closeTimer);
          if (dialog.open) dialog.close();
        },
        { once: true },
      );
    }
    form.addEventListener('input', update, { signal });
    form.addEventListener('change', update, { signal });
    update();
  }
}
