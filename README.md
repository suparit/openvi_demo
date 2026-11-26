# OpenVI modular widgets

Each instrument is a self-contained, reusable module. `src/` is the editable source. `python build.py` bundles it into single-file HTML in `dist/`.

```
src/
  core/        registry.js (widget registry + verifyRackManifest), audio, light-bus, vibration-bus, chassis-kernel, tokens.css
  widgets/     seven-segment/  analog-meter/  rotary-knob/  crt-fmc/   (one .js + .css each, self-registering)
  elements/    openvi-elements.js/.css  — generic <openvi-*> custom-element wrapper
  composer/    rack-composer.js/.css    — reusable 12-col × 1U drag/resize rack layout engine
  app/         app.js/.css              — demo page wiring (signal bus, rig panel, manifest drawer)
  index.html          → dist/OpenVI_STUDIO_Rack_Composer.html
  elements-demo.html  → dist/openvi-elements-demo.html
```

You can open both `src/*.html` pages directly from `file://` for development, with no server.

## Using a widget on any page

Include `dist/openvi-widgets.css` and `dist/openvi-widgets.js`, then:

```html
<openvi-analog-meter value="230" dial-title="DC VOLTS" dial-style="STEALTH_CYAN"></openvi-analog-meter>
<openvi-rotary-knob value="2.5" accent-theme="amber"></openvi-rotary-knob>
<openvi-seven-segment value="2.500" color="amber" static></openvi-seven-segment>
<openvi-crt-fmc phosphor-color="green" fault="NONE"></openvi-crt-fmc>
```

| Tag | Attributes | Events (`e.detail`) |
|---|---|---|
| `openvi-analog-meter` | `value min max caution-start warn-start unit dial-title sub-title dial-style imbalance` | `openvi-target {value}` |
| `openvi-rotary-knob` | `value min max step-coarse step-fine unit accent-theme skin knob-style scale-mode drag-mode` | `openvi-change {value}` |
| `openvi-seven-segment` | `value color digits digit-width` | — |
| `openvi-crt-fmc` | `page phosphor-color fault scratchpad` | `openvi-stage {signalId,value}`, `openvi-commit {currActual,voltLimit,armToken}`, `openvi-line-select {key,page,scratchpad}` |

All tags also support:
- `static`: the widget ignores the shared vibration bus.
- `element.widget`: the underlying widget instance, for calling its methods directly.
- `openvi-ready`: an event fired once the widget is built.

You can also skip the tags and use the classes directly: `new OpenVIAnalogMeter(containerEl, options)`.

## Adding a new widget

1. Create `src/widgets/<name>/<name>.js` and `.css`.
2. In the `.js` file, call `OpenVI.registerWidget('MyWidget', { ctor, tag, shortName, minCol, minRow, minWidthPx, attributes, events })`.
3. Add the files to `src/index.html` and to `LIB_CSS`/`LIB_JS` in `build.py`.

That's all: the custom element, the rack composer's Min-Span Guard, the manifest verifier, and the responsive stacking pick it up automatically.

## Build

- `python build.py`: builds `dist/` (pages and library bundle).
- `build.bat`: runs `build.py`, then minifies to `OpenVI_Demo_Min.html`.
- `python build_release.py`: renames identifiers and writes `OpenVI_Demo_Release.html`. It reads from `dist/`, so run `build.py` first.

## Project Summary

OpenVI Demo is a modular avionics-style instrumentation studio built as reusable HTML custom elements.

### What it is
- **Core buses:** shared 3D lighting (`OpenVIGlobalLight`), airframe vibration (`OpenVIGlobalVibration`), synthetic Web Audio cues (`OpenVIRTactileAudio`), and a chassis kernel (`OpenVIChassisKernel`) with a single-rAF multi-stage shock loop and DZUS fastener rendering.
- **Widgets (4):** 7-segment LED readout, analog ODE needle meter, 3D CNC-turret rotary knob, CRT CDU/FMC with LSKs/keypad/scratchpad/fault alerts.
- **Layout engine:** `OpenVIRackComposer` — a 12-col × 1U drag/resize rack with Min-Span Guards, smart swap, left⇄right bay swap, and `verifyRackManifest` grid verification (collisions, unknown widgets, min-span, overflow).
- **Custom elements:** `<openvi-*>` tags auto-defined from the widget registry; attributes map to widget props; callbacks re-emitted as bubbling DOM `CustomEvent`s; `static` opts out of vibration; `.widget` exposes the imperative instance.

### Files in `dist/`
| File | Purpose |
|------|---------|
| `OpenVI_STUDIO_Rack_Composer.html` | Full rack composer demo (bundled from `src/index.html`) |
| `openvi-elements-demo.html` | Standalone custom-elements showcase (bundled from `src/elements-demo.html`) |
| `openvi-widgets.js` | Reusable library bundle (core + widgets + elements + composer) |
| `openvi-widgets.css` | Reusable CSS bundle |

### Known issues / recommended follow-ups
- No `package.json` — `html-minifier-terser` is expected as a global CLI tool via `build.bat`.
- `build_release.py` uses naive identifier string-replacement; prefer a JS-aware minifier/renamer and write output into `dist/`.
- No tests, no CI, no `LICENSE`, no `.gitignore`.
- `crt-fmc.js` binds a global `window` keydown listener per instance; `init()` is not re-entrant.
- `app.js` touches widget internals (`_vibSleeping`, `imbalance`) — prefer public setters.
- Modern browsers only (custom elements, ResizeObserver, Pointer Events, Clipboard API).

