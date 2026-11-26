/* OpenVIRackComposer — reusable 12-column × 1U live rack layout engine.

   const composer = new OpenVIRackComposer({
     manifest,                      // { slots: [{ id, type, row, rowSpan, colStart, colSpan, props }] } (mutated in place)
     stage, blueprintGrid, root, ghost,   // DOM elements (see index.html for the expected structure)
     presets: { NAME: [{ id, row, rowSpan, colStart, colSpan }] },
     wireSlot(slot, props, composer)       // inject cross-widget callbacks before each widget is constructed
     onLayoutChange(manifest, verifyResult, message)
     onModeChange(isEditMode)
     onStatus(note)
   });
   composer.mount();

   Widget types, Min-Span Guards and minimum pixel widths all come from the OpenVI registry,
   so new widgets work here without touching this file.
   Depends on: core/registry.js, core/chassis-kernel.js, core/audio.js, core/vibration-bus.js */
(function (global) {
  'use strict';

  const OpenVI = global.OpenVI;
  const noop = () => {};
  const LAYOUT_KEYS = ['row', 'rowSpan', 'colStart', 'colSpan'];
  const EDIT_MIN_STAGE_PX = 720;

  class RackComposer {
    constructor(config) {
      this.manifest = config.manifest;
      this.stage = config.stage;
      this.blueprintGrid = config.blueprintGrid;
      this.root = config.root;
      this.ghost = config.ghost;
      this.viewport = config.viewport || this.stage.parentElement;
      this.presets = config.presets || {};
      this.maxRows = config.maxRows ?? OpenVI.MAX_ROWS;
      this.cols = OpenVI.GRID_COLUMNS;
      this.freezeVibrationInEdit = config.freezeVibrationInEdit !== false;

      this.wireSlot = config.wireSlot || noop;
      this.onLayoutChange = config.onLayoutChange || noop;
      this.onModeChange = config.onModeChange || noop;
      this.onStatus = config.onStatus || noop;

      this.entries = new Map();
      this._isEditMode = false;
      this._heldVibration = null;
      this._blueprintRows = 0;
      this._baseMetrics = null;
      this._resizeObserver = null;
    }

    // ------------------------------------------------------------------ public API
    get isEditMode() { return this._isEditMode; }
    get heldVibration() { return this._heldVibration; }
    setHeldVibration(state) { if (this._isEditMode) this._heldVibration = state; }

    getEntry(id) { return this.entries.get(id) || null; }
    getInstance(id) { const e = this.entries.get(id); return e ? e.inst : null; }

    verify(manifestObj = this.manifest) {
      return OpenVI.verifyRackManifest(manifestObj, { maxRows: this.maxRows });
    }

    mount() {
      this._baseMetrics = this._readGridMetrics();
      this.manifest.slots.forEach((slot) => this._mountSlot(slot));
      if (global.ResizeObserver) {
        this._resizeObserver = new ResizeObserver(() => this._updateResponsive());
        this._resizeObserver.observe(this.viewport);
      }
      this.refreshLayout();
      return this;
    }

    destroy() {
      if (this._resizeObserver) this._resizeObserver.disconnect();
      this.entries.forEach((e) => {
        e.stage.unmount();
        if (typeof e.inst.destroy === 'function') e.inst.destroy();
        e.cell.remove();
      });
      this.entries.clear();
    }

    setEditMode(editActive) {
      if (this._isEditMode === editActive) return;
      this._isEditMode = editActive;
      global.OpenVIRTactileAudio.playLatchSwitch(editActive ? 1450 : 980, editActive ? 220 : 420);
      this.stage.classList.toggle('is-editing', editActive);

      const vib = global.OpenVIGlobalVibration;
      if (this.freezeVibrationInEdit) {
        if (editActive) {
          this._heldVibration = Object.assign({}, vib.state);
          vib.applyProfile('OFF');
          vib.joltG = 0;
        } else if (this._heldVibration) {
          vib.set(this._heldVibration);
          this._heldVibration = null;
        }
      }
      if (!editActive) this._hideGhost();

      this._rebuildBlueprint(this.verify().maxRow);
      this._updateResponsive();
      this.onModeChange(editActive);
    }

    applyPreset(name) {
      const coords = this.presets[name];
      if (!coords) return { ok: false, errors: [`UNKNOWN_PRESET: ${name}`] };
      return this.applyLayout({ slots: coords }, `โหลดพรีเซ็ตเลย์เอาต์ ${name} เรียบร้อย`);
    }

    /* Merge layout coordinates (by slot id) into the live manifest, verify the MERGED result,
       and only commit if it is valid. Widget `type` always comes from the live manifest. */
    applyLayout(layoutObj, successMessage) {
      const incoming = Array.isArray(layoutObj?.slots) ? layoutObj.slots : null;
      if (!incoming || incoming.length === 0) {
        return { ok: false, errors: ['MANIFEST_EMPTY: slots must contain at least 1 widget.'] };
      }
      const errors = [];
      const byId = new Map();
      incoming.forEach((s) => {
        const live = this.manifest.slots.find((m) => m.id === s.id);
        if (!live) errors.push(`UNKNOWN_SLOT_ID [${s.id}]: not mounted in this rack`);
        else if (s.type !== undefined && s.type !== live.type) errors.push(`TYPE_MISMATCH [${s.id}]: rack has ${live.type}, JSON says ${s.type}`);
        else byId.set(s.id, s);
      });
      if (errors.length) return { ok: false, errors };

      const merged = this.manifest.slots.map((live) => {
        const patch = byId.get(live.id);
        if (!patch) return { ...live };
        const next = { ...live };
        LAYOUT_KEYS.forEach((k) => { if (patch[k] !== undefined) next[k] = patch[k]; });
        return next;
      });
      const check = this.verify({ slots: merged });
      if (!check.valid) return { ok: false, errors: check.errors };

      this._commitSlots(merged);
      this.refreshLayout(successMessage || `✓ verifyRackManifest ผ่าน 100% (${check.totalCells} ช่องตาราง) — อัปเดตตู้แร็คแล้ว`);
      return { ok: true, errors: [], totalCells: check.totalCells };
    }

    refreshLayout(message = '') {
      this.manifest.slots.forEach((slot) => {
        const e = this.entries.get(slot.id);
        if (!e) return;
        e.cell.style.gridColumn = `${slot.colStart} / span ${slot.colSpan}`;
        e.cell.style.gridRow = `${slot.row} / span ${slot.rowSpan}`;
        e.cell.style.order = String(slot.row * 100 + slot.colStart);
        e.coordChip.textContent = this._formatCoord(slot);
      });
      const check = this.verify();
      this._rebuildBlueprint(check.maxRow);
      this._updateResponsive();
      this.onLayoutChange(this.manifest, check, message);
      return check;
    }

    // ------------------------------------------------------------------ mounting
    _mountSlot(slot) {
      const def = OpenVI.getWidget(slot.type);
      if (!def) {
        console.warn(`[RackComposer] Unknown widget type "${slot.type}" for slot ${slot.id}`);
        return;
      }
      const cell = document.createElement('div');
      cell.className = 'rack-slot-frameless';
      this.root.appendChild(cell);

      let inst = null;
      const stage = global.OpenVIChassisKernel.mountShockStage(cell, (disp, accel, dt) => {
        if (inst && typeof inst.applyVibrationFrame === 'function') inst.applyVibrationFrame(disp, accel, dt);
      });

      const props = Object.assign({}, slot.props || {});
      this.wireSlot(slot, props, this);
      inst = new def.ctor(stage.mountHost, props);

      const shield = document.createElement('div');
      shield.className = 'slot-edit-shield';
      const coordChip = document.createElement('span');
      coordChip.className = 'slot-coord-chip';
      const centerBadge = document.createElement('span');
      centerBadge.className = 'slot-drag-center-badge';
      centerBadge.textContent = '✥ ลากย้าย / วางทับเพื่อสลับที่';
      const resizeBtn = document.createElement('button');
      resizeBtn.type = 'button';
      resizeBtn.className = 'slot-resize-handle';
      resizeBtn.textContent = '↘ RESIZE';
      resizeBtn.title = 'ลากมุมนี้เพื่อยืดหรือหดขนาดช่องตาราง (มี Min-Span Guard ป้องกันหน้าปัดบี้)';
      shield.append(coordChip, centerBadge, resizeBtn);
      cell.appendChild(shield);

      const entry = { inst, def, stage, slot, cell, shield, coordChip, resizeBtn };
      this.entries.set(slot.id, entry);
      this._bindInteractions(entry);
    }

    _formatCoord(slot) {
      const def = OpenVI.getWidget(slot.type);
      const cEnd = slot.colStart + slot.colSpan - 1;
      const rEnd = slot.row + slot.rowSpan - 1;
      return `${def ? def.shortName : slot.type} • C${slot.colStart}..${cEnd} × R${slot.row}..${rEnd} (${slot.colSpan}Col×${slot.rowSpan}U)`;
    }

    _commitSlots(nextSlots) {
      nextSlots.forEach((updated) => {
        const orig = this.manifest.slots.find((s) => s.id === updated.id);
        if (orig) LAYOUT_KEYS.forEach((k) => { orig[k] = updated[k]; });
      });
    }

    // ------------------------------------------------------------------ geometry
    _readGridMetrics() {
      const cs = getComputedStyle(this.root);
      const px = (v) => parseFloat(v) || 0;
      const rowTrack = px(cs.gridAutoRows) || 18;
      return {
        padLeft: px(cs.paddingLeft),
        padRight: px(cs.paddingRight),
        padTop: px(cs.paddingTop),
        padBottom: px(cs.paddingBottom),
        colGap: px(cs.columnGap),
        rowGap: px(cs.rowGap),
        rowPitch: rowTrack + px(cs.rowGap)
      };
    }

    _liveGridMetrics() {
      const m = this._baseMetrics || this._readGridMetrics();
      const rect = this.root.getBoundingClientRect();
      const innerW = Math.max(1, rect.width - m.padLeft - m.padRight);
      return { ...m, rect, colPitch: (innerW + m.colGap) / this.cols };
    }

    /* Minimum stage width at which every slot's cell is at least its widget's minWidthPx. */
    _requiredStageWidth() {
      const m = this._baseMetrics;
      if (!m) return 0;
      let req = 0;
      this.manifest.slots.forEach((slot) => {
        const def = OpenVI.getWidget(slot.type);
        if (!def || !def.minWidthPx) return;
        const colW = (def.minWidthPx - (slot.colSpan - 1) * m.colGap) / slot.colSpan;
        const innerW = this.cols * colW + (this.cols - 1) * m.colGap;
        req = Math.max(req, Math.ceil(innerW + m.padLeft + m.padRight));
      });
      return req;
    }

    _updateResponsive() {
      const req = this._requiredStageWidth();
      if (this._isEditMode) {
        this.stage.classList.remove('is-stacked');
        this.stage.style.minWidth = `${Math.max(EDIT_MIN_STAGE_PX, req)}px`;
      } else {
        this.stage.style.minWidth = '';
        this.stage.classList.toggle('is-stacked', this.viewport.clientWidth < req);
      }
    }

    _rebuildBlueprint(maxRowUsed) {
      const targetRows = Math.min(this.maxRows, Math.max(24, maxRowUsed + 6));
      if (targetRows !== this._blueprintRows) {
        this._blueprintRows = targetRows;
        const frag = document.createDocumentFragment();
        for (let r = 1; r <= targetRows; r++) {
          for (let c = 1; c <= this.cols; c++) {
            const cell = document.createElement('div');
            cell.className = 'bp-grid-cell';
            if (r === 1) cell.setAttribute('data-col-lbl', `C${c}`);
            frag.appendChild(cell);
          }
        }
        this.blueprintGrid.replaceChildren(frag);
      }
      if (this._isEditMode) {
        const m = this._baseMetrics || this._readGridMetrics();
        const gridHeightPx = this._blueprintRows * m.rowPitch - m.rowGap;
        this.root.style.minHeight = `${m.padTop + gridHeightPx + m.padBottom}px`;
      } else {
        this.root.style.minHeight = '';
      }
    }

    // ------------------------------------------------------------------ ghost + candidate evaluation
    _showGhost(res) {
      const g = res.ghostBox;
      this.ghost.style.gridColumn = `${g.colStart} / span ${g.colSpan}`;
      this.ghost.style.gridRow = `${g.row} / span ${g.rowSpan}`;
      this.ghost.textContent = res.label;
      this.ghost.className = 'rack-drop-ghost active ' + (
        res.status === 'VALID' ? 'ghost-valid' : res.status === 'SWAP' ? 'ghost-swap' : 'ghost-invalid'
      );
    }

    _hideGhost() { this.ghost.className = 'rack-drop-ghost'; }

    // Evaluate a candidate Move or Resize (+ 3-tier smart swap and left⇄right bay swap).
    _evaluateCandidate(activeId, mode, candRow, candCol, candRowSpan, candColSpan) {
      const slots = this.manifest.slots;
      const active = slots.find((s) => s.id === activeId);
      const cloneSlots = slots.map((s) => (
        s.id === activeId ? { ...s, row: candRow, colStart: candCol, rowSpan: candRowSpan, colSpan: candColSpan } : { ...s }
      ));

      const directCheck = this.verify({ slots: cloneSlots });
      if (directCheck.valid) {
        const cEnd = candCol + candColSpan - 1;
        const rEnd = candRow + candRowSpan - 1;
        return {
          status: 'VALID',
          nextSlots: cloneSlots,
          ghostBox: { row: candRow, colStart: candCol, rowSpan: candRowSpan, colSpan: candColSpan },
          label: `✓ วางลง C${candCol}..${cEnd} × R${candRow}..${rEnd} (${candColSpan}Col×${candRowSpan}U)`
        };
      }

      if (mode === 'MOVE' && active) {
        const rEnd = candRow + candRowSpan - 1;
        const cEnd = candCol + candColSpan - 1;
        const overlapped = slots.filter((o) => {
          if (o.id === activeId) return false;
          const rowHit = candRow <= o.row + o.rowSpan - 1 && rEnd >= o.row;
          const colHit = candCol <= o.colStart + o.colSpan - 1 && cEnd >= o.colStart;
          return rowHit && colHit;
        });

        if (overlapped.length === 1) {
          const target = overlapped[0];
          const tDef = OpenVI.getWidget(target.type);
          const minR = Math.min(active.row, target.row);
          const minC = Math.min(active.colStart, target.colStart);
          const variants = [
            { aRow: target.row, aCol: target.colStart, tRow: active.row, tCol: active.colStart },
            active.row < target.row
              ? { aRow: minR + target.rowSpan, aCol: active.colStart, tRow: minR, tCol: target.colStart }
              : { aRow: minR, aCol: active.colStart, tRow: minR + active.rowSpan, tCol: target.colStart },
            active.colStart < target.colStart
              ? { aRow: active.row, aCol: minC + target.colSpan, tRow: target.row, tCol: minC }
              : { aRow: active.row, aCol: minC, tRow: target.row, tCol: minC + active.colSpan }
          ];
          for (const v of variants) {
            const swapSlots = slots.map((s) => {
              if (s.id === activeId) return { ...s, row: v.aRow, colStart: v.aCol };
              if (s.id === target.id) return { ...s, row: v.tRow, colStart: v.tCol };
              return { ...s };
            });
            if (this.verify({ slots: swapSlots }).valid) {
              return {
                status: 'SWAP',
                nextSlots: swapSlots,
                ghostBox: { row: v.aRow, colStart: v.aCol, rowSpan: active.rowSpan, colSpan: active.colSpan },
                label: `⇄ สลับตำแหน่งกับ ${tDef ? tDef.shortName : target.id}`
              };
            }
          }
        }

        // Left-bay ⇄ right-bay group swap when dragging across the vertical seam.
        // The left side triggers 2 columns early so a wide left module can reach the seam.
        for (let splitCol = 3; splitCol <= 9; splitCol++) {
          const leftGroup = slots.filter((s) => (s.colStart + s.colSpan - 1) <= splitCol);
          const rightGroup = slots.filter((s) => s.colStart > splitCol);
          if (!leftGroup.length || !rightGroup.length || leftGroup.length + rightGroup.length !== slots.length) continue;
          const wasLeft = leftGroup.some((s) => s.id === activeId);
          const crossedSeam = wasLeft ? (candCol > splitCol - 2) : (candCol <= splitCol);
          if (!crossedSeam) continue;
          const rightSpanWidth = this.cols - splitCol;
          const baySwapSlots = slots.map((s) => {
            const inLeft = leftGroup.some((lg) => lg.id === s.id);
            return { ...s, colStart: inLeft ? (s.colStart + rightSpanWidth) : (s.colStart - splitCol) };
          });
          if (this.verify({ slots: baySwapSlots }).valid) {
            const self = baySwapSlots.find((s) => s.id === activeId);
            return {
              status: 'SWAP',
              nextSlots: baySwapSlots,
              ghostBox: { row: self.row, colStart: self.colStart, rowSpan: self.rowSpan, colSpan: self.colSpan },
              label: '⇄ สลับฝั่งแร็ค ซ้าย ⇄ ขวา ยกแผง'
            };
          }
        }
      }

      const gCol = Math.min(this.cols, candCol);
      return {
        status: 'INVALID',
        nextSlots: null,
        ghostBox: { row: candRow, colStart: gCol, rowSpan: candRowSpan, colSpan: Math.min(this.cols - gCol + 1, candColSpan) },
        label: `✕ ชนโมดูลอื่น (${directCheck.errors[0] || 'COLLISION'})`
      };
    }

    // ------------------------------------------------------------------ pointer interactions
    _bindInteractions(entry) {
      const audio = global.OpenVIRTactileAudio;
      let session = null;

      const begin = (mode, e, captureEl, extra) => {
        session = { mode, pointerId: e.pointerId, lastEval: null, ...extra };
        entry.cell.classList.add('is-dragging');
        captureEl.setPointerCapture(e.pointerId);
        const s = entry.slot;
        session.lastEval = this._evaluateCandidate(s.id, mode, s.row, s.colStart, s.rowSpan, s.colSpan);
        this._showGhost(session.lastEval);
      };

      const finish = (mode, e, captureEl) => {
        if (!session || session.mode !== mode) return;
        entry.cell.classList.remove('is-dragging');
        try { captureEl.releasePointerCapture(e.pointerId); } catch (_) {}
        this._hideGhost();
        const res = session.lastEval;
        session = null;

        const allowed = mode === 'MOVE' ? ['VALID', 'SWAP'] : ['VALID'];
        if (res && allowed.includes(res.status) && res.nextSlots) {
          this._commitSlots(res.nextSlots);
          audio.playFmcConfirmBeep(false);
          const s = entry.slot;
          if (mode === 'MOVE') {
            this.refreshLayout(`อัปเดตตำแหน่ง ${s.id} สำเร็จ (${res.status})`);
            this.onStatus(`Layout Updated -> ${s.id}`);
          } else {
            this.refreshLayout(`ปรับขนาด ${s.id} เป็น ${s.colSpan}Col×${s.rowSpan}U สำเร็จ`);
            this.onStatus(`Resized ${s.id} -> ${s.colSpan}Col×${s.rowSpan}U`);
          }
        } else {
          audio.playFmcConfirmBeep(true);
          this.onStatus(mode === 'MOVE'
            ? 'ตำแหน่งชนโมดูลอื่น — ดีดกลับพิกัดปลอดภัยอัตโนมัติ'
            : 'ขนาดชนโมดูลอื่น — คงสัดส่วนเดิมอัตโนมัติ');
        }
      };

      // 1. Drag body to move / swap
      entry.shield.addEventListener('pointerdown', (e) => {
        if (!this._isEditMode) return;
        if (entry.resizeBtn.contains(e.target)) return;
        e.preventDefault();
        const r = entry.cell.getBoundingClientRect();
        audio.playClick(860);
        begin('MOVE', e, entry.shield, {
          grabOffsetX: e.clientX - r.left,
          grabOffsetY: e.clientY - r.top,
          lastKey: `${entry.slot.row}:${entry.slot.colStart}`
        });
      });

      entry.shield.addEventListener('pointermove', (e) => {
        if (!session || session.mode !== 'MOVE') return;
        const m = this._liveGridMetrics();
        const s = entry.slot;
        const wantX = (e.clientX - m.rect.left - m.padLeft) - session.grabOffsetX;
        const wantY = (e.clientY - m.rect.top - m.padTop) - session.grabOffsetY;
        const candCol = Math.max(1, Math.min(this.cols - s.colSpan + 1, Math.round(wantX / m.colPitch) + 1));
        const candRow = Math.max(1, Math.min(this.maxRows - s.rowSpan + 1, Math.round(wantY / m.rowPitch) + 1));

        const key = `${candRow}:${candCol}`;
        if (key !== session.lastKey) {
          session.lastKey = key;
          audio.playClick(980);
        }
        session.lastEval = this._evaluateCandidate(s.id, 'MOVE', candRow, candCol, s.rowSpan, s.colSpan);
        this._showGhost(session.lastEval);
      });

      entry.shield.addEventListener('pointerup', (e) => finish('MOVE', e, entry.shield));
      entry.shield.addEventListener('pointercancel', (e) => finish('MOVE', e, entry.shield));

      // 2. Drag corner handle to resize (Min-Span Guard from registry)
      entry.resizeBtn.addEventListener('pointerdown', (e) => {
        if (!this._isEditMode) return;
        e.preventDefault();
        e.stopPropagation();
        audio.playClick(1120);
        begin('RESIZE', e, entry.resizeBtn, { lastKey: `${entry.slot.rowSpan}:${entry.slot.colSpan}` });
      });

      entry.resizeBtn.addEventListener('pointermove', (e) => {
        if (!session || session.mode !== 'RESIZE') return;
        const m = this._liveGridMetrics();
        const s = entry.slot;
        const relRightX = e.clientX - m.rect.left - m.padLeft;
        const relBottomY = e.clientY - m.rect.top - m.padTop;

        const endCol = Math.max(
          s.colStart + entry.def.minCol - 1,
          Math.min(this.cols, Math.round((relRightX + m.colGap / 2) / m.colPitch))
        );
        const endRow = Math.max(
          s.row + entry.def.minRow - 1,
          Math.min(this.maxRows, Math.round((relBottomY + m.rowGap / 2) / m.rowPitch))
        );
        const candColSpan = endCol - s.colStart + 1;
        const candRowSpan = endRow - s.row + 1;

        const key = `${candRowSpan}:${candColSpan}`;
        if (key !== session.lastKey) {
          session.lastKey = key;
          audio.playClick(1140);
        }
        session.lastEval = this._evaluateCandidate(s.id, 'RESIZE', s.row, s.colStart, candRowSpan, candColSpan);
        this._showGhost(session.lastEval);
      });

      entry.resizeBtn.addEventListener('pointerup', (e) => finish('RESIZE', e, entry.resizeBtn));
      entry.resizeBtn.addEventListener('pointercancel', (e) => finish('RESIZE', e, entry.resizeBtn));
    }
  }

  global.OpenVIRackComposer = RackComposer;
  OpenVI.RackComposer = RackComposer;
})(window);
