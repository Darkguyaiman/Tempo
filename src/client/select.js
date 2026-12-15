const instances = new WeakMap();
let opened = null;
let sequence = 0;

class SearchableSelect {
  constructor(select) {
    this.select = select;
    this.labels = [...select.labels];
    this.index = -1;
    this.root = document.createElement('div');
    this.root.className = 'custom-select';
    select.before(this.root);
    this.root.append(select);
    this.trigger = document.createElement('button');
    this.trigger.type = 'button';
    this.trigger.className = 'custom-select-trigger';
    this.trigger.setAttribute('role', 'combobox');
    this.trigger.setAttribute('aria-haspopup', 'listbox');
    this.trigger.setAttribute('aria-expanded', 'false');
    const label =
      select.labels?.[0]?.querySelector('span')?.textContent.trim() || select.labels?.[0]?.childNodes[0]?.textContent.trim() || select.getAttribute('aria-label') || select.name;
    this.label = label;
    this.trigger.setAttribute('aria-label', label);
    this.caption = document.createElement('span');
    const chevron = document.createElement('animate-icons');
    chevron.setAttribute('name', 'chevron-down');
    chevron.setAttribute('size', '16');
    this.multiple = select.multiple;
    this.bulk = this.multiple && select.hasAttribute('data-select-bulk');
    if (this.bulk) this.trigger.classList.add('custom-select-trigger-bulk');
    if (this.multiple && !this.bulk) {
      this.values = document.createElement('div');
      this.values.className = 'custom-select-values';
      this.count = document.createElement('span');
      this.count.className = 'custom-select-count';
      this.count.hidden = true;
      this.trigger.classList.add('custom-select-trigger-multiple');
      this.trigger.append(this.values, this.count, chevron);
    } else {
      this.trigger.append(this.caption, chevron);
    }
    this.root.append(this.trigger);
    this.popup = document.createElement('div');
    this.popup.className = 'custom-select-popover';
    this.popup.hidden = true;
    this.search = document.createElement('input');
    this.search.type = 'search';
    this.search.className = 'custom-select-search';
    this.search.placeholder = 'Search options…';
    this.search.autocomplete = 'off';
    this.search.setAttribute('aria-label', `Search ${label}`);
    this.list = document.createElement('div');
    this.list.className = 'custom-select-list';
    this.list.id = `select-list-${++sequence}`;
    this.list.setAttribute('role', 'listbox');
    this.list.setAttribute('aria-label', label);
    if (select.multiple) this.list.setAttribute('aria-multiselectable', 'true');
    this.trigger.setAttribute('aria-controls', this.list.id);
    this.search.setAttribute('aria-controls', this.list.id);
    this.popup.append(this.search);
    if (this.bulk) {
      this.popup.classList.add('custom-select-popover-bulk');
      this.search.placeholder = 'Find a location';
      const actions = document.createElement('div');
      actions.className = 'custom-select-bulk-actions';
      for (const [label, selected] of [
        ['Select all', true],
        ['Deselect all', false],
      ]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'custom-select-bulk-action';
        button.textContent = label;
        button.addEventListener('click', () => {
          for (const option of select.options) option.selected = selected;
          select.dispatchEvent(new Event('change', { bubbles: true }));
        });
        actions.append(button);
      }
      this.popup.append(actions);
      this.popup.addEventListener('focusout', (event) => {
        if (!this.popup.contains(event.relatedTarget)) this.close();
      });
    }
    this.popup.append(this.list);
    this.dialog = select.closest('dialog');
    (this.dialog || document.body).append(this.popup);
    this.select.classList.add('native-select-enhanced');
    this.select.tabIndex = -1;
    this.select.setAttribute('aria-hidden', 'true');
    this.onLabelClick = (event) => {
      const control = event.target.closest('button, a, input, textarea, select');
      if (control && control !== this.select) return;
      event.preventDefault();
      this.open();
    };
    for (const label of this.labels) label.addEventListener('click', this.onLabelClick);
    this.trigger.addEventListener('click', () => (this.popup.hidden ? this.open() : this.close()));
    this.trigger.addEventListener('keydown', (event) => {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
        event.preventDefault();
        this.open();
      } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
        this.open();
        this.search.value = event.key;
        this.render();
      }
    });
    this.search.addEventListener('input', () => this.render());
    this.popup.addEventListener('keydown', (event) => this.keydown(event));
    this.popup.addEventListener('mousedown', (event) => event.stopPropagation());
    this.select.addEventListener('change', () => this.sync());
    this.select.addEventListener('invalid', (event) => {
      event.preventDefault();
      this.trigger.focus();
      this.trigger.setAttribute('aria-invalid', 'true');
    });
    this.observer = new MutationObserver(() => this.sync());
    this.observer.observe(select, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'selected', 'hidden'],
    });
    this.sync();
  }
  sync() {
    for (const option of this.select.options) {
      const text = option.textContent;
      const label = text.replace(/^(\s*)(\S)/u, (_, space, first) => space + first.toLocaleUpperCase());
      if (label !== text) {
        // An option without a value attribute derives its submitted value from its text.
        option.value = option.value;
        option.textContent = label;
      }
    }
    const selected = [...this.select.selectedOptions].filter((o) => o.value);
    if (this.bulk) {
      this.caption.textContent = `Locations · ${selected.length} of ${this.select.options.length}`;
      this.trigger.setAttribute('aria-label', `${this.label}: ${this.caption.textContent}`);
    } else if (this.multiple) {
      this.values.replaceChildren();
      if (!selected.length) {
        const placeholder = document.createElement('span');
        placeholder.className = 'custom-select-placeholder';
        placeholder.textContent = 'Select options';
        this.values.append(placeholder);
        this.count.hidden = true;
      } else {
        this.count.hidden = false;
        this.count.textContent = String(selected.length);
        this.count.setAttribute('aria-label', `${selected.length} selected`);
        for (const option of selected) {
          const chip = document.createElement('span');
          chip.className = 'custom-select-chip';
          const label = document.createElement('span');
          label.className = 'custom-select-chip-label';
          label.textContent = option.textContent;
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'custom-select-chip-remove';
          remove.setAttribute('aria-label', `Remove ${option.textContent}`);
          remove.textContent = '×';
          remove.addEventListener('click', (event) => {
            event.stopPropagation();
            option.selected = false;
            this.select.dispatchEvent(new Event('input', { bubbles: true }));
    this.select.dispatchEvent(new Event('change', { bubbles: true }));
          });
          chip.append(label, remove);
          this.values.append(chip);
        }
      }
      this.trigger.setAttribute(
        'aria-label',
        `${this.label}: ${selected.map((o) => o.textContent).join(', ') || 'None selected'}`,
      );
    } else {
      this.caption.textContent = selected.length
        ? selected.map((o) => o.textContent).join(', ')
        : this.select.options[0]?.textContent || 'Select options';
      this.trigger.setAttribute('aria-label', `${this.label}: ${this.caption.textContent}`);
    }
    this.trigger.disabled = this.select.disabled;
    this.trigger.removeAttribute('aria-invalid');
    if (!this.popup.hidden) this.render();
  }
  open() {
    if (this.select.disabled) return;
    opened?.close(false);
    opened = this;
    this.search.value = '';
    this.popup.hidden = false;
    this.trigger.setAttribute('aria-expanded', 'true');
    this.position();
    this.render();
    this.position();
    this.search.focus();
  }
  position() {
    const rect = this.trigger.getBoundingClientRect();
    const width = Math.min(Math.max(rect.width, this.bulk ? 300 : 220), window.innerWidth - 24);
    this.popup.style.width = `${width}px`;
    this.popup.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))}px`;
    const height = Math.min(this.popup.scrollHeight, this.bulk ? 345 : 300);
    const top =
      rect.bottom + height + 8 > innerHeight && rect.top > height
        ? rect.top - height - 5
        : rect.bottom + 5;
    this.popup.style.top = `${Math.max(12, Math.min(top, innerHeight - height - 12))}px`;
  }
  close(focus = false) {
    this.popup.hidden = true;
    this.trigger.setAttribute('aria-expanded', 'false');
    this.search.removeAttribute('aria-activedescendant');
    if (opened === this) opened = null;
    if (focus) this.trigger.focus();
  }
  render() {
    const q = this.search.value.toLowerCase();
    this.list.replaceChildren();
    this.options = [...this.select.options].filter(
      (option) =>
        !option.disabled &&
        !option.hidden &&
        !option.parentElement.disabled &&
        option.textContent.toLowerCase().includes(q),
    );
    if (this.select.multiple) this.options = this.options.filter((o) => o.value);
    this.nodes = this.options.map((option, index) => {
      const node = document.createElement('div');
      node.className = 'custom-option';
      node.id = `${this.list.id}-${index}`;
      node.setAttribute('role', 'option');
      node.setAttribute('aria-selected', String(option.selected));
      node.textContent = option.textContent;
      if (this.bulk) {
        const check = document.createElement('animate-icons');
        check.setAttribute('name', 'check');
        check.setAttribute('size', '12');
        check.setAttribute('aria-hidden', 'true');
        check.className = 'custom-select-option-check';
        node.prepend(check);
        node.addEventListener('mousedown', (event) => event.preventDefault());
      }
      node.addEventListener('click', () => this.choose(index));
      this.list.append(node);
      return node;
    });
    if (!this.nodes.length) {
      const empty = document.createElement('p');
      empty.className = 'custom-option-empty';
      empty.textContent = 'No matching options';
      this.list.append(empty);
    }
    this.highlight(this.options.findIndex((o) => o.selected));
  }
  highlight(index) {
    this.index = this.nodes.length ? Math.max(0, Math.min(index, this.nodes.length - 1)) : -1;
    this.nodes.forEach((node, i) => node.classList.toggle('is-focused', i === this.index));
    if (this.index >= 0) {
      const node = this.nodes[this.index];
      this.search.setAttribute('aria-activedescendant', node.id);
      const top = node.offsetTop - this.list.offsetTop,
        bottom = top + node.offsetHeight;
      if (top < this.list.scrollTop) this.list.scrollTop = top;
      else if (bottom > this.list.scrollTop + this.list.clientHeight)
        this.list.scrollTop = bottom - this.list.clientHeight;
    }
  }
  choose(index) {
    const option = this.options[index];
    if (!option) return;
    if (this.select.multiple) option.selected = !option.selected;
    else this.select.value = option.value;
    this.select.dispatchEvent(new Event('input', { bubbles: true }));
    this.select.dispatchEvent(new Event('change', { bubbles: true }));
    if (this.select.multiple) {
      this.render();
      this.search.focus();
    } else this.close(true);
  }
  keydown(event) {
    if (this.bulk && event.target !== this.search && event.key !== 'Escape') return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.highlight(this.index + (event.key === 'ArrowDown' ? 1 : -1));
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      this.choose(this.index);
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close(true);
    }
    if (event.key === 'Tab' && !this.bulk) this.close();
    if (event.key === 'Home' && event.ctrlKey) {
      event.preventDefault();
      this.highlight(0);
    }
    if (event.key === 'End' && event.ctrlKey) {
      event.preventDefault();
      this.highlight(this.nodes.length - 1);
    }
  }
  destroy() {
    this.close();
    for (const label of this.labels) label.removeEventListener('click', this.onLabelClick);
    this.observer.disconnect();
    this.popup.remove();
    this.root.before(this.select);
    this.root.remove();
    this.select.classList.remove('native-select-enhanced');
    this.select.removeAttribute('aria-hidden');
    this.select.removeAttribute('tabindex');
    instances.delete(this.select);
  }
}
export function enhanceSelects(root = document) {
  root.querySelectorAll('select[data-custom-select]').forEach((select) => {
    if (!instances.has(select)) instances.set(select, new SearchableSelect(select));
  });
}
export function destroySelects(root) {
  root.querySelectorAll('select').forEach((select) => instances.get(select)?.destroy());
}
document.addEventListener('pointerdown', (event) => {
  if (opened && !opened.root.contains(event.target) && !opened.popup.contains(event.target))
    opened.close();
});
document.addEventListener(
  'close',
  (event) => {
    if (opened?.dialog === event.target) opened.close();
  },
  true,
);
window.addEventListener('resize', () => opened?.position());
document.addEventListener(
  'scroll',
  (event) => {
    if (opened && !opened.popup.contains(event.target)) opened.position();
  },
  true,
);
