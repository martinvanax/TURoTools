// js/app.js
import { renderCategories } from "./views/categories.js";
import { renderStarter } from "./views/starter.js";
import { renderOnCourse } from "./views/oncourse.js";
import { renderFixChips } from "./views/fixchips.js";
import { renderTvResults } from "./views/tvresults.js";
import { renderOverallResults } from "./views/overallresults.js";
import { renderCeremony } from "./views/ceremony.js";

let runners = [];
let lastCounter = -1;
let config = null;
let version = "";
let eventInfo = null;

// Load config.json
async function fetchConfig() {
  try {
    const res = await fetch("../output/config.json?ts=" + Date.now());
    config = await res.json();
    console.log("Loaded config", config);
  } catch (e) {
    console.warn("Error reading config.json", e);
  }
}

// Load version.json
async function fetchVersion() {
  try {
    const res = await fetch("../output/version.json?ts=" + Date.now());
    version = await res.text();
    console.log("Loaded version", version);
  } catch (e) {
    console.warn("Error reading version.json", e);
  }
}

// Load event.json (Event/Race info from the current startlist, used for default TV headers)
async function fetchEvent() {
  try {
    const res = await fetch("../output/event.json?ts=" + Date.now());
    if (!res.ok) return; // file may not exist yet (no startlist processed so far)
    eventInfo = await res.json();
  } catch (e) {
    // event.json may not exist yet, ignore
  }
}

// Load status.json
async function fetchStatus() {
  try {
    const res = await fetch("../output/status.json?ts=" + Date.now());
    const st = await res.json();
    if (st.counter !== lastCounter) {
      lastCounter = st.counter;
      await fetchRunners();
    }
  } catch (e) {
    console.warn("Error reading status.json", e);
  }
}

// Load runners.json
async function fetchRunners() {
  try {
    const res = await fetch("../output/runners.json?ts=" + Date.now());
    runners = await res.json();

    // make sure config + version are loaded
    if (!config) await fetchConfig();
    if (!version) await fetchVersion();
    await fetchEvent();

    render();
  } catch (e) {
    console.warn("Error reading runners.json", e);
  }
}

// Render views
function render() {
  const cont = document.getElementById("container");
  cont.innerHTML = "";
  const mode = document.getElementById("viewMode").value;

  // TV mode gets the whole viewport (no app header, #container sized via CSS flex)
  const isTv = mode === "tvresults";
  document.body.classList.toggle("tv-mode", isTv);
  const appHeader = document.getElementById("appHeader");
  if (appHeader) appHeader.style.display = isTv ? "none" : "";

  if (mode === "categories") {
    renderCategories(cont, runners);
  } else if (mode === "starter") {
    renderStarter(cont, runners);
  } else if (mode === "oncourse") {
    renderOnCourse(cont, runners);
  } else if (mode === "fixchips") {
    renderFixChips(cont, runners);
  } else if (mode === "tvresults") {
    renderTvResults(cont, runners, config, version, eventInfo);
  } else if (mode === "overallresults") {
    renderOverallResults(cont, runners);
  } else if (mode === "ceremony") {
    renderCeremony(cont, runners);
  }
}

// Change view from dropdown
document.getElementById("viewMode").addEventListener("change", render);

// URL params (?view=... &tv=...)
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.has("tv")) {
  document.getElementById("viewMode").value = "tvresults";
} else if (urlParams.has("view")) {
  document.getElementById("viewMode").value = urlParams.get("view");
}

// First load
(async () => {
  await fetchConfig();
  await fetchVersion();
  await fetchStatus();
})();

// Polling status.json every 2s
setInterval(fetchStatus, 2000);