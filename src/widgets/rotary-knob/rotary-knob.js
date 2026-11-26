/* OpenVI3DRotaryKnob v1.1.0 (DG-2026-083) — 3D CNC turret rotary encoder with detented steps.
   Depends on: core/registry.js, core/chassis-kernel.js, core/light-bus.js, core/audio.js */
(function (global) {
  'use strict';

  // -----------------------------------------------------------------------
  // WIDGET 3: OpenVI3DRotaryKnob (v1.1.0 — DG-2026-083 Kernel-Powered)
  // -----------------------------------------------------------------------
  let knobSeq = 0;
  class OpenVI3DRotaryKnob {
    constructor(containerEl, options = {}) {
      this.container = typeof containerEl === 'string'
        ? document.getElementById(containerEl)
        : containerEl;
      this.uid = ++knobSeq;
      this.signalId = options.signalId || 'ac_src.curr_set_a';
      this.min = options.min ?? 0.0;
      this.max = options.max ?? 10.0;
      this.value = options.value ?? 3.25;
      this.stepCoarse = options.stepCoarse ?? 0.25;
      this.stepFine = options.stepFine ?? 0.01;
      this.unit = options.unit || 'A';
      this.dragMode = options.dragMode || 'RADIAL';
      this.scaleMode = options.scaleMode || '5PT';
      this.skin = options.skin || 'STEALTH';
      this.knob3dStyle = options.knob3dStyle || 'CNC_TURRET';
      this.accentTheme = options.accentTheme || 'green';
      this.onChange = options.onChange || null;

      this.startAngle = -135;
      this.endAngle = 135;
      this.cx = 110;
      this.cy = 112;
      this.capCy = 107;

      this.lastGl = global.OpenVIGlobalLight.state;
      this.vibParallax = { dx: 0, dy: 0, ax: 0, ay: 0 };
      this._vibSleeping = false;

      this.init();
    }

    polarDeg(cx, cy, r, degFromTop) {
      const rad = (degFromTop * Math.PI) / 180;
      return {
        x: cx + r * Math.sin(rad),
        y: cy - r * Math.cos(rad)
      };
    }

    arcPathDeg(cx, cy, r, degStart, degEnd) {
      if (degEnd - degStart <= 0.4) return '';
      const p1 = this.polarDeg(cx, cy, r, degStart);
      const p2 = this.polarDeg(cx, cy, r, degEnd);
      const large = (degEnd - degStart) > 180 ? 1 : 0;
      return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
    }

    build28ToothTurretPolygon(cx, cy, rOuter = 54.5, rInner = 50.8, teeth = 28) {
      const pts = [];
      const totalSteps = teeth * 4;
      for (let i = 0; i < totalSteps; i++) {
        const phase = i % 4;
        const r = (phase === 0 || phase === 1) ? rOuter : rInner;
        const ang = (i / totalSteps) * Math.PI * 2;
        const x = cx + r * Math.sin(ang);
        const y = cy - r * Math.cos(ang);
        pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
      }
      return pts.join(' ');
    }

    getPalette() {
      const map = {
        green: { arcActive: '#18ff62', pointer: '#18ff62', lcdInk: '#4ade80', lcdGlow: 'rgba(24, 255, 98, 0.48)' },
        amber: { arcActive: '#ff9f00', pointer: '#ffae2b', lcdInk: '#fbbf24', lcdGlow: 'rgba(255, 159, 0, 0.48)' },
        cyan:  { arcActive: '#00ebd4', pointer: '#00ebd4', lcdInk: '#2dd4bf', lcdGlow: 'rgba(0, 235, 212, 0.48)' }
      };
      return map[this.accentTheme] || map.green;
    }

    init() {
      if (this.unsubLight) this.unsubLight();
      this.container.innerHTML = '';
      const u = this.uid;
      this.isRw = this.skin === 'ROCKWELL_T4';
      this.pal = this.getPalette();
      const { cx, cy, capCy } = this;

      const majorCount = this.scaleMode === '3PT' ? 2 : 4;
      const minorTotal = 40;
      let ticksSvg = '';
      for (let i = 0; i <= minorTotal; i++) {
        const ratio = i / minorTotal;
        const deg = this.startAngle + ratio * (this.endAngle - this.startAngle);
        const isMaj = (i % (minorTotal / majorCount)) === 0;
        const p1 = this.polarDeg(cx, cy, 80.5, deg);
        const p2 = this.polarDeg(cx, cy, isMaj ? 70.5 : 75.5, deg);
        ticksSvg += `<line x1="${p1.x.toFixed(2)}" y1="${p1.y.toFixed(2)}" x2="${p2.x.toFixed(2)}" y2="${p2.y.toFixed(2)}" stroke="${isMaj ? '#e2e8f0' : '#525b6b'}" stroke-width="${isMaj ? 1.9 : 0.95}" stroke-linecap="round"/>`;
      }

      let labelsSvg = '';
      for (let m = 0; m <= majorCount; m++) {
        const ratio = m / majorCount;
        const deg = this.startAngle + ratio * (this.endAngle - this.startAngle);
        const pLbl = this.polarDeg(cx, cy, 92.5, deg);
        const lblVal = (this.min + ratio * (this.max - this.min)).toFixed(1);
        labelsSvg += `<text x="${pLbl.x.toFixed(1)}" y="${(pLbl.y + 3.4).toFixed(1)}" fill="#cbd5e1" font-size="9.5" font-weight="800" text-anchor="middle">${lblVal}</text>`;
      }

      const trackArcPath = this.arcPathDeg(cx, cy, 65.5, this.startAngle, this.endAngle);
      const turretGearPts = this.build28ToothTurretPolygon(cx, capCy, 54.5, 50.6, 28);
      const rimCatchArc = this.arcPathDeg(cx, capCy, 46.2, -55, 55);

      const wrap = document.createElement('div');
      wrap.className = 'openvi-chassis-box knob-module-chassis';
      wrap.innerHTML = `
        <div class="knob-header-row">
          <span class="seg-engraved-tag knob-title-tag">CNC TURRET // CURR SET</span>
          <span class="seg-engraved-tag">v1.1.0 28T</span>
        </div>

        <div class="knob-dial-stage" title="ลากหมุนรอบแกน 1:1 (กด Shift ค้าง = ละเอียด 0.01A • หมุนลูกกลิ้งเมาส์ได้)">
          <svg viewBox="0 0 220 216" width="100%" height="100%" style="display:block;overflow:visible;">
            <defs>
              <radialGradient id="knobWellGrad-${u}" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#07090c"/>
                <stop offset="76%" stop-color="#101319"/>
                <stop offset="100%" stop-color="#262b35"/>
              </radialGradient>
              <filter id="knobTurretShadow-${u}" filterUnits="userSpaceOnUse" x="-10" y="-10" width="240" height="240">
                <feGaussianBlur stdDeviation="5.2"/>
              </filter>
              <linearGradient id="knobBarrelGrad-${u}" gradientUnits="userSpaceOnUse" x1="52" y1="${cy}" x2="168" y2="${cy}">
                <stop offset="0%" stop-color="#0d0f13"/>
                <stop offset="28%" stop-color="#2c313b"/>
                <stop offset="52%" stop-color="#5a6374"/>
                <stop offset="78%" stop-color="#232730"/>
                <stop offset="100%" stop-color="#090b0e"/>
              </linearGradient>
              <linearGradient id="knobTeethMetal-${u}" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#4e5666"/>
                <stop offset="48%" stop-color="#252932"/>
                <stop offset="100%" stop-color="#14171c"/>
              </linearGradient>
              <linearGradient id="knobLightDome-${u}" gradientUnits="userSpaceOnUse" x1="${cx}" y1="${capCy - 52}" x2="${cx}" y2="${capCy + 52}">
                <stop offset="0%" stop-color="rgba(255,255,255,0.34)"/>
                <stop offset="44%" stop-color="rgba(190,210,235,0.06)"/>
                <stop offset="100%" stop-color="rgba(0,0,0,0.52)"/>
              </linearGradient>
              <linearGradient id="knobDishGrad-${u}" gradientUnits="userSpaceOnUse" x1="${cx}" y1="${capCy - 32}" x2="${cx}" y2="${capCy + 32}">
                <stop offset="0%" stop-color="#0b0d11"/>
                <stop offset="55%" stop-color="#1a1e25"/>
                <stop offset="100%" stop-color="#353c49"/>
              </linearGradient>
            </defs>

            <circle cx="${cx}" cy="${cy}" r="84" fill="url(#knobWellGrad-${u})" stroke="#323844" stroke-width="1.3"/>
            <path d="${trackArcPath}" fill="none" stroke="#06080b" stroke-width="4.8" stroke-linecap="round"/>
            <path class="knob-active-arc" d="" fill="none" stroke="${this.pal.arcActive}" stroke-width="3.6" stroke-linecap="round"/>

            <g>${ticksSvg}${labelsSvg}</g>

            <circle cx="${this.polarDeg(cx, cy, 65.5, -141).x.toFixed(1)}" cy="${this.polarDeg(cx, cy, 65.5, -141).y.toFixed(1)}" r="2.3" fill="#475569" stroke="#090b0e" stroke-width="0.8"/>
            <circle cx="${this.polarDeg(cx, cy, 65.5, 141).x.toFixed(1)}" cy="${this.polarDeg(cx, cy, 65.5, 141).y.toFixed(1)}" r="2.3" fill="#475569" stroke="#090b0e" stroke-width="0.8"/>

            <circle class="knob-cast-shadow" cx="${cx}" cy="${cy + 6}" r="55.5" fill="rgba(0,0,0,0.85)" filter="url(#knobTurretShadow-${u})"/>
            <circle cx="${cx}" cy="${cy}" r="56.5" fill="url(#knobBarrelGrad-${u})" stroke="#090b0e" stroke-width="1.4"/>

            <g class="knob-rotor-group" transform="rotate(0 ${cx} ${capCy})">
              <polygon points="${turretGearPts}" fill="url(#knobTeethMetal-${u})" stroke="#0c0e12" stroke-width="1.15" stroke-linejoin="round"/>
              <circle cx="${cx}" cy="${capCy}" r="46.5" fill="#20242c" stroke="#475060" stroke-width="1.0"/>
              <circle cx="${cx}" cy="${capCy}" r="33.5" fill="url(#knobDishGrad-${u})" stroke="#0e1015" stroke-width="1.2"/>

              <line x1="${cx}" y1="${capCy - 45.5}" x2="${cx}" y2="${capCy - 20.5}" stroke="#06080b" stroke-width="4.6" stroke-linecap="round"/>
              <line class="knob-pointer-line" x1="${cx}" y1="${capCy - 44.5}" x2="${cx}" y2="${capCy - 21.5}" stroke="${this.pal.pointer}" stroke-width="2.6" stroke-linecap="round"/>
              <circle class="knob-pointer-dot" cx="${cx}" cy="${capCy - 49.5}" r="2.1" fill="${this.pal.pointer}"/>
            </g>

            <circle class="knob-light-dome" cx="${cx}" cy="${capCy}" r="46.2" fill="url(#knobLightDome-${u})" style="pointer-events:none;"/>
            <path class="knob-rim-catchlight" d="${rimCatchArc}" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.35" stroke-linecap="round" style="pointer-events:none;"/>
          </svg>
        </div>

        <div class="knob-bottom-deck">
          <button type="button" class="knob-step-btn" data-step="-1" title="ลดค่าลง 1 สเต็ป (กด Shift ค้าง = 0.01A)">−</button>
          <div class="knob-lcd-box" style="color:${this.pal.lcdInk};">0.00 A</div>
          <button type="button" class="knob-step-btn" data-step="1" title="เพิ่มค่าขึ้น 1 สเต็ป (กด Shift ค้าง = 0.01A)">+</button>
        </div>

        <div class="knob-footer-hint">1:1 RADIAL • SHIFT = 0.01A FINE • STAGE TO CDU</div>
      `;

      this.container.appendChild(wrap);
      global.OpenVIChassisKernel.renderDzusCorners(wrap, 8);

      this.wrapEl = wrap;
      this.titleEl = wrap.querySelector('.knob-title-tag');
      this.engravedTags = wrap.querySelectorAll('.seg-engraved-tag');
      this.dialStageEl = wrap.querySelector('.knob-dial-stage');
      this.rotorEl = wrap.querySelector('.knob-rotor-group');
      this.activeArc = wrap.querySelector('.knob-active-arc');
      this.castShadowEl = wrap.querySelector('.knob-cast-shadow');
      this.lightDomeGradEl = wrap.querySelector(`#knobLightDome-${u}`);
      this.lightDomeCircleEl = wrap.querySelector('.knob-light-dome');
      this.dishGradEl = wrap.querySelector(`#knobDishGrad-${u}`);
      this.barrelGradEl = wrap.querySelector(`#knobBarrelGrad-${u}`);
      this.rimCatchlightEl = wrap.querySelector('.knob-rim-catchlight');
      this.valEl = wrap.querySelector('.knob-lcd-box');

      this.bindInteractions();
      this.updateUI();

      this.unsubLight = global.OpenVIGlobalLight.subscribe((gl) => {
        this.lastGl = gl;
        this.applyGlobalLight(gl);
      });
    }

    setAccentTheme(themeName) {
      this.accentTheme = themeName;
      this.init();
    }

    quantizeAndApply(rawVal, fineMode = false, emitEvent = true) {
      const step = fineMode ? this.stepFine : this.stepCoarse;
      const snapped = Math.round(rawVal / step) * step;
      const clamped = Number(Math.max(this.min, Math.min(this.max, snapped)).toFixed(3));

      if (clamped !== this.value) {
        const prevTicks = Math.round(this.value / step);
        const nextTicks = Math.round(clamped / step);
        if (prevTicks !== nextTicks) {
          global.OpenVIRTactileAudio.playClick(fineMode ? 1160 : 980);
        }
        this.value = clamped;
        this.updateUI();
        if (emitEvent && this.onChange) this.onChange(this.value);
      }
    }

    bindInteractions() {
      let dragging = false;
      let lastDeg = 0;
      let startY = 0;
      let startVal = this.value;

      const angleFromPointer = (ev) => {
        const rect = this.dialStageEl.getBoundingClientRect();
        const px = ((ev.clientX - rect.left) / rect.width) * 220 - this.cx;
        const py = ((ev.clientY - rect.top) / rect.height) * 216 - this.capCy;
        return (Math.atan2(px, -py) * 180) / Math.PI;
      };

      this.dialStageEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        dragging = true;
        startY = e.clientY;
        startVal = this.value;
        lastDeg = angleFromPointer(e);
        this.dialStageEl.setPointerCapture(e.pointerId);

        if (this.dragMode === 'RADIAL' && !e.shiftKey) {
          if (lastDeg >= this.startAngle - 18 && lastDeg <= this.endAngle + 18) {
            const clampedDeg = Math.max(this.startAngle, Math.min(this.endAngle, lastDeg));
            const ratio = (clampedDeg - this.startAngle) / (this.endAngle - this.startAngle);
            this.quantizeAndApply(this.min + ratio * (this.max - this.min), false, true);
          }
        }
      });

      this.dialStageEl.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const fine = e.shiftKey;

        if (this.dragMode === 'VERTICAL' || fine) {
          const dy = startY - e.clientY;
          const step = fine ? this.stepFine : this.stepCoarse;
          this.quantizeAndApply(startVal + dy * 0.45 * step, fine, true);
          return;
        }

        const curDeg = angleFromPointer(e);
        let deltaDeg = curDeg - lastDeg;
        if (deltaDeg > 180) deltaDeg -= 360;
        if (deltaDeg < -180) deltaDeg += 360;

        if (Math.abs(deltaDeg) < 85 && curDeg >= this.startAngle - 22 && curDeg <= this.endAngle + 22) {
          const clampedDeg = Math.max(this.startAngle, Math.min(this.endAngle, curDeg));
          const ratio = (clampedDeg - this.startAngle) / (this.endAngle - this.startAngle);
          this.quantizeAndApply(this.min + ratio * (this.max - this.min), false, true);
          lastDeg = curDeg;
        }
      });

      const stopDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        startVal = this.value;
        try { this.dialStageEl.releasePointerCapture(e.pointerId); } catch (_) {}
      };
      this.dialStageEl.addEventListener('pointerup', stopDrag);
      this.dialStageEl.addEventListener('pointercancel', stopDrag);

      this.dialStageEl.addEventListener('wheel', (e) => {
        e.preventDefault();
        const fine = e.shiftKey;
        const dir = e.deltaY < 0 ? 1 : -1;
        const step = fine ? this.stepFine : this.stepCoarse;
        this.quantizeAndApply(this.value + dir * step, fine, true);
      }, { passive: false });

      this.wrapEl.querySelectorAll('[data-step]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          const dir = Number(btn.dataset.step);
          const fine = e.shiftKey;
          const step = fine ? this.stepFine : this.stepCoarse;
          this.quantizeAndApply(this.value + dir * step, fine, true);
        });
      });
    }

    setValue(newVal) {
      const clamped = Number(Math.max(this.min, Math.min(this.max, newVal)).toFixed(3));
      this.value = clamped;
      this.updateUI();
    }

    updateUI() {
      const ratio = Math.max(0, Math.min(1, (this.value - this.min) / (this.max - this.min)));
      const deg = this.startAngle + ratio * (this.endAngle - this.startAngle);
      if (this.rotorEl) {
        this.rotorEl.setAttribute('transform', `rotate(${deg.toFixed(2)} ${this.cx} ${this.capCy})`);
      }
      if (this.activeArc) {
        this.activeArc.setAttribute('d', this.arcPathDeg(this.cx, this.cy, 65.5, this.startAngle, deg));
      }
      if (this.valEl) {
        this.valEl.textContent = `${this.value.toFixed(2)} ${this.unit}`;
      }
    }

    applyGlobalLight(gl = this.lastGl) {
      if (!this.wrapEl) return;
      const opt = global.OpenVIChassisKernel.calcOptics(gl, this.vibParallax, 6.2);

      if (this.isRw) {
        this.wrapEl.style.background =
          `linear-gradient(${(opt.azDeg + 180) % 360}deg, #9ea8a4 0%, #b9c2be 52%, #dce4e0 100%)`;
      } else {
        this.wrapEl.style.background = opt.chassisBg;
        this.engravedTags.forEach((el) => {
          el.style.opacity = opt.tickAlpha;
          el.style.textShadow = opt.tickShadow;
        });
      }

      const shX = this.cx + (-opt.ux * opt.cotEl * 7.8) + opt.px;
      const shY = this.cy + 4.5 + (-opt.uy * opt.cotEl * 7.8) + opt.py;
      this.castShadowEl.setAttribute('cx', shX.toFixed(2));
      this.castShadowEl.setAttribute('cy', shY.toFixed(2));
      this.castShadowEl.setAttribute('opacity', (0.38 + 0.48 * opt.extI).toFixed(3));

      const azStr = opt.azDeg.toFixed(1);
      this.lightDomeGradEl.setAttribute('gradientTransform', `rotate(${azStr} ${this.cx} ${this.capCy})`);
      this.dishGradEl.setAttribute('gradientTransform', `rotate(${azStr} ${this.cx} ${this.capCy})`);
      this.barrelGradEl.setAttribute(
        'gradientTransform',
        `rotate(${((opt.azDeg - 90 + 360) % 360).toFixed(1)} ${this.cx} ${this.cy})`
      );
      this.rimCatchlightEl.setAttribute('transform', `rotate(${azStr} ${this.cx} ${this.capCy})`);

      const specAlpha = (0.25 + 0.75 * opt.extI * opt.patI).toFixed(3);
      this.lightDomeCircleEl.setAttribute('opacity', specAlpha);
      this.rimCatchlightEl.setAttribute('opacity', specAlpha);

      this.valEl.style.textShadow = `0 0 ${(2 + 6 * opt.postI).toFixed(1)}px ${this.pal.lcdGlow}`;
      this.activeArc.style.filter = `drop-shadow(0 0 ${(1.5 + 4.5 * opt.postI).toFixed(1)}px ${this.pal.arcActive})`;
    }

    applyVibrationFrame(disp, accel) {
      if (global.OpenVIChassisKernel.isVibrationIdle(disp, accel)) {
        if (!this._vibSleeping) {
          this._vibSleeping = true;
          this.vibParallax = { dx: 0, dy: 0, ax: 0, ay: 0 };
          this.applyGlobalLight(this.lastGl);
        }
        return;
      }
      this._vibSleeping = false;
      this.vibParallax.dx = disp.dx;
      this.vibParallax.dy = disp.dy;
      this.vibParallax.ax = accel.ax;
      this.vibParallax.ay = accel.ay;
      this.applyGlobalLight(this.lastGl);
    }

    destroy() {
      if (this.unsubLight) this.unsubLight();
    }
  }

  global.OpenVI3DRotaryKnob = OpenVI3DRotaryKnob;
  global.OpenVI.registerWidget('OpenVI3DRotaryKnob', {
    ctor: OpenVI3DRotaryKnob,
    tag: 'openvi-rotary-knob',
    shortName: '3DRotaryKnob',
    minCol: 4,
    minRow: 9,
    minWidthPx: 268,
    attributes: {
      'value':        { prop: 'value', type: 'number', apply: (w, v) => w.setValue(v) },
      'min':          { prop: 'min', type: 'number' },
      'max':          { prop: 'max', type: 'number' },
      'step-coarse':  { prop: 'stepCoarse', type: 'number', apply: (w, v) => { w.stepCoarse = v; } },
      'step-fine':    { prop: 'stepFine', type: 'number', apply: (w, v) => { w.stepFine = v; } },
      'unit':         { prop: 'unit', type: 'string' },
      'accent-theme': { prop: 'accentTheme', type: 'string', apply: (w, v) => w.setAccentTheme(v) },
      'skin':         { prop: 'skin', type: 'string' },
      'knob-style':   { prop: 'knob3dStyle', type: 'string' },
      'scale-mode':   { prop: 'scaleMode', type: 'string' },
      'drag-mode':    { prop: 'dragMode', type: 'string', apply: (w, v) => { w.dragMode = v; } }
    },
    events: {
      onChange: { name: 'openvi-change', detail: (value) => ({ value }) }
    }
  });
})(window);
