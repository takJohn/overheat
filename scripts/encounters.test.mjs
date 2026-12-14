import test from 'node:test';
import assert from 'node:assert/strict';
import { Stage1Director } from '../src/stage1.js';
import { Stage2Director } from '../src/stage2.js';
import { Stage3Director } from '../src/stage3.js';
import { GameWorld, MECH_ROSTER } from '../src/entities.js';
import { audio } from '../src/audio.js';

const routes = [
  [Stage1Director, 90, 118.5, 31.5],
  [Stage2Director, 76, 108, 28],
  [Stage3Director, 72, 102, 26],
];

for (const fps of [30, 60, 120]) {
  for (const [index, [Director, mid, restart, duration]] of routes.entries()) {
    for (const delay of [0, 48]) {
      test(`Stage ${index + 1}, ${fps} fps, ${delay}s delay`, t => {
        const stage = new Director();
        const world = new GameWorld({}, MECH_ROSTER[index], index + 1);
        const dt = 1 / fps;
        const alarms = [];
        for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(audio))) {
          if (key !== 'constructor' && typeof audio[key] === 'function') {
            t.mock.method(audio, key, () => {
              if (key === 'playMidBossWarning') alarms.push(world.stageTime);
            });
          }
        }
        const tick = () => {
          stage.update(dt, world);
          world.stageTime += dt;
        };
        world.stageTime = mid - 3;
        while (stage.phase !== 3 && world.stageTime < mid + 1) tick();
        assert.ok(world.activeBoss);
        const expected = restart + delay;
        if (delay) world.stageTime = expected;
        const defeatTime = world.stageTime;
        const angle = stage.turbineAngle;
        world.activeBoss.dead = true;
        tick();
        tick();
        assert.equal(stage.phase, 4);
        if (index === 0) {
          assert.equal(stage.millExit, defeatTime);
          assert.ok(Math.abs(stage.sceneryTime(world) - defeatTime - 2 * dt) < 1e-6);
          assert.ok(stage.bridgeBlend < 0.01);
        }
        if (index === 2) {
          assert.ok(Math.abs(stage.turbineAngle - angle) < dt);
          assert.equal(stage.reactorBlend, 0);
        }
        assert.equal(stage.bridgeStart ?? stage.stormStart ?? stage.innerStart, expected);
        world.hitstop = 0.02;
        const frozen = JSON.stringify(stage);
        stage.update(dt, world);
        assert.equal(JSON.stringify(stage), frozen);
        world.hitstop = 0;
        while (world.stageTime < expected + duration) {
          tick();
          assert.equal(stage.phase, 4);
        }
        tick();
        assert.equal(stage.phase, 5);
        if (index === 2) assert.equal(stage.reactorBlend, 1);
        for (let i = 0; i < fps; i++) tick();
        assert.equal(alarms.length, 2);
        for (const [i, target] of [mid, expected + duration].entries()) {
          assert.ok(Math.abs(alarms[i] - target + 1.9) < dt + 1e-6);
        }
      });
    }
  }
}

test('Storm arrives and clears from the right, leaving residual cloud', () => {
  const sky = new Stage2Director();
  const sample = () => [0, 240, 480].map(x => sky.stormAt(x));
  assert.deepEqual(sample(), [0, 0, 0]);
  sky.stormEntry = .5;
  assert.deepEqual(sample(), [0, .5, 1]);
  sky.stormEntry = 1;
  assert.deepEqual(sample(), [1, 1, 1]);
  sky.stormExit = .5;
  assert.deepEqual(sample(), [1, .675, .35]);
  sky.stormExit = 1;
  assert.deepEqual(sample(), [.35, .35, .35]);
});

test('Boss warning draws a single pulsing gradient without edge markers', () => {
  const stage = new Stage1Director();
  stage.arrivalAt = 90;
  const fills = [];
  const glow = { addColorStop() {} };
  const ctx = {
    save() {}, restore() {}, createLinearGradient: () => glow,
    fillRect() { fills.push([this.fillStyle, this.globalAlpha]); },
  };
  for (const stageTime of [89, 90, 91]) stage.renderLightingOverlay(ctx, { stageTime, tunnelDarkness: 0 });
  assert.equal(fills.length, 2);
  assert.ok(fills.every(([paint]) => paint === glow));
  assert.ok(fills[0][1] < fills[1][1]);
});
