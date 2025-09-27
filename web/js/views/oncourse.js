// js/views/oncourse.js
import { formatStart } from "../common/format.js";

function adjustWrapHeight(wrapEl) {
  const globalHeader = document.querySelector(".tv-header") || document.querySelector("header");
  const globalHeaderH = globalHeader ? globalHeader.offsetHeight : 0;
  const margin = 16;
  const max = Math.max(window.innerHeight - globalHeaderH - margin, 120);
  wrapEl.style.maxHeight = max + "px";
  wrapEl.style.overflowY = "auto";
}

export function renderOnCourse(container, runners) {
  container.innerHTML = "";

  if (!Array.isArray(runners) || runners.length === 0) {
    container.innerHTML = "<p>No runners available.</p>";
    return;
  }

  // filter only Checked
  const filtered = runners.filter(r => {
    const st = (r.status || "").toLowerCase();
    return st === "checked" || st === "check";
  });

  if (filtered.length === 0) {
    container.innerHTML = "<p>No runners currently on course.</p>";
    return;
  }

  // count summary
  const withName = filtered.filter(r => r.name && r.name.trim() !== "").length;
  const unknown = filtered.length - withName;

  const summary = document.createElement("div");
  summary.className = "oncourse-summary";
  summary.textContent = `On course ${withName} (w/ name) + ${unknown} (unknown) runners`;
  container.appendChild(summary);

  // sort by start time (and fallback by name)
  const sorted = [...filtered].sort((a, b) => {
    const as = a.start ? Date.parse(a.start) : Infinity;
    const bs = b.start ? Date.parse(b.start) : Infinity;
    if (as !== bs) return as - bs;
    return (a.name || "").localeCompare(b.name || "");
  });

  // wrapper for scroll
  const wrap = document.createElement("div");
  wrap.className = "oncourse-wrap";

  // table
  const table = document.createElement("table");
  table.className = "oncourse-table";

  // header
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

  // rows
  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    const tr = document.createElement("tr");
    tr.classList.add("status-checked");
    tr.classList.add(i % 2 === 0 ? "even" : "odd");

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

  // height adjust
  adjustWrapHeight(wrap);
  window.addEventListener("resize", () => adjustWrapHeight(wrap));
}
