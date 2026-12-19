import { HudSnapshot, MIRROR_PRISMS } from '../game/engine';
import { MAGIC_WEAPONS, getOppositeElement } from '../game/weapons';
import { add, projectToScreen, v3 } from '../math/vec3';

const ELEM_HEX = ['#e6b14a', '#4fd1e8', '#4be3a8', '#ef7b45'];
const ELEM_SHORT = ['SOLAR', 'CRYO', 'CHRONO', 'VORTEX'];

export class HudOverlay2D {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D HUD canvas context unavailable');
    this.ctx = ctx;
  }

  public resize(cssW: number, cssH: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(cssW * dpr));
    const h = Math.max(1, Math.floor(cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public draw(hud: HudSnapshot, cssW: number, cssH: number): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, cssW, cssH);

    if (hud.phase === 'title') {
      return;
    }

    // 1. Real-Time Optical Ricochet Sightline (when aiming Helios Lance [1] at a Mirror Prism or Cryo Wall!)
    if (hud.ricochetPreview.length >= 3 && hud.phase === 'playing') {
      this.drawRicochetPreview(hud, cssW, cssH);
    }

    // 2. Subtle Mirror Prism Tactical Markers when holding Helios Lance
    if (hud.weaponId === 0 && hud.phase === 'playing') {
      for (const mp of MIRROR_PRISMS) {
        const proj = projectToScreen(add(mp.pos, v3(0, 1.75, 0)), hud.camera, cssW, cssH);
        if (!proj.visible || proj.depth > 34) continue;
        ctx.save();
        ctx.translate(proj.x, proj.y);
        ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = 'rgba(230, 177, 74, 0.55)';
        ctx.lineWidth = 1.25;
        ctx.strokeRect(-4.5, -4.5, 9, 9);
        ctx.restore();
      }
    }

    // 3. Diegetic 3D Floating Cipher Monolith Glyphs (Roman Numerals / Primes / Math Expressions)
    for (const c of hud.ciphers) {
      const worldAnchor = add(c.pos, v3(0, 1.45, 0));
      const proj = projectToScreen(worldAnchor, hud.camera, cssW, cssH);
      if (!proj.visible || proj.depth > 40) continue;

      const scale = Math.max(0.62, Math.min(1.18, 12.5 / Math.max(proj.depth, 5)));
      const accent = c.state === 3 ? '#ff5544' : ELEM_HEX[c.element];
      const isCued = c.state === 1;
      const isSolved = c.state === 2;

      ctx.save();
      ctx.translate(proj.x, proj.y);
      ctx.scale(scale, scale);

      // Clean architectural hexagonal/rounded obsidian plaque
      const boxW = Math.max(54, c.label.length * 11 + 24);
      const boxH = 34;
      ctx.fillStyle = isSolved
        ? 'rgba(24, 54, 42, 0.82)'
        : isCued
        ? 'rgba(32, 26, 16, 0.90)'
        : 'rgba(11, 14, 19, 0.78)';
      ctx.strokeStyle = isSolved ? '#4be3a8' : accent;
      ctx.lineWidth = isCued ? 2.2 : 1.3;

      this.roundRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();

      // Label text
      ctx.font = '700 15px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isSolved ? '#8ff5cb' : '#f7f2e7';
      ctx.fillText(isSolved ? '✓' : c.label, 0, -2);

      // Micro element tag below value
      ctx.font = '600 8.5px "Space Grotesk", sans-serif';
      ctx.fillStyle = accent;
      ctx.fillText(ELEM_SHORT[c.element], 0, 11);

      ctx.restore();
    }

    // 4. Crisp World-Space Enemy Resonance & Health Indicators
    for (const e of hud.enemies) {
      const topOffset = e.type === 3 ? 2.55 : e.type === 1 ? 1.55 : 1.25;
      const proj = projectToScreen(add(e.pos, v3(0, topOffset, 0)), hud.camera, cssW, cssH);
      if (!proj.visible || proj.depth > 38) continue;

      const elemHex = ELEM_HEX[e.element];
      const needElem = hud.inversionActive ? getOppositeElement(e.element) : e.element;
      const barW = e.type === 3 ? 112 : 56;
      const barH = e.type === 3 ? 6 : 4;

      ctx.save();
      ctx.translate(proj.x, proj.y);

      // Bar background
      ctx.fillStyle = 'rgba(10, 13, 18, 0.78)';
      ctx.fillRect(-barW / 2 - 1, -barH / 2 - 1, barW + 2, barH + 2);

      // HP Fill
      const hpFrac = Math.max(0, Math.min(1, e.hp / e.maxHp));
      ctx.fillStyle = e.invulnerable ? '#c8d1dc' : elemHex;
      ctx.fillRect(-barW / 2, -barH / 2, barW * hpFrac, barH);

      // Tiny resonance badge above bar
      ctx.font = '600 9px "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = ELEM_HEX[needElem];
      const tag = e.invulnerable
        ? 'SEALED · SOLVE CIPHER'
        : e.shieldActive
        ? `AEGIS · ${ELEM_SHORT[needElem]} [${needElem + 1}]`
        : hud.inversionActive
        ? `USE ${ELEM_SHORT[needElem]} [${needElem + 1}]`
        : `${ELEM_SHORT[e.element]} [${e.element + 1}]`;
      ctx.fillText(tag, 0, -barH / 2 - 4);

      ctx.restore();
    }

    // 5. Floating 3D Combat Callouts (Damage Numbers, Ricochets, Flank Crits)
    for (const c of hud.callouts) {
      const proj = projectToScreen(c.worldPos, hud.camera, cssW, cssH);
      if (!proj.visible) continue;
      const alpha = Math.max(0, Math.min(1, 1 - c.age / c.maxAge));

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(proj.x, proj.y);
      ctx.scale(c.scale, c.scale);

      ctx.font = '700 17px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(9, 12, 16, 0.85)';
      ctx.strokeText(c.text, 0, 0);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);

      if (c.subText) {
        ctx.font = '700 10px "Space Grotesk", sans-serif';
        ctx.strokeText(c.subText, 0, -15);
        ctx.fillStyle = '#f5efe2';
        ctx.fillText(c.subText, 0, -15);
      }
      ctx.restore();
    }

    // 6. Center Weapon-Adaptive Reticle & Hitmarker
    if (hud.phase === 'playing') {
      this.drawReticle(hud, cssW * 0.5, cssH * 0.5);
    }
  }

  private drawRicochetPreview(hud: HudSnapshot, cssW: number, cssH: number): void {
    const ctx = this.ctx;
    const pts = hud.ricochetPreview.map((p) => projectToScreen(p, hud.camera, cssW, cssH));

    ctx.save();
    ctx.beginPath();
    let started = false;
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      if (!p0.visible && !p1.visible) continue;
      if (!started) {
        ctx.moveTo(p0.x, p0.y);
        started = true;
      }
      ctx.lineTo(p1.x, p1.y);
    }
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = 'rgba(255, 208, 96, 0.78)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw optical bounce vertex diamond at the Mirror Prism impact point
    const bouncePt = pts[1];
    if (bouncePt && bouncePt.visible) {
      ctx.translate(bouncePt.x, bouncePt.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = 'rgba(255, 224, 128, 0.9)';
      ctx.fillRect(-4, -4, 8, 8);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-7, -7, 14, 14);
    }
    ctx.restore();
  }

  private drawReticle(hud: HudSnapshot, cx: number, cy: number): void {
    const ctx = this.ctx;
    const w = MAGIC_WEAPONS[hud.weaponId];
    const hasRicochetLock = hud.ricochetPreview.length >= 3;
    const accent = hasRicochetLock ? '#ffe07a' : w.accentHex;
    const spread = 1 - hud.adsFactor * 0.45;

    ctx.save();
    ctx.translate(cx, cy);

    // Center pinpoint dot
    ctx.fillStyle = '#fbf7ee';
    ctx.beginPath();
    ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;

    if (hud.weaponId === 0) {
      // HELIOS LANCE: Precision optical solar crosshair + ricochet lock diamond
      const gap = 7 * spread;
      const len = 8;
      ctx.beginPath();
      ctx.moveTo(-gap - len, 0); ctx.lineTo(-gap, 0);
      ctx.moveTo(gap, 0); ctx.lineTo(gap + len, 0);
      ctx.moveTo(0, -gap - len); ctx.lineTo(0, -gap);
      ctx.moveTo(0, gap); ctx.lineTo(0, gap + len);
      ctx.stroke();

      if (hasRicochetLock) {
        ctx.save();
        ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = '#ffe285';
        ctx.strokeRect(-11, -11, 22, 22);
        ctx.restore();
      }
    } else if (hud.weaponId === 1) {
      // BOREALIS SHARDCASTER: Twin cyan crystalline scatter arcs
      const r = 18 * spread;
      ctx.beginPath();
      ctx.arc(0, 0, r, -0.55, 0.55);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r, Math.PI - 0.55, Math.PI + 0.55);
      ctx.stroke();
    } else if (hud.weaponId === 2) {
      // AEON-VI CHRONO REVOLVER: Hairline cross + 6 subtle temporal pips
      const r = 15 * spread;
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3 - Math.PI / 2;
        ctx.fillStyle = i < Math.ceil(hud.weaponCharges[2] / 17) ? accent : 'rgba(255,255,255,0.2)';
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * r, Math.sin(ang) * r, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // AETHER VORTEX: Concentric singularity orbit brackets
      const r = 16 * spread;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(239, 123, 69, 0.65)';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.48, -1.1, 1.1);
      ctx.strokeStyle = accent;
      ctx.stroke();
    }

    // Crisp Hitmarker Flash
    if (hud.hitmarkerTimer > 0) {
      const a = Math.min(1, hud.hitmarkerTimer / 0.14);
      ctx.globalAlpha = a;
      ctx.strokeStyle =
        hud.hitmarkerKind === 'ricochet'
          ? '#ffe072'
          : hud.hitmarkerKind === 'crit'
          ? '#e6b14a'
          : hud.hitmarkerKind === 'blocked'
          ? '#96a9be'
          : '#ffffff';
      ctx.lineWidth = hud.hitmarkerKind === 'ricochet' ? 2.4 : 1.8;
      const d0 = 5;
      const d1 = hud.hitmarkerKind === 'ricochet' ? 14 : 11;
      ctx.beginPath();
      ctx.moveTo(-d0, -d0); ctx.lineTo(-d1, -d1);
      ctx.moveTo(d0, -d0); ctx.lineTo(d1, -d1);
      ctx.moveTo(-d0, d0); ctx.lineTo(-d1, d1);
      ctx.moveTo(d0, d0); ctx.lineTo(d1, d1);
      ctx.stroke();
    }

    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
