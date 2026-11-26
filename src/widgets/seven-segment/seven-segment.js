/* OpenVI7SegmentDisplay v1.0.3 (DG-2026-079) — slanted 7-segment LED readout with 3-layer bloom.
   Depends on: core/registry.js, core/chassis-kernel.js, core/light-bus.js */
(function (global) {
  'use strict';

  // -----------------------------------------------------------------------
  // WIDGET 1: OpenVI7SegmentDisplay (v1.0.3)
  // -----------------------------------------------------------------------
  const LED_BLOOM_SVG = `
    <svg width="0" height="0" style="position:absolute;pointer-events:none">
      <defs>
        <filter id="openvi-led-bloom" x="-35%" y="-35%" width="170%" height="170%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="1.25" result="blurNear"/>
          <feGaussianBlur in="SourceGraphic" stdDeviation="2.9" result="blurFar"/>
          <feComponentTransfer in="blurFar" result="softFar">
            <feFuncA type="linear" slope="0.52"/>
          </feComponentTransfer>
          <feMerge>
            <feMergeNode in="softFar"/>
            <feMergeNode in="blurNear"/>
            <feMergeNode in="SourceGraphic"/>
          </feMerge>
        </filter>
        <filter id="openvi-dp-bloom" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="1.6" result="dpNear"/>
          <feGaussianBlur in="SourceGraphic" stdDeviation="3.8" result="dpFar"/>
          <feMerge>
            <feMergeNode in="dpFar"/>
            <feMergeNode in="dpNear"/>
            <feMergeNode in="SourceGraphic"/>
          </feMerge>
        </filter>
      </defs>
    </svg>
  `;

  function buildSlantedSegPolygons() {
    const shear = (x, y) => `${(x + (62 - y) * 0.1228).toFixed(2)},${y.toFixed(2)}`;
    const hSeg = (x1, x2, y, gap, h) => [
      shear(x1 + gap, y), shear(x1 + gap + h, y - h), shear(x2 - gap - h, y - h),
      shear(x2 - gap, y), shear(x2 - gap - h, y + h), shear(x1 + gap + h, y + h)
    ].join(' ');
    const vSeg = (x, y1, y2, gap, h) => [
      shear(x, y1 + gap), shear(x + h, y1 + gap + h), shear(x + h, y2 - gap - h),
      shear(x, y2 - gap), shear(x - h, y2 - gap - h), shear(x - h, y1 + gap + h)
    ].join(' ');
    const xL = 5.5, xR = 29.5, yT = 6.0, yM = 34.0, yB = 62.0;
    return {
      outer: {
        a: hSeg(xL, xR, yT, 1.25, 2.45), b: vSeg(xR, yT, yM, 1.25, 2.45),
        c: vSeg(xR, yM, yB, 1.25, 2.45), d: hSeg(xL, xR, yB, 1.25, 2.45),
        e: vSeg(xL, yM, yB, 1.25, 2.45), f: vSeg(xL, yT, yM, 1.25, 2.45),
        g: hSeg(xL, xR, yM, 1.25, 2.45)
      },
      core: {
        a: hSeg(xL, xR, yT, 3.4, 0.95), b: vSeg(xR, yT, yM, 3.4, 0.95),
        c: vSeg(xR, yM, yB, 3.4, 0.95), d: hSeg(xL, xR, yB, 3.4, 0.95),
        e: vSeg(xL, yM, yB, 3.4, 0.95), f: vSeg(xL, yT, yM, 3.4, 0.95),
        g: hSeg(xL, xR, yM, 3.4, 0.95)
      },
      dp: { cx: '37.80', cy: '60.40' }
    };
  }
  const SEG_GEOM = buildSlantedSegPolygons();

  class OpenVI7SegmentDigit {
    constructor(color = 'green', digitWidthPx = 46, dpScale = 1.48) {
      const palette = {
        red:   { off: '#2c090d', glow: '#ff2424', core: '#fff3f3' },
        green: { off: '#082a12', glow: '#18ff62', core: '#eafff2' },
        amber: { off: '#2b1804', glow: '#ff9a14', core: '#fff9ee' },
        blue:  { off: '#051f33', glow: '#24b6ff', core: '#f0f9ff' },
        cyan:  { off: '#072726', glow: '#00ebd4', core: '#edfffe' }
      };
      this.segmentColors = palette[color] || palette.green;
      this.digitWidthPx = digitWidthPx;
      this.dpScale = dpScale;
      this.segments = {};
      this.domElement = this.createDOM();
      this.cacheElements();
    }

    createDOM() {
      if (!document.getElementById('openvi-dp-bloom')) {
        const c = document.createElement('div');
        c.innerHTML = LED_BLOOM_SVG.trim();
        document.body.appendChild(c.firstElementChild);
      }
      const w = document.createElement('div');
      w.style.display = 'inline-block';
      w.style.width = `${this.digitWidthPx}px`;
      w.style.aspectRatio = '47 / 68';
      w.style.margin = '0 3.5px';

      const rOuter = (2.6 * this.dpScale).toFixed(2);
      const rHalo = (3.55 * this.dpScale).toFixed(2);
      const rCore = (1.52 * this.dpScale).toFixed(2);

      const polys = ['a','b','c','d','e','f','g'].map((id) => `
        <polygon data-ghost="${id}" points="${SEG_GEOM.outer[id]}" />
        <polygon data-glow="${id}" points="${SEG_GEOM.outer[id]}" style="display:none" />
        <polygon data-core="${id}" points="${SEG_GEOM.core[id]}" style="display:none" />
      `).join('');

      w.innerHTML = `
        <svg viewBox="0 0 47 68" width="100%" height="100%" style="display:block;overflow:visible">
          <g style="stroke:none;fill-rule:evenodd;">
            ${polys}
            <circle data-dp-ghost="1" cx="${SEG_GEOM.dp.cx}" cy="${SEG_GEOM.dp.cy}" r="${rOuter}" />
            <circle data-dp-halo="1" cx="${SEG_GEOM.dp.cx}" cy="${SEG_GEOM.dp.cy}" r="${rHalo}" style="display:none" />
            <circle data-dp-glow="1" cx="${SEG_GEOM.dp.cx}" cy="${SEG_GEOM.dp.cy}" r="${rOuter}" style="display:none" />
            <circle data-dp-core="1" cx="${SEG_GEOM.dp.cx}" cy="${SEG_GEOM.dp.cy}" r="${rCore}" style="display:none" />
          </g>
        </svg>
      `;
      return w;
    }

    cacheElements() {
      for (const id of ['a','b','c','d','e','f','g']) {
        const ghost = this.domElement.querySelector(`[data-ghost="${id}"]`);
        const glow = this.domElement.querySelector(`[data-glow="${id}"]`);
        const core = this.domElement.querySelector(`[data-core="${id}"]`);
        ghost.style.fill = this.segmentColors.off;
        ghost.style.opacity = '0.58';
        glow.style.fill = this.segmentColors.glow;
        glow.style.filter = 'url(#openvi-led-bloom)';
        core.style.fill = this.segmentColors.core;
        this.segments[id] = { glow, core };
      }
      this.dpGhost = this.domElement.querySelector('[data-dp-ghost="1"]');
      this.dpHalo = this.domElement.querySelector('[data-dp-halo="1"]');
      this.dpGlow = this.domElement.querySelector('[data-dp-glow="1"]');
      this.dpCore = this.domElement.querySelector('[data-dp-core="1"]');
      this.dpGhost.style.fill = this.segmentColors.off;
      this.dpGhost.style.opacity = '0.62';
      this.dpHalo.style.fill = this.segmentColors.glow;
      this.dpHalo.style.opacity = '0.38';
      this.dpHalo.style.filter = 'url(#openvi-dp-bloom)';
      this.dpGlow.style.fill = this.segmentColors.glow;
      this.dpGlow.style.filter = 'url(#openvi-dp-bloom)';
      this.dpCore.style.fill = '#ffffff';
    }

    setGlyph(char) {
      const map = {
        '0':[1,1,1,1,1,1,0], '1':[0,1,1,0,0,0,0], '2':[1,1,0,1,1,0,1],
        '3':[1,1,1,1,0,0,1], '4':[0,1,1,0,0,1,1], '5':[1,0,1,1,0,1,1],
        '6':[1,0,1,1,1,1,1], '7':[1,1,1,0,0,0,0], '8':[1,1,1,1,1,1,1],
        '9':[1,1,1,1,0,1,1], ' ':[0,0,0,0,0,0,0], '-':[0,0,0,0,0,0,1],
        'o':[0,0,1,1,1,0,1], 'L':[0,0,0,1,1,1,0], 'E':[1,0,0,1,1,1,1],
        'r':[0,0,0,0,1,0,1], 'O':[1,1,1,1,1,1,0], 'H':[0,1,1,0,1,1,1],
        'F':[1,0,0,0,1,1,1], 'P':[1,1,0,0,1,1,1], 'U':[0,1,1,1,1,1,0],
        'A':[1,1,1,0,1,1,1]
      };
      const pat = map[char] || map[' '];
      ['a','b','c','d','e','f','g'].forEach((id, i) => {
        const on = pat[i] === 1;
        this.segments[id].glow.style.display = on ? 'block' : 'none';
        this.segments[id].core.style.display = on ? 'block' : 'none';
      });
    }

    setDecimal(state) {
      const disp = state ? 'block' : 'none';
      this.dpHalo.style.display = disp;
      this.dpGlow.style.display = disp;
      this.dpCore.style.display = disp;
    }
  }

  class OpenVI7SegmentDisplay {
    constructor(containerEl, options = {}) {
      this.container = containerEl;
      this.digitsCount = options.digitsCount ?? 5;
      this.color = options.color || 'green';
      this.digitWidthPx = options.digitWidthPx ?? 46;
      this.dpScale = options.dpScale ?? 1.48;
      this.valueText = options.valueText ?? '4.851';
      this.digits = [];
      this.lastGl = global.OpenVIGlobalLight.state;
      this.vibParallax = { dx: 0, dy: 0, ax: 0, ay: 0 };
      this._vibSleeping = false;
      this.init();
    }

    init() {
      if (this.unsubLight) this.unsubLight();
      this.container.innerHTML = '';
      const wrap = document.createElement('div');
      wrap.className = 'openvi-chassis-box seg-module-chassis';
      wrap.innerHTML = `
        <div class="seg-header-row">
          <span class="seg-engraved-tag">AC CURRENT // RMS [A]</span>
          <span class="seg-engraved-tag">SAFETY DP v1.0.3</span>
        </div>
        <div class="seg-recessed-bezel">
          <div class="seg-digits-row"></div>
          <div class="seg-vignette-overlay"></div>
          <div class="seg-glass-glare"></div>
        </div>
        <div class="seg-footer-row">
          <span>+7° AFFINE SLANT • 3-LAYER BLOOM</span>
          <span class="seg-engraved-tag">DZUS MIL-C-25955</span>
        </div>
      `;
      this.container.appendChild(wrap);
      global.OpenVIChassisKernel.renderDzusCorners(wrap, 8);

      this.wrapEl = wrap;
      this.digitsRowEl = wrap.querySelector('.seg-digits-row');
      this.vignetteEl = wrap.querySelector('.seg-vignette-overlay');
      this.glareEl = wrap.querySelector('.seg-glass-glare');
      this.engravedTags = wrap.querySelectorAll('.seg-engraved-tag');

      this.digits = [];
      for (let i = 0; i < this.digitsCount; i++) {
        const d = new OpenVI7SegmentDigit(this.color, this.digitWidthPx, this.dpScale);
        this.digits.push(d);
        this.digitsRowEl.appendChild(d.domElement);
      }

      this.showValue(this.valueText);
      this.unsubLight = global.OpenVIGlobalLight.subscribe((gl) => {
        this.lastGl = gl;
        this.applyLight(gl);
      });
    }

    setColor(newColor) {
      this.color = newColor;
      this.init();
    }

    applyLight(gl = this.lastGl) {
      if (!this.wrapEl) return;
      const opt = global.OpenVIChassisKernel.calcOptics(gl, this.vibParallax, 5.6);
      this.wrapEl.style.background = opt.chassisBg;
      this.vignetteEl.style.boxShadow = opt.bezelBoxShadow;
      this.glareEl.style.background = opt.glareBg;
      this.engravedTags.forEach((el) => {
        el.style.opacity = opt.tickAlpha;
        el.style.textShadow = opt.tickShadow;
      });
    }

    applyVibrationFrame(disp, accel) {
      if (global.OpenVIChassisKernel.isVibrationIdle(disp, accel)) {
        if (!this._vibSleeping) {
          this._vibSleeping = true;
          this.vibParallax = { dx: 0, dy: 0, ax: 0, ay: 0 };
          if (this.digitsRowEl) this.digitsRowEl.style.transform = 'none';
          this.applyLight(this.lastGl);
        }
        return;
      }
      this._vibSleeping = false;
      this.vibParallax = { dx: disp.dx, dy: disp.dy, ax: accel.ax, ay: accel.ay };
      if (this.digitsRowEl) {
        const jx = (accel.ax * 0.55).toFixed(2);
        const jy = (accel.ay * 0.55).toFixed(2);
        this.digitsRowEl.style.transform = `translate3d(${jx}px, ${jy}px, 0)`;
      }
      this.applyLight(this.lastGl);
    }

    showValue(textValue) {
      this.valueText = String(textValue);
      const parsed = [];
      for (let i = 0; i < this.valueText.length; i++) {
        if (this.valueText[i] === '.') {
          if (parsed.length > 0) parsed[parsed.length - 1].dp = true;
        } else {
          parsed.push({ glyph: this.valueText[i], dp: false });
        }
      }
      while (parsed.length < this.digitsCount) parsed.unshift({ glyph: ' ', dp: false });
      const buf = parsed.slice(-this.digitsCount);
      this.digits.forEach((d, idx) => {
        d.setGlyph(buf[idx].glyph);
        d.setDecimal(buf[idx].dp);
      });
    }

    destroy() {
      if (this.unsubLight) this.unsubLight();
    }
  }

  global.OpenVI7SegmentDisplay = OpenVI7SegmentDisplay;
  global.OpenVI.registerWidget('OpenVI7SegmentDisplay', {
    ctor: OpenVI7SegmentDisplay,
    tag: 'openvi-seven-segment',
    shortName: '7-Segment',
    minCol: 4,
    minRow: 5,
    minWidthPx: 343,
    attributes: {
      'value':       { prop: 'valueText', type: 'string', apply: (w, v) => w.showValue(v) },
      'color':       { prop: 'color', type: 'string', apply: (w, v) => w.setColor(v) },
      'digits':      { prop: 'digitsCount', type: 'number' },
      'digit-width': { prop: 'digitWidthPx', type: 'number' }
    },
    events: {}
  });
})(window);
