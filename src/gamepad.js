// Standard browser mapping. Keep pad state separate from keyboard keyup events.
export function readPad(pad, previous) {
  const held = new Set();
  if (!pad) return held;
  const button = i => pad.buttons[i]?.pressed;
  const bind = (code, active) => { if (active) held.add(code); };
  for (const [index, code, axis, sign] of [
    [12, 'ArrowUp', 1, -1], [13, 'ArrowDown', 1, 1],
    [14, 'ArrowLeft', 0, -1], [15, 'ArrowRight', 0, 1],
  ]) {
    const threshold = previous.has(code) ? 0.28 : 0.48;
    bind(code, button(index) || pad.axes[axis] * sign > threshold);
  }
  bind('Enter', button(0));
  bind('KeyZ', button(0) || button(7));
  bind('KeyX', button(2) || button(5));
  bind('ShiftLeft', button(1) || button(4));
  bind('Escape', button(9));
  bind('PreviousStage', button(4));
  bind('NextStage', button(5));
  bind('KeyL', button(8));
  return held;
}
