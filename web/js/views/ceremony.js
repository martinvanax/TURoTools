// js/views/ceremony.js
// Helps decide when a category's podium (top 3) is final and diplomas can be
// handed out: a category is "ready" once every runner who hasn't finished yet
// (still on course, or not even started) can no longer possibly beat the
// current 3rd place time - checked live, using the same running clock as the
// other views.
import { formatTimeShort, formatTimeFull, formatDuration, formatLoss, formatElapsedSince, isChecked } from "../common/format.js";
import { subscribeTick } from "../common/liveclock.js";
import { computeOverallRunners } from "./overallresults.js";

let stopTick = null;

// diplomas-written checkboxes: kept in memory only, for the lifetime of this
// browser tab (per the request, no need to persist it anywhere else)
const diplomasWritten = new Map();

function isOk(status) {
  return status === "OK" || status === "Ok";
}

const TERMINAL_OUT = new Set([
  "MP", "MissingPunch", "DISK", "Disqualified",
  "DNF", "DidNotFinish", "DNS", "DidNotStart", "NotCompeting",
]);

function isTerminalOut(status) {
  return TERMINAL_OUT.has((status || "").toString());
}

// Can runner r still possibly post a time better than thirdTime?
// thirdTime and r.time (for finished runners) are overall totals whenever
// r.overall is present (multi-stage event); otherwise they're just this
// race's own time, since r.overall is then simply absent (see below).
function isStillAThreat(r, thirdTime, nowMs) {
  if (r.time != null && isOk(r.status)) return false; // already finished & timed, fixed for good
  if (isTerminalOut(r.status)) return false;           // explicitly out of the running

  // previous stages' cumulative total, 0 for a single-race event
  const prevOverall = r.overall && r.overall.time != null ? r.overall.time : 0;
  if (prevOverall >= thirdTime) return false; // already behind even with a hypothetical zero-time stage

  if (!r.start) return true; // no start info at all - can't rule them out, stay conservative
  const startMs = Date.parse(r.start);
  if (Number.isNaN(startMs) || startMs > nowMs) return true; // hasn't started the current stage yet

  const elapsed = (nowMs - startMs) / 1000 + prevOverall;
  return elapsed < thirdTime; // still within reach of the 3rd place time
}

// Category is ready once we have 3 confirmed finishers AND nobody left can catch them.
function computeCategoryReadiness(catRunners, nowMs) {
  const finished = catRunners
    .filter(r => r.time != null && isOk(r.status))
    .sort((a, b) => a.time - b.time);

  if (finished.length < 3) return { ready: false, thirdTime: null };

  const thirdTime = finished[2].time;
  const ready = !catRunners.some(r => isStillAThreat(r, thirdTime, nowMs));
  return { ready, thirdTime };
}

