# OVERHEAT // SCRAPYARD EXPRESS

A high-framerate 90s-inspired pixel-art mech arcade shooter built with **Vite**, **Vanilla JavaScript**, and **HTML5 Canvas 2D**.

Ride the white-hot **Red Zone**, weave and graze enemy bullets to cool your reactor, collect floating weapon upgrades, and detonate screen-clearing **Overheat Blasts** across the roof of a speeding armored freight train.

## Features
- **2× HD Pixel-Art Visuals (`960×540`):** Articulated multi-part player mech, 2× HD *Metal Slug* / *Armored Core*-style enemies, bosses, destructible train cargo crates, 8 hand-drawn explosion sprite variations, and a native-resolution Hi-DPI HUD overlay.
- **Core Heat & Graze Loop:**
  - **Hit-Based Heat Meter (0%–100%):** Landing shots charges your reactor; hitting **80%–100% (Red Zone)** grants `+35%` fire rate, `+25%` damage, and a `2×` score multiplier.
  - **Manual Overheat Blast (`Shift` / `Space`):** Once charged to `100%`, your meter locks in until you detonate a massive bullet-erasing AoE shockwave (`50 × chain` bonus per bullet).
  - **Bullet Grazing:** Skimming within pixels of enemy projectiles sparks your chassis, cools `-8%` heat, and grants a brief speed boost.
- **10-Second Pre-Run Loadout Select:** Mix & match **Main Gun** (Gatling / Scattergun / Plasma), **Shoulder Rig** (Lock-On Missiles / Heavy Railgun), and **Reactor Core** (Fury Core / Cryo-Pack) with live Retina unit preview.
- **Stage 1 — Scrapyard Express:**
  1. **The Drop** — Drone squads, Interceptors, and destructible cargo crates
  2. **The Gauntlet** — Armored Rail-Turrets, Shielded Striders, and Orbital Hover-Mechs
  3. **Mid-Boss: KILN-04** — Heavy siege-mech with a destructible rear fuel tank instant-kill weakpoint
  4. **The Bridge Run** — High-speed viaduct aerial intercept
  5. **Boss: IRONCLAD LEVIATHAN** — Multi-part tracked locomotive fortress with shearing weapon mounts and Phase 2 exposed reactor core
- **Dynamic CC0 Metal Soundtrack & Sampled SFX:** 5 auto-crossfading themes (Title, Loadout, Stage, Mid-Boss, Final Boss) and randomized multi-sample Web Audio SFX pools.

## Controls (Keyboard)
| Key | Action |
| --- | --- |
| `WASD` / `Arrow Keys` | Move & Maneuver |
| `Z` or `J` | Primary Fire |
| `X` or `K` | Shoulder Rig (Missiles / Railgun) |
| `Shift` or `Space` | Detonate Overheat Blast (at 100%) |
| `C` or `L` | Manual Vent / Slow Focus Move |
| `M` | Toggle Music Mute |
| `R` or `Enter` | Instant Restart (Results / Game Over) |

## Run Locally
```bash
npm install
npm run dev
```
Then open `http://localhost:5173/` in your browser.

## Credits
- CC0 Metal & Synth Music: *nene* & *Joth* (OpenGameArt.org)
- CC0 Sound Effects: *rubberduck* & *Impacts & Guns SFX* (OpenGameArt.org)
