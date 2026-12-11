---
trigger: always_on
description: Enforce weapon-to-projectile matching, hardpoint alignment, and 90s Metal Slug pixel-art cohesion in OVERHEAT.
---

# OVERHEAT Art & Weapon Cohesion Rules

1. **Match Projectiles to Physical Weapons on the Sprite:**
   - **Ballistic guns / autocannons / gatlings** must fire physical brass-amber tracer shells (`'tracer'` style in `src/entities.js`) with muzzle flashes, weapon/torso recoil, and ejected brass casings — never generic sci-fi energy orbs.
   - **Plasma / laser / energy emitters** must fire energy orbs or feathered plasma beams matching the emitter's color.
   - **Missile pods / tubes** must fire dedicated enemy seeker missiles (`enemy_missile.jpg`, distinct from `player_missile.jpg`) with pod lock-on telegraphs and exhaust plumes.

2. **Align Every Shot & Flash to the Exact Hardpoint:**
   - Projectiles, beams, and muzzle flashes must originate from the exact barrel, emitter dish, or missile pod on the sprite aimed in that direction.
   - Never fire upward spreads out of a horizontal forward-facing gun; if an enemy fires anti-air arcs, give it a dedicated angled turret or pitch/animate the weapon barrel to match the firing arc.

3. **90s Neo-Geo / Metal Slug Pixel-Art Cohesion:**
   - Keep all new sprites cohesive with the weathered dark gunmetal charcoal steel, matte crimson-red armor plates, yellow/black caution stripes, glowing amber optics, and crisp 1px dark outlines aesthetic.
   - Avoid harsh procedural `fillRect` or hard-edged oval shapes for VFX, beams, or scorch marks — use hand-drawn pixel-art sprites or soft feathered radial/linear gradients.

4. **Native Resolution Only — Never Upscale Sprites:**
   - Never upscale a sprite in `processChromaSprite` or `drawImage` above its native source pixel dimensions (which causes blurry interpolation).
   - Always export source assets in `public/assets/` at or above their 2x HD canvas dimensions so sprites are drawn at crisp 1:1 native pixel density (or downscaled cleanly, never upscaled).
