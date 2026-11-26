/* OpenVI widget registry — single source of truth for every reusable widget.
   Each widget module calls OpenVI.registerWidget(type, definition) on load.

   definition = {
     ctor,                 // class (containerEl, options) with optional applyVibrationFrame/destroy
     tag,                  // custom-element tag, e.g. 'openvi-analog-meter'
     shortName,            // human label used by the rack composer
     minCol, minRow,       // minimum grid span (Min-Span Guard)
     minWidthPx,           // minimum rendered width before the chassis overflows
     attributes: { 'attr-name': { prop, type: 'number'|'string', apply?(widget, value) } },
     events:     { callbackOption: { name: 'dom-event', detail(...args) } }
   } */
(function (global) {
  'use strict';

  const OpenVI = global.OpenVI || {};
  const widgets = new Map();
  const listeners = new Set();

  OpenVI.version = '1.3.0';
  OpenVI.GRID_COLUMNS = 12;
  OpenVI.MAX_ROWS = 36;

  OpenVI.registerWidget = function registerWidget(type, def) {
    if (!type || typeof def?.ctor !== 'function') {
      throw new Error(`OpenVI.registerWidget: "${type}" needs a constructor`);
    }
    const entry = Object.freeze({
      type,
      shortName: type,
      minCol: 1,
      minRow: 1,
      minWidthPx: 0,
      attributes: {},
      events: {},
      ...def
    });
    widgets.set(type, entry);
    listeners.forEach((fn) => fn(entry));
    return def.ctor;
  };

  OpenVI.getWidget = (type) => widgets.get(type) || null;
  OpenVI.listWidgets = () => Array.from(widgets.values());
  OpenVI.onWidgetRegistered = (fn) => {
    listeners.add(fn);
    widgets.forEach((entry) => fn(entry));
    return () => listeners.delete(fn);
  };

  // Deterministic 2D (rowSpan × colSpan) grid verifier (DG-2026-079 / DG-2026-084).
  OpenVI.verifyRackManifest = function verifyRackManifest(manifestObj, options = {}) {
    const maxRows = options.maxRows ?? OpenVI.MAX_ROWS;
    const cols = options.columns ?? OpenVI.GRID_COLUMNS;
    const errors = [];
    if (!manifestObj || !Array.isArray(manifestObj.slots) || manifestObj.slots.length === 0) {
      return { valid: false, errors: ['MANIFEST_EMPTY: slots must contain at least 1 widget.'], totalCells: 0, maxRow: 0 };
    }
    const occupied = new Map();
    const seenIds = new Set();
    let maxRow = 1;

    manifestObj.slots.forEach((slot, idx) => {
      const sid = slot.id || `slot_${idx}`;
      if (seenIds.has(sid)) errors.push(`DUPLICATE_ID [${sid}]`);
      seenIds.add(sid);

      const def = widgets.get(slot.type);
      if (!def) errors.push(`UNKNOWN_WIDGET [${sid}]: ${slot.type}`);

      const rStart = Number(slot.row);
      const rSpan = Number(slot.rowSpan ?? 1);
      const cStart = Number(slot.colStart);
      const cSpan = Number(slot.colSpan);

      if (!Number.isInteger(rStart) || rStart < 1 || !Number.isInteger(rSpan) || rSpan < 1) {
        errors.push(`INVALID_ROW [${sid}]: row=${slot.row}, rowSpan=${slot.rowSpan}`);
        return;
      }
      if (!Number.isInteger(cStart) || cStart < 1 || !Number.isInteger(cSpan) || cSpan < 1) {
        errors.push(`INVALID_COL [${sid}]: colStart=${slot.colStart}, colSpan=${slot.colSpan}`);
        return;
      }
      if (def && (cSpan < def.minCol || rSpan < def.minRow)) {
        errors.push(`MIN_SPAN_GUARD [${sid}]: requires >= ${def.minCol}Col × ${def.minRow}U`);
      }

      const rEnd = rStart + rSpan - 1;
      const cEnd = cStart + cSpan - 1;
      if (rEnd > maxRow) maxRow = rEnd;

      if (cEnd > cols) {
        errors.push(`ROW_OVERFLOW [${sid}]: colStart(${cStart}) + colSpan(${cSpan}) - 1 = ${cEnd} > ${cols}`);
      }
      if (rEnd > maxRows) {
        errors.push(`RACK_HEIGHT_LIMIT [${sid}]: row(${rStart}) + rowSpan(${rSpan}) - 1 = ${rEnd} > ${maxRows}U`);
        return;
      }

      for (let r = rStart; r <= rEnd; r++) {
        for (let c = cStart; c <= Math.min(cols, cEnd); c++) {
          const k = `${r}:${c}`;
          if (occupied.has(k)) {
            errors.push(`GRID_COLLISION [R${r}:C${c}]: ${sid} overlaps ${occupied.get(k)}`);
          } else {
            occupied.set(k, sid);
          }
        }
      }
    });

    return { valid: errors.length === 0, errors, totalCells: occupied.size, maxRow };
  };

  global.OpenVI = OpenVI;
})(window);
