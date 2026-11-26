/* OpenVI_STUDIO demo app — wires the shared rig panel, signal bus and manifest drawer
   to a RackComposer instance. Everything page-specific lives here; widgets, kernel and
   composer stay reusable. */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const audio = window.OpenVIRTactileAudio;
  const light = window.OpenVIGlobalLight;
  const vib = window.OpenVIGlobalVibration;

  const LAYOUT_PRESETS = {
    DEFAULT_FLUSH: [
      { id: 'slot_volt_meter', row: 1,  rowSpan: 9,  colStart: 1, colSpan: 5 },
      { id: 'slot_curr_7seg',  row: 1,  rowSpan: 5,  colStart: 6, colSpan: 7 },
      { id: 'slot_cdu_fmc',    row: 6,  rowSpan: 13, colStart: 6, colSpan: 7 },
      { id: 'slot_curr_knob',  row: 10, rowSpan: 9,  colStart: 1, colSpan: 5 }
    ],
    MIRROR_SWAP: [
      { id: 'slot_curr_7seg',  row: 1,  rowSpan: 5,  colStart: 1, colSpan: 7 },
      { id: 'slot_cdu_fmc',    row: 6,  rowSpan: 13, colStart: 1, colSpan: 7 },
      { id: 'slot_volt_meter', row: 1,  rowSpan: 9,  colStart: 8, colSpan: 5 },
      { id: 'slot_curr_knob',  row: 10, rowSpan: 9,  colStart: 8, colSpan: 5 }
    ],
    GLARESHIELD_TOP: [
      { id: 'slot_curr_7seg',  row: 1,  rowSpan: 5,  colStart: 1, colSpan: 12 },
      { id: 'slot_volt_meter', row: 6,  rowSpan: 9,  colStart: 1, colSpan: 5 },
      { id: 'slot_curr_knob',  row: 15, rowSpan: 9,  colStart: 1, colSpan: 5 },
      { id: 'slot_cdu_fmc',    row: 6,  rowSpan: 18, colStart: 6, colSpan: 7 }
    ],
    OPEN_WORKBENCH: [
      { id: 'slot_curr_7seg',  row: 1,  rowSpan: 5,  colStart: 1, colSpan: 6 },
      { id: 'slot_volt_meter', row: 7,  rowSpan: 9,  colStart: 1, colSpan: 5 },
      { id: 'slot_cdu_fmc',    row: 1,  rowSpan: 13, colStart: 7, colSpan: 6 },
      { id: 'slot_curr_knob',  row: 15, rowSpan: 9,  colStart: 8, colSpan: 5 }
    ]
  };

  const manifestScriptEl = $('openvi-rack-manifest');
  const manifest = JSON.parse(manifestScriptEl.textContent);

  const gridVerifyBadge = $('gridVerifyBadge');
  const composerEditBar = $('composerEditBar');
  const btnModeRun = $('btnModeRun');
  const btnModeEdit = $('btnModeEdit');
  const consoleGuideHint = $('consoleGuideHint');
  const liveSummaryEl = $('consoleLiveSummary');
  const manifestDrawer = $('manifestDrawer');
  const manifestJsonTextarea = $('manifestJsonTextarea');
  const manifestFeedbackMsg = $('manifestFeedbackMsg');
  const btnCopyManifestJson = $('btnCopyManifestJson');

  if (manifest.defaultLight) light.set(manifest.defaultLight);
  if (manifest.defaultVibrationProfile) vib.applyProfile(manifest.defaultVibrationProfile);

  const vibGReadout = $('vibGReadout');
  window.OpenVIChassisKernel.onGlobalTick = (_disp, accel) => {
    if (vibGReadout) vibGReadout.textContent = `${accel.mag.toFixed(2)} g`;
  };

  let composer = null;
  const inst = (id) => (composer ? composer.getInstance(id) : null);

  function refreshConsoleSummary(actionNote = '') {
    if (!liveSummaryEl) return;
    const gl = light.state;
    const editing = composer && composer.isEditMode;
    const vb = (editing && composer.heldVibration) || vib.state;
    const modeTag = editing ? 'EDIT GRID (0.00g Hold)' : `Vib: ${vb.profile}`;
    const base = `Az: ${gl.azimuth}° | El: ${gl.elevation}° | ${modeTag}`;
    liveSummaryEl.textContent = actionNote ? `${actionNote} • ${base}` : `${base} • 4 Stages In-Phase`;
  }

  function setFeedback(text, color) {
    manifestFeedbackMsg.textContent = text;
    manifestFeedbackMsg.style.color = color;
  }

  function syncManifestOutputs(check, statusMessage = '') {
    if (check.valid) {
      gridVerifyBadge.textContent = `${check.maxRow}U×12-COL VERIFIED (${check.totalCells} CELLS) ✓`;
      gridVerifyBadge.style.color = '';
      gridVerifyBadge.style.borderColor = '';
    } else {
      gridVerifyBadge.textContent = check.errors[0];
      gridVerifyBadge.style.color = '#fca5a5';
      gridVerifyBadge.style.borderColor = 'rgba(255,69,58,0.55)';
    }
    const pretty = JSON.stringify(manifest, null, 2);
    manifestScriptEl.textContent = '\n' + pretty + '\n  ';
    // Don't clobber JSON the user is currently editing in the drawer.
    if (document.activeElement !== manifestJsonTextarea) manifestJsonTextarea.value = pretty;
    if (statusMessage) setFeedback(statusMessage, '#86efac');
  }

  // Cross-widget signal bus: injected into each slot's props before construction.
  function wireSlot(slot, props) {
    if (slot.type === 'OpenVIAnalogMeter') {
      props.onInteractiveTarget = (pickedV) => {
        const fmc = inst('slot_cdu_fmc');
        if (fmc) fmc.updateTelemetry({ voltReadV: pickedV });
        refreshConsoleSummary(`AnalogMeter Target -> ${pickedV} V`);
      };
    }
    if (slot.type === 'OpenVI3DRotaryKnob') {
      props.onChange = (stagedCurr) => {
        const fmc = inst('slot_cdu_fmc');
        if (fmc) fmc.updateTelemetry({ currStaged: Number(stagedCurr.toFixed(3)), armToken: '' });
        refreshConsoleSummary(`Knob Staged ${stagedCurr.toFixed(2)} A -> กด L4 บน CDU/FMC เพื่อส่งขึ้น 7-Segment`);
      };
    }
    if (slot.type === 'OpenVICrtFmcUnit') {
      props.onStageSetpoint = (sigId, stagedVal) => {
        const knob = inst('slot_curr_knob');
        if (sigId === 'ac_src.curr_set_a' && knob) knob.setValue(stagedVal);
        refreshConsoleSummary(`CDU Staged ${sigId} = ${stagedVal}`);
      };
      props.onArmCommit = ({ currActual, voltLimit, armToken }) => {
        const seg = inst('slot_curr_7seg');
        const knob = inst('slot_curr_knob');
        const meter = inst('slot_volt_meter');
        const fmc = inst('slot_cdu_fmc');
        if (seg) seg.showValue(currActual.toFixed(3));
        if (knob) knob.setValue(currActual);
        if (meter) {
          meter.updateValue(voltLimit);
          if (fmc) fmc.updateTelemetry({ voltReadV: voltLimit });
        }
        refreshConsoleSummary(`COMMITTED #${armToken}: ${currActual.toFixed(3)} A / ${voltLimit.toFixed(1)} V`);
      };
    }
  }

  composer = new window.OpenVIRackComposer({
    manifest,
    stage: $('rackRoomStage'),
    blueprintGrid: $('rackBlueprintGrid'),
    root: $('openviRackRoot'),
    ghost: $('rackDropGhost'),
    presets: LAYOUT_PRESETS,
    wireSlot,
    onLayoutChange: (_m, check, msg) => syncManifestOutputs(check, msg),
    onStatus: refreshConsoleSummary,
    onModeChange: (editActive) => {
      btnModeRun.classList.toggle('active-run', !editActive);
      btnModeEdit.classList.toggle('active-edit', editActive);
      composerEditBar.classList.toggle('visible', editActive);
      consoleGuideHint.innerHTML = editActive
        ? '<strong>✎ EDIT MODE:</strong> ลากกลางโมดูลเพื่อย้ายหรือวางทับสลับที่ • ดึงปุ่ม <code>↘ RESIZE</code> ที่มุมขวาล่างเพื่อยืด/หดช่องตาราง'
        : '<strong>▶ RUN MODE:</strong> หมุนลูกบิด <code>OpenVI3DRotaryKnob</code> เพื่อ Stage กระแสเข้า <code>CDU/FMC</code> แล้วกด <code>L4</code> ส่งขึ้นจอ <code>7-Segment</code>';
      refreshConsoleSummary(editActive ? 'EDIT GRID (พักแรงสั่น 0.00g ชั่วคราว)' : 'RUN MODE (คืนค่าแรงสั่นแล้ว)');
    }
  }).mount();
  window.openviComposer = composer;

  btnModeRun.addEventListener('click', () => composer.setEditMode(false));
  btnModeEdit.addEventListener('click', () => composer.setEditMode(true));

  document.querySelectorAll('[data-layout-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = composer.applyPreset(btn.dataset.layoutPreset);
      audio.playFmcConfirmBeep(!res.ok);
      if (res.ok) refreshConsoleSummary(`Preset -> ${btn.dataset.layoutPreset}`);
      else setFeedback(`[PRESET_REJECT] ${res.errors.join(' | ')}`, '#fca5a5');
    });
  });

  // Live RACK_MANIFEST.json drawer
  $('btnToggleManifest').addEventListener('click', () => {
    audio.playClick(980);
    manifestDrawer.classList.toggle('open');
  });

  $('btnApplyManifestJson').addEventListener('click', () => {
    let parsed;
    try {
      parsed = JSON.parse(manifestJsonTextarea.value);
    } catch (err) {
      audio.playFmcConfirmBeep(true);
      setFeedback(`[JSON_PARSE_ERROR] ${err.message}`, '#fca5a5');
      return;
    }
    const res = composer.applyLayout(parsed);
    audio.playFmcConfirmBeep(!res.ok);
    if (!res.ok) {
      setFeedback(`[VERIFIER_REJECT] ${res.errors.join(' | ')}`, '#fca5a5');
      return;
    }
    manifestJsonTextarea.value = JSON.stringify(manifest, null, 2);
  });

  btnCopyManifestJson.addEventListener('click', async () => {
    audio.playClick(1080);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(manifestJsonTextarea.value);
      } else {
        manifestJsonTextarea.select();
        document.execCommand('copy');
      }
      const origTxt = btnCopyManifestJson.textContent;
      btnCopyManifestJson.textContent = 'คัดลอก JSON แล้ว ✓';
      setFeedback('คัดลอก RACK_MANIFEST.json เข้าคลิปบอร์ดเรียบร้อย', '#86efac');
      setTimeout(() => { btnCopyManifestJson.textContent = origTxt; }, 1600);
    } catch (_) {
      manifestJsonTextarea.select();
      setFeedback('คลุมข้อความ JSON ให้แล้ว กด Ctrl+C / Cmd+C เพื่อคัดลอกได้เลย', '#fde68a');
    }
  });

  refreshConsoleSummary();

  // Shared lighting rig
  const lightInputs = ['glAzRange', 'glElRange', 'glExtRange', 'glPostRange', 'glPatRange'].map($);
  const syncLightBus = () => {
    const [az, el, ext, post, pat] = lightInputs.map((i) => Number(i.value));
    $('glAzLbl').textContent = `${az}°`;
    $('glElLbl').textContent = `${el}°`;
    $('glExtLbl').textContent = `${ext}%`;
    $('glPostLbl').textContent = `${post}%`;
    $('glPatLbl').textContent = `${pat}%`;
    manifest.defaultLight = { azimuth: az, elevation: el, extIntensity: ext, postLight: post, glassPatina: pat };
    light.set(manifest.defaultLight);
    syncManifestOutputs(composer.verify());
    refreshConsoleSummary();
  };
  lightInputs.forEach((inp) => inp.addEventListener('input', syncLightBus));

  // Shared vibration rig
  const vibProfileSel = $('vibProfileSel');
  const vibAmpRange = $('vibAmpRange');
  const vibGustRange = $('vibGustRange');
  const vibEngRange = $('vibEngRange');
  const vibMountRange = $('vibMountRange');
  const mtrImbRange = $('mtrImbRange');

  const syncVibLabels = (s) => {
    $('vibAmpLbl').textContent = `${s.amp.toFixed(2)} g`;
    $('vibGustLbl').textContent = s.gust.toFixed(2);
    $('vibEngLbl').textContent = `${s.engineHz} Hz`;
    $('vibMountLbl').textContent = `${s.mountHz} Hz`;
  };
  const syncVibInputsFromState = (s) => {
    vibProfileSel.value = s.profile;
    vibAmpRange.value = s.amp;
    vibGustRange.value = s.gust;
    vibEngRange.value = s.engineHz;
    vibMountRange.value = s.mountHz;
    syncVibLabels(s);
    refreshConsoleSummary();
  };

  vibProfileSel.addEventListener('change', (e) => {
    audio.playClick(920);
    const prof = e.target.value;
    manifest.defaultVibrationProfile = prof;
    if (composer.isEditMode) {
      const preset = vib.PROFILES[prof] || vib.PROFILES.OFF;
      composer.setHeldVibration(Object.assign({ profile: prof }, preset));
      syncVibInputsFromState(composer.heldVibration);
    } else {
      vib.applyProfile(prof);
      syncVibInputsFromState(vib.state);
    }
    syncManifestOutputs(composer.verify());
  });

  [vibAmpRange, vibGustRange, vibEngRange, vibMountRange].forEach((inp) => {
    inp.addEventListener('input', () => {
      const patch = {
        amp: Number(vibAmpRange.value),
        gust: Number(vibGustRange.value),
        engineHz: Number(vibEngRange.value),
        mountHz: Number(vibMountRange.value)
      };
      syncVibLabels(patch);
      if (composer.isEditMode && composer.heldVibration) Object.assign(composer.heldVibration, patch);
      else vib.set(patch);
      refreshConsoleSummary();
    });
  });

  mtrImbRange.addEventListener('input', () => {
    const imb = Number(mtrImbRange.value);
    $('mtrImbLbl').textContent = `${imb.toFixed(2)} rad/g`;
    const meter = inst('slot_volt_meter');
    if (meter) {
      meter.imbalance = imb;
      meter._vibSleeping = false;
    }
    refreshConsoleSummary();
  });

  // Impulse jolt (auto-returns to RUN MODE)
  $('btnHeaderJolt').addEventListener('click', () => {
    if (composer.isEditMode) composer.setEditMode(false);
    audio.playShockThump();
    vib.triggerImpulse(0.95);
  });

  const btnAudioToggle = $('btnAudioToggle');
  btnAudioToggle.addEventListener('click', () => {
    audio.enabled = !audio.enabled;
    btnAudioToggle.textContent = audio.enabled ? 'เสียงคลิก: ON' : 'เสียงคลิก: MUTE';
    if (audio.enabled) audio.playClick(980);
  });

  // Bench signal quick-test buttons
  document.querySelectorAll('[data-volt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.playClick(980);
      const v = Number(btn.dataset.volt);
      const meter = inst('slot_volt_meter');
      const fmc = inst('slot_cdu_fmc');
      if (meter) meter.updateValue(v);
      if (fmc) fmc.updateTelemetry({ voltReadV: v });
      refreshConsoleSummary(`Bench Step -> ${v} V`);
    });
  });

  document.querySelectorAll('[data-curr]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.playClick(1040);
      const txt = btn.dataset.curr;
      const seg = inst('slot_curr_7seg');
      if (seg) seg.showValue(txt);
      const num = Number(txt);
      if (Number.isFinite(num)) {
        const knob = inst('slot_curr_knob');
        const fmc = inst('slot_cdu_fmc');
        if (knob) knob.setValue(num);
        if (fmc) fmc.updateTelemetry({ currActual: num, currStaged: null });
      }
      refreshConsoleSummary(`Current Readout -> ${txt}`);
    });
  });

  $('globalThemeColorSel').addEventListener('change', (e) => {
    audio.playClick(980);
    const col = e.target.value;
    const seg = inst('slot_curr_7seg');
    const knob = inst('slot_curr_knob');
    const fmc = inst('slot_cdu_fmc');
    const meter = inst('slot_volt_meter');
    if (seg) seg.setColor(col);
    if (knob) knob.setAccentTheme(col);
    if (fmc) {
      fmc.phosphorColor = col;
      fmc.applyVisualTheme();
      fmc.renderScreen();
    }
    if (meter) meter.setDialStyle(col === 'cyan' ? 'STEALTH_CYAN' : 'AVIONICS_WARM');
    refreshConsoleSummary(`Unified Theme -> ${col.toUpperCase()}`);
  });

  $('fmcFaultSel').addEventListener('change', (e) => {
    audio.playCduKeyClick();
    const fmc = inst('slot_cdu_fmc');
    if (fmc) fmc.applyPresetFault(e.target.value);
  });
})();
