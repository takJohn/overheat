# OVERHEAT // Scrapyard Express

A high-framerate 90s pixel-art arcade mech shooter built with **Vite**, **Vanilla JavaScript**, and **HTML5 Canvas 2D**.

**[▶ Play Now in Browser (GitHub Pages)](https://takjohn.github.io/overheat/)**

![OVERHEAT Gameplay — MK-IV Vanguard in battle aboard Scrapyard Express](docs/screenshot.png)

---

## How to Play

Battle across the roof of a speeding armored freight train in **Stage 1: Scrapyard Express**. Unlike traditional shooters where overheating is a penalty, **OVERHEAT makes heat something you want to chase**:

1. **Build Heat by Landing Hits:** Shooting enemies fills your **Reactor Heat** gauge (`0%–100%`).
2. **Push into the Red Zone (`80%–100%`):** Your mech runs white-hot with **+35% fire rate**, **+25% damage**, and a **2× score multiplier**.
3. **Trigger Your Overheat Special (`100% Locked`):** Once your meter hits `100%`, it **stays locked** until you press **`Space`** or **`Shift`** to unleash your mech's signature Overheat Special.
4. **Graze Enemy Bullets (`8px`):** Skimming past enemy projectiles sparks your chassis, vents `-8%` heat (below 100%), awards bonus points, and gives a brief micro-speed boost.
5. **Focus / Manual Vent (`C` or `L`):** Hold to slow your movement and reveal your exact `14×14px` precision hitbox for tight bullet weaving. Below `100%`, it rapidly cools your reactor; at `100%`, it acts purely as **Focus Mode** without disarming your charged Overheat!
6. **Shoot Floating Supply Pods:** Crack open aerial supply pods for **Green Armor Repair** canisters and **Yellow Energy Core** weapon upgrades (`LV1 → LV3`).

### Controls (Keyboard)

| Key | Action |
| :--- | :--- |
| **`WASD`** / **`Arrow Keys`** | Move & Maneuver |
| **`Z`** or **`J`** | Primary Weapon (builds Reactor Heat on hit) |
| **`X`** or **`K`** | Shoulder Weapon (heavy burst / high heat spike) |
| **`Space`** or **`Shift`** | Trigger Overheat Special (when charged to `100%`) |
| **`C`** or **`L`** | Manual Vent (below `100%`) / Precision Focus Slow-Move (at `100%`) |
| **`Esc`** or **`P`** | Pause Menu (Resume, Restart, Change Mech, Toggle Music / CRT) |
| **`M`** | Toggle Music Mute |
| **`V`** *(while paused)* | Toggle CRT Scanlines (`ON` / `OFF`) |

---

## Playable Mechs

Choose your unit in the 3-column Hangar Select screen before every drop:

| Unit | Role | Armor | Speed | Weapons | Overheat Special (`Space` / `Shift`) |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **MK-IV VANGUARD** | Assault · Balanced | 5 | Balanced | Vulcan Gatling + Lock-On Missiles | **Thermal Nova** — Massive radial shockwave that erases nearby enemy bullets for bonus score and blasts all surrounding foes. |
| **VX-09 RAZORWING** | Interceptor · High-Speed DPS | 3 | Fast | Twin Pulse Plasma + Blitz Rail-Lance | **Hyper Overdrive** — Bullet-clearing cyan pulse + 4.5s zero-lockout overdrive with triple-stream plasma, boosted fire rate/damage, and afterimages. |
| **HV-88 JUGGERNAUT** | Siege Titan · Heavy Armor | 8 | Slow | Heavy Flak Cannon + Siege Rail-Cannon | **Solar Obliterator** — 1.6s screen-wide molten plasma mega-beam that vaporizes bullets in its path and melts bosses continuously. |

---

## Stage 1: Scrapyard Express

1. **The Drop (`0:00–0:45`):** Scout drone waves, swoopers, and destructible cargo crates.
2. **The Gauntlet (`0:45–1:30`):** Armored rail-turrets firing geometric *Ikaruga*-style bullet arcs designed for grazing.
3. **Mid-Boss — KILN-04 (`1:30–2:00`):** Heavy bipedal loader with sweeping twin flame jets, anti-air mortars, and roof-spanning charges. Destroy its **rear yellow fuel tank** for an instant-kill bonus!
4. **The Bridge Run (`2:00–2:30`):** High-speed viaduct aerial intercept with striker squadrons, hover-mechs, rail-turrets, and proximity mine walls.
5. **Boss — IRONCLAD LEVIATHAN (`2:30+`):** Multi-part armored locomotive fortress. Shear off the **Gatling Arm** and **Missile Pod** mounts (marked with target brackets) to blow open the **Exposed Reactor Core** for Phase 2 meltdown.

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

- **Game Design Inspiration:** [**Cyber Steel**](https://t.co/jI24XSHDev) (`cyber-steel.ai.studio`), created by [@LyalinDotCom](https://github.com/LyalinDotCom).
- **Music (CC0 / OpenGameArt.org):**
  - **nene** — [Boss Battle #2 (Symphonic Metal)](https://opengameart.org/content/boss-battle-2-symphonic-metal), [Boss Battle #6 (Metal)](https://opengameart.org/content/boss-battle-6-metal), [Boss Battle #8 (Metal)](https://opengameart.org/content/boss-battle-8-metal), and [Boss Battle #9 (Metal)](https://opengameart.org/content/boss-battle-9-metal)
  - **Joth** — [Cyberpunk Moonlight Sonata](https://opengameart.org/content/cyberpunk-moonlight-sonata) (Mech Select Hangar theme)
- **Sound Effects (CC0 / OpenGameArt.org):**
  - **rubberduck** — [50 CC0 Sci-Fi SFX](https://opengameart.org/content/50-cc0-sci-fi-sfx)
  - [Impacts / Gun SFX](https://opengameart.org/content/impactsgunsfx) (firearm & armor impact samples)

