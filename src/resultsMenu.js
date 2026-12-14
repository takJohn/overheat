// The score screen hides Next Stage on defeat and after the final clear.
export function createResultsMenu(buttons, playSelect) {
  let choices = [];
  let selected;

  function select(button, focus = false) {
    if (!choices.includes(button)) return;
    const changed = selected !== button;
    selected = button;
    for (const item of buttons) item.classList.toggle('selected', item === selected);
    if (focus) button.focus({ preventScroll: true });
    if (changed && focus) playSelect();
  }

  for (const button of buttons) {
    button.addEventListener('focus', () => select(button));
    button.addEventListener('pointermove', () => select(button));
  }

  return {
    reset() {
      choices = buttons.filter(button => !button.classList.contains('hidden') && !button.disabled);
      select(choices[0]);
    },
    update(pressed, locked) {
      if (!selected) return;
      const direction = Number(pressed('ArrowRight', 'KeyD')) - Number(pressed('ArrowLeft', 'KeyA'));
      if (direction) {
        const index = (choices.indexOf(selected) + direction + choices.length) % choices.length;
        select(choices[index], true);
      } else if (!locked && pressed('Enter', 'NumpadEnter', 'Space', 'KeyZ')) {
        selected.click();
      }
    },
  };
}
