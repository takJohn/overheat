# OVERHEAT

A 90s pixel-art arcade mech shooter built with **Vite**, **Vanilla JavaScript**, and **HTML5 Canvas 2D**.

**[▶ Play Now in Browser (GitHub Pages)](https://takjohn.github.io/overheat/)** · **[🎬 Watch the Game Trailer on YouTube](https://youtu.be/v7aToDFCYSg)**

### 🎬 Official Game Trailer
[![Watch OVERHEAT Game Trailer on YouTube](https://img.youtube.com/vi/v7aToDFCYSg/maxresdefault.jpg)](https://youtu.be/v7aToDFCYSg)
*▲ Click the image above to watch the game trailer on YouTube*

### Screenshots

![Stage 1 — Vanguard fires a spread of orange rounds above a freight train in the scrapyard](docs/screenshot.png)

![Stage 2 — Razorwing fires a blue railgun through enemy ships above the clouds](docs/screenshot_stage2.png)

![Stage 3 — Juggernaut weaves through arcs of pink and blue fire as the Hydra Core charges its laser](docs/screenshot_stage3.png)

---

## How to Play

Battle across **3 distinct stages** — a speeding armored freight train (**Scrapyard Express**), an orbital dawn cloudscape (**Sky Foundry**), and a bio-mechanical inner core (**Reactor Citadel**). Unlike traditional shooters where overheating is a penalty, **OVERHEAT makes heat something you want to chase**:

1. **Build Heat by Landing Hits:** Shooting enemies fills your **Reactor Heat** gauge (`0%–100%`).
2. **Push into the Red Zone (`80%–100%`):** Your mech runs white-hot with **+35% fire rate**, **+25% damage**, and a **2× score multiplier**.
3. **Trigger Your Overheat Special (`100% Locked`):** Once your meter hits `100%`, it **stays locked** until you press **`Space`** or **`Shift`** to unleash your mech's signature Overheat Special.
4. **Graze Enemy Bullets (`8px`):** Skimming past enemy projectiles sparks your chassis, vents `-8%` heat (below 100%), awards bonus points, and gives a brief micro-speed boost.
5. **Shoot Floating Supply Pods:** Crack open aerial supply pods for **Green Armor Repair** canisters and **Yellow Energy Core** weapon upgrades (`LV1 → LV3`).

### Controls (Keyboard)

| Key | Action |
| :--- | :--- |
| **`WASD`** / **`Arrow Keys`** | Move & Maneuver |
| **`Z`** or **`J`** | Primary Weapon (builds Reactor Heat on hit) |
| **`X`** or **`K`** | Shoulder Weapon (heavy burst / high heat spike) |
| **`Space`** or **`Shift`** | Trigger Overheat Special (when charged to `100%`) |
| **`Esc`** or **`P`** | Pause Menu (Resume, Restart, Change Mech, Toggle Music / CRT) |
| **`M`** | Toggle Music Mute |
| **`V`** *(while paused)* | Toggle CRT Scanlines (`ON` / `OFF`) |
| **`1`** / **`2`** / **`3`** *(in Hangar)* | Jump directly to Stage 1, Stage 2, or Stage 3 |

### Mobile & Touch Controls

Touchscreens are auto-detected — desktop stays clutter-free while phones/tablets get a safe-area-aware landscape HUD:
- **Left side (drag anywhere):** Smooth relative drag-to-fly movement.
- **Right cluster (multi-touch):** Dedicated **FIRE**, **SHOULDER** (Missile / Rail / Mortar), **OVERHEAT** (flashes when `100%` ready), and **PAUSE** buttons.

---

## Highlights & Arcade Systems

- **Native 2x HD Pixel Art & 16-Bit Animation:** Hand-drawn 90s *Metal Slug* / *R-Type* inspired sprites rendered at crisp native density (zero upscaling), articulated mech/boss rigs, and classic Neo-Geo raster-strip wave deformation for live undulating tentacles.
- **Weapon-to-Projectile Cohesion:** Every enemy weapon visibly matches what it fires — ballistic guns kick with recoil, muzzle flashes, and ejecting brass casings; plasma emitters swell with pre-fire charge glows; missile pods eject rockets straight along their physical tube rails before igniting boosters; and enemy homing missiles can be shot down mid-air for `INTERCEPT` bonuses.
- **Destructible Boss Parts & Multi-Stage Climax:** Shear off Leviathan's Gatling & Missile Pod, Dreadnought's weapon batteries, *R-Type* Mechanical Serpent segments, and the Hydra Core Wall's 4 waving claws (which physically shear off as spinning debris, leaving smoking/sparking stumps and triggering Desperate Meltdown).
- **Dynamic Arcade Audio:** Dedicated metal/synth tracks for all 3 stages plus Hangar & Title, air-raid siren boss warnings with automatic BGM ducking, pre-warmed stage transitions, and a pre-decoded 0ms Web Audio final boss drop — all optimized to compact 96kbps AAC (`.m4a`).
- **Local High Scores & Grade Ranks:** Tracks your top sorties (`S`–`F` rank, max chain, grazes, part breaks, clear time) in `localStorage`.

---

## Playable Mechs

Choose your unit in the 3-column Hangar Select screen before every drop:

| Unit | Role | Armor | Speed | Weapons | Overheat Special (`Space` / `Shift`) |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **MK-IV VANGUARD** | Assault · Balanced | 5 | Balanced | Vulcan Gatling + Lock-On Missiles | **Thermal Nova** — Massive radial shockwave that erases nearby enemy bullets for bonus score and blasts all surrounding foes. |
| **VX-09 RAZORWING** | Interceptor · High-Speed DPS | 3 | Fast | Twin Pulse Plasma + Blitz Rail-Lance | **Hyper Overdrive** — Bullet-clearing cyan pulse + 4.5s zero-lockout overdrive with triple-stream plasma, boosted fire rate/damage, and afterimages. |
| **HV-88 JUGGERNAUT** | Siege Titan · Heavy Armor | 7 | Slow | Heavy Flak Cannon + Siege Mortar (Arcing Grenades) | **Solar Obliterator** — 1.3s screen-wide molten plasma mega-beam that vaporizes bullets in its path and melts bosses continuously. |

---

## Stages

### Stage 1: Scrapyard Express
1. **The Drop & The Gauntlet (`0:00–1:30`):** Scout drone waves, swoopers, shield walkers, and armored rail-turrets firing *Ikaruga*-style arcs.
2. **Mid-Boss — KILN-04 (`1:30–2:00`):** Heavy bipedal loader with sweeping twin flame jets and anti-air mortars. Destroy its **rear yellow fuel tank** for an instant-kill bonus.
3. **The Bridge Run & Boss — IRONCLAD LEVIATHAN (`2:00+`):** Multi-part armored locomotive fortress. Shear off the **Gatling Arm** and **Missile Pod** to blow open the **Exposed Reactor Core** for Phase 2 meltdown.

### Stage 2: Sky Foundry
- High-altitude golden-rose dawn assault across an elevated orbital bridge against **Spectre Hunter-Drones** (Ferris-Wheel & Dive-Ribbon formations), **Viper Missile-Carriers**, and shielded **Skyway Missile Turrets**.
- **Mid-Boss — TITAN STRIDER:** Four-legged siege walker with upward-sweeping laser cannon, AA flak turret, and dual dorsal missile pods.
- **Boss — AETHER DREADNOUGHT:** Armored sky battleship with destructible dorsal/ventral weapon batteries and a Phase 2 Bow Plasma Mega-Beam.

### Stage 3: Reactor Citadel
- Cavernous inner-reactor gauntlet with ceiling-mounted **Seeker Pods**, swaying **Hydra Sentinels**, multi-part destructible **Conduit Mechanical Serpents**, and **Maelstrom Disc-Carriers** firing rotating plasma discs.
- **Mid-Boss — KRAKEN-09:** Bio-mechanical siege octopod with undulating plasma tentacles and a sweeping core beam.
- **2-Stage Final Boss — VALKYRIE-X & HYDRA CORE WALL:** Duel rival ace mech **Valkyrie-X** in front of the stationary reactor chamber to shatter the energy shield, then shear off the **4 destructible Hydra Core claws** and destroy the exposed molten core.

---

## Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:5173/` in your browser. To build for production:

```bash
npm run build
```

---

## Credits & Inspiration

Defeat the Hydra Core to see the credits and the three-mech flyby. Press **Z** or **Enter**, press **A** or **Start** on a controller, or tap to skip to the final score.

- **Game design and development** — [takJohn](https://github.com/takJohn)
- **Mid-boss warning sample supplied by** — takJohn
- **Game Design Inspiration:** [**Cyber Steel**](https://t.co/jI24XSHDev) (`cyber-steel.ai.studio`), created by [@LyalinDotCom](https://github.com/LyalinDotCom).
- **Music (CC0 / OpenGameArt.org):**
  - **nene** — [Boss Battle #2 (Symphonic Metal)](https://opengameart.org/content/boss-battle-2-symphonic-metal), [Boss Battle #6 (Metal)](https://opengameart.org/content/boss-battle-6-metal), [Boss Battle #8 (Metal)](https://opengameart.org/content/boss-battle-8-metal) (Stage 3 theme), and [Boss Battle #9 (Metal)](https://opengameart.org/content/boss-battle-9-metal)
  - **Joth** — [Cyberpunk Moonlight Sonata](https://opengameart.org/content/cyberpunk-moonlight-sonata) (Mech Select Hangar theme)
- **Stage 2 music** — *Arcade Metal* (Sky Foundry). The original [source page](https://opengameart.org/content/arcade-metal) is unavailable and the composer is unconfirmed.
- **Sound Effects (CC0 / OpenGameArt.org):**
  - **rubberduck** — [50 CC0 Sci-Fi SFX](https://opengameart.org/content/50-cc0-sci-fi-sfx)
  - **Eldritch Grim** — [Impacts / Gun SFX](https://opengameart.org/content/impactsgunsfx) (firearm & armor impact samples)

