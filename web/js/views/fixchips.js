// js/views/fixchips.js
import { formatStart } from "../common/format.js";

export function renderFixChips(container, runners) {
  container.innerHTML = "<h2>Runners with changed SI cards</h2>";

  // filter only runners with newSI
  const filtered = (runners || []).filter(r => r.newSI);

  // sort by start time
  filtered.sort((a, b) => {
    const as = a.start ? Date.parse(a.start) : Infinity;
    const bs = b.start ? Date.parse(b.start) : Infinity;
    return as - bs;
  });

  if (filtered.length === 0) {
    container.innerHTML += "<p>No runners with changed SI cards.</p>";
    return;
  }

  const table = document.createElement("table");
  table.className = "fixchips-table";

  // header row
  const thead = document.createElement("thead");
  const hr = document.createElement("tr");
  ["Bib", "Name", "Category", "Club", "Start", "SI", "newSI", "Comment"].forEach(h => {
    const th = document.createElement("th");
    th.textContent = h;
    hr.appendChild(th);
  });
  thead.appendChild(hr);
  table.appendChild(thead);

  // body rows
  const tbody = document.createElement("tbody");
  for (const r of filtered) {
    const tr = document.createElement("tr");

    const tdBib = document.createElement("td"); tdBib.textContent = r.bib || "";
    const tdName = document.createElement("td"); tdName.textContent = r.name || "";
    const tdCat = document.createElement("td"); tdCat.textContent = r.category || "";
    const tdClub = document.createElement("td"); tdClub.textContent = r.club || "";
    const tdStart = document.createElement("td"); tdStart.textContent = formatStart(r.start);
    const tdSi = document.createElement("td"); tdSi.textContent = r.si || "";
    const tdNewSi = document.createElement("td"); tdNewSi.textContent = r.newSI || "";
    const tdComment = document.createElement("td"); tdComment.textContent = r.comment || "";

    tr.appendChild(tdBib);
    tr.appendChild(tdName);
    tr.appendChild(tdCat);
    tr.appendChild(tdClub);
    tr.appendChild(tdStart);
    tr.appendChild(tdSi);
    tr.appendChild(tdNewSi);
    tr.appendChild(tdComment);

    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  container.appendChild(table);
}
