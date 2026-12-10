import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PriceScaleMode } from 'lightweight-charts';
import { enablePricePan } from '../src/price-pan.ts';

function fixture(context, canPan) {
  const chartElement = Object.assign(new EventTarget(), {
    isConnected: true,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  });
  const viewport = new EventTarget();
  globalThis.window = viewport;
  context.after(() => { delete globalThis.window; });
  let autoScale = true;
  const changes = [];
  const scale = {
    options: () => ({ autoScale, mode: PriceScaleMode.Normal }),
    getVisibleRange: () => ({ from: 10, to: 100 }),
    setAutoScale(value) { autoScale = value; changes.push(value); },
  };
  enablePricePan({
    chartElement: () => chartElement,
    priceScale: (side) => side === 'left' ? { width: () => 10 } : scale,
    timeScale: () => ({ width: () => 290 }),
    panes: () => [{ getHeight: () => 300 }],
  }, canPan);

  function send(target, type, touches) {
    target.dispatchEvent(Object.assign(new Event(type), { touches }));
  }
  function finger(clientX, clientY, identifier = 1) { return { clientX, clientY, identifier }; }
  return {
    changes, finger,
    start: (...touches) => send(chartElement, 'touchstart', touches),
    move: (...touches) => send(viewport, 'touchmove', touches),
    pinch: (...touches) => send(viewport, 'touchstart', touches),
    end: () => send(viewport, 'touchend', []),
  };
}

test('a vertical candle drag unlocks the price scale beyond the gesture', (context) => {
  const drag = fixture(context);
  drag.start(drag.finger(90, 90));
  drag.move(drag.finger(90, 92));
  assert.deepEqual(drag.changes, []);
  drag.move(drag.finger(91, 115));
  drag.end();
  assert.deepEqual(drag.changes, [false]);
});

test('horizontal movement and a second finger leave price autoscaling on', (context) => {
  const drag = fixture(context);
  drag.start(drag.finger(90, 90));
  drag.move(drag.finger(120, 90));
  drag.pinch(drag.finger(120, 90), drag.finger(210, 170, 2));
  drag.move(drag.finger(120, 150));
  drag.end();
  assert.deepEqual(drag.changes, [false, true]);
});

test('dragging on the right axis or in a drawing gesture never unlocks pan', (context) => {
  let canPan = true;
  const drag = fixture(context, () => canPan);
  drag.start(drag.finger(305, 90));
  drag.move(drag.finger(305, 120));
  drag.end();
  drag.start(drag.finger(90, 90));
  canPan = false;
  drag.move(drag.finger(90, 120));
  drag.end();
  assert.deepEqual(drag.changes, []);
});
