// js/common/format.js

// HH:MM (pokud jsou sekundy == 0), jinak HH:MM:SS
export function formatTimeShort(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const h = d.getHours().toString().padStart(2, "0");
  const m = d.getMinutes().toString().padStart(2, "0");
  const s = d.getSeconds();
  return s === 0 ? `${h}:${m}` : `${h}:${m}:${s.toString().padStart(2, "0")}`;
}

// HH:MM:SS vždy
export function formatTimeFull(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const h = d.getHours().toString().padStart(2, "0");
  const m = d.getMinutes().toString().padStart(2, "0");
  const s = d.getSeconds().toString().padStart(2, "0");
  return `${h}:${m}:${s}`;
}

// MMM:SS (time nebo loss v sekundách)
export function formatDuration(sec) {
  if (sec === null || sec === undefined) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

export function formatStart(startStr) {
  if (!startStr) return "";
  const d = new Date(startStr);
  const h = String(d.getHours()).padStart(2, "0");
  const m = String(d.getMinutes()).padStart(2, "0");
  const s = d.getSeconds();
  return s === 0 ? `${h}:${m}` : `${h}:${m}:${String(s).padStart(2, "0")}`;
}

export function formatTime(seconds) {
  if (!seconds || seconds < 0) return "";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatLoss(loss) {
  if (!loss || loss <= 0) return "";
  return "+".concat(formatTime(loss));
}

// live elapsed time since an ISO start ("running clock" for a Checked runner).
// extraSeconds lets callers add a fixed offset (e.g. previous stages' overall time).
export function formatElapsedSince(startIso, nowMs = Date.now(), extraSeconds = 0) {
  if (!startIso) return "";
  const startMs = Date.parse(startIso);
  if (Number.isNaN(startMs)) return "";
  const sec = Math.max(0, Math.floor((nowMs - startMs) / 1000)) + extraSeconds;
  return formatDuration(sec);
}

export function isChecked(status) {
  const st = (status || "").toString().toLowerCase();
  return st === "checked" || st === "check";
}

// "YYYY-MM-DD" -> "D.M.YY", no leading zeros on day/month, 2-digit year
export function formatDateShort(dateStr) {
  if (!dateStr) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (!m) return "";
  const [, y, mo, d] = m;
  return `${parseInt(d, 10)}.${parseInt(mo, 10)}.${y.slice(-2)}`;
}

