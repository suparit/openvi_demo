/* OpenVI Custom Elements — wraps every registered widget as a drop-in HTML tag.

   <openvi-analog-meter value="230" dial-style="STEALTH_CYAN"></openvi-analog-meter>
   <openvi-rotary-knob value="3.25" static></openvi-rotary-knob>

   - Observed attributes come from the widget's registry `attributes` map.
   - Widget callbacks are re-emitted as bubbling DOM CustomEvents (registry `events` map).
   - `static` attribute: widget still animates (needle ODE etc.) but ignores the vibration bus.
   - `.widget` returns the underlying widget instance for imperative use.
   Depends on: core/registry.js, core/chassis-kernel.js */
(function (global) {
  'use strict';

  const OpenVI = global.OpenVI;
  const ZERO_DISP = Object.freeze({ dx: 0, dy: 0 });
  const ZERO_ACCEL = Object.freeze({ ax: 0, ay: 0, mag: 0 });

  function parseAttr(spec, raw) {
    if (spec.type === 'number') {
      const n = Number(raw);
      return Number.isFinite(n) ? n : undefined;
    }
    return raw;
  }

  function defineWidgetElement(def) {
    if (!def.tag || !global.customElements || customElements.get(def.tag)) return;
    const attrNames = Object.keys(def.attributes);

    class OpenVIWidgetElement extends HTMLElement {
      static get observedAttributes() { return attrNames; }

      get widget() { return this._widget || null; }

      connectedCallback() {
        this._pendingDestroy = false;
        if (this._widget) return;

        const props = {};
        attrNames.forEach((name) => {
          if (!this.hasAttribute(name)) return;
          const spec = def.attributes[name];
          const v = parseAttr(spec, this.getAttribute(name));
          if (v !== undefined) props[spec.prop] = v;
        });
        Object.entries(def.events).forEach(([option, evt]) => {
          props[option] = (...args) => {
            this.dispatchEvent(new CustomEvent(evt.name, {
              bubbles: true,
              composed: true,
              detail: evt.detail ? evt.detail(...args) : args
            }));
          };
        });

        this._host = document.createElement('div');
        this._host.className = 'openvi-element-host';
        this.appendChild(this._host);

        this._stage = global.OpenVIChassisKernel.mountShockStage(this._host, (disp, accel, dt) => {
          const w = this._widget;
          if (!w || typeof w.applyVibrationFrame !== 'function') return;
          if (this.hasAttribute('static')) w.applyVibrationFrame(ZERO_DISP, ZERO_ACCEL, dt);
          else w.applyVibrationFrame(disp, accel, dt);
        });
        if (this.hasAttribute('static')) this._stage.mountHost.style.transform = 'none';

        this._widget = new def.ctor(this._stage.mountHost, props);
        this.dispatchEvent(new CustomEvent('openvi-ready', { bubbles: true, detail: { widget: this._widget } }));
      }

      disconnectedCallback() {
        // Defer so a DOM move (disconnect + reconnect in the same task) keeps the live widget.
        this._pendingDestroy = true;
        queueMicrotask(() => {
          if (!this._pendingDestroy || this.isConnected) return;
          if (this._stage) this._stage.unmount();
          if (this._widget && typeof this._widget.destroy === 'function') this._widget.destroy();
          if (this._host) this._host.remove();
          this._widget = null;
          this._stage = null;
          this._host = null;
        });
      }

      attributeChangedCallback(name, oldVal, newVal) {
        const w = this._widget;
        if (!w || oldVal === newVal || newVal === null) return;
        const spec = def.attributes[name];
        const v = parseAttr(spec, newVal);
        if (v === undefined) return;
        if (typeof spec.apply === 'function') {
          spec.apply(w, v);
        } else {
          w[spec.prop] = v;
          w.init();
          if (typeof w.updateValue === 'function') w.updateValue(w.value);
        }
      }
    }

    customElements.define(def.tag, OpenVIWidgetElement);
  }

  OpenVI.defineWidgetElement = defineWidgetElement;
  OpenVI.onWidgetRegistered(defineWidgetElement);
})(window);
