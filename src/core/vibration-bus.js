/* OpenVIGlobalVibration — shared airframe vibration bus (single-rAF pull) */
(function (global) {
  'use strict';

  // 3. GLOBAL AIRFRAME VIBRATION BUS (Single-rAF Pull Bus)
  const VIB_PROFILES = {
    OFF:         { amp: 0.00, gust: 0.00, engineHz: 24, mountHz: 9,  dispScale: 40 },
    GROUND_IDLE: { amp: 0.07, gust: 0.12, engineHz: 16, mountHz: 8,  dispScale: 42 },
    CRUISE:      { amp: 0.12, gust: 0.25, engineHz: 24, mountHz: 9,  dispScale: 40 },
    TURBULENCE:  { amp: 0.36, gust: 0.95, engineHz: 19, mountHz: 11, dispScale: 48 },
    ATE_SIGNAL:  { amp: 0.28, gust: 0.05, engineHz: 55, mountHz: 14, dispScale: 45 }
  };

  class OpenVIGlobalVibration {
    static set(partial = {}) {
      Object.assign(this.state, partial);
      this.listeners.forEach((fn) => {
        try { fn(this.state); } catch (_) {}
      });
    }
    static subscribe(fn) {
      this.listeners.add(fn);
      fn(this.state);
      return () => this.listeners.delete(fn);
    }
    static applyProfile(name) {
      const preset = VIB_PROFILES[name] || VIB_PROFILES.OFF;
      this.set({ profile: name, ...preset });
    }
    static triggerImpulse(peakG = 0.95) {
      this.joltG = Math.max(this.joltG, peakG);
      this.ouX += (Math.random() - 0.5) * 1.4;
      this.ouY += (Math.random() - 0.5) * 1.4;
    }
    static gaussianRandom() {
      const u1 = Math.max(1e-7, Math.random());
      const u2 = Math.random();
      return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    }
    static tick(dt) {
      const clampedDt = Math.min(0.05, Math.max(0.001, dt));
      this.clock += clampedDt;
      const s = this.state;
      if (s.profile === 'OFF' && s.amp <= 0.0001 && this.joltG <= 0.001) {
        this.curAx = 0; this.curAy = 0; this.curDx = 0; this.curDy = 0;
        return;
      }
      const tau = 0.6;
      const sqrtDt = Math.sqrt(clampedDt);
      this.ouX += (-this.ouX / tau) * clampedDt + s.gust * sqrtDt * this.gaussianRandom() * 1.2;
      this.ouY += (-this.ouY / tau) * clampedDt + s.gust * sqrtDt * this.gaussianRandom() * 1.2;
      const envX = Math.min(2.0, Math.abs(this.ouX));
      const envY = Math.min(2.0, Math.abs(this.ouY));

      this.joltG *= Math.exp(-clampedDt * 11.5);
      if (this.joltG < 0.001) this.joltG = 0;

      const t = this.clock;
      const w = 2 * Math.PI * s.engineHz;
      const harmX = 0.6 * Math.sin(w * t) + 0.3 * Math.sin(2.13 * w * t + 1.1);
      const harmY = 0.6 * Math.cos(w * t + 0.4) + 0.3 * Math.sin(2.13 * w * t + 2.3);
      const joltWaveX = this.joltG * Math.sin(2 * Math.PI * 18 * t);
      const joltWaveY = this.joltG * Math.cos(2 * Math.PI * 22 * t);

      this.curAx = s.amp * (harmX * (1 + envX) + 0.5 * this.ouX) + joltWaveX;
      this.curAy = s.amp * (harmY * (1 + envY) + 0.5 * this.ouY) + joltWaveY;

      const r = s.engineHz / Math.max(1, s.mountHz);
      const lpf = 1 / (1 + r * r);
      this.curDx = (this.curAx * lpf + joltWaveX * 0.42) * s.dispScale;
      this.curDy = (this.curAy * lpf + joltWaveY * 0.42) * s.dispScale;
    }
    static accel() {
      return { ax: this.curAx, ay: this.curAy, mag: Math.hypot(this.curAx, this.curAy) };
    }
    static disp() {
      return { dx: this.curDx, dy: this.curDy };
    }
  }
  OpenVIGlobalVibration.PROFILES = VIB_PROFILES;
  OpenVIGlobalVibration.state = { profile: 'ATE_SIGNAL', ...VIB_PROFILES.ATE_SIGNAL };
  OpenVIGlobalVibration.clock = 0;
  OpenVIGlobalVibration.ouX = 0;
  OpenVIGlobalVibration.ouY = 0;
  OpenVIGlobalVibration.joltG = 0;
  OpenVIGlobalVibration.curAx = 0;
  OpenVIGlobalVibration.curAy = 0;
  OpenVIGlobalVibration.curDx = 0;
  OpenVIGlobalVibration.curDy = 0;
  OpenVIGlobalVibration.listeners = new Set();

  global.OpenVIGlobalVibration = OpenVIGlobalVibration;
})(window);
