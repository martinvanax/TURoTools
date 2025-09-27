// js/views/starter.js
import { formatStart } from "../common/format.js";

function getStartGroup(runner) {
  if (!runner || !runner.start) return "Unknown";
  const d = new Date(runner.start);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function adjustWrapHeight(wrapEl) {
  // compute available height under global header
  const globalHeader = document.querySelector(".tv-header") || document.querySelector("header");
  const globalHeaderH = globalHeader ? globalHeader.offsetHeight : 0;
  const margin = 16; // some breathing room
  const max = Math.max(window.innerHeight - globalHeaderH - margin, 120);
  wrapEl.style.maxHeight = max + "px";
  wrapEl.style.overflowY = "auto";
}

export function renderStarter(container, runners) {
  container.innerHTML = "";

  if (!Array.isArray(runners) || runners.length === 0) {
    container.innerHTML = "<p>No runners available.</p>";
    return;
  }

  // sort by start time (and fallback by name)
  const sorted = [...runners].sort((a, b) => {
    const as = a.start ? Date.parse(a.start) : Infinity;
    const bs = b.start ? Date.parse(b.start) : Infinity;
    if (as !== bs) return as - bs;
    return (a.name || "").localeCompare(b.name || "");
  });

  // create wrapper that will scroll (so thead can be sticky inside it)
  const wrap = document.createElement("div");
  wrap.className = "starter-wrap";

  // create table
  const table = document.createElement("table");
  table.className = "starter-table";

  // header (fixed once)
  const thead = document.createElement("thead");
  thead.innerHTML = `
    <tr>
      <th class="cat">Category</th>
      <th class="bib">Bib</th>
      <th class="si">SI</th>
      <th class="name">Name</th>
      <th class="status">Status</th>
      <th class="check">Check</th>
      <th class="start">Start</th>
    </tr>
  `;
  table.appendChild(thead);

  const tbody = document.createElement("tbody");

  // grouping by minute and rendering rows
  let currentMinute = null;
  let localIndex = 0; // index for alternating row parity inside full table (if you want global parity)
  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    const startDate = r.start ? new Date(r.start) : null;
    const minuteStr = startDate
      ? `${String(startDate.getHours()).padStart(2, "0")}:${String(startDate.getMinutes()).padStart(2, "0")}`
      : "Unknown";

    if (minuteStr !== currentMinute) {
      // group header row (single cell spanning)
      const groupRow = document.createElement("tr");
      const groupCell = document.createElement("td");
      groupCell.colSpan = 7;
      groupCell.className = "starter-group";
      groupCell.textContent = `Start ${minuteStr}`;
      groupRow.appendChild(groupCell);
      tbody.appendChild(groupRow);
      currentMinute = minuteStr;
    }

    // runner row
    const tr = document.createElement("tr");

    const st = (r.status || "").toString().toLowerCase();
    if (st === "ok") tr.classList.add("status-ok");
    else if (st === "checked" || st === "check") tr.classList.add("status-checked");
    else if (["mp", "disk", "disqualified", "missingpunch"].includes(st)) tr.classList.add("status-bad");
    else tr.classList.add("status-other");

    // alternate parity per visible runner (resets at each group header in DOM but that's ok)
    tr.classList.add(localIndex % 2 === 0 ? "even" : "odd");
    localIndex++;

    const tdCat = document.createElement("td"); tdCat.className = "cat"; tdCat.textContent = r.category || "";
    const tdBib = document.createElement("td"); tdBib.className = "bib"; tdBib.textContent = r.bib || "";
    const tdSi = document.createElement("td"); tdSi.className = "si"; tdSi.textContent = r.si || "";
    const tdName = document.createElement("td"); tdName.className = "name"; tdName.textContent = r.name || "";
    const tdStatus = document.createElement("td"); tdStatus.className = "status"; tdStatus.textContent = r.status || "";
    const tdCheck = document.createElement("td"); tdCheck.className = "check"; tdCheck.textContent = r.check ? formatStart(r.check) : "";
    const tdStart = document.createElement("td"); tdStart.className = "start"; tdStart.textContent = formatStart(r.start);

    tr.appendChild(tdCat);
    tr.appendChild(tdBib);
    tr.appendChild(tdSi);
    tr.appendChild(tdName);
    tr.appendChild(tdStatus);
    tr.appendChild(tdCheck);
    tr.appendChild(tdStart);

    tbody.appendChild(tr);
  }

  table.appendChild(tbody);
  wrap.appendChild(table);
  container.appendChild(wrap);

  // set wrapper height so it scrolls under the global header
  adjustWrapHeight(wrap);

  // keep responsive on resize
  const resizeHandler = () => adjustWrapHeight(wrap);
  window.addEventListener("resize", resizeHandler);

  // store resize handler on wrap so a caller could remove (optional)
  wrap._resizeHandler = resizeHandler;
}