export function renderCeremony(container, runners) {
  if (stopTick) { stopTick(); stopTick = null; }
  const liveCells = []; // {el, start} - rows showing a running "time since start" clock
  const catState = [];  // {name, runners, cardEl, badgeEl} - for the live readiness re-check
  container.innerHTML = "";

  // Podiums (and thus "can still be caught") must be judged on overall standings
  // when this is a multi-stage event. computeOverallRunners is a safe no-op for
  // a single race (no runner has r.overall), so it's always fine to run this -
  // it just reduces to plain per-race results in that case.
  const effectiveRunners = computeOverallRunners(runners);

  // group by category
  const groups = {};
  for (const r of effectiveRunners) {
    const cat = r.category || "Unknown";
    groups[cat] = groups[cat] || [];
    groups[cat].push(r);
  }

  const catsSorted = Object.keys(groups).sort();

  // --- floating navigation bar ---
  const nav = document.createElement("div");
  nav.className = "cat-nav";
  nav.innerHTML = catsSorted
    .map(cat => `<a href="#cat-${cat}" style="margin-right:10px;">${cat}</a>`)
    .join("");
  container.appendChild(nav);

  const now0 = Date.now();

  for (const cat of catsSorted) {
    const list = groups[cat];

    const hasValidPlacement = (r) => {
      const s = (r.status || "").toString();
      return (r.position !== null && r.position !== undefined)
        && (s === "Ok" || s === "OK" || s === "Finished");
    };
    const hasFinishTime = (r) => (r.time !== null && r.time !== undefined) || Boolean(r.finish);

    // sort
    list.sort((a, b) => {
      const aGroup = hasValidPlacement(a) ? 0 : (hasFinishTime(a) ? 1 : 2);
      const bGroup = hasValidPlacement(b) ? 0 : (hasFinishTime(b) ? 1 : 2);
      if (aGroup !== bGroup) return aGroup - bGroup;

      if (aGroup === 0 && bGroup === 0) {
        const ap = a.position == null ? 1e9 : Number(a.position);
        const bp = b.position == null ? 1e9 : Number(b.position);
        return ap - bp;
      }

      const sa = a.start ? Date.parse(a.start) : Infinity;
      const sb = b.start ? Date.parse(b.start) : Infinity;
      if (sa !== sb) return sa - sb;

      const ak = a.si || a.id || "";
      const bk = b.si || b.id || "";
      return ak.localeCompare(bk);
    });

    // --- card for each category ---
    const card = document.createElement("div");
    card.className = "cat-card ceremony-card";
    card.id = `cat-${cat}`;

    const titleRow = document.createElement("div");
    titleRow.className = "ceremony-title-row";

    const title = document.createElement("h2");
    title.textContent = cat;
    titleRow.appendChild(title);

    const badge = document.createElement("span");
    badge.className = "ceremony-badge";
    titleRow.appendChild(badge);

    const diplomaLabel = document.createElement("label");
    diplomaLabel.className = "ceremony-diploma-label";
    const diplomaCheckbox = document.createElement("input");
    diplomaCheckbox.type = "checkbox";
    diplomaCheckbox.checked = diplomasWritten.get(cat) || false;
    diplomaCheckbox.addEventListener("change", () => {
      diplomasWritten.set(cat, diplomaCheckbox.checked);
    });
    diplomaLabel.appendChild(diplomaCheckbox);
    diplomaLabel.appendChild(document.createTextNode(" Diplomy napsány"));
    titleRow.appendChild(diplomaLabel);

    card.appendChild(titleRow);

    const table = document.createElement("table");
    table.className = "cat-table";
    table.innerHTML = `
      <thead>
        <tr>
          <th>Pos</th><th>Bib</th><th>SI</th><th>Name</th>
          <th>Reg</th><th>Club</th><th>Start</th><th>Finish</th>
          <th>Time</th><th>Loss</th><th>Status</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;
    const tbody = table.querySelector("tbody");

    list.forEach((r, idx) => {
      const tr = document.createElement("tr");

      const validPlace = hasValidPlacement(r);
      const badStatus = ["MP", "DISK"].includes((r.status || "").toString());
      const okStatus = ["OK", "Ok"].includes((r.status || "").toString());
      const checkedLive = isChecked(r.status) && r.time == null;

      const parityClass = idx % 2 === 0 ? "even" : "odd";

      if (checkedLive) {
        tr.classList.add("status-checked", parityClass);
      } else if (validPlace && okStatus) {
        tr.classList.add("status-ok", parityClass);
      } else if (badStatus) {
        tr.classList.add("status-bad", parityClass);
      } else {
        tr.classList.add(idx % 2 === 0 ? "row-even" : "row-odd");
      }

      const posCell = validPlace ? (r.position || "") : "";

      const start = formatTimeShort(r.start);
      const finish = formatTimeFull(r.finish);
      // still on course: match the readiness check by also carrying the previous stages' total
      const extra = r.overall && r.overall.time != null ? r.overall.time : 0;
      const time = checkedLive ? formatElapsedSince(r.start, now0, extra) : formatDuration(r.time);
      const loss = formatLoss(r.loss);

      tr.innerHTML = `
        <td>${posCell}</td>
        <td>${r.bib || ""}</td>
        <td>${r.si || ""}</td>
        <td>${r.name || ""}</td>
        <td>${r.reg || ""}</td>
        <td>${r.club || ""}</td>
        <td>${start}</td>
        <td>${finish}</td>
        <td class="time">${time}</td>
        <td>${loss}</td>
        <td>${r.status || ""}</td>
      `;
      tbody.appendChild(tr);

      if (checkedLive) {
        liveCells.push({ el: tr.querySelector("td.time"), start: r.start, extra });
      }
    });

    card.appendChild(table);
    container.appendChild(card);

    catState.push({ runners: list, cardEl: card, badgeEl: badge });
  }

  function refreshReadiness(nowMs) {
    for (const cs of catState) {
      const { ready } = computeCategoryReadiness(cs.runners, nowMs);
      cs.cardEl.classList.toggle("ceremony-ready", ready);
      cs.badgeEl.textContent = ready ? "Lze vyhlásit" : "Čeká se…";
    }
  }
  refreshReadiness(now0);

  stopTick = subscribeTick(() => {
    const now = Date.now();
    for (const { el, start, extra } of liveCells) {
      el.textContent = formatElapsedSince(start, now, extra);
    }
    refreshReadiness(now);
  });
}
