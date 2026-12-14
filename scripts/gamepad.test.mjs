import assert from 'node:assert/strict';
import { readPad } from '../src/gamepad.js';

const pad = { axes: [0.49, -0.5], buttons: Array.from({length: 16}, () => ({pressed: false})) };
let held = readPad(pad, new Set());
assert.deepEqual(held, new Set(['ArrowUp', 'ArrowRight']));
pad.axes = [0.33, -0.25];
held = readPad(pad, held);
assert.deepEqual(held, new Set(['ArrowRight']));
assert.equal(readPad(pad, new Set()).size, 0);
for (const [i, code] of [[0,'Enter'], [1,'ShiftLeft'], [4,'PreviousStage'], [5,'NextStage'],
  [5,'KeyX'], [7,'KeyZ'], [9,'Escape'], [14,'ArrowLeft']]) {
  pad.buttons[i].pressed = true;
  assert.ok(readPad(pad, new Set()).has(code));
  pad.buttons[i].pressed = false;
}
assert.equal(readPad(null, held).size, 0);
