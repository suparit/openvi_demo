/* OpenVIGlobalLight — shared 3D lighting pub/sub bus */
(function (global) {
  'use strict';

  // 2. GLOBAL 3D LIGHTING BUS (Pub/Sub)
  class OpenVIGlobalLight {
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
  }
  OpenVIGlobalLight.state = {
    azimuth: 190,
    elevation: 72,
    extIntensity: 100,
    postLight: 81,
    glassPatina: 86
  };
  OpenVIGlobalLight.listeners = new Set();

  global.OpenVIGlobalLight = OpenVIGlobalLight;
})(window);
