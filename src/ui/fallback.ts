import { h } from '../shared/util';

/** Manual copy dialog shown when every automatic clipboard path fails. */
export class ClipboardFallback {
  private el: HTMLDivElement;
  private ta: HTMLTextAreaElement;

  constructor(root: ParentNode) {
    this.el = h('div', 'pt-fallback');
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.setAttribute('aria-label', '手动复制');

    const box = h('div', 'pt-fallback-box');
    const title = h(
      'div',
      'pt-fallback-title',
      '自动复制没有成功。请长按下面的文本全选并复制：',
    );
    this.ta = h('textarea', 'pt-fallback-ta');
    this.ta.setAttribute('readonly', '');
    this.ta.setAttribute('spellcheck', 'false');
    const actions = h('div', 'pt-fallback-actions');
    const selectBtn = h('button', 'pt-btn pt-btn--primary', '全选文本');
    selectBtn.type = 'button';
    selectBtn.style.flex = '0 0 auto';
    selectBtn.style.padding = '0 16px';
    selectBtn.style.marginRight = '8px';
    const closeBtn = h('button', 'pt-btn pt-btn--spaced', '关闭');
    closeBtn.type = 'button';
    actions.appendChild(selectBtn);
    actions.appendChild(closeBtn);
    box.appendChild(title);
    box.appendChild(this.ta);
    box.appendChild(actions);
    this.el.appendChild(box);
    root.appendChild(this.el);

    selectBtn.addEventListener('click', () => {
      this.ta.focus();
      this.ta.select();
      try {
        this.ta.setSelectionRange(0, this.ta.value.length);
      } catch {
        /* ignore */
      }
    });
    closeBtn.addEventListener('click', () => this.hide());
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.hide();
    });
  }

  show(text: string): void {
    this.ta.value = text;
    this.el.classList.add('is-open');
    setTimeout(() => {
      try {
        this.ta.focus();
        this.ta.select();
        this.ta.setSelectionRange(0, this.ta.value.length);
      } catch {
        /* ignore */
      }
    }, 60);
  }

  hide(): void {
    this.el.classList.remove('is-open');
  }
}
