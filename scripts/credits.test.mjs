import test from 'node:test';
import assert from 'node:assert/strict';
import { credits, creditsDuration } from '../src/credits.js';

test('The staff roll includes the documented creators, music and sound packs', () => {
  const roll = credits.flat(2).join(' ');
  for (const entry of ['TAKJOHN', 'CYBER STEEL', '@LYALINDOTCOM', 'NENE',
    'BOSS BATTLE #2', 'BOSS BATTLE #6', 'BOSS BATTLE #8', 'BOSS BATTLE #9',
    'ARCADE METAL', 'JOTH', 'CYBERPUNK MOONLIGHT SONATA', 'RUBBERDUCK',
    '50 CC0 SCI-FI SFX', 'ELDRITCH GRIM', 'IMPACTS / GUN SFX', 'OPENGAMEART.ORG',
    'MID-BOSS SIREN']) assert.ok(roll.includes(entry), entry);
});

test('Each credit fits the pixel type and the left-hand column', () => {
  for (const [role, name, works] of credits) {
    for (const line of [role, name, ...works]) {
      assert.match(line, /^[A-Z0-9 @#&!./-]+$/);
      assert.ok(line.length * (line === name ? 24 : 12) <= 460, line);
    }
  }
  assert.ok(creditsDuration > 20 && creditsDuration < 40);
});
