/* OpenVICrtFmcUnit v1.3.1 (DG-2026-081) — CRT CDU/FMC with LSKs, scratchpad, keypad & fault alerts.
   Depends on: core/registry.js, core/chassis-kernel.js, core/light-bus.js, core/audio.js
   NOTE: init() is not re-entrant (binds a window keydown listener), so every attribute
   below uses a targeted setter instead of a full rebuild. */
(function (global) {
  'use strict';

  // -----------------------------------------------------------------------
  // WIDGET 4: OpenVICrtFmcUnit (v1.3.1 — DG-2026-081 Clearance Fixed)
  // -----------------------------------------------------------------------
  let fmcSeq = 0;
  class OpenVICrtFmcUnit {
    constructor(containerEl, options = {}) {
      this.container = containerEl;
      this.uid = ++fmcSeq;
      this.page = options.page || 'TELEMETRY';
      this.phosphorColor = options.phosphorColor || 'green';
      this.scanlineOpacity = options.scanlineOpacity ?? 0.28;
      this.scratchpad = options.scratchpadValue !== undefined ? String(options.scratchpadValue) : '5.250';
      this.scratchpadError = '';
      this.onLineSelect = options.onLineSelect || null;
      this.onStageSetpoint = options.onStageSetpoint || null;
      this.onArmCommit = options.onArmCommit || null;

      this.data = {
        currActual: 4.851,
        currStaged: 3.250,
        voltLimit: 240.0,
        voltStaged: null,
        voltReadV: 292.0,
        waveModeIdx: 0,
        waveModes: ['SINE 50.0 HZ', 'SQUARE 50.0 HZ', 'SPIKE TEST'],
        armToken: '',
        linkStatus: 'NOMINAL 60FPS',
        hsccStatus: 'HV 312V / AUX 24.5V',
        aiDraftCurr: 6.250,
        aiDraftVolt: 270.0
      };

      this.alerts = {};
      this.cells = {};
      this.lastGl = global.OpenVIGlobalLight.state;
      this.vibParallax = { dx: 0, dy: 0, ax: 0, ay: 0 };
      this._vibSleeping = false;

      this.init();
      if (options.initialFault && options.initialFault !== 'NONE') {
        this.applyPresetFault(options.initialFault);
      }
    }

    getPalette() {
      const map = {
        green: { main: '#18ff62', dim: '#7efca6', screenBg: '#040c06', glow: 'rgba(24, 255, 98, 0.42)' },
        amber: { main: '#ff9f00', dim: '#ffd280', screenBg: '#0c0803', glow: 'rgba(255, 159, 0, 0.42)' },
        cyan:  { main: '#00ebd4', dim: '#8efbf0', screenBg: '#030b0c', glow: 'rgba(0, 235, 212, 0.42)' }
      };
      return map[this.phosphorColor] || map.green;
    }

    init() {
      this.container.innerHTML = '';
      const u = this.uid;

      const lskLeftHtml = [1, 2, 3, 4].map((n) => `
        <button type="button" class="fmc-lsk-btn" data-lsk="L${n}" title="Line Select Key L${n}">
          <span>L${n}</span><span class="fmc-lsk-tick"></span>
        </button>
      `).join('');

      const lskRightHtml = [1, 2, 3, 4].map((n) => `
        <button type="button" class="fmc-lsk-btn" data-lsk="R${n}" title="Line Select Key R${n}">
          <span class="fmc-lsk-tick"></span><span>R${n}</span>
        </button>
      `).join('');

      const rowsHtml = [1, 2, 3, 4].map((n) => `
        <div class="fmc-row-pair">
          <div class="fmc-cell left" data-cell="L${n}">
            <div class="fmc-lbl" data-lbl="L${n}"></div>
            <div class="fmc-val" data-val="L${n}"></div>
          </div>
          <div class="fmc-cell right" data-cell="R${n}">
            <div class="fmc-lbl" data-lbl="R${n}"></div>
            <div class="fmc-val" data-val="R${n}"></div>
          </div>
        </div>
      `).join('');

      const kpKeys = ['1','2','3','4','5','6','7','8','9','0','.','+/-','DEL','CLR'];
      const keypadHtml = kpKeys.map((k) => `
        <button type="button" class="fmc-kp-btn ${k === 'CLR' || k === 'DEL' ? 'kp-clr' : ''}" data-kp="${k}">${k}</button>
      `).join('');

      const wrap = document.createElement('div');
      wrap.className = 'openvi-chassis-box fmc-chassis';
      wrap.id = `fmc-unit-${u}`;
      wrap.innerHTML = `
        <div class="fmc-mode-bar" style="position:relative;z-index:10;">
          <button type="button" class="fmc-mode-key" data-page="TELEMETRY">INIT / REF</button>
          <button type="button" class="fmc-mode-key" data-page="AI_DRAFTS">AI DRAFTS</button>
          <button type="button" class="fmc-mode-key" data-page="DIAGNOSTICS">DSP DIAG</button>
        </div>

        <div class="fmc-mid-body" style="position:relative;z-index:10;">
          <div class="fmc-lsk-col">${lskLeftHtml}</div>
          <div class="fmc-crt-bezel">
            <div class="fmc-crt-screen" tabindex="0" aria-label="Avionics CRT FMC Screen — Type digits for Scratchpad">
              <div class="fmc-scanlines"></div>
              <div class="fmc-vignette"></div>
              <div class="fmc-glass-glare"></div>
              <div class="fmc-crt-content">
                <div class="fmc-title-bar">
                  <span class="fmc-page-title">OPENVI CDU // INIT/REF</span>
                  <span class="fmc-page-num">1/3</span>
                </div>
                <div class="fmc-rows-grid">${rowsHtml}</div>
                <div class="fmc-scratchpad-bar">
                  <span class="fmc-sp-prefix">SCRATCHPAD:</span>
                  <span class="fmc-sp-value-wrap">
                    <span class="fmc-sp-text"></span><span class="fmc-cursor"></span>
                  </span>
                </div>
              </div>
            </div>
          </div>
          <div class="fmc-lsk-col">${lskRightHtml}</div>
        </div>

        <div class="fmc-keypad" aria-label="Scratchpad Keypad" style="position:relative;z-index:10;">
          ${keypadHtml}
        </div>
      `;

      this.container.appendChild(wrap);
      global.OpenVIChassisKernel.renderDzusCorners(wrap, 8);

      this.wrapEl = wrap;
      this.screenEl = wrap.querySelector('.fmc-crt-screen');
      this.crtContentEl = wrap.querySelector('.fmc-crt-content');
      this.scanlinesEl = wrap.querySelector('.fmc-scanlines');
      this.vignetteEl = wrap.querySelector('.fmc-vignette');
      this.glareEl = wrap.querySelector('.fmc-glass-glare');
      this.pageTitleEl = wrap.querySelector('.fmc-page-title');
      this.pageNumEl = wrap.querySelector('.fmc-page-num');
      this.spPrefixEl = wrap.querySelector('.fmc-sp-prefix');
      this.spTextEl = wrap.querySelector('.fmc-sp-text');
      this.cursorEl = wrap.querySelector('.fmc-cursor');
      this.lskTicks = wrap.querySelectorAll('.fmc-lsk-tick');
      this.modeKeys = wrap.querySelectorAll('.fmc-mode-key');

      ['L1','L2','L3','L4','R1','R2','R3','R4'].forEach((k) => {
        this.cells[k] = {
          box: wrap.querySelector(`[data-cell="${k}"]`),
          lbl: wrap.querySelector(`[data-lbl="${k}"]`),
          val: wrap.querySelector(`[data-val="${k}"]`)
        };
      });

      this.modeKeys.forEach((btn) => {
        btn.addEventListener('click', () => {
          global.OpenVIRTactileAudio.playCduKeyClick();
          this.setPage(btn.dataset.page);
          if (this.onLineSelect) this.onLineSelect('MODE', this.page, this.scratchpad);
        });
      });

      wrap.querySelectorAll('[data-lsk]').forEach((btn) => {
        btn.addEventListener('click', () => { this.handleLskPress(btn.dataset.lsk); });
      });

      wrap.querySelectorAll('[data-kp]').forEach((btn) => {
        btn.addEventListener('click', () => { this.handleKeypadInput(btn.dataset.kp); });
      });

      this.onKeyDown = (e) => {
        if (!this.wrapEl.contains(document.activeElement) && document.activeElement !== this.screenEl) return;
        if (/^[0-9.]$/.test(e.key)) {
          e.preventDefault();
          this.handleKeypadInput(e.key);
        } else if (e.key === '-') {
          e.preventDefault();
          this.handleKeypadInput('+/-');
        } else if (e.key === 'Backspace') {
          e.preventDefault();
          this.handleKeypadInput('DEL');
        } else if (e.key === 'Escape' || e.key === 'Delete') {
          e.preventDefault();
          this.handleKeypadInput('CLR');
        }
      };
      window.addEventListener('keydown', this.onKeyDown);

      this.unsubLight = global.OpenVIGlobalLight.subscribe((gl) => {
        this.lastGl = gl;
        this.applyGlobalLight(gl);
      });
      this.applyVisualTheme();
      this.renderScreen();
    }

    applyGlobalLight(gl = this.lastGl) {
      if (!this.wrapEl) return;
      const opt = global.OpenVIChassisKernel.calcOptics(gl, this.vibParallax, 5.6);
      this.wrapEl.style.background = opt.chassisBg;
      this.vignetteEl.style.boxShadow = opt.bezelBoxShadow;
      this.glareEl.style.background = opt.glareBg;

      this.lskTicks.forEach((t) => {
        t.style.opacity = opt.tickAlpha;
        t.style.boxShadow = opt.tickShadow;
      });
    }

    applyVibrationFrame(disp, accel) {
      if (global.OpenVIChassisKernel.isVibrationIdle(disp, accel)) {
        if (!this._vibSleeping) {
          this._vibSleeping = true;
          this.vibParallax = { dx: 0, dy: 0, ax: 0, ay: 0 };
          if (this.crtContentEl) this.crtContentEl.style.transform = 'none';
          this.applyGlobalLight(this.lastGl);
        }
        return;
      }
      this._vibSleeping = false;
      this.vibParallax = { dx: disp.dx, dy: disp.dy, ax: accel.ax, ay: accel.ay };
      if (this.crtContentEl) {
        const beamX = (accel.ax * 0.65).toFixed(2);
        const beamY = (accel.ay * 0.65).toFixed(2);
        this.crtContentEl.style.transform = `translate3d(${beamX}px, ${beamY}px, 0)`;
      }
      this.applyGlobalLight(this.lastGl);
    }

    applyVisualTheme() {
      const pal = this.getPalette();
      this.screenEl.style.background = pal.screenBg;
      this.screenEl.style.color = pal.main;
      this.scanlinesEl.style.opacity = String(Math.max(0, Math.min(1, this.scanlineOpacity / 0.42)));
      this.cursorEl.style.background = pal.main;
      this.cursorEl.style.boxShadow = `0 0 6px ${pal.glow}`;
      this.pageTitleEl.style.textShadow = `0 0 8px ${pal.glow}`;

      this.modeKeys.forEach((btn) => {
        const active = btn.dataset.page === this.page;
        btn.classList.toggle('active', active);
        btn.style.color = active ? pal.main : '#cbd5e1';
        btn.style.borderColor = active ? pal.main : '#3e4451';
      });
    }

    handleKeypadInput(key) {
      global.OpenVIRTactileAudio.playCduKeyClick();
      this.scratchpadError = '';
      if (key === 'CLR') {
        this.scratchpad = '';
      } else if (key === 'DEL') {
        this.scratchpad = this.scratchpad.slice(0, -1);
      } else if (key === '+/-') {
        if (this.scratchpad.startsWith('-')) this.scratchpad = this.scratchpad.slice(1);
        else this.scratchpad = '-' + this.scratchpad;
      } else if (key === '.') {
        if (!this.scratchpad.includes('.') && this.scratchpad.length < 10) {
          this.scratchpad = (this.scratchpad === '' ? '0' : this.scratchpad) + '.';
        }
      } else if (/^[0-9]$/.test(key)) {
        if (this.scratchpad.length < 10) {
          this.scratchpad += key;
        }
      }
      this.renderScratchpad();
      if (this.onLineSelect) this.onLineSelect('KEYPAD', this.page, this.scratchpad);
    }

    handleLskPress(keyId) {
      global.OpenVIRTactileAudio.playCduKeyClick();

      if (this.page === 'TELEMETRY') {
        if (keyId === 'L1') {
          if (this.scratchpad.trim() === '') {
            this.scratchpad = (this.data.currStaged ?? this.data.currActual).toFixed(3);
            this.scratchpadError = '';
          } else {
            const num = Number(this.scratchpad);
            if (!Number.isFinite(num) || num < 0.0 || num > 10.0) {
              this.scratchpadError = 'ERR: OUT OF RANGE (0-10.0A)';
              global.OpenVIRTactileAudio.playFmcConfirmBeep(true);
            } else {
              this.data.currStaged = Number(num.toFixed(3));
              this.data.armToken = '';
              this.scratchpad = '';
              this.scratchpadError = '';
              global.OpenVIRTactileAudio.playFmcConfirmBeep(false);
              if (this.onStageSetpoint) this.onStageSetpoint('ac_src.curr_set_a', this.data.currStaged);
            }
          }
        } else if (keyId === 'L2') {
          if (this.scratchpad.trim() === '') {
            this.scratchpad = (this.data.voltStaged ?? this.data.voltLimit).toFixed(1);
            this.scratchpadError = '';
          } else {
            const num = Number(this.scratchpad);
            if (!Number.isFinite(num) || num < 10.0 || num > 300.0) {
              this.scratchpadError = 'ERR: OUT OF RANGE (10-300V)';
              global.OpenVIRTactileAudio.playFmcConfirmBeep(true);
            } else {
              this.data.voltStaged = Number(num.toFixed(1));
              this.data.armToken = '';
              this.scratchpad = '';
              this.scratchpadError = '';
              global.OpenVIRTactileAudio.playFmcConfirmBeep(false);
              if (this.onStageSetpoint) this.onStageSetpoint('ac_src.volt_limit_v', this.data.voltStaged);
            }
          }
        } else if (keyId === 'L3') {
          this.data.waveModeIdx = (this.data.waveModeIdx + 1) % this.data.waveModes.length;
        } else if (keyId === 'L4') {
          const nextCurr = this.data.currStaged ?? this.data.currActual;
          const nextVolt = this.data.voltStaged ?? this.data.voltLimit;
          const seed = Math.round((nextCurr * 1000) + nextVolt);
          this.data.armToken = ((seed * 2654435761) >>> 0).toString(16).toUpperCase().padStart(8, '0');
          this.data.currActual = nextCurr;
          this.data.voltLimit = nextVolt;
          this.data.currStaged = null;
          this.data.voltStaged = null;
          global.OpenVIRTactileAudio.playFmcConfirmBeep(false);
          if (this.onArmCommit) {
            this.onArmCommit({ currActual: nextCurr, voltLimit: nextVolt, armToken: this.data.armToken });
          }
        } else if (keyId === 'R3') {
          this.setPage('AI_DRAFTS');
          if (this.onLineSelect) this.onLineSelect(keyId, this.page, this.scratchpad);
          return;
        } else if (keyId === 'R4') {
          this.alerts = {};
          this.scratchpadError = '';
          global.OpenVIRTactileAudio.playFmcConfirmBeep(false);
        }
      } else if (this.page === 'AI_DRAFTS') {
        if (keyId === 'L4') {
          this.scratchpad = this.data.aiDraftCurr.toFixed(3);
          this.scratchpadError = '';
          this.setPage('TELEMETRY');
          global.OpenVIRTactileAudio.playFmcConfirmBeep(false);
          if (this.onLineSelect) this.onLineSelect(keyId, this.page, this.scratchpad);
          return;
        } else if (keyId === 'R4') {
          this.scratchpad = this.data.aiDraftVolt.toFixed(1);
          this.scratchpadError = '';
          this.setPage('TELEMETRY');
          global.OpenVIRTactileAudio.playFmcConfirmBeep(false);
          if (this.onLineSelect) this.onLineSelect(keyId, this.page, this.scratchpad);
          return;
        }
      } else if (this.page === 'DIAGNOSTICS') {
        if (keyId === 'R4') {
          this.setPage('TELEMETRY');
          if (this.onLineSelect) this.onLineSelect(keyId, this.page, this.scratchpad);
          return;
        }
      }

      this.renderScreen();
      if (this.onLineSelect) this.onLineSelect(keyId, this.page, this.scratchpad);
    }

    setPage(pageName) {
      this.page = pageName;
      this.applyVisualTheme();
      this.renderScreen();
    }

    updateTelemetry(patchObj = {}) {
      Object.assign(this.data, patchObj);
      this.renderScreen();
    }

    triggerAlert(lineKey, severity = 'CRITICAL', message = '') {
      if (!lineKey || lineKey === 'NONE') {
        this.alerts = {};
      } else {
        this.alerts = { [lineKey]: { severity, message } };
      }
      this.renderScreen();
    }

    applyPresetFault(code) {
      if (code === 'R2_HSCC') {
        this.triggerAlert('R2', 'CRITICAL', 'TRIP >312.0V LATCH!');
      } else if (code === 'R1_STALE') {
        this.triggerAlert('R1', 'CRITICAL', 'LINK LOST >500MS');
      } else if (code === 'L2_OVERVOLT') {
        this.triggerAlert('L2', 'CAUTION', '278.4 V [WARN]');
      } else {
        this.triggerAlert('NONE');
      }
    }

    renderScratchpad() {
      const pal = this.getPalette();
      if (this.scratchpadError) {
        this.spPrefixEl.textContent = 'ALERT:';
        this.spPrefixEl.style.color = '#ff453a';
        this.spTextEl.textContent = this.scratchpadError;
        this.spTextEl.style.color = '#ff6961';
      } else {
        this.spPrefixEl.textContent = 'SCRATCHPAD:';
        this.spPrefixEl.style.color = pal.dim;
        this.spTextEl.textContent = this.scratchpad || '';
        this.spTextEl.style.color = '#ff9f00';
      }
    }

    renderScreen() {
      const pal = this.getPalette();
      let rows = {};

      if (this.page === 'TELEMETRY') {
        this.pageTitleEl.textContent = 'OPENVI CDU // INIT & REF';
        this.pageNumEl.textContent = '1/3';
        const cStaged = this.data.currStaged !== null;
        const vStaged = this.data.voltStaged !== null;
        rows = {
          L1: {
            lbl: '< OUTPUT CURR [0-10A]',
            val: cStaged ? `${this.data.currStaged.toFixed(3)} A (STAGED)` : `${this.data.currActual.toFixed(3)} A`,
            tone: cStaged ? 'amber' : 'normal'
          },
          R1: { lbl: 'SYSTEM STATUS >', val: this.data.linkStatus, tone: 'normal' },
          L2: {
            lbl: '< COMPLIANCE V [10-300V]',
            val: vStaged ? `${this.data.voltStaged.toFixed(1)} V (STAGED)` : `${this.data.voltLimit.toFixed(1)} V SOFT`,
            tone: vStaged ? 'amber' : 'normal'
          },
          R2: { lbl: 'HSCC CROWBAR >', val: this.data.hsccStatus, tone: 'normal' },
          L3: { lbl: '< WAVEFORM MODE', val: this.data.waveModes[this.data.waveModeIdx], tone: 'normal' },
          R3: { lbl: 'AI MCP DRAFTS >', val: '1 PENDING [R3]', tone: 'amber' },
          L4: {
            lbl: '< ARM & COMMIT TO BUS',
            val: this.data.armToken ? `COMMITTED #${this.data.armToken}` : 'PRESS L4 TO COMMIT',
            tone: this.data.armToken ? 'amber' : 'normal'
          },
          R4: { lbl: 'CLEAR FAULTS >', val: '[RESET ALERTS]', tone: 'normal' }
        };
      } else if (this.page === 'AI_DRAFTS') {
        this.pageTitleEl.textContent = 'MCP READ/DRAFT DIFF';
        this.pageNumEl.textContent = '2/3';
        rows = {
          L1: { lbl: 'ACTIVE CURR SET', val: `${(this.data.currStaged ?? this.data.currActual).toFixed(3)} A`, tone: 'normal' },
          R1: { lbl: 'AI PROPOSED I >', val: `${this.data.aiDraftCurr.toFixed(3)} A (DRAFT)`, tone: 'amber' },
          L2: { lbl: 'ACTIVE VOLT LIM', val: `${(this.data.voltStaged ?? this.data.voltLimit).toFixed(1)} V`, tone: 'normal' },
          R2: { lbl: 'AI PROPOSED V >', val: `${this.data.aiDraftVolt.toFixed(1)} V (DRAFT)`, tone: 'amber' },
          L3: { lbl: 'XAI RATIONALE', val: 'CC HEADROOM +12%', tone: 'normal' },
          R3: { lbl: 'GOVERNANCE AIRGAP', val: 'DRAFT-ONLY OK', tone: 'normal' },
          L4: { lbl: '< COPY 6.250A TO PAD', val: '[LOAD TO PAD]', tone: 'amber' },
          R4: { lbl: 'COPY 270.0V TO PAD >', val: '[LOAD TO PAD]', tone: 'amber' }
        };
      } else {
        const vPeak = (this.data.voltReadV * 1.4142).toFixed(1);
        this.pageTitleEl.textContent = 'DSO & DSP DIAGNOSTICS';
        this.pageNumEl.textContent = '3/3';
        rows = {
          L1: { lbl: 'V_RMS / V_PEAK', val: `${this.data.voltReadV.toFixed(1)}V / ${vPeak}Vp`, tone: 'normal' },
          R1: { lbl: 'I_RMS / CREST', val: `${this.data.currActual.toFixed(3)}A / 1.414`, tone: 'normal' },
          L2: { lbl: 'PEAK GLITCH ENV', val: '0.42 V [MIN-MAX]', tone: 'normal' },
          R2: { lbl: 'THD_V / THD_I', val: '0.38% / 0.21%', tone: 'normal' },
          L3: { lbl: 'HYSTERESIS TRIG', val: 'ARMED ±2.5V BAND', tone: 'normal' },
          R3: { lbl: 'SUB-SAMPLE INT', val: 'DT = +0.18 TS', tone: 'cyan' },
          L4: { lbl: 'KERNEL STAGES', val: '4 SYNCED @ 60FPS', tone: 'normal' },
          R4: { lbl: 'RETURN INIT/REF >', val: '[BACK PAGE 1]', tone: 'amber' }
        };
      }

      Object.entries(rows).forEach(([k, cfg]) => {
        const cell = this.cells[k];
        if (!cell) return;
        const alert = this.alerts[k];
        cell.box.classList.remove('fault-critical', 'fault-caution');
        cell.lbl.textContent = cfg.lbl;

        if (alert) {
          cell.val.textContent = alert.message || cfg.val;
          if (alert.severity === 'CRITICAL') {
            cell.box.classList.add('fault-critical');
            cell.val.style.color = '#ff6961';
          } else {
            cell.box.classList.add('fault-caution');
            cell.val.style.color = '#ff9f00';
          }
        } else {
          cell.val.textContent = cfg.val;
          if (cfg.tone === 'amber') cell.val.style.color = '#ff9f00';
          else if (cfg.tone === 'cyan') cell.val.style.color = '#00ebd4';
          else cell.val.style.color = pal.main;
        }
      });

      this.renderScratchpad();
    }

    destroy() {
      if (this.unsubLight) this.unsubLight();
      window.removeEventListener('keydown', this.onKeyDown);
    }
  }

  global.OpenVICrtFmcUnit = OpenVICrtFmcUnit;
  global.OpenVI.registerWidget('OpenVICrtFmcUnit', {
    ctor: OpenVICrtFmcUnit,
    tag: 'openvi-crt-fmc',
    shortName: 'CDU/FMC',
    minCol: 6,
    minRow: 13,
    minWidthPx: 320,
    attributes: {
      'page':           { prop: 'page', type: 'string', apply: (w, v) => w.setPage(v) },
      'phosphor-color': { prop: 'phosphorColor', type: 'string', apply: (w, v) => { w.phosphorColor = v; w.applyVisualTheme(); w.renderScreen(); } },
      'fault':          { prop: 'initialFault', type: 'string', apply: (w, v) => w.applyPresetFault(v) },
      'scratchpad':     { prop: 'scratchpadValue', type: 'string', apply: (w, v) => { w.scratchpad = v; w.scratchpadError = ''; w.renderScratchpad(); } }
    },
    events: {
      onStageSetpoint: { name: 'openvi-stage', detail: (signalId, value) => ({ signalId, value }) },
      onArmCommit:     { name: 'openvi-commit', detail: (payload) => payload },
      onLineSelect:    { name: 'openvi-line-select', detail: (key, page, scratchpad) => ({ key, page, scratchpad }) }
    }
  });
})(window);
