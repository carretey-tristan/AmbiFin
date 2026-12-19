export class StatusToast {
  constructor() {
    this._el = null;
    this._timer = 0;
  }

  _ensureElement() {
    if (this._el || !document.body) return;
    this._el = document.createElement('div');
    this._el.id = 'ja-toast';
    this._el.setAttribute('role', 'status');
    this._el.setAttribute('aria-live', 'polite');
    this._el.hidden = true;
    document.body.appendChild(this._el);
  }

  _moveToFullscreen() {
    if (!this._el) return;
    const fs = document.fullscreenElement;
    const target = fs && fs.tagName !== 'VIDEO' ? fs : document.body;
    if (target && this._el.parentElement !== target) {
      target.appendChild(this._el);
    }
  }

  show(message, durationMs = 1700) {
    this._ensureElement();
    if (!this._el) return;
    this._moveToFullscreen();
    this._el.textContent = message;
    this._el.hidden = false;
    this._el.classList.add('ja-toast-visible');

    window.clearTimeout(this._timer);
    this._timer = window.setTimeout(() => {
      if (!this._el) return;
      this._el.classList.remove('ja-toast-visible');
      this._el.hidden = true;
    }, durationMs);
  }

  destroy() {
    window.clearTimeout(this._timer);
    this._timer = 0;
    this._el?.remove();
    this._el = null;
  }
}
