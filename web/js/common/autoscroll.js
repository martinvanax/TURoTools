// js/common/autoscroll.js
// Auto-scroll logic for TV results view.
// Robust computeStops() that uses the provided colEl (tv-col-body) and reads
// the sibling column header height and global header height to compute correct targets.

export function setupAutoScroll(colEl, options = {}) {
  const stopTime       = options.stopTime ?? 5000;      // pause when whole category shown
  const segmentWait    = options.segmentWait ?? 700;    // pause between segments
  const scrollMs       = options.scrollMs ?? 600;       // normal segment duration (used for scheduling)
  const fastScrollMs   = options.fastScrollMs ?? 1800;  // duration used when 'fast' flag set
  const stepFactor     = options.stepFactor ?? 0.9;     // how much of viewHeight to step
  const initialDelay   = options.initialDelay ?? 300;
  const headerOffset   = options.headerOffset ?? 0;     // optional configured additional offset

  // internal state
  let stops = [];
  let idx = 0;
  let timer = null;
  let stopped = false;
  let running = false; // true whenever a "go to next stop" timer is pending

  // defensive: colEl must be provided (tv-col-body element)
  if (!colEl) {
    console.warn("setupAutoScroll: no colEl provided");
    return {
      stop: () => {},
      jumpToCategory: () => {},
      rebuild: () => {}
    };
  }

  // helper to extract category id
  function getCatId(el) {
    return el.dataset?.cat || el.id || null;
  }

  // compute stop points for this column body
  function computeStops() {
    const out = [];
    const viewH = colEl.clientHeight;
    if (!viewH || viewH <= 0) return out;

    // find column container (.tv-col) that holds this body
    const colContainer = colEl.closest(".tv-col") || colEl.parentElement || null;

    // find column header (sibling, outside scrollable body)
    const colHeaderEl = colContainer ? colContainer.querySelector(".tv-col-header") : null;
    const colHeaderH = colHeaderEl ? colHeaderEl.offsetHeight : 0;

    // find global tv header height (if present)
    const globalHeaderEl = document.querySelector(".tv-header");
    const globalHeaderH = globalHeaderEl ? globalHeaderEl.offsetHeight : 0;

    // effective sticky top = global header + column header + optional configured offset
    const effectiveStickyBase = globalHeaderH + colHeaderH + headerOffset;

    // gather categories inside the scrollable body
    const cats = Array.from(colEl.querySelectorAll(".tv-cat"));

    for (const cat of cats) {
      // category header inside the block
      const catHeaderEl = cat.querySelector(".tv-cat-header");
      const catHeaderH = catHeaderEl ? catHeaderEl.offsetHeight : 0;

      // compute sticky top for category header:
      // prefer the CSS 'top' value if set on .tv-cat-header (e.g. top:40px),
      // otherwise use the effectiveStickyBase computed above.
      let catHeaderStickyTop = 0;
      if (catHeaderEl) {
        try {
          const topStr = getComputedStyle(catHeaderEl).top; // "40px" or "auto"
          if (topStr && topStr !== "auto") catHeaderStickyTop = parseFloat(topStr) || 0;
        } catch (e) {
          catHeaderStickyTop = 0;
        }
      }

      // final sticky offset to subtract from category's offsetTop inside colEl
      const effectiveStickyTop = effectiveStickyBase + catHeaderH + Math.max(catHeaderStickyTop - (globalHeaderH + colHeaderH), 0);

      // compute top position inside colEl for this category so that items appear below sticky area
      const catTopBase = Math.max(Math.round(cat.offsetTop - effectiveStickyTop), 0);

      const fullH = cat.scrollHeight;

      if (fullH <= viewH) {
        // whole category fits -> single long stop
        out.push({ top: catTopBase, wait: stopTime, cat: getCatId(cat), fast: true });
      } else {
        // split category into segments
        const step = Math.max(Math.round(viewH * stepFactor), 50);
        let offset = 0;
        while (offset < fullH - viewH) {
          out.push({ top: Math.round(catTopBase + offset), wait: segmentWait, cat: getCatId(cat) });
          offset += step;
        }
        // final stop aligned to bottom of category
        const lastTop = Math.max(Math.round(catTopBase + fullH - viewH), 0);
        out.push({ top: lastTop, wait: stopTime, cat: getCatId(cat), fast: true });
      }
    } // end cats loop

    // deduplicate (keep first) by rounded top
    const seen = new Set();
    const filtered = [];
    for (const s of out) {
      if (!seen.has(s.top)) {
        seen.add(s.top);
        filtered.push(s);
      }
    }
    return filtered;
  }

  // schedule next stop with a delay
  function scheduleNext(delay) {
    if (timer) clearTimeout(timer);
    running = true;
    timer = setTimeout(() => {
      running = false;
      if (stopped || !stops.length) return;
      const cur = stops[idx];
      try {
        colEl.scrollTo({ top: cur.top, behavior: "smooth" });
      } catch {
        colEl.scrollTop = cur.top;
      }
      const duration = cur.fast ? fastScrollMs : scrollMs;
      idx = (idx + 1) % stops.length;
      scheduleNext(cur.wait + duration);
    }, delay);
  }

  // start loop
  function start() {
    if (stopped) stopped = false;
    stops = computeStops();
    idx = 0;
    if (!stops.length) return;
    scheduleNext(initialDelay);
  }

  // stop loop
  function stop() {
    stopped = true;
    running = false;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  // rebuild stops and attempt to keep near current position
  function rebuild() {
    const currentTop = Math.round(colEl.scrollTop);
    stops = computeStops();
    let best = 0, bestDiff = Infinity;
    for (let i = 0; i < stops.length; i++) {
      const d = Math.abs(stops[i].top - currentTop);
      if (d < bestDiff) { best = i; bestDiff = d; }
    }
    idx = best;
    // computeStops() can transiently return [] (e.g. zero clientHeight while
    // layout is still settling after a resize); if that happened when the loop
    // last tried to advance, it stops scheduling itself and never comes back
    // on its own. Once we have real stops again and nothing is pending, restart it.
    if (!running && !stopped && stops.length) {
      scheduleNext(initialDelay);
    }
  }

  // jump to category (catId) immediately
  function jumpToCategory(catId) {
    stops = computeStops();
    const found = stops.findIndex(s => s.cat === catId);
    if (found >= 0) {
      const target = stops[found];
      // cancel the pending step (without setting the permanent `stopped` flag -
      // this is a redirect, not a stop, so the loop must resume afterwards)
      if (timer) { clearTimeout(timer); timer = null; }
      running = false;
      try {
        colEl.scrollTo({ top: target.top, behavior: "auto" });
      } catch {
        colEl.scrollTop = target.top;
      }
      idx = (found + 1) % stops.length;
      if (!stopped) scheduleNext(target.wait + 50);
    } else {
      // fallback: find element and align below headers
      const el = colEl.querySelector(`#cat-${catId}`) || colEl.querySelector(`[data-cat="${catId}"]`);
      if (el) {
        // compute headers again to align
        const colContainer = colEl.closest(".tv-col") || colEl.parentElement || null;
        const colHeaderEl = colContainer ? colContainer.querySelector(".tv-col-header") : null;
        const colHeaderH = colHeaderEl ? colHeaderEl.offsetHeight : 0;
        const globalHeaderEl = document.querySelector(".tv-header");
        const globalHeaderH = globalHeaderEl ? globalHeaderEl.offsetHeight : 0;
        const offset = Math.max(Math.round(el.offsetTop - (globalHeaderH + colHeaderH)), 0);
        try {
          colEl.scrollTo({ top: offset, behavior: "smooth" });
        } catch {
          colEl.scrollTop = offset;
        }
      }
    }
  }

  // handle resize to recompute stops
  let ro = null;
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(() => {
      rebuild();
    });
    ro.observe(colEl);
  } else {
    window.addEventListener("resize", rebuild);
  }

  // start automatically
  start();

  // expose control methods
  return {
    stop: () => {
      stop();
      if (ro) ro.disconnect();
      else window.removeEventListener("resize", rebuild);
    },
    jumpToCategory,
    rebuild
  };
}
