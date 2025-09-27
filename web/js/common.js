const runnersUrl = "output/runners.json";
const statusUrl  = "output/status.json";

async function fetchJson(url) {
  try {
    const r = await fetch(url + "?_=" + Date.now());
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

function fmtStart(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  let h = d.getHours().toString().padStart(2,"0");
  let m = d.getMinutes().toString().padStart(2,"0");
  let s = d.getSeconds();
  return s===0 ? `${h}:${m}` : `${h}:${m}:${s.toString().padStart(2,"0")}`;
}
function fmtFinish(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  let h = d.getHours().toString().padStart(2,"0");
  let m = d.getMinutes().toString().padStart(2,"0");
  let s = d.getSeconds().toString().padStart(2,"0");
  return `${h}:${m}:${s}`;
}
function fmtTime(sec) {
  if (!sec) return "";
  sec = parseInt(sec,10);
  let m = Math.floor(sec/60);
  let s = sec%60;
  return `${m}:${s.toString().padStart(2,"0")}`;
}
