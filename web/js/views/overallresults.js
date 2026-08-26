// js/views/overallresults.js
import { formatTimeShort, formatTimeFull, formatDuration, formatLoss, formatElapsedSince, isChecked } from "../common/format.js";
import { subscribeTick } from "../common/liveclock.js";

let stopTick = null;

function isOk(status) {
  return status === "OK" || status === "Ok";
}

// combined status: OK only if both the current stage and everything before it are OK
function combineStatus(stageStatus, overall) {
  if (!isOk(stageStatus)) return stageStatus || null;
  if (overall && !isOk(overall.status)) return overall.status || null;
  return "OK";
}

// runners.json already gives r.overall as the cumulative time from stages
// strictly BEFORE the current one, so the grand total is a plain sum.
function computeOverallTime(r) {
  if (r.time == null) return null;
  const prev = r.overall && r.overall.time != null ? r.overall.time : 0;
  return r.time + prev;
}

// Transform runners (as loaded from the current start list / results) into
// runner-like objects where time/status/position/loss reflect the overall
// (multi-stage) standings instead of just the current stage.
export function computeOverallRunners(runners) {
  const transformed = (runners || []).map(r => {
    const status = combineStatus(r.status, r.overall);
    const time = isOk(status) ? computeOverallTime(r) : null;
    return { ...r, time, status, position: null, loss: null };
  });

  const byCategory = {};
  for (const r of transformed) {
    const cat = r.category || "Unknown";
    (byCategory[cat] = byCategory[cat] || []).push(r);
  }

  for (const cat of Object.keys(byCategory)) {
    const finished = byCategory[cat].filter(r => r.time != null && isOk(r.status));
    finished.sort((a, b) => a.time - b.time);
    finished.forEach((r, i) => { r.position = i + 1; });
    if (finished.length) {
      const best = finished[0].time;
      finished.forEach(r => { r.loss = r.time - best; });
    }
  }

  return transformed;
}

export function renderOverallResults(container, runners) {
  if (stopTick) { stopTick(); stopTick = null; }
  container.innerHTML = "";
  const liveCells = []; // {el, start, extra} - rows showing a running "elapsed + previous stages" clock

  const overallRunners = computeOverallRunners(runners);

  const groups = {};
  for (const r of overallRunners) {
    const cat = r.category || "Unknown";
    groups[cat] = groups[cat] || [];
    groups[cat].push(r);
  }

  const catsSorted = Object.keys(groups).sort();

  const nav = document.createElement("div");
  nav.className = "cat-nav";
  nav.innerHTML = catsSorted
    .map(cat => `<a href="#cat-${cat}" style="margin-right:10px;">${cat}</a>`)
    .join("");
  container.appendChild(nav);

  for (const cat of catsSorted) {
    const list = groups[cat];

    const hasValidPlacement = (r) => (r.position != null) && isOk(r.status);
    const hasFinishTime = (r) => (r.time !== null && r.time !== undefined);

    list.sort((a, b) => {
      const aGroup = hasValidPlacement(a) ? 0 : (hasFinishTime(a) ? 1 : 2);
      const bGroup = hasValidPlacement(b) ? 0 : (hasFinishTime(b) ? 1 : 2);
      if (aGroup !== bGroup) return aGroup - bGroup;

      if (aGroup === 0 && bGroup === 0) {
        return (a.position || 1e9) - (b.position || 1e9);
      }

      const sa = a.start ? Date.parse(a.start) : Infinity;
      const sb = b.start ? Date.parse(b.start) : Infinity;
      if (sa !== sb) return sa - sb;

      const ak = a.si || a.id || "";
      const bk = b.si || b.id || "";
      return ak.localeCompare(bk);
    });

    const card = document.createElement("div");
    card.className = "cat-card";
    card.id = `cat-${cat}`;

    const title = document.createElement("h2");
    title.textContent = cat;
    card.appendChild(title);

    const table = document.createElement("table");
    table.className = "cat-table";
    table.innerHTML = `
      <thead>
        <tr>
          <th>Pos</th><th>Bib</th><th>SI</th><th>Name</th>
          <th>Reg</th><th>Club</th><th>Start</th><th>Finish</th>
          <th>Overall time</th><th>Overall loss</th><th>Status</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;
    const tbody = table.querySelector("tbody");

    list.forEach((r, idx) => {
      const tr = document.createElement("tr");

      const validPlace = hasValidPlacement(r);
      const badStatus = ["MP", "DISK", "DNF", "DNS"].includes((r.status || "").toString());
      const okStatus = isOk(r.status);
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
      // still on course: keep the running total ticking (elapsed since start + previous stages)
      const extra = r.overall && r.overall.time != null ? r.overall.time : 0;
      const time = checkedLive ? formatElapsedSince(r.start, Date.now(), extra) : formatDuration(r.time);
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
  }

  if (liveCells.length) {
    stopTick = subscribeTick(() => {
      const now = Date.now();
      for (const { el, start, extra } of liveCells) {
        el.textContent = formatElapsedSince(start, now, extra);
      }
    });
  }
}
