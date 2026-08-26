// js/views/tvresults.js
import { formatStart, formatDuration, formatLoss, formatElapsedSince, isChecked, formatDateShort } from "../common/format.js";
import { setupAutoScroll } from "../common/autoscroll.js";
import { subscribeTick } from "../common/liveclock.js";
import { computeOverallRunners } from "./overallresults.js";

let controllers = [];
let prevKeyHandler = null;
let stopTick = null;

let lastTvCounter = -1;

async function checkTvStatus(container, runners, config, version, eventInfo) {
  try {
    const res = await fetch("../output/tv_status.json?ts=" + Date.now());
    if (!res.ok) return;
    const st = await res.json();
    if (typeof st.counter === "number" && st.counter !== lastTvCounter) {
      lastTvCounter = st.counter;
      console.log("tvresults: reloading config due to tv_status change, counter=", st.counter);
      // reload config.json
      const cfgRes = await fetch("../output/config.json?ts=" + Date.now());
      const newConfig = await cfgRes.json();
      let newEventInfo = eventInfo;
      try {
        const evRes = await fetch("../output/event.json?ts=" + Date.now());
        if (evRes.ok) newEventInfo = await evRes.json();
      } catch (e) {
        // event.json may not exist yet, keep the previous value
      }
      renderTvResults(container, runners, newConfig, version, newEventInfo);
    }
  } catch (e) {
    // no tv_status.json, ignore
  }
}

// default TV header from the startlist's Event/Race info when config.json leaves it blank
function composeDefaultHeader(eventInfo) {
  if (!eventInfo) return "";
  const parts = [eventInfo.name, eventInfo.raceName, formatDateShort(eventInfo.date)].filter(Boolean);
  return parts.join(" - ");
}

// briefly highlight a category jumped to via keyboard shortcut, so it's easy to spot on screen
function flashCategory(el) {
  if (!el) return;
  el.classList.remove("tv-cat-flash");
  void el.offsetWidth; // force reflow so re-pressing the same key restarts the animation
  el.classList.add("tv-cat-flash");
  setTimeout(() => el.classList.remove("tv-cat-flash"), 2000);
}

function slugify(s) {
  if (!s) return "";
  return s.toString().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9\-]/g, "");
}

function normalizeCategories(col) {
  const out = [];
  if (!col) return out;

  if (col.categories && typeof col.categories === "object" && !Array.isArray(col.categories)) {
    for (const [name, shortcut] of Object.entries(col.categories)) {
      out.push({ name: String(name), code: slugify(name), shortcut: shortcut || null });
    }
    return out;
  }

  if (Array.isArray(col.categories)) {
    for (const item of col.categories) {
      if (typeof item === "string") out.push({ name: item, code: slugify(item), shortcut: null });
      else if (item && typeof item === "object") {
        const name = item.name || item.category || item.code || "";
        const sc = item.shortcut || item.key || null;
        out.push({ name: String(name), code: slugify(name), shortcut: sc });
      }
    }
    return out;
  }

  if (Array.isArray(col.cats)) {
    for (const item of col.cats) {
      if (typeof item === "string") out.push({ name: item, code: slugify(item), shortcut: null });
      else if (item && typeof item === "object") {
        const name = item.name || item.category || "";
        out.push({ name: String(name), code: slugify(name), shortcut: item.shortcut || null });
      }
    }
    return out;
  }

  return out;
}

function clearAllControllers() {
  controllers.forEach(c => { try { c.stop(); } catch {} });
  controllers = [];
  if (prevKeyHandler) {
    document.removeEventListener("keydown", prevKeyHandler);
    prevKeyHandler = null;
  }
  if (stopTick) {
    stopTick();
    stopTick = null;
  }
}

