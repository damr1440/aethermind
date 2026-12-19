import './style.css';
import { RayTracingRenderer } from './engine/renderer';
import { AtmospherePreset, CameraMode, ElementType, QualityPreset, RTDebugMode, RenderStats } from './engine/types';
import { GameEngine, HudSnapshot } from './game/engine';
import { GameMode } from './game/cognitive';
import { MAGIC_WEAPONS } from './game/weapons';
import { SanctumAudio } from './audio/sound';
import { HudOverlay2D } from './ui/overlay2d';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
};

function boot(): void {
  const rtCanvas = $<HTMLCanvasElement>('rt-canvas');
  const hudCanvas = $<HTMLCanvasElement>('hud-canvas');

  let renderer: RayTracingRenderer;
  try {
    renderer = new RayTracingRenderer(rtCanvas);
  } catch (err) {
    document.body.innerHTML = `<div style="padding:40px;font-family:sans-serif;color:#f2ece0;background:#0a0d12;height:100vh">
      <h1>WebGL2 Ray Tracing Unavailable</h1>
      <p style="margin-top:12px;color:#aba497">${String(err)}</p>
    </div>`;
    return;
  }

  const audio = new SanctumAudio();
  const overlay2D = new HudOverlay2D(hudCanvas);
  const engine = new GameEngine(audio, (atmo) => {
    renderer.updateSettings({ atmosphere: atmo });
    syncSettingsUI();
  });

  // UI Elements
  const titleOverlay = $<HTMLElement>('title-overlay');
  const gameHud = $<HTMLElement>('game-hud');
  const rtDrawer = $<HTMLElement>('rt-drawer');
  const debriefModal = $<HTMLElement>('debrief-modal');

  const titleGpuBadge = $<HTMLElement>('title-gpu-badge');
  const titleBestScore = $<HTMLElement>('title-best-score');

  const hudTrialTitle = $<HTMLElement>('hud-trial-title');
  const hudInversionTag = $<HTMLElement>('hud-inversion-tag');
  const hudEnemiesLeft = $<HTMLElement>('hud-enemies-left');
  const hudPuzzlePrompt = $<HTMLElement>('hud-puzzle-prompt');
  const hudCipherPips = $<HTMLElement>('hud-cipher-pips');
  const hudRuleSub = $<HTMLElement>('hud-rule-sub');

  const hudBossBar = $<HTMLElement>('hud-boss-bar');
  const hudBossName = $<HTMLElement>('hud-boss-name');
  const hudBossStatus = $<HTMLElement>('hud-boss-status');
  const hudBossFill = $<HTMLElement>('hud-boss-fill');

  const hudScore = $<HTMLElement>('hud-score');
  const hudIq = $<HTMLElement>('hud-iq');
  const hudCombo = $<HTMLElement>('hud-combo');
  const hudRtStats = $<HTMLElement>('hud-rt-stats');
  const hudCamLabel = $<HTMLElement>('hud-cam-label');

  const hudBanner = $<HTMLElement>('hud-banner');
  const hudBannerTitle = $<HTMLElement>('hud-banner-title');
  const hudBannerSub = $<HTMLElement>('hud-banner-sub');

  const hudChronoBadge = $<HTMLElement>('hud-chrono-badge');
  const hudShieldVal = $<HTMLElement>('hud-shield-val');
  const hudShieldFill = $<HTMLElement>('hud-shield-fill');
  const hudHpVal = $<HTMLElement>('hud-hp-val');
  const hudHpFill = $<HTMLElement>('hud-hp-fill');
  const hudDashPips = $<HTMLElement>('hud-dash-pips');
  const hudPerspTag = $<HTMLElement>('hud-persp-tag');

  const hudWeaponName = $<HTMLElement>('hud-weapon-name');
  const hudWeaponSub = $<HTMLElement>('hud-weapon-sub');
  const hudWeaponElem = $<HTMLElement>('hud-weapon-elem');
  const hudWeaponCharge = $<HTMLElement>('hud-weapon-charge');
  const hudWeaponChargeVal = $<HTMLElement>('hud-weapon-charge-val');
  const hudSpecialName = $<HTMLElement>('hud-special-name');
  const hudSpecialCd = $<HTMLElement>('hud-special-cd');
  const hudPulseCd = $<HTMLElement>('hud-pulse-cd');
  const btnHudSpecial = $<HTMLButtonElement>('btn-hud-special');
  const btnHudPulse = $<HTMLButtonElement>('btn-hud-pulse');
  const hudControlsHint = $<HTMLElement>('hud-controls-hint');

  const hotbarSlots = Array.from(document.querySelectorAll<HTMLButtonElement>('.hotbar-slot'));

  // Drawer Controls
  const sliderScale = $<HTMLInputElement>('slider-scale');
  const valScale = $<HTMLElement>('val-scale');
  const sliderSens = $<HTMLInputElement>('slider-sens');
  const valSens = $<HTMLElement>('val-sens');
  const sliderVol = $<HTMLInputElement>('slider-vol');
  const valVol = $<HTMLElement>('val-vol');
  const chkVolumetrics = $<HTMLInputElement>('chk-volumetrics');
  const chkTemporal = $<HTMLInputElement>('chk-temporal');
  const chkSpatial = $<HTMLInputElement>('chk-spatial');
  const chkMute = $<HTMLInputElement>('chk-mute');
  const drawerHwInfo = $<HTMLElement>('drawer-hw-info');

  // State selections on Title Screen
  let selectedMode: GameMode = 'trials';
  let selectedCamera: CameraMode = 'fps';
  let drawerOpen = false;
  let lastDebriefPhase = '';

  function openDrawer(): void {
    drawerOpen = true;
    rtDrawer.classList.remove('hidden');
    if (engine.getPhase() === 'playing') {
      engine.pause();
    }
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    syncSettingsUI();
  }

  function closeDrawer(resumeGame: boolean): void {
    drawerOpen = false;
    rtDrawer.classList.add('hidden');
    if (resumeGame && engine.getPhase() === 'paused') {
      engine.resume();
    }
  }

  function syncSettingsUI(): void {
    const s = renderer.getSettings();
    const cam = engine.getCameraMode();

    $<HTMLButtonElement>('set-cam-fps').classList.toggle('active', cam === 'fps');
    $<HTMLButtonElement>('set-cam-tps').classList.toggle('active', cam === 'tps');

    document.querySelectorAll<HTMLButtonElement>('.atmo-opt').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.atmo) === s.atmosphere);
    });
    document.querySelectorAll<HTMLButtonElement>('#title-atmo-group .seg-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.atmo) === s.atmosphere);
    });
    document.querySelectorAll<HTMLButtonElement>('.qual-opt').forEach((b) => {
      b.classList.toggle('active', b.dataset.qual === s.quality);
    });
    document.querySelectorAll<HTMLButtonElement>('.bounce-opt').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.bounces) === s.maxBounces);
    });
    document.querySelectorAll<HTMLButtonElement>('.dbg-opt').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.dbg) === s.debugMode);
    });

    sliderScale.value = String(Math.round(s.renderScale * 100));
    valScale.textContent = `${Math.round(s.renderScale * 100)}%`;
    chkVolumetrics.checked = s.volumetrics;
    chkTemporal.checked = s.temporalDenoiser;
    chkSpatial.checked = s.spatialDenoiser;
    chkMute.checked = audio.isMuted();
    sliderSens.value = String(Math.round(engine.getSensitivity() * 10000));
    valSens.textContent = (engine.getSensitivity() * 1000).toFixed(1);
    sliderVol.value = String(Math.round(audio.getVolume() * 100));
    valVol.textContent = `${Math.round(audio.getVolume() * 100)}%`;
  }

  // ---------------- Wire Title Overlay Events ----------------
  document.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedMode = (btn.dataset.mode as GameMode) || 'trials';
      document.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  document.querySelectorAll<HTMLButtonElement>('#title-cam-group .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedCamera = (btn.dataset.cam as CameraMode) || 'fps';
      document.querySelectorAll('#title-cam-group .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  document.querySelectorAll<HTMLButtonElement>('#title-atmo-group .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const atmo = Number(btn.dataset.atmo) as AtmospherePreset;
      renderer.updateSettings({ atmosphere: atmo });
      syncSettingsUI();
    });
  });

  $<HTMLButtonElement>('btn-enter-sanctum').addEventListener('click', () => {
    closeDrawer(false);
    engine.startGame(selectedMode, selectedCamera);
    syncSettingsUI();
  });

  $<HTMLButtonElement>('btn-title-rt-lab').addEventListener('click', () => {
    openDrawer();
  });

  // ---------------- Wire In-Game HUD & Hotbar Buttons ----------------
  $<HTMLButtonElement>('btn-hud-cam').addEventListener('click', () => {
    engine.toggleCameraMode();
    syncSettingsUI();
  });

  $<HTMLButtonElement>('btn-hud-settings').addEventListener('click', () => {
    if (drawerOpen) closeDrawer(true);
    else openDrawer();
  });

  btnHudSpecial.addEventListener('click', () => engine.triggerSpecialAbility());
  btnHudPulse.addEventListener('click', () => engine.triggerSynapticPulse());

  hotbarSlots.forEach((slot) => {
    slot.addEventListener('click', () => {
      const wid = Number(slot.dataset.weapon) as ElementType;
      engine.selectWeapon(wid);
    });
  });

  // ---------------- Wire Ray-Tracing Lab Drawer ----------------
  $<HTMLButtonElement>('btn-drawer-close').addEventListener('click', () => closeDrawer(true));
  $<HTMLButtonElement>('btn-drawer-resume').addEventListener('click', () => closeDrawer(true));
  $<HTMLButtonElement>('btn-drawer-title').addEventListener('click', () => {
    closeDrawer(false);
    engine.returnToTitle();
  });

  $<HTMLButtonElement>('set-cam-fps').addEventListener('click', () => {
    engine.setCameraMode('fps');
    syncSettingsUI();
  });
  $<HTMLButtonElement>('set-cam-tps').addEventListener('click', () => {
    engine.setCameraMode('tps');
    syncSettingsUI();
  });
  $<HTMLButtonElement>('set-cam-shoulder').addEventListener('click', () => {
    engine.swapShoulder();
  });

  document.querySelectorAll<HTMLButtonElement>('.atmo-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      renderer.updateSettings({ atmosphere: Number(btn.dataset.atmo) as AtmospherePreset });
      syncSettingsUI();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('.qual-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      renderer.updateSettings({
        quality: btn.dataset.qual as QualityPreset,
        adaptiveResolution: false,
      });
      syncSettingsUI();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('.bounce-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      renderer.updateSettings({ maxBounces: Number(btn.dataset.bounces) });
      syncSettingsUI();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('.dbg-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      renderer.updateSettings({ debugMode: Number(btn.dataset.dbg) as RTDebugMode });
      syncSettingsUI();
    });
  });

  sliderScale.addEventListener('input', () => {
    const pct = Number(sliderScale.value);
    valScale.textContent = `${pct}%`;
    renderer.updateSettings({ renderScale: pct / 100, adaptiveResolution: false });
  });

  chkVolumetrics.addEventListener('change', () => {
    renderer.updateSettings({ volumetrics: chkVolumetrics.checked });
  });
  chkTemporal.addEventListener('change', () => {
    renderer.updateSettings({ temporalDenoiser: chkTemporal.checked });
  });
  chkSpatial.addEventListener('change', () => {
    renderer.updateSettings({ spatialDenoiser: chkSpatial.checked });
  });
  chkMute.addEventListener('change', () => {
    audio.setMuted(chkMute.checked);
  });

  sliderSens.addEventListener('input', () => {
    const v = Number(sliderSens.value) / 10000;
    engine.setSensitivity(v);
    valSens.textContent = (v * 1000).toFixed(1);
  });

  sliderVol.addEventListener('input', () => {
    const v = Number(sliderVol.value) / 100;
    audio.setVolume(v);
    valVol.textContent = `${Math.round(v * 100)}%`;
  });

  // ---------------- Wire Debrief Modal Actions ----------------
  $<HTMLButtonElement>('btn-debrief-next').addEventListener('click', () => {
    debriefModal.classList.add('hidden');
    engine.nextTrial();
  });
  $<HTMLButtonElement>('btn-debrief-retry').addEventListener('click', () => {
    debriefModal.classList.add('hidden');
    engine.retryTrial();
  });
  $<HTMLButtonElement>('btn-debrief-menu').addEventListener('click', () => {
    debriefModal.classList.add('hidden');
    engine.returnToTitle();
  });

  // ---------------- Global Keyboard, Mouse & Pointer Lock ----------------
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Tab' && engine.getPhase() === 'playing') {
      e.preventDefault();
    }
    if ((e.code === 'Escape' || e.code === 'KeyP') && engine.getPhase() === 'playing') {
      openDrawer();
      return;
    }
    if ((e.code === 'Escape' || e.code === 'KeyP') && drawerOpen) {
      closeDrawer(true);
      return;
    }
    engine.onKeyDown(e.code);
  });

  window.addEventListener('keyup', (e) => engine.onKeyUp(e.code));

  rtCanvas.addEventListener('mousedown', (e) => {
    if (engine.getPhase() !== 'playing') return;
    if (e.button === 0 && !document.pointerLockElement && rtCanvas.requestPointerLock) {
      try {
        rtCanvas.requestPointerLock();
      } catch {
        // Fallback drag look remains active seamlessly
      }
    }
    engine.onMouseDown(e.button, e.clientX, e.clientY, document.pointerLockElement === rtCanvas);
  });

  window.addEventListener('mouseup', (e) => engine.onMouseUp(e.button));
  window.addEventListener('contextmenu', (e) => {
    if (engine.getPhase() === 'playing') e.preventDefault();
  });

  window.addEventListener('mousemove', (e) => {
    const locked = document.pointerLockElement === rtCanvas;
    if (locked) {
      engine.onMouseMove(e.movementX, e.movementY, true);
    } else {
      engine.onDragMove(e.clientX, e.clientY);
    }
  });

  window.addEventListener('wheel', (e) => {
    if (engine.getPhase() === 'playing') {
      engine.onWheel(e.deltaY);
    }
  });

  document.addEventListener('pointerlockchange', () => {
    engine.setPointerLocked(document.pointerLockElement === rtCanvas);
  });

  // ---------------- Responsive Resize ----------------
  function handleResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.resize(w, h);
    overlay2D.resize(w, h);
    engine.setAspect(w / Math.max(1, h));
  }
  window.addEventListener('resize', handleResize);
  handleResize();
  syncSettingsUI();

  // ---------------- HUD DOM Synchronization ----------------
  function updateDomHud(hud: HudSnapshot, stats: RenderStats): void {
    const isTitle = hud.phase === 'title';
    const isDebrief = hud.phase === 'trial_complete' || hud.phase === 'victory' || hud.phase === 'defeat';

    titleOverlay.classList.toggle('hidden', !isTitle);
    gameHud.classList.toggle('hidden', isTitle);

    if (isTitle) {
      const shortGpu = stats.isSoftwareRenderer
        ? 'WebGL2 RT (Software)'
        : stats.rendererName.replace(/ANGLE \(|Direct3D11.*|\)/g, '').split(',')[0].trim().slice(0, 22);
      titleGpuBadge.textContent = `${shortGpu} · ${stats.renderWidth}×${stats.renderHeight} · ${stats.raysPerSecondM.toFixed(1)}M rays/s`;
      titleBestScore.textContent = hud.bestScore > 0 ? `BEST ${hud.bestScore.toLocaleString()}` : '';
      debriefModal.classList.add('hidden');
      lastDebriefPhase = '';
      return;
    }

    // Update RT Hardware Info inside drawer when open
    if (drawerOpen) {
      drawerHwInfo.innerHTML =
        `GPU: ${stats.rendererName}<br/>` +
        `RT Buffer: ${stats.renderWidth}×${stats.renderHeight} (${stats.floatBufferSupported ? 'RGBA16F HDR' : 'RGBA8'}) · ${stats.fps.toFixed(0)} FPS (${stats.frameMs.toFixed(1)} ms)<br/>` +
        `Throughput: ${stats.raysPerSecondM.toFixed(1)}M rays/sec · ${renderer.getSettings().maxBounces}-Bounce PBR`;
    }

    // Debrief Modal (populate once on phase transition)
    if (isDebrief) {
      debriefModal.classList.remove('hidden');
      if (lastDebriefPhase !== hud.phase) {
        lastDebriefPhase = hud.phase;
        if (document.pointerLockElement) document.exitPointerLock();

        const eyebrow = $<HTMLElement>('debrief-eyebrow');
        const title = $<HTMLElement>('debrief-title');
        const sub = $<HTMLElement>('debrief-sub');
        const btnNext = $<HTMLButtonElement>('btn-debrief-next');

        if (hud.phase === 'victory') {
          eyebrow.textContent = 'SANCTUM MASTERED · ALL 6 TRIALS COMPLETE';
          title.textContent = 'ARCHON VANQUISHED';
          sub.textContent = 'You mastered optical geometry, working memory, and inversion combat across the Solstice Sanctum.';
          btnNext.classList.add('hidden');
        } else if (hud.phase === 'defeat') {
          eyebrow.textContent = 'RESONANCE COLLAPSED';
          title.textContent = 'TRIAL INTERRUPTED';
          sub.textContent = 'Use Aether Blink [F], Borealis Mirror Aegis [2]+[Q], or Chrono Stasis [3]+[Q] to control incoming fire.';
          btnNext.classList.add('hidden');
        } else {
          eyebrow.textContent = `${hud.trialTitle} · COMPLETE`;
          title.textContent = 'SYNAPTIC BREAKTHROUGH';
          sub.textContent = `Cognitive Focus Mastered: ${hud.cognitiveFocus}`;
          btnNext.classList.remove('hidden');
        }

        $<HTMLElement>('debrief-iq').textContent = String(hud.metrics.synapticIQ);
        $<HTMLElement>('debrief-rank').textContent = hud.metrics.rank;
        $<HTMLElement>('debrief-score').textContent = hud.score.toLocaleString();

        const setBar = (id: string, val: number) => {
          $<HTMLElement>(`cog-${id}`).style.width = `${val}%`;
          $<HTMLElement>(`cog-${id}-v`).textContent = String(val);
        };
        setBar('spatial', hud.metrics.spatial);
        setBar('memory', hud.metrics.memory);
        setBar('logic', hud.metrics.logic);
        setBar('speed', hud.metrics.speed);
        setBar('precision', hud.metrics.precision);
      }
    } else {
      debriefModal.classList.add('hidden');
      lastDebriefPhase = '';
    }

    // Top-Center Trial & Cognitive Puzzle Strip
    hudTrialTitle.textContent = hud.trialTitle;
    hudInversionTag.classList.toggle('hidden', !hud.inversionActive);
    hudEnemiesLeft.textContent =
      hud.mode === 'sandbox'
        ? 'RT SANDBOX'
        : `${hud.enemiesRemaining} CONSTRUCT${hud.enemiesRemaining === 1 ? '' : 'S'}`;

    hudPuzzlePrompt.textContent = hud.puzzle.solved && hud.puzzle.kind !== 'none'
      ? `${hud.puzzle.prompt} · SOLVED`
      : hud.puzzle.prompt;
    hudRuleSub.textContent = hud.puzzle.solved ? hud.rulePrompt : hud.puzzle.subPrompt;

    // Cipher Progress Pips
    const pipTotal = hud.puzzle.targetOrder.length;
    if (hudCipherPips.childElementCount !== pipTotal) {
      hudCipherPips.innerHTML = '';
      for (let i = 0; i < pipTotal; i++) {
        const span = document.createElement('span');
        span.className = 'cipher-pip';
        hudCipherPips.appendChild(span);
      }
    }
    for (let i = 0; i < pipTotal; i++) {
      hudCipherPips.children[i].classList.toggle('done', i < hud.puzzle.progress);
    }

    // Boss Bar
    hudBossBar.classList.toggle('hidden', !hud.bossActive);
    if (hud.bossActive) {
      hudBossName.textContent = hud.bossName;
      hudBossStatus.textContent = hud.bossInvulnerable
        ? 'AEGIS SEALED · SOLVE SANCTUM CIPHER'
        : `${MAGIC_WEAPONS[hud.bossElement].elementName} CORE · ${Math.round(hud.bossHpFrac * 100)}%`;
      hudBossFill.style.width = `${Math.round(hud.bossHpFrac * 100)}%`;
    }

    // Top-Right Score & RT Telemetry
    hudScore.textContent = hud.score.toLocaleString();
    hudIq.textContent = String(hud.metrics.synapticIQ);
    hudCombo.textContent = `${hud.combo}×`;
    hudRtStats.textContent = `${Math.round(stats.fps)} FPS · ${renderer.getSettings().maxBounces}B RT · ${stats.raysPerSecondM.toFixed(1)}M/s`;
    hudCamLabel.textContent = hud.cameraMode === 'tps' ? 'TPS [V]' : 'FPS [V]';

    // Transient Banner
    const showBan = hud.bannerTimer > 0 && hud.phase === 'playing';
    hudBanner.classList.toggle('hidden', !showBan);
    if (showBan) {
      hudBannerTitle.textContent = hud.bannerText;
      hudBannerSub.textContent = hud.bannerSub;
      hudBanner.style.opacity = String(Math.min(1, hud.bannerTimer * 1.6));
    }

    // Bottom-Left Vitality, Shield & Mobility
    hudChronoBadge.classList.toggle('hidden', hud.timeDilation < 0.15);
    hudShieldVal.textContent = String(hud.shield);
    hudShieldFill.style.width = `${(hud.shield / hud.maxShield) * 100}%`;
    hudHpVal.textContent = String(hud.hp);
    hudHpFill.style.width = `${(hud.hp / hud.maxHp) * 100}%`;
    hudHpFill.classList.toggle('low', hud.hp < 32);
    hudPerspTag.textContent = hud.cameraMode === 'tps' ? 'THIRD-PERSON [V]' : 'FIRST-PERSON [V]';

    for (let i = 0; i < hudDashPips.children.length; i++) {
      hudDashPips.children[i].classList.toggle('ready', i < hud.dashCharges);
    }

    // Bottom-Right Active Magic Weapon & Abilities
    const w = MAGIC_WEAPONS[hud.weaponId];
    const chargePct = Math.round(hud.weaponCharges[hud.weaponId]);
    hudWeaponName.textContent = w.name;
    hudWeaponSub.textContent = w.subtitle;
    hudWeaponElem.textContent = w.elementName;
    hudWeaponElem.style.color = w.accentHex;
    hudWeaponElem.style.borderColor = `${w.accentHex}77`;
    hudWeaponCharge.style.width = `${chargePct}%`;
    hudWeaponCharge.style.background = w.accentHex;
    hudWeaponChargeVal.textContent = `${chargePct}%`;

    const spCd = hud.specialCooldowns[hud.weaponId];
    hudSpecialName.textContent = w.specialName;
    hudSpecialCd.textContent = spCd > 0.05 ? `${spCd.toFixed(1)}s` : 'READY';
    hudSpecialCd.style.color = spCd > 0.05 ? '#aba497' : '#4be3a8';
    btnHudSpecial.classList.toggle('cooling', spCd > 0.05);

    hudPulseCd.textContent = hud.pulseCooldown > 0.05 ? `${hud.pulseCooldown.toFixed(1)}s` : 'READY';
    hudPulseCd.style.color = hud.pulseCooldown > 0.05 ? '#aba497' : '#4be3a8';
    btnHudPulse.classList.toggle('cooling', hud.pulseCooldown > 0.05);

    hotbarSlots.forEach((slot) => {
      slot.classList.toggle('active', Number(slot.dataset.weapon) === hud.weaponId);
    });

    hudControlsHint.classList.toggle('hidden', hud.pointerLocked);
  }

  // ---------------- Main Real-Time Loop ----------------
  let lastTs = performance.now();
  let hudTick = 0;

  function frame(ts: number): void {
    const dt = Math.max(0.001, Math.min(0.05, (ts - lastTs) / 1000));
    lastTs = ts;

    // Always step input/simulation & crisp 2D reticle smoothly,
    // and submit a GPU ray-tracing pass ONLY when the previous frame fence has signaled!
    if (renderer.canSubmitFrame()) {
      const renderState = engine.update(dt);
      const stats = renderer.render(renderState);
      const hud = engine.getHudSnapshot();
      overlay2D.draw(hud, window.innerWidth, window.innerHeight);
      updateDomHud(hud, stats);
    } else {
      // Keep UI & HUD responsive even while software CPU finishes the single in-flight RT frame
      hudTick++;
      if (hudTick % 4 === 0) {
        const hud = engine.getHudSnapshot();
        overlay2D.draw(hud, window.innerWidth, window.innerHeight);
        updateDomHud(hud, renderer.getLastStats());
      }
    }

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

boot();
