import test from 'node:test';
import assert from 'node:assert/strict';
import { createResultsMenu } from '../src/resultsMenu.js';
import { readPad } from '../src/gamepad.js';

function setup() {
  const clicks = [];
  const buttons = ['next', 'retry', 'mech'].map(name => {
    const events = {};
    const classes = new Set();
    return {
      name, events, classes,
      classList: {
        contains: key => classes.has(key),
        toggle: (key, active) => active ? classes.add(key) : classes.delete(key),
      },
      addEventListener: (key, handler) => { events[key] = handler; },
      focus: () => events.focus(),
      click: () => clicks.push(name),
    };
  });
  const menu = createResultsMenu(buttons, () => {});
  const selected = () => buttons.filter(b => b.classes.has('selected')).map(b => b.name);
  const press = (key, locked = false) => menu.update((...codes) => codes.includes(key), locked);
  return { buttons, menu, clicks, selected, press };
}

test('stage clear selects all three actions and wraps in both directions', () => {
  const { menu, press, clicks, selected } = setup();
  menu.reset();
  assert.deepEqual(selected(), ['next']);
  press('ArrowLeft');
  press('Enter');
  press('KeyD');
  press('Enter');
  press('ArrowRight');
  press('Enter');
  press('KeyA');
  assert.deepEqual(selected(), ['next']);
  assert.deepEqual(clicks, ['mech', 'next', 'retry']);
});

test('loss and final clear omit Next, respect lock and reset on a new clear', () => {
  const { buttons, menu, press, clicks, selected } = setup();
  buttons[0].classes.add('hidden');
  menu.reset();
  assert.deepEqual(selected(), ['retry']);
  press('ArrowLeft', true);
  press('Enter', true);
  assert.deepEqual(clicks, []);
  assert.deepEqual(selected(), ['mech']);
  press('ArrowRight');
  press('Enter');
  assert.deepEqual(clicks, ['retry']);
  buttons[0].classes.delete('hidden');
  menu.reset();
  assert.deepEqual(selected(), ['next']);
  buttons[2].events.pointermove();
  assert.deepEqual(selected(), ['mech']);
});

test('controller D-pad, stick and A use the highlighted option', () => {
  const { menu, clicks } = setup();
  menu.reset();
  for (const [button, x] of [[15, 0], [0, 0], [-1, -1], [0, 0]]) {
    const keys = readPad({ buttons: Array.from({length:16}, (_, i) => ({pressed:i === button})), axes:[x,0] }, new Set());
    menu.update((...codes) => codes.some(code => keys.has(code)), false);
  }
  assert.deepEqual(clicks, ['retry', 'next']);
});