export function renderTvResults(container, runners, config, version, eventInfo) {
  // sanity
  if (!config || Object.keys(config).length === 0) {
    container.innerHTML = "<p>No TV config loaded.</p>";
    return;
  }

  // determine tvKey from URL or take first
  const urlParams = new URLSearchParams(window.location.search);
  let tvKey = urlParams.get("tv");
  if (!tvKey || !config[tvKey]) tvKey = Object.keys(config)[0];

  const tv = config[tvKey];
  if (!tv) {
    container.innerHTML = `<p>TV '${tvKey}' not found.</p>`;
    return;
  }

  const showOverall = String(tv.overall || "no").toLowerCase() === "yes";
  const effectiveRunners = showOverall ? computeOverallRunners(runners) : (runners || []);

  // cleanup previous controllers and key handler
  clearAllControllers();
  container.innerHTML = "";
  const liveCells = []; // {el, start} - rows showing a running "time since start" clock

  // build version text safely
  let versionText = "TURoTools by maaca";
  try {
    if (version) {
      if (typeof version === "string") {
        try {
          const v = JSON.parse(version);
          versionText = `TURoTools v${v.version || v} by maaca`;
        } catch { versionText = `TURoTools ${version} by maaca`; }
      } else if (typeof version === "object" && version.version) {
        versionText = `TURoTools v${version.version} by maaca`;
      }
    }
  } catch { /* ignore */ }

  // header
  const header = document.createElement("div");
  header.className = "tv-header";
  const left = document.createElement("div");
  left.className = "tv-header-left";
  const headerText = (tv.header && tv.header.trim() !== "") ? tv.header : composeDefaultHeader(eventInfo);
  left.textContent = headerText || tvKey || "";
  const right = document.createElement("div");
  right.className = "tv-header-right tv-version";
  right.textContent = versionText;
  header.appendChild(left);
  header.appendChild(right);
  container.appendChild(header);

  // columns wrapper
  const colsWrapper = document.createElement("div");
  colsWrapper.className = "tv-cols";
  container.appendChild(colsWrapper);

  // prepare shortcuts mapping: key -> {colIndex, catCode}
  const shortcutsMap = {};

  // create columns
  const tvCols = (tv.cols || []);
  for (let colIndex = 0; colIndex < tvCols.length; colIndex++) {
    const col = tvCols[colIndex];
    const colEl = document.createElement("div");
    colEl.className = "tv-col";

    const colHeader = document.createElement("div");
    colHeader.className = "tv-col-header";
    colHeader.textContent = col.header || "";
    colEl.appendChild(colHeader);
    colEl.dataset.headerHeight = colHeader.offsetHeight || 0;

    const colBody = document.createElement("div");
    colBody.className = "tv-col-body";
    colEl.appendChild(colBody);

    // normalize categories
    const cats = normalizeCategories(col);

    for (const cat of cats) {
      const catBlock = document.createElement("div");
      catBlock.className = "tv-cat";
      catBlock.dataset.cat = cat.code;
      catBlock.id = `cat-${cat.code}`;

      const catHeader = document.createElement("div");
      catHeader.className = "tv-cat-header";
      catHeader.textContent = cat.name;
      catBlock.appendChild(catHeader);

      const table = document.createElement("table");
      table.className = "tv-table";
      const tbody = document.createElement("tbody");

      // filter runners (case-insensitive trimmed)
      const filtered = effectiveRunners.filter(r => {
        if (!r || !r.category) return false;
        return String(r.category).trim().toLowerCase() === String(cat.name).trim().toLowerCase();
      });

      // sort: placed first then start time
      filtered.sort((a, b) => {
        const aPlaced = (a.position != null) && ["Ok", "OK", "Finished"].includes((a.status || "").toString());
        const bPlaced = (b.position != null) && ["Ok", "OK", "Finished"].includes((b.status || "").toString());
        if (aPlaced && !bPlaced) return -1;
        if (!aPlaced && bPlaced) return 1;
        if (aPlaced && bPlaced) return (Number(a.position) || 0) - (Number(b.position) || 0);
        const as = a.start ? Date.parse(a.start) : Infinity;
        const bs = b.start ? Date.parse(b.start) : Infinity;
        return as - bs;
      });

      // build rows
      for (let i = 0; i < filtered.length; i++) {
        const r = filtered[i];
        const tr = document.createElement("tr");
        const st = (r.status || "").toString();
        const checkedLive = isChecked(st) && r.time == null;
        if (checkedLive) tr.classList.add("status-checked");
        else if (st === "OK" || st === "Ok") tr.classList.add("status-ok");
        else if (["MP", "MissingPunch", "DISK", "Disqualified"].includes(st)) tr.classList.add("status-bad");
        else tr.classList.add("status-other");
        tr.classList.add(i % 2 === 0 ? "even" : "odd");

        const tdPos = document.createElement("td"); tdPos.className = "pos"; tdPos.textContent = r.position || "";
        const tdName = document.createElement("td"); tdName.className = "name"; tdName.textContent = r.name || r.si || "";
        const tdStart = document.createElement("td"); tdStart.className = "start"; tdStart.textContent = formatStart(r.start);
        const tdTime = document.createElement("td");
        tdTime.className = "time";

        const badStatuses = ["MP", "MissingPunch", "DISK", "Disqualified", "NotCompeting", "DNF"];
        if (checkedLive) {
          // overall mode: keep adding the previous stages' total while this stage is still running
          const extra = showOverall && r.overall && r.overall.time != null ? r.overall.time : 0;
          tdTime.textContent = formatElapsedSince(r.start, Date.now(), extra);
          liveCells.push({ el: tdTime, start: r.start, extra });
        } else if (badStatuses.includes(st)) {
          tdTime.textContent = st;   // zobrazíme status
        } else {
          tdTime.textContent = r.time != null ? formatDuration(r.time) : "";
        }

        const tdLoss = document.createElement("td"); tdLoss.className = "loss"; tdLoss.textContent = r.loss != null ? formatLoss(r.loss) : "";

        tr.appendChild(tdPos);
        tr.appendChild(tdName);
        tr.appendChild(tdStart);
        tr.appendChild(tdTime);
        tr.appendChild(tdLoss);

        tbody.appendChild(tr);
      }

      table.appendChild(tbody);
      catBlock.appendChild(table);
      colBody.appendChild(catBlock);

      // register shortcut if present
      if (cat.shortcut) {
        shortcutsMap[String(cat.shortcut).toLowerCase()] = { colIndex, catCode: cat.code };
      }
    } // end cats

    colsWrapper.appendChild(colEl);

    // create autoscroll controller for this column
    try {
      //                   stopTime=cas pokud je zobrazen konec cat,  prodleva na zacatku cat
      const controller = setupAutoScroll(colBody, { stopTime: 5000, segmentWait: 5000, scrollMs: 600, fastScrollMs: 5000, stepFactor: 0.9 });
      //const controller = setupAutoScroll(colBody, { stopTime: 5000, segmentWait: 700, scrollMs: 600, fastScrollMs: 5000, stepFactor: 0.9 });
      controllers.push(controller);
    } catch (err) {
      console.warn("autoscroll setup failed for column", err);
    }
  } // end cols loop

  if (liveCells.length) {
    stopTick = subscribeTick(() => {
      const now = Date.now();
      for (const { el, start, extra } of liveCells) {
        el.textContent = formatElapsedSince(start, now, extra);
      }
    });
  }

  // keyboard handler
  if (prevKeyHandler) document.removeEventListener("keydown", prevKeyHandler);
    prevKeyHandler = (e) => {
    if (!e || !e.key) return;
    const key = e.key.toLowerCase();
    const mapping = shortcutsMap[key];
    if (mapping) {
      const ctrl = controllers[mapping.colIndex];
      const el = document.getElementById(`cat-${mapping.catCode}`);
      if (ctrl && typeof ctrl.jumpToCategory === "function") {
        ctrl.jumpToCategory(mapping.catCode);
      } else if (el) {
        // calculate offsets with headers
        const colEl = el.closest(".tv-col");
        const colHeaderH = colEl ? Number(colEl.dataset.headerHeight) || 0 : 0;

        const catHeader = el.querySelector(".tv-cat-header");
        const catHeaderH = catHeader ? catHeader.offsetHeight : 0;

        const offset = el.offsetTop - colHeaderH - catHeaderH;
        el.parentElement.scrollTo({ top: offset, behavior: "smooth" });
      }
      flashCategory(el);
    }
  };
  document.addEventListener("keydown", prevKeyHandler);
  // periodically check tv_status.json
  setInterval(() => checkTvStatus(container, runners, config, version, eventInfo), 5000);
}
