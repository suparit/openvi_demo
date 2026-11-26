/* OpenVIAnalogMeter v1.2.0 (DG-2026-082) — 2nd-order ODE needle meter with lit SVG dial.
   Depends on: core/registry.js, core/chassis-kernel.js, core/light-bus.js, core/audio.js */
(function (global) {
  'use strict';

  // -----------------------------------------------------------------------
  // WIDGET 2: OpenVIAnalogMeter (v1.2.0 — DG-2026-082 Kernel-Powered)
  // -----------------------------------------------------------------------
  let meterSeq = 0;
  class OpenVIAnalogMeter {
    constructor(containerEl, options = {}) {
      this.container = containerEl;
      this.uid = ++meterSeq;
      this.min = options.min ?? 0.0;
      this.max = options.max ?? 300.0;
      this.cautionStart = options.cautionStart ?? 240.0;
      this.warnStart = options.warnStart ?? 270.0;
      this.value = options.value ?? 292.0;
      this.unit = options.unit || 'V';
      this.title = options.title || 'AC VOLTS';
      this.subTitle = options.subTitle || 'RMS • HSCC 312V';

      this.zeta = options.zeta ?? 0.70;
      this.omegaN = options.omegaN ?? 20.0;
      this.imbalance = options.imbalance ?? 0.04;
      this.dialStyle = options.dialStyle || 'AVIONICS_WARM';
      this.onInteractiveTarget = options.onInteractiveTarget || null;

      this.angleMin = (-126 * Math.PI) / 180;
      this.angleMax = (126 * Math.PI) / 180;
      const initRatio = Math.max(0, Math.min(1, (this.value - this.min) / (this.max - this.min)));
      this.theta = this.angleMin + initRatio * (this.angleMax - this.angleMin);
      this.thetaTarget = this.theta;
      this.velocity = 0;

      this.lastGl = global.OpenVIGlobalLight.state;
      this.vibParallax = { dx: 0, dy: 0, ax: 0, ay: 0 };
      this._vibSleeping = false;
      this._dirtyLight = true;

      this.init();
    }

    polar(cx, cy, r, radFromTop) {
      return {
        x: cx + r * Math.sin(radFromTop),
        y: cy - r * Math.cos(radFromTop)
      };
    }

    arcPath(cx, cy, r, radStart, radEnd) {
      if (radEnd - radStart <= 0.005) return '';
      const p1 = this.polar(cx, cy, r, radStart);
      const p2 = this.polar(cx, cy, r, radEnd);
      const large = (radEnd - radStart) > Math.PI ? 1 : 0;
      return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
    }

    mixRgb(c1, c2, t) {
      const k = Math.max(0, Math.min(1, t));
      const r = Math.round(c1[0] + (c2[0] - c1[0]) * k);
      const g = Math.round(c1[1] + (c2[1] - c1[1]) * k);
      const b = Math.round(c1[2] + (c2[2] - c1[2]) * k);
      return `rgb(${r},${g},${b})`;
    }

    init() {
      if (this.unsubLight) this.unsubLight();
      this.container.innerHTML = '';
      const u = this.uid;
      const isWarm = this.dialStyle === 'AVIONICS_WARM';

      this.pal = isWarm ? {
        dialMatteInner: '#121214',
        dialMatteOuter: '#070809',
        postGlowCore: 'rgba(255, 186, 92, 0.36)',
        postGlowMid: 'rgba(255, 152, 48, 0.11)',
        postRingGlow: 'rgba(255, 194, 112, 0.18)',
        arcNorm: '#1ea858', arcNormChamfer: '#07381e', arcNormSpec: '#b8f5cf',
        arcCaut: '#e5940a', arcCautChamfer: '#4f2806', arcCautSpec: '#fde68a',
        arcWarn: '#dc3027', arcWarnChamfer: '#4c0d0a', arcWarnSpec: '#fecaca',
        tickDay: '#e8dec6', tickMinorDay: '#918875', tickLume: '#ffdfa0',
        numDay: '#f2e7ce', numLume: '#ffe2a8', numWarn: '#ff695c',
        legendInk: '#b8ae99', subLegend: '#6e685c',
        bladeDark: [168, 156, 134], bladeBright: [255, 252, 242],
        tipDark: [168, 36, 24], tipBright: [255, 108, 76],
        lcdInk: '#4ade80', lcdGlow: 'rgba(74, 222, 128, 0.42)'
      } : {
        dialMatteInner: '#101419',
        dialMatteOuter: '#06080b',
        postGlowCore: 'rgba(0, 235, 212, 0.25)',
        postGlowMid: 'rgba(0, 235, 212, 0.07)',
        postRingGlow: 'rgba(0, 235, 212, 0.16)',
        arcNorm: '#00cbb8', arcNormChamfer: '#073b36', arcNormSpec: '#ccfbf1',
        arcCaut: '#eb9200', arcCautChamfer: '#4d2806', arcCautSpec: '#fef08a',
        arcWarn: '#e03128', arcWarnChamfer: '#4c0d0a', arcWarnSpec: '#fecaca',
        tickDay: '#e2e8f0', tickMinorDay: '#64748b', tickLume: '#99f6e4',
        numDay: '#e2e8f0', numLume: '#a5f3fc', numWarn: '#ff6b61',
        legendInk: '#94a3b8', subLegend: '#526075',
        bladeDark: [120, 152, 164], bladeBright: [244, 254, 255],
        tipDark: [0, 148, 136], tipBright: [186, 255, 248],
        lcdInk: '#00ebd4', lcdGlow: 'rgba(0, 235, 212, 0.42)'
      };

      const pal = this.pal;
      const cx = 120, cy = 120;
      this.cx = cx;
      this.cy = cy;

      const cautRatio = (this.cautionStart - this.min) / (this.max - this.min);
      const warnRatio = (this.warnStart - this.min) / (this.max - this.min);
      const cautAng = this.angleMin + cautRatio * (this.angleMax - this.angleMin);
      const warnAng = this.angleMin + warnRatio * (this.angleMax - this.angleMin);

      const fullGroovePath = this.arcPath(cx, cy, 85.2, this.angleMin, this.angleMax);
      const pathNorm = this.arcPath(cx, cy, 85.2, this.angleMin, cautAng);
      const pathCaut = this.arcPath(cx, cy, 85.2, cautAng, warnAng);
      const pathWarn = this.arcPath(cx, cy, 85.2, warnAng, this.angleMax);

      const complianceArcsSvg = `
        <path d="${fullGroovePath}" fill="none" stroke="#030405" stroke-width="6.4"/>
        <path class="groove-catchlight" d="${fullGroovePath}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="5.6"/>
        <g class="arc-contact-shadow" opacity="0.85">
          <path d="${pathNorm}" fill="none" stroke="#010203" stroke-width="4.2"/>
          <path d="${pathCaut}" fill="none" stroke="#010203" stroke-width="4.6"/>
          <path d="${pathWarn}" fill="none" stroke="#010203" stroke-width="5.0"/>
        </g>
        <path d="${pathNorm}" fill="none" stroke="${pal.arcNormChamfer}" stroke-width="4.2"/>
        <path d="${pathCaut}" fill="none" stroke="${pal.arcCautChamfer}" stroke-width="4.6"/>
        <path d="${pathWarn}" fill="none" stroke="${pal.arcWarnChamfer}" stroke-width="5.0"/>
        <path d="${pathNorm}" fill="none" stroke="${pal.arcNorm}" stroke-width="2.9"/>
        <path d="${pathCaut}" fill="none" stroke="${pal.arcCaut}" stroke-width="3.3"/>
        <path d="${pathWarn}" fill="none" stroke="${pal.arcWarn}" stroke-width="3.7"/>
        <g class="arc-spec-ridge" opacity="0.55">
          <path d="${pathNorm}" fill="none" stroke="${pal.arcNormSpec}" stroke-width="0.9"/>
          <path d="${pathCaut}" fill="none" stroke="${pal.arcCautSpec}" stroke-width="1.0"/>
          <path d="${pathWarn}" fill="none" stroke="${pal.arcWarnSpec}" stroke-width="1.1"/>
        </g>
      `;

      let ticksContact = '', ticksMain = '', ticksLume = '';
      let numsContact = '', numsMain = '', numsLume = '';
      const totalDivs = 60;
      for (let i = 0; i <= totalDivs; i++) {
        const ratio = i / totalDivs;
        const ang = this.angleMin + ratio * (this.angleMax - this.angleMin);
        const isMaj = i % 10 === 0;
        const isMed = !isMaj && (i % 5 === 0);

        const rOut = 81.6;
        const rIn = isMaj ? 70.0 : (isMed ? 74.4 : 78.0);
        const p1 = this.polar(cx, cy, rOut, ang);
        const p2 = this.polar(cx, cy, rIn, ang);
        const coords = `x1="${p1.x.toFixed(2)}" y1="${p1.y.toFixed(2)}" x2="${p2.x.toFixed(2)}" y2="${p2.y.toFixed(2)}"`;

        const dayCol = ratio >= warnRatio
          ? pal.arcWarn
          : (ratio >= cautRatio ? pal.arcCaut : (isMaj || isMed ? pal.tickDay : pal.tickMinorDay));
        const lumeCol = ratio >= warnRatio ? '#ff594d' : (ratio >= cautRatio ? '#ffc94d' : pal.tickLume);
        const sw = isMaj ? 2.05 : (isMed ? 1.35 : 0.85);

        ticksContact += `<line ${coords} stroke="#020304" stroke-width="${(sw + 0.45).toFixed(2)}"/>`;
        ticksMain += `<line ${coords} stroke="${dayCol}" stroke-width="${sw}"/>`;
        if (isMaj || isMed) ticksLume += `<line ${coords} stroke="${lumeCol}" stroke-width="${sw}"/>`;

        if (isMaj) {
          const pNum = this.polar(cx, cy, 57.5, ang);
          const val = Math.round(this.min + ratio * (this.max - this.min));
          const nx = pNum.x.toFixed(1), ny = (pNum.y + 3.8).toFixed(1);
          const nDay = ratio >= warnRatio ? pal.numWarn : pal.numDay;
          const nLume = ratio >= warnRatio ? '#ff6b5e' : pal.numLume;

          numsContact += `<text x="${nx}" y="${ny}" fill="#020304" font-size="11.2" font-weight="800" text-anchor="middle">${val}</text>`;
          numsMain += `<text x="${nx}" y="${ny}" fill="${nDay}" font-size="11.2" font-weight="800" text-anchor="middle">${val}</text>`;
          numsLume += `<text x="${nx}" y="${ny}" fill="${nLume}" font-size="11.2" font-weight="800" text-anchor="middle">${val}</text>`;
        }
      }

      const redP1 = this.polar(cx, cy, 88.0, this.angleMax);
      const redP2 = this.polar(cx, cy, 68.2, this.angleMax);
      const redCoords = `x1="${redP1.x.toFixed(1)}" y1="${redP1.y.toFixed(1)}" x2="${redP2.x.toFixed(1)}" y2="${redP2.y.toFixed(1)}"`;
      ticksContact += `<line ${redCoords} stroke="#020304" stroke-width="3.2"/>`;
      ticksMain += `<line ${redCoords} stroke="#e62e24" stroke-width="2.7"/>`;
      ticksLume += `<line ${redCoords} stroke="#ff594d" stroke-width="2.5"/>`;

      const wrap = document.createElement('div');
      wrap.className = 'openvi-chassis-box meter-module-chassis';
      wrap.innerHTML = `
        <div class="meter-header-row">
          <span class="seg-engraved-tag">ANALOG COIL // ${this.title}</span>
          <span class="seg-engraved-tag">v1.2.0 ODE</span>
        </div>
        <div class="meter-touch-lens" style="width:222px;height:222px;cursor:pointer;position:relative;" title="คลิกหรือลากบนหน้าปัดกระจกเพื่อกวาดเข็มทดสอบสด">
          <svg viewBox="10 10 220 220" width="100%" height="100%" style="display:block;overflow:visible;">
            <defs>
              <linearGradient id="bezelOuter-${u}" gradientUnits="userSpaceOnUse" x1="120" y1="16" x2="120" y2="224">
                <stop offset="0%" stop-color="#68707d"/>
                <stop offset="28%" stop-color="#2d3139"/>
                <stop offset="72%" stop-color="#14161a"/>
                <stop offset="100%" stop-color="#343942"/>
              </linearGradient>
              <linearGradient id="rehautGrad-${u}" gradientUnits="userSpaceOnUse" x1="120" y1="26" x2="120" y2="214">
                <stop offset="0%" stop-color="#040507"/>
                <stop offset="68%" stop-color="#12151a"/>
                <stop offset="100%" stop-color="#3a404b"/>
              </linearGradient>
              <radialGradient id="dialMatte-${u}" cx="50%" cy="48%" r="56%">
                <stop offset="0%" stop-color="${pal.dialMatteInner}"/>
                <stop offset="100%" stop-color="${pal.dialMatteOuter}"/>
              </radialGradient>
              <radialGradient id="extDialLight-${u}" gradientUnits="userSpaceOnUse" cx="100" cy="80" r="125">
                <stop offset="0%" stop-color="rgba(255,250,240,0.16)"/>
                <stop offset="55%" stop-color="rgba(210,220,235,0.04)"/>
                <stop offset="100%" stop-color="rgba(0,0,0,0.42)"/>
              </radialGradient>
              <radialGradient id="postLightCone-${u}" cx="50%" cy="10%" r="72%">
                <stop offset="0%" stop-color="${pal.postGlowCore}"/>
                <stop offset="46%" stop-color="${pal.postGlowMid}"/>
                <stop offset="100%" stop-color="rgba(0,0,0,0)"/>
              </radialGradient>
              <radialGradient id="postRing-${u}" cx="50%" cy="50%" r="50%">
                <stop offset="68%" stop-color="rgba(0,0,0,0)"/>
                <stop offset="92%" stop-color="${pal.postRingGlow}"/>
                <stop offset="100%" stop-color="rgba(0,0,0,0)"/>
              </radialGradient>
              <linearGradient id="mirrorBand-${u}" gradientUnits="userSpaceOnUse" x1="40" y1="40" x2="200" y2="200">
                <stop offset="0%" stop-color="rgba(148,163,184,0.05)"/>
                <stop offset="47%" stop-color="rgba(226,232,240,0.24)"/>
                <stop offset="53%" stop-color="rgba(148,163,184,0.04)"/>
                <stop offset="100%" stop-color="rgba(203,213,225,0.16)"/>
              </linearGradient>
              <linearGradient id="hubCap-${u}" gradientUnits="userSpaceOnUse" x1="108" y1="108" x2="132" y2="132">
                <stop offset="0%" stop-color="#5d6573"/>
                <stop offset="48%" stop-color="#23272e"/>
                <stop offset="100%" stop-color="#0b0d10"/>
              </linearGradient>
              <linearGradient id="glassGlare-${u}" x1="50%" y1="0%" x2="50%" y2="100%">
                <stop offset="0%" stop-color="rgba(255,255,255,0.26)"/>
                <stop offset="38%" stop-color="rgba(215,240,255,0.08)"/>
                <stop offset="100%" stop-color="rgba(255,255,255,0)"/>
              </linearGradient>
              <filter id="mattePatina-${u}" x="0%" y="0%" width="100%" height="100%">
                <feTurbulence type="fractalNoise" baseFrequency="0.92" numOctaves="3" result="grain"/>
                <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.09 0" in="grain"/>
              </filter>
              <filter id="needleShadowFilter-${u}" filterUnits="userSpaceOnUse" x="0" y="0" width="240" height="240">
                <feGaussianBlur class="needle-penumbra-blur" stdDeviation="1.45"/>
              </filter>
              <filter id="rehautShadow-${u}" filterUnits="userSpaceOnUse" x="0" y="0" width="240" height="240">
                <feGaussianBlur stdDeviation="3.8"/>
              </filter>
              <clipPath id="dialClip-${u}">
                <circle cx="${cx}" cy="${cy}" r="89.5"/>
              </clipPath>
            </defs>

            <circle cx="${cx}" cy="${cy + 2}" r="104.5" fill="rgba(0,0,0,0.68)"/>
            <circle cx="${cx}" cy="${cy}" r="104" fill="url(#bezelOuter-${u})" stroke="#090a0d" stroke-width="1.5"/>
            <circle class="patina-wear" cx="${cx}" cy="${cy}" r="101.2" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="0.5" stroke-dasharray="14 6 5 8"/>
            <circle cx="${cx}" cy="${cy}" r="97.2" fill="#15181d" stroke="rgba(255,255,255,0.12)" stroke-width="0.8"/>
            <circle cx="${cx}" cy="${cy}" r="94" fill="url(#rehautGrad-${u})" stroke="#050608" stroke-width="1.5"/>

            <g clip-path="url(#dialClip-${u})">
              <circle cx="${cx}" cy="${cy}" r="90" fill="url(#dialMatte-${u})"/>
              <circle class="ext-dial-sheen" cx="${cx}" cy="${cy}" r="90" fill="url(#extDialLight-${u})"/>
              <g class="internal-postlight-group">
                <circle cx="${cx}" cy="${cy}" r="90" fill="url(#postLightCone-${u})"/>
                <circle cx="${cx}" cy="${cy}" r="90" fill="url(#postRing-${u})"/>
              </g>
              <rect class="patina-grain" x="30" y="30" width="180" height="180" filter="url(#mattePatina-${u})" style="pointer-events:none;"/>
              <path d="${this.arcPath(cx, cy, 69.5, this.angleMin, this.angleMax)}" fill="none" stroke="url(#mirrorBand-${u})" stroke-width="3.8"/>
              ${complianceArcsSvg}
              <g class="markings-contact" opacity="0.85">${ticksContact}${numsContact}</g>
              <g class="markings-day">${ticksMain}${numsMain}</g>
              <g class="markings-lume" style="mix-blend-mode:screen;" opacity="0.45">${ticksLume}${numsLume}</g>

              <text x="${cx}" y="149" fill="${pal.legendInk}" font-size="8.8" font-weight="800" letter-spacing="1.2" text-anchor="middle">${this.title}</text>
              <text x="${cx}" y="157.5" fill="${pal.subLegend}" font-size="6.4" font-weight="700" letter-spacing="0.55" text-anchor="middle">${this.subTitle}</text>

              <rect x="86" y="162" width="68" height="20.5" rx="3" fill="#040507" stroke="#242932" stroke-width="1.1"/>
              <line x1="87" y1="182" x2="153" y2="182" stroke="rgba(255,255,255,0.20)" stroke-width="0.8"/>
              <text class="readout" x="${cx}" y="176.2" fill="${pal.lcdInk}" font-size="11.8" font-weight="800" text-anchor="middle">0.0 V</text>

              <circle class="bezel-cast-ring" cx="${cx}" cy="${cy}" r="96" fill="none" stroke="rgba(0,0,0,0.82)" stroke-width="14" filter="url(#rehautShadow-${u})"/>

              <g class="needle-shadow-offset" opacity="0.65" filter="url(#needleShadowFilter-${u})">
                <g class="needle-shadow-rot">
                  <polygon points="120,37.5 117.0,114 116.2,138.5 123.8,138.5 123.0,114"/>
                </g>
              </g>

              <g class="needle-group">
                <polygon points="120,120 117.0,120 115.8,136.0 117.4,138.5 120,138.5" fill="#2b303a"/>
                <polygon points="120,120 120,138.5 122.6,138.5 124.2,136.0 123.0,120" fill="#12151a"/>
                <polygon points="120,100 117.2,100 116.8,120 120,120" fill="#2d323b"/>
                <polygon points="120,100 120,120 123.2,120 122.8,100" fill="#14171d"/>
                <polygon class="blade-left" points="120,37.5 117.9,53 117.2,100 120,100" fill="#fffdf5"/>
                <polygon class="blade-right" points="120,37.5 120,100 122.8,100 122.1,53" fill="#b8aa90"/>
                <polygon class="tip-left" points="120,37.5 118.1,50 120,50" fill="#ff6b4a"/>
                <polygon class="tip-right" points="120,37.5 120,50 121.9,50" fill="#b8251a"/>
                <line class="blade-spine" x1="120" y1="38.5" x2="120" y2="100" stroke="#ffffff" stroke-width="0.6" opacity="0.8"/>
              </g>

              <circle class="hub-cast-shadow" cx="${cx + 1.4}" cy="${cy + 2.4}" r="11.8" fill="rgba(0,0,0,0.68)"/>
              <circle cx="${cx}" cy="${cy}" r="11.5" fill="url(#hubCap-${u})" stroke="#090b0e" stroke-width="1.1"/>
              <circle cx="${cx}" cy="${cy}" r="7.8" fill="#15181e" stroke="rgba(255,255,255,0.14)" stroke-width="0.65"/>
              <circle class="pinion-spec" cx="${cx - 0.5}" cy="${cy - 0.5}" r="2.4" fill="#cbd5e1" stroke="#0f172a" stroke-width="0.65"/>

              <circle class="patina-dust" cx="${cx}" cy="${cy}" r="88.8" fill="none" stroke="rgba(190,185,172,0.09)" stroke-width="2.2" style="pointer-events:none;"/>
              <g class="glass-glare-group" style="pointer-events:none;">
                <ellipse cx="${cx}" cy="${cy - 46}" rx="68" ry="38" fill="url(#glassGlare-${u})"/>
                <path d="${this.arcPath(cx, cy, 87.2, 2.15, 2.90)}" fill="none" stroke="rgba(130,220,255,0.14)" stroke-width="2.0" stroke-linecap="round"/>
              </g>
            </g>
          </svg>
        </div>
        <div class="meter-footer-row">
          <span>DRAG LENS TO SWEEP</span>
          <span class="seg-engraved-tag">0.04 RAD/G</span>
        </div>
      `;

      this.container.appendChild(wrap);
      global.OpenVIChassisKernel.renderDzusCorners(wrap, 8);

      this.wrapEl = wrap;
      this.engravedTags = wrap.querySelectorAll('.seg-engraved-tag');
      this.touchLens = wrap.querySelector('.meter-touch-lens');
      this.needleEl = wrap.querySelector('.needle-group');
      this.shadowOffsetEl = wrap.querySelector('.needle-shadow-offset');
      this.shadowRotEl = wrap.querySelector('.needle-shadow-rot');
      this.penumbraBlurEl = wrap.querySelector('.needle-penumbra-blur');
      this.bladeLeftEl = wrap.querySelector('.blade-left');
      this.bladeRightEl = wrap.querySelector('.blade-right');
      this.tipLeftEl = wrap.querySelector('.tip-left');
      this.tipRightEl = wrap.querySelector('.tip-right');
      this.bladeSpineEl = wrap.querySelector('.blade-spine');

      this.bezelGradEl = wrap.querySelector(`#bezelOuter-${u}`);
      this.rehautGradEl = wrap.querySelector(`#rehautGrad-${u}`);
      this.extDialGradEl = wrap.querySelector(`#extDialLight-${u}`);
      this.mirrorGradEl = wrap.querySelector(`#mirrorBand-${u}`);
      this.hubGradEl = wrap.querySelector(`#hubCap-${u}`);

      this.extDialSheenEl = wrap.querySelector('.ext-dial-sheen');
      this.postLightGroupEl = wrap.querySelector('.internal-postlight-group');
      this.markingsContactEl = wrap.querySelector('.markings-contact');
      this.markingsDayEl = wrap.querySelector('.markings-day');
      this.markingsLumeEl = wrap.querySelector('.markings-lume');
      this.arcContactEl = wrap.querySelector('.arc-contact-shadow');
      this.arcSpecEl = wrap.querySelector('.arc-spec-ridge');
      this.grooveCatchEl = wrap.querySelector('.groove-catchlight');
      this.bezelCastRingEl = wrap.querySelector('.bezel-cast-ring');
      this.hubShadowEl = wrap.querySelector('.hub-cast-shadow');
      this.pinionSpecEl = wrap.querySelector('.pinion-spec');
      this.glassGlareGroupEl = wrap.querySelector('.glass-glare-group');
      this.patinaEls = wrap.querySelectorAll('.patina-wear, .patina-grain, .patina-dust');
      this.readoutEl = wrap.querySelector('.readout');

      let lensDragging = false;
      const pickFromPointer = (ev) => {
        const rect = this.touchLens.getBoundingClientRect();
        const px = ((ev.clientX - rect.left) / rect.width) * 220 + 10 - cx;
        const py = ((ev.clientY - rect.top) / rect.height) * 220 + 10 - cy;
        if (Math.hypot(px, py) < 15) return;
        const ang = Math.atan2(px, -py);
        if (ang < this.angleMin - 0.35 || ang > this.angleMax + 0.35) return;
        const clampedAng = Math.max(this.angleMin, Math.min(this.angleMax, ang));
        const ratio = (clampedAng - this.angleMin) / (this.angleMax - this.angleMin);
        const pickedVal = Math.round(this.min + ratio * (this.max - this.min));
        this.updateValue(pickedVal);
        if (this.onInteractiveTarget) this.onInteractiveTarget(pickedVal);
      };

      this.touchLens.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        lensDragging = true;
        global.OpenVIRTactileAudio.playClick(980);
        pickFromPointer(e);
        this.touchLens.setPointerCapture(e.pointerId);
      });
      this.touchLens.addEventListener('pointermove', (e) => {
        if (lensDragging) pickFromPointer(e);
      });
      const stopLens = () => { lensDragging = false; };
      this.touchLens.addEventListener('pointerup', stopLens);
      this.touchLens.addEventListener('pointercancel', stopLens);

      this.unsubLight = global.OpenVIGlobalLight.subscribe((gl) => {
        this.lastGl = gl;
        this._dirtyLight = true;
        this.renderOpticsAndNeedle(this.vibParallax);
      });
    }

    setDialStyle(styleName) {
      this.dialStyle = styleName;
      this.init();
    }

    updateValue(val) {
      this.value = Math.max(this.min, Math.min(this.max, val));
      const ratio = (this.value - this.min) / (this.max - this.min);
      this.thetaTarget = this.angleMin + ratio * (this.angleMax - this.angleMin);
      this._vibSleeping = false;
    }

    renderOpticsAndNeedle(disp = { dx: 0, dy: 0 }) {
      if (!this.wrapEl) return;
      const cx = this.cx, cy = this.cy;
      const deg = (this.theta * 180) / Math.PI;
      const rotCmd = `rotate(${deg.toFixed(2)} ${cx} ${cy})`;
      this.needleEl.setAttribute('transform', rotCmd);
      this.shadowRotEl.setAttribute('transform', rotCmd);
      this.readoutEl.textContent = `${this.value.toFixed(1)} ${this.unit}`;

      const opt = global.OpenVIChassisKernel.calcOptics(this.lastGl, disp, 4.8);
      this.wrapEl.style.background = opt.chassisBg;
      this.engravedTags.forEach((el) => {
        el.style.opacity = opt.tickAlpha;
        el.style.textShadow = opt.tickShadow;
      });

      const { ux, uy, cotEl, extI, postI, patI, px, py, azDeg, elRad } = opt;
      const sx = -ux * cotEl;
      const sy = -uy * cotEl;
      const azDegStr = azDeg.toFixed(1);

      this.bezelGradEl.setAttribute('gradientTransform', `rotate(${azDegStr} ${cx} ${cy})`);
      this.rehautGradEl.setAttribute('gradientTransform', `rotate(${azDegStr} ${cx} ${cy})`);
      this.mirrorGradEl.setAttribute('gradientTransform', `rotate(${azDegStr} ${cx} ${cy})`);
      this.hubGradEl.setAttribute('gradientTransform', `rotate(${azDegStr} ${cx} ${cy})`);

      this.extDialGradEl.setAttribute('cx', (cx + ux * 42).toFixed(1));
      this.extDialGradEl.setAttribute('cy', (cy + uy * 42).toFixed(1));
      this.extDialSheenEl.setAttribute('opacity', (0.12 + 0.88 * extI).toFixed(3));

      this.bezelCastRingEl.setAttribute('cx', (cx + sx * 4.8 + px * 0.5).toFixed(2));
      this.bezelCastRingEl.setAttribute('cy', (cy + sy * 4.8 + py * 0.5).toFixed(2));
      this.bezelCastRingEl.setAttribute('opacity', (0.35 + 0.58 * extI).toFixed(3));

      const contactScale = Math.min(0.82, 0.42 * cotEl);
      this.markingsContactEl.setAttribute('transform', `translate(${(-ux * contactScale).toFixed(2)}, ${(-uy * contactScale).toFixed(2)})`);
      this.markingsContactEl.setAttribute('opacity', (0.35 + 0.55 * extI).toFixed(3));

      const grooveShadow = Math.min(0.95, 0.52 * cotEl);
      this.arcContactEl.setAttribute('transform', `translate(${(-ux * grooveShadow).toFixed(2)}, ${(-uy * grooveShadow).toFixed(2)})`);
      this.arcSpecEl.setAttribute('transform', `translate(${(ux * 0.42).toFixed(2)}, ${(uy * 0.42).toFixed(2)})`);
      this.arcSpecEl.setAttribute('opacity', (0.14 + 0.68 * extI).toFixed(3));
      this.grooveCatchEl.setAttribute('transform', `translate(${(-ux * 0.65).toFixed(2)}, ${(-uy * 0.65).toFixed(2)})`);
      this.grooveCatchEl.setAttribute('opacity', (0.04 + 0.16 * extI).toFixed(3));

      const dayMarkOpacity = Math.max(0.18, Math.min(1.0, 0.22 + 0.78 * extI + 0.28 * postI));
      this.markingsDayEl.setAttribute('opacity', dayMarkOpacity.toFixed(3));
      this.postLightGroupEl.setAttribute('opacity', postI.toFixed(3));
      const lumeOpacity = postI * (0.32 + 0.68 * (1 - extI * 0.65));
      this.markingsLumeEl.setAttribute('opacity', lumeOpacity.toFixed(3));

      const needleHeightMm = 3.1;
      const nSx = sx * needleHeightMm + px;
      const nSy = sy * needleHeightMm + py;
      this.shadowOffsetEl.setAttribute('transform', `translate(${nSx.toFixed(2)}, ${nSy.toFixed(2)})`);
      this.shadowOffsetEl.setAttribute('opacity', (0.18 + 0.62 * extI + 0.14 * postI).toFixed(3));
      const penumbra = 1.05 + 0.55 * Math.min(2.4, cotEl);
      this.penumbraBlurEl.setAttribute('stdDeviation', penumbra.toFixed(2));

      const nLx = -Math.cos(this.theta), nLy = -Math.sin(this.theta);
      const dotLeft = nLx * ux + nLy * uy;
      const baseIllum = 0.25 + 0.65 * extI + 0.32 * postI;
      const leftShade = Math.max(0.15, Math.min(1, baseIllum * (0.68 + 0.38 * dotLeft)));
      const rightShade = Math.max(0.15, Math.min(1, baseIllum * (0.68 - 0.38 * dotLeft)));

      this.bladeLeftEl.setAttribute('fill', this.mixRgb(this.pal.bladeDark, this.pal.bladeBright, leftShade));
      this.bladeRightEl.setAttribute('fill', this.mixRgb(this.pal.bladeDark, this.pal.bladeBright, rightShade));
      this.tipLeftEl.setAttribute('fill', this.mixRgb(this.pal.tipDark, this.pal.tipBright, leftShade));
      this.tipRightEl.setAttribute('fill', this.mixRgb(this.pal.tipDark, this.pal.tipBright, rightShade));
      this.bladeSpineEl.setAttribute('opacity', (0.25 + 0.65 * Math.max(extI, postI * 0.7)).toFixed(2));

      this.hubShadowEl.setAttribute('cx', (cx + sx * 1.65 + px * 0.4).toFixed(2));
      this.hubShadowEl.setAttribute('cy', (cy + sy * 1.65 + py * 0.4).toFixed(2));
      this.hubShadowEl.setAttribute('opacity', (0.25 + 0.58 * extI).toFixed(3));
      this.pinionSpecEl.setAttribute('cx', (cx + ux * 0.9).toFixed(2));
      this.pinionSpecEl.setAttribute('cy', (cy + uy * 0.9).toFixed(2));

      const glareShift = 18 * Math.cos(elRad);
      this.glassGlareGroupEl.setAttribute(
        'transform',
        `translate(${(ux * glareShift - px * 0.85).toFixed(2)}, ${(uy * glareShift - py * 0.85).toFixed(2)}) rotate(${azDegStr} ${cx} ${cy})`
      );
      const glareAlpha = patI * (0.12 + 0.88 * extI);
      this.glassGlareGroupEl.setAttribute('opacity', glareAlpha.toFixed(3));

      this.patinaEls.forEach((el) => el.setAttribute('opacity', patI.toFixed(2)));

      const lcdBright = Math.max(0.35, Math.max(postI, extI * 0.75));
      this.readoutEl.style.opacity = lcdBright.toFixed(2);
      this.readoutEl.style.textShadow = `0 0 ${(3 + 7 * postI).toFixed(1)}px ${this.pal.lcdGlow}`;
    }

    applyVibrationFrame(disp, accel, dt = 0.016) {
      const vibIdle = global.OpenVIChassisKernel.isVibrationIdle(disp, accel);
      const needleSettled = Math.abs(this.thetaTarget - this.theta) < 0.0003 && Math.abs(this.velocity) < 0.001;

      if (vibIdle && needleSettled && !this._dirtyLight) {
        if (!this._vibSleeping) {
          this._vibSleeping = true;
          this.theta = this.thetaTarget;
          this.velocity = 0;
          this.vibParallax = { dx: 0, dy: 0, ax: 0, ay: 0 };
          this.renderOpticsAndNeedle({ dx: 0, dy: 0 });
        }
        return;
      }

      this._vibSleeping = false;
      this._dirtyLight = false;
      this.vibParallax = { dx: disp.dx, dy: disp.dy, ax: accel.ax, ay: accel.ay };

      const h = Math.min(0.05, Math.max(0.001, dt)) / 6;
      const vibTorque = (accel.ax * Math.cos(this.theta) + accel.ay * Math.sin(this.theta)) * this.imbalance;
      for (let s = 0; s < 6; s++) {
        const forced = (this.thetaTarget - this.theta) + vibTorque;
        const alpha = (this.omegaN * this.omegaN * forced) - (2 * this.zeta * this.omegaN * this.velocity);
        this.velocity += alpha * h;
        this.theta += this.velocity * h;
      }

      this.renderOpticsAndNeedle(disp);
    }

    destroy() {
      if (this.unsubLight) this.unsubLight();
    }
  }

  global.OpenVIAnalogMeter = OpenVIAnalogMeter;
  global.OpenVI.registerWidget('OpenVIAnalogMeter', {
    ctor: OpenVIAnalogMeter,
    tag: 'openvi-analog-meter',
    shortName: 'AnalogMeter',
    minCol: 4,
    minRow: 9,
    minWidthPx: 260,
    attributes: {
      'value':         { prop: 'value', type: 'number', apply: (w, v) => w.updateValue(v) },
      'min':           { prop: 'min', type: 'number' },
      'max':           { prop: 'max', type: 'number' },
      'caution-start': { prop: 'cautionStart', type: 'number' },
      'warn-start':    { prop: 'warnStart', type: 'number' },
      'unit':          { prop: 'unit', type: 'string' },
      'dial-title':    { prop: 'title', type: 'string' },
      'sub-title':     { prop: 'subTitle', type: 'string' },
      'dial-style':    { prop: 'dialStyle', type: 'string', apply: (w, v) => w.setDialStyle(v) },
      'imbalance':     { prop: 'imbalance', type: 'number', apply: (w, v) => { w.imbalance = v; w._vibSleeping = false; } }
    },
    events: {
      onInteractiveTarget: { name: 'openvi-target', detail: (value) => ({ value }) }
    }
  });
})(window);
