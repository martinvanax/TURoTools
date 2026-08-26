// js/views/categories.js
import { formatTimeShort, formatTimeFull, formatDuration, formatLoss, formatElapsedSince, isChecked } from "../common/format.js";
import { subscribeTick } from "../common/liveclock.js";

let stopTick = null;

export function renderCategories(container, runners) {
  if (stopTick) { stopTick(); stopTick = null; }
  const liveCells = []; // {el, start} - rows showing a running "time since start" clock
  container.innerHTML = "";

  // group by category
  const groups = {};
  for (const r of runners) {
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
      const time = checkedLive ? formatElapsedSince(r.start) : formatDuration(r.time);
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
        liveCells.push({ el: tr.querySelector("td.time"), start: r.start });
      }
    });

    card.appendChild(table);
    container.appendChild(card);
  }

  if (liveCells.length) {
    stopTick = subscribeTick(() => {
      const now = Date.now();
      for (const { el, start } of liveCells) {
        el.textContent = formatElapsedSince(start, now);
      }
    });
  }
}
