import { h } from '../shared/util';

export class Toast {
  private el: HTMLElement;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(root: ParentNode) {
    this.el = h('div', 'pt-toast');
    this.el.setAttribute('role', 'status');
    this.el.setAttribute('aria-live', 'polite');
    root.appendChild(this.el);
  }

  show(message: string, ms = 1800): void {
    this.el.textContent = message;
    this.el.classList.add('is-visible');
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.el.classList.remove('is-visible');
      this.timer = null;
    }, ms);
  }
}
