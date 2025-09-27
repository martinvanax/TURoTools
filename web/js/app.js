// js/app.js
import { renderCategories } from "./views/categories.js";
import { renderStarter } from "./views/starter.js";
import { renderOnCourse } from "./views/oncourse.js";
import { renderFixChips } from "./views/fixchips.js";
import { renderTvResults } from "./views/tvresults.js";

let runners = [];
let lastCounter = -1;
let config = null;
let version = "";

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

  if (mode === "categories") {
    renderCategories(cont, runners);
  } else if (mode === "starter") {
    renderStarter(cont, runners);
  } else if (mode === "oncourse") {
    renderOnCourse(cont, runners);
  } else if (mode === "fixchips") {
    renderFixChips(cont, runners);
  } else if (mode === "tvresults") {
    const urlParams = new URLSearchParams(window.location.search);
    const tvKey =
      urlParams.get("tv") || Object.keys(config?.tvs || {})[0] || "default";
    renderTvResults(cont, runners, config, version, tvKey);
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