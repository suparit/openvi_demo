/* OpenVIChassisKernel — shared chassis optics, DZUS fasteners & multi-stage shock loop.
   Depends on: audio.js, light-bus.js, vibration-bus.js */
(function (global) {
  'use strict';

  const OpenVIRTactileAudio = global.OpenVIRTactileAudio;
  const OpenVIGlobalLight = global.OpenVIGlobalLight;
  const OpenVIGlobalVibration = global.OpenVIGlobalVibration;

  // 4. SHARED CHASSIS, OPTICS & MULTI-STAGE KERNEL (v1.2 — DG-2026-078..084)
  let stageSeq = 0;
  class OpenVIChassisKernel {
    static injectCoreStyles() {
      if (typeof document === 'undefined') return;
      if (document.getElementById('openvi-chassis-kernel-css')) return;
      const st = document.createElement('style');
      st.id = 'openvi-chassis-kernel-css';
      st.textContent = `
        .openvi-chassis-box {
          position: relative;
          background: radial-gradient(circle at 45% 25%, #2a2d33 0%, #17181c 78%, #0d0e11 100%);
          border: 1.5px solid #3e4451;
          border-top-color: #555d6e;
          border-radius: 9px;
          user-select: none;
          box-shadow: 0 20px 38px rgba(0,0,0,0.82), inset 0 1px 0 rgba(255,255,255,0.12), 0 4px 10px rgba(0,0,0,0.55);
        }
        .dzus-socket-well {
          position: absolute;
          width: 22px;
          height: 22px;
          background: #080a0d;
          border-radius: 50%;
          border: 1px solid #333842;
          border-bottom-color: #4b5260;
          box-shadow: inset 0 3px 6px rgba(0,0,0,0.95);
          z-index: 5;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .dzus-fastener {
          width: 14px;
          height: 14px;
          border-radius: 50%;
          background: conic-gradient(from -45deg, #6c7585, #1e2024, #9ca6b5, #121316, #6c7585);
          border: 1.1px solid #090a0d;
          box-shadow: 0 2.2px 4px rgba(0,0,0,0.8), inset 0 1px 1px rgba(255,255,255,0.35);
          position: relative;
          cursor: pointer;
          transition: transform 0.12s ease;
        }
        .dzus-fastener::before {
          content: "";
          position: absolute;
          inset: 4px;
          background: #060709;
          clip-path: polygon(
            42% 0%, 58% 0%, 58% 42%, 100% 42%, 100% 58%, 58% 58%,
            58% 100%, 42% 100%, 42% 58%, 0% 58%, 0% 42%, 42% 42%
          );
          box-shadow: inset 0 1px 1.5px rgba(255,255,255,0.18);
        }
        .dzus-fastener:hover { filter: brightness(1.15); }
        .vib-mount { width: 100%; display: flex; justify-content: center; will-change: transform; }
      `;
      document.head.appendChild(st);
    }

    static isVibrationIdle(disp, accel) {
      return accel.mag < 0.002 && Math.abs(disp.dx) < 0.02 && Math.abs(disp.dy) < 0.02;
    }

    static calcOptics(gl = OpenVIGlobalLight.state, disp = { dx: 0, dy: 0 }, shadowDepthPx = 5.6) {
      const azDeg = gl.azimuth ?? 190;
      const elDeg = Math.max(10, Math.min(85, gl.elevation ?? 72));
      const azRad = (azDeg * Math.PI) / 180;
      const elRad = (elDeg * Math.PI) / 180;

      const extI = Math.max(0, Math.min(1, (gl.extIntensity ?? 100) / 100));
      const postI = Math.max(0, Math.min(1, (gl.postLight ?? 81) / 100));
      const patI = Math.max(0, Math.min(1, (gl.glassPatina ?? 86) / 100));

      const ux = Math.sin(azRad);
      const uy = -Math.cos(azRad);
      const cotEl = Math.min(2.8, Math.cos(elRad) / Math.sin(elRad));

      const px = (disp.dx || 0) * 0.5;
      const py = (disp.dy || 0) * 0.5;

      const sx = (-ux * cotEl * shadowDepthPx + px).toFixed(1);
      const sy = (-uy * cotEl * shadowDepthPx + py).toFixed(1);

      const gx = (50 + ux * 28 - px * 0.85).toFixed(1);
      const gy = (50 + uy * 28 - py * 0.85).toFixed(1);
      const glareOp = (patI * extI * 0.20).toFixed(3);

      return {
        azDeg, elDeg, azRad, elRad,
        ux, uy, cotEl, extI, postI, patI, px, py, sx, sy, gx, gy, glareOp,
        chassisBg: `linear-gradient(${(azDeg + 180) % 360}deg, #121417 0%, #1b1c1e 54%, #2e323a 100%)`,
        bezelBoxShadow: `inset ${sx}px ${sy}px 18px rgba(0,0,0,${(0.55 + 0.38 * extI).toFixed(2)}), inset 0 0 26px rgba(0,0,0,0.84)`,
        glareBg: `radial-gradient(ellipse at ${gx}% ${gy}%, rgba(255,255,255,${glareOp}) 0%, rgba(160,240,255,${(glareOp * 0.25).toFixed(3)}) 36%, rgba(0,0,0,0) 66%)`,
        tickAlpha: (0.25 + 0.75 * postI).toFixed(2),
        tickShadow: `0 0 ${(2 + 7 * postI).toFixed(1)}px rgba(255, 180, 50, ${(0.3 + 0.65 * postI).toFixed(2)})`
      };
    }

    static renderDzusCorners(chassisEl, insetPx = 8) {
      this.injectCoreStyles();
      const positions = [
        `top:${insetPx}px;left:${insetPx}px`,
        `top:${insetPx}px;right:${insetPx}px`,
        `bottom:${insetPx}px;left:${insetPx}px`,
        `bottom:${insetPx}px;right:${insetPx}px`
      ];
      positions.forEach((pos) => {
        const well = document.createElement('span');
        well.className = 'dzus-socket-well';
        well.style.cssText = pos;
        const bolt = document.createElement('span');
        bolt.className = 'dzus-fastener';
        bolt.title = 'สลักยึดแผงควบคุม 3D DZUS (คลิกเพื่อหมุนล็อก)';
        let rotation = 0;
        bolt.addEventListener('click', () => {
          rotation = (rotation + 90) % 360;
          bolt.style.transform = `scale(0.95) rotate(${rotation}deg)`;
          OpenVIRTactileAudio.playClick(320);
          setTimeout(() => { bolt.style.transform = `rotate(${rotation}deg)`; }, 80);
        });
        well.appendChild(bolt);
        chassisEl.appendChild(well);
      });
    }

    static _ensureLoop() {
      if (this._rafId) return;
      const reduceMotion = global.matchMedia
        ? global.matchMedia('(prefers-reduced-motion: reduce)')
        : { matches: false };
      let lastMs = performance.now();

      const loop = (now) => {
        if (this._stages.size === 0) {
          this._rafId = null;
          return;
        }
        const dt = Math.min(0.05, Math.max(0.001, (now - lastMs) / 1000));
        lastMs = now;

        OpenVIGlobalVibration.tick(dt);
        const rawDisp = OpenVIGlobalVibration.disp();
        const rawAccel = OpenVIGlobalVibration.accel();

        const disp = reduceMotion.matches ? { dx: 0, dy: 0 } : rawDisp;
        const accel = reduceMotion.matches ? { ax: 0, ay: 0, mag: 0 } : rawAccel;
        const idle = this.isVibrationIdle(disp, accel);
        const hostTransform = idle
          ? 'none'
          : `translate3d(${disp.dx.toFixed(2)}px, ${disp.dy.toFixed(2)}px, 0) rotate(${(accel.ax * 0.15).toFixed(3)}deg)`;

        if (typeof this.onGlobalTick === 'function') {
          this.onGlobalTick(disp, accel, dt);
        }

        this._stages.forEach((entry) => {
          if (entry.mountHost && entry.mountHost.style.transform !== hostTransform) {
            entry.mountHost.style.transform = hostTransform;
          }
          if (typeof entry.onFrame === 'function') {
            entry.onFrame(disp, accel, dt);
          }
        });

        this._rafId = requestAnimationFrame(loop);
      };
      this._rafId = requestAnimationFrame(loop);
    }

    static mountShockStage(stageContainerEl, onFrameCallback = null) {
      this.injectCoreStyles();
      this._stages.forEach((entry) => {
        if (entry.stageContainerEl === stageContainerEl) this._stages.delete(entry);
      });

      const sid = ++stageSeq;
      let mountHost = stageContainerEl.querySelector('.vib-mount');
      let pillEl = stageContainerEl.querySelector('.stage-readout-pill');

      if (!mountHost || !pillEl) {
        stageContainerEl.innerHTML = '';
        mountHost = document.createElement('div');
        mountHost.className = 'vib-mount';
        mountHost.id = `vibMountHost-${sid}`;
        pillEl = document.createElement('div');
        pillEl.className = 'stage-readout-pill';
        pillEl.id = `stagePill-${sid}`;
        stageContainerEl.append(mountHost, pillEl);
      }

      const stageEntry = { stageContainerEl, mountHost, pillEl, onFrame: onFrameCallback };
      this._stages.add(stageEntry);
      this._ensureLoop();

      return {
        mountHost,
        pillEl,
        setPillText: (txt) => { if (pillEl) pillEl.textContent = txt; },
        unmount: () => { this._stages.delete(stageEntry); }
      };
    }
  }
  OpenVIChassisKernel._rafId = null;
  OpenVIChassisKernel._stages = new Set();
  OpenVIChassisKernel.onGlobalTick = null;

  global.OpenVIChassisKernel = OpenVIChassisKernel;
})(window);
