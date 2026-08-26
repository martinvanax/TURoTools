// js/common/liveclock.js
// A single shared 1s ticker so multiple views can show a live "running time"
// without each one spinning up its own setInterval.

const subscribers = new Set();
let intervalId = null;

function tick() {
  for (const fn of subscribers) {
    try { fn(); } catch (e) { /* one bad subscriber shouldn't break the rest */ }
  }
}

// Subscribe fn to run every second; returns an unsubscribe function.
// Callers must unsubscribe when their DOM is torn down (e.g. at the start
// of their next render) to avoid updating detached elements forever.
export function subscribeTick(fn) {
  subscribers.add(fn);
  if (intervalId == null) {
    intervalId = setInterval(tick, 1000);
  }
  return () => subscribers.delete(fn);
}
