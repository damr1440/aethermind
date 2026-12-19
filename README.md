# AETHERMIND

**Real-Time Multi-Bounce Ray-Traced Cognitive Arcane Shooter for the Web**

Play live on GitHub Pages: **[https://damr1440.github.io/aethermind/](https://damr1440.github.io/aethermind/)**

AETHERMIND pushes browser graphics and interactive cognitive game design to the frontier—built from the ground up with a **custom 5-pass WebGL2 HDR real-time ray-tracing engine**, physically-based microfacet GGX shading, multi-bounce specular reflections, real-time water refraction & animated underwater caustics, sculpted volumetric god rays, seamless **First-Person ↔ Third-Person** switching, **4 articulated ray-traced magic firearms with special abilities**, procedural vaulted-cathedral Web Audio, and **6 escalating brain-training combat trials**.

---

## Frontier Graphics & Real-Time Ray-Tracing Pipeline

Every pixel of the **Solstice Sanctum** is genuinely ray-traced in real time on the GPU via custom GLSL ES 3.00 shaders with zero external texture assets:

1. **Pass 1 — Multi-Bounce PBR Ray Tracer (`RGBA16F` MRT)**:
   - Lipschitz-continuous analytical + bounded SDF Pantheon architecture (8 fluted Calacatta marble columns, central gold-inlaid astrolabe dais, 4 marble causeway bridges, 4 raised elemental altar terraces & arches, perimeter cloister windows, rotating oculus astrolabe rings, and 4 optical mirror prisms).
   - **Cook-Torrance Microfacet GGX BRDF** with procedural veined marble, rain-slicked obsidian mirror puddles, brushed antique gold, and clearcoat roughness variation.
   - **1 to 3 Specular Reflection Bounces**, **Ray-Traced Soft Penumbra Shadows**, **3-Tap Ray-Traced Ambient Occlusion**, **Dynamic Arcane Point-Light GI** (weapon flashes, flying plasma/vortex orbs, braziers, boss core), and **Analytical Volumetric God Rays** streaming through the Pantheon oculus.
   - **Crystal-Clear Reflecting Mirror Pool**: Real-time Fresnel reflections blended with refracted underwater rays, animated dual-layer caustics, and Beer-Lambert depth absorption.
   - **Refractive Borealis Mirror Aegis**: Real-time ray-traced crystal slab that refracts temple geometry behind it, blocks enemy fire, and reflects Solar Lance beams.
2. **Pass 2 — Temporal Reprojection & Variance-Clamped RT Denoiser**:
   - World-space previous-camera reprojection with normal, depth, and object-ID disocclusion rejection plus 3×3 YCoCg neighborhood variance clamping.
3. **Pass 3 — Edge-Stopping À-Trous Bilateral Spatial Denoiser**:
   - Polishes stochastic soft shadows and rough specular bounces while preserving sharp architectural flutes and gold inlays.
4. **Pass 4 — Soft-Knee HDR Bloom**:
   - Half-resolution separable 9-tap Gaussian bloom extracting emissive spell cores, laser beams, and solar glints.
5. **Pass 5 — ACES Filmic Composite & Lens Effects**:
   - Narkowicz ACES filmic tone mapping, Chrono Stasis peripheral time-dilation grading, radial damage/surge/blink chromatic aberration, and vignette.
6. **Built-in Ray-Tracing Lab (`[P]` / `Esc`)**:
   - Switch live between **Final Beauty**, **RT Reflections**, **World Normals**, **Direct + GI**, and **Depth + God Rays** buffers, adjust bounce depth (`1–3`), internal RT resolution scale, and atmospheres (**Golden Solstice**, **Lunar Eclipse**, **Storm Horizon**).

---

## Magic Arsenal & Special Abilities

| Key | Magic Firearm | Element | Primary Fire (`LMB`) | Special Ability (`Q`) |
| :-: | :--- | :--- | :--- | :--- |
| **`1`** | **Helios Lance** | Solar Gold | Optical Solar Railbeam that **ricochets off Mirror Prisms & Cryo Walls** for `3×` Ricochet Crits & shield bypass | **Prism Overdrive** — Refracted triple solar beam chaining across constructs & shattering shields |
| **`2`** | **Borealis Shardcaster** | Cryo Cyan | Tight 7-shard crystalline prism scatter burst that chills & slows constructs | **Mirror Aegis** — Conjures a ray-traced refractive crystal wall that blocks plasma & reflects Solar beams |
| **`3`** | **Aeon-VI Revolver** | Chrono Emerald | Heavy precision temporal slug with rotating 6-chamber cylinder | **Chrono Stasis** — Dilates world time to `22%` for `4.5s` to decode ciphers & dodge mid-air salvos |
| **`4`** | **Aether Vortex** | Vortex Copper | Glowing gravity-well orb casting real-time dynamic GI before imploding | **Singularity** — Pulls nearby constructs into a convergence well & breaks frontal shields |

- **Universal Abilities**: **`E` Synaptic Pulse** (3D golden-cyan ray-traced scan wavefront revealing weakpoints & replaying memory ciphers) · **`F` / `Ctrl` Aether Blink** (directional phase-dash with invulnerability frames) · **`V` First-Person ↔ Third-Person** (smooth transition to your fully ray-traced articulated Armored Operative with shadow/water reflections; **`B`** swaps shoulder!).

---

## Cognitive Brain-Game Mechanics

AETHERMIND evaluates and adapts across **5 Cognitive Dimensions**—**Spatial Reasoning**, **Working Memory**, **Pattern Logic**, **Processing Speed**, and **Arcane Precision**—to compute your live **Synaptic IQ** and Rank (*Initiate → Adept → Savant → Archivist → Luminarch → Transcendent*):

- **Resonance Memory Ciphers** *(Working Memory)* — Observe illuminated Roman-numeral crystal monoliths and strike them in forward (`I→II→III`) or **Reverse Order** using the matching weapon element.
- **Chromatic Matrix & Polarity Inversion** *(Executive Rule-Switching)* — Match weapon element to enemy aura for `2.4×` Resonant Crits, or instantly invert your mental mapping (`Solar ↔ Cryo`, `Chrono ↔ Vortex`) during **Polarity Inversion** trials.
- **Optical Mirror Ricochet Geometry** *(Spatial Reasoning)* — Bank Helios Lance beams off Floating Mirror Prisms (or your own Borealis Mirror Aegis!) with live ADS optical reflection previews to strike shielded Obsidian Aegis Knights from behind.
- **Prime Sigil, Ascending Equation & Target-Sum Locks** *(Speed Arithmetic Under Fire)* — Trigger Chrono Stasis to freeze enemy fire while calculating prime numbers, mental equations, and target sums directly on floating 3D crystal monoliths.
- **3 Playable Modes**: **Trials Campaign** (6 handcrafted cognitive trials culminating in the multi-phase **Archon of Light** boss), **Synaptic Gauntlet** (infinite escalating waves), and **RT Sanctum Lab** (free-roam weapons & optics sandbox).

---

## Controls

- **`W A S D`** — Move · **`Shift`** — Sprint · **`Space`** — Jump
- **Mouse** (Click viewport to lock pointer, or drag / **`Arrow Keys`** fallback) — Aim
- **`LMB`** (or **`J`**) — Primary Fire · **`RMB`** — Arcane Focus (ADS + Ricochet Sightline)
- **`1`–`4`** / **Scroll Wheel** — Switch Magic Weapons
- **`Q`** — Weapon Special Ability · **`E`** — Synaptic Pulse · **`F`** — Aether Blink Dash
- **`V`** — Instant First-Person ↔ Third-Person Camera · **`B`** — Swap TPS Shoulder
- **`P`** / **`Esc`** — Pause & Ray-Tracing Lab

---

## Local Development & Testing

```bash
npm install
npm run dev      # Launch local Vite dev server
npm test         # Run Vitest unit test suite (math, physics, ricochet, cognitive engine, shaders)
npm run build    # Type-check & compile production bundle
npm run build:pages  # Compile static GitHub Pages bundle into docs/
```
