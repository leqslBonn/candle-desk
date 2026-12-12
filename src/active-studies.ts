import { activeStudiesKey, validActiveStudies, type ActiveStudies } from './state-schema';
import type { DeskState } from './state-store';

const guestKey = 'candle-wolf.guest-studies.v1';

export function bindActiveStudies(desk: DeskState, view: {
  current(): ActiveStudies;
  apply(value: ActiveStudies, accountChanged: boolean): void;
  defaults: ActiveStudies;
}) {
  // The first guest visit picks up the device's previous indicator choices.
  let guest = view.current();
  try {
    const previous: unknown = JSON.parse(localStorage.getItem(guestKey) ?? 'null');
    if (validActiveStudies(previous)) guest = previous;
  } catch { /* Use the available device settings. */ }

  let previousOwner: string | undefined;
  let rendered = JSON.stringify(view.current());
  let observed: string | undefined;
  let applying = false;

  function restore() {
    const owner = desk.owner;
    const accountChanged = previousOwner !== owner;
    previousOwner = owner;
    const saved = owner ? desk.items()[activeStudiesKey] : guest;
    const value = validActiveStudies(saved) ? saved : view.defaults;
    const next = JSON.stringify(value);
    if (!accountChanged && (next === observed || next === rendered)) {
      observed = next;
      return;
    }
    applying = true;
    try {
      view.apply(value, accountChanged);
      rendered = JSON.stringify(view.current());
      observed = next;
    } finally {
      applying = false;
    }
  }

  desk.subscribe(restore);
  restore();

  return () => {
    if (applying) return;
    const value = view.current();
    const next = JSON.stringify(value);
    if (next === rendered) return;
    rendered = next;
    if (desk.owner) {
      desk.write(activeStudiesKey, value);
    } else {
      guest = value;
      observed = next;
      try { localStorage.setItem(guestKey, next); }
      catch { /* Keep the guest settings until the page closes. */ }
    }
  };
}
