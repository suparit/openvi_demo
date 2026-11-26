/* OpenVIRTactileAudio — synthetic Web Audio tactile click/shock presets */
(function (global) {
  'use strict';

  // 1. SYNTHETIC WEB AUDIO ENGINE (Complete 5 Tactile & Shock Presets)
  class OpenVIRTactileAudio {
    static _ctx() {
      if (!this.enabled) return null;
      const Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return null;
      if (!this.audioCtx) this.audioCtx = new Ctx();
      if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
      return this.audioCtx;
    }

    static playClick(pitchHz = 980) {
      try {
        const ctx = this._ctx();
        if (!ctx) return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(pitchHz, now);
        gain.gain.setValueAtTime(0.045, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.008);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.010);
      } catch (_) {}
    }

    static playLatchSwitch(startHz = 1450, endHz = 180) {
      try {
        const ctx = this._ctx();
        if (!ctx) return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(startHz, now);
        osc.frequency.exponentialRampToValueAtTime(endHz, now + 0.022);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.020);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.023);
      } catch (_) {}
    }

    static playCduKeyClick() {
      try {
        const ctx = this._ctx();
        if (!ctx) return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1180, now);
        osc.frequency.exponentialRampToValueAtTime(310, now + 0.012);
        gain.gain.setValueAtTime(0.052, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.012);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.014);
      } catch (_) {}
    }

    static playShockThump() {
      try {
        const ctx = this._ctx();
        if (!ctx) return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(145, now);
        osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.10);
      } catch (_) {}
    }

    static playFmcConfirmBeep(isError = false) {
      try {
        const ctx = this._ctx();
        if (!ctx) return;
        const now = ctx.currentTime;
        if (isError) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(310, now);
          gain.gain.setValueAtTime(0.04, now);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.12);
        } else {
          [0, 0.055].forEach((offset) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(1400, now + offset);
            gain.gain.setValueAtTime(0.038, now + offset);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.032);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + offset);
            osc.stop(now + offset + 0.035);
          });
        }
      } catch (_) {}
    }
  }
  OpenVIRTactileAudio.audioCtx = null;
  OpenVIRTactileAudio.enabled = true;

  global.OpenVIRTactileAudio = OpenVIRTactileAudio;
})(window);
