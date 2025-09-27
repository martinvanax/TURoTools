#!/usr/bin/env python3
"""
processor.py

Watch an input directory for incoming files and produce:
 - output/runners.json
 - output/status.json

Usage:
  python processor.py <input_dir> <output_dir> [--period N]

Behavior:
 - XML files (startlist/results) are parsed and then deleted
 - JSON files with punches are read every cycle and NOT deleted
 - runners.json is written when content changes; status.json counter increments
"""
from __future__ import annotations
import argparse
import os
import time
import json
import hashlib
import xml.etree.ElementTree as ET
from datetime import datetime
from typing import Dict, Any, List, Optional

# ---------- Logging helpers ----------
def log_info(*a): print("[INFO]", *a)
def log_warn(*a): print("[WARN]", *a)
def log_error(*a): print("[ERROR]", *a)

def iso_now() -> str:
    return datetime.now().isoformat(timespec="seconds")

def atomic_write(path: str, content: str):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(content)
    os.replace(tmp, path)

def file_hash(s: str) -> str:
    return hashlib.md5(s.encode("utf-8")).hexdigest()

def local_name(tag: Optional[str]) -> str:
    if not tag: return ""
    return tag.split("}")[-1]

# navigation helper that ignores namespaces: find nested by local tag names
def find_desc_text(elem: ET.Element, path: str) -> str:
    """
    Find text by path with segments separated by '/' using local tag names.
    Returns '' if not found.
    """
    cur = elem
    for part in path.split('/'):
        found = None
        for c in cur:
            if local_name(c.tag) == part:
                found = c
                break
        if found is None:
            return ""
        cur = found
    return (cur.text or "").strip()

# ---------- Status normalization ----------
STATUS_MAP = {
    "MissingPunch": "MP",
    "Disqualified": "DISK",
    "DidNotFinish": "DNF",
    "DidNotStart": "DNS",
}

def normalize_status(s: Optional[str]) -> Optional[str]:
    if not s:
        return None
    s = s.strip()
    return STATUS_MAP.get(s, s)

# ---------- Parsers ----------
def parse_startlist(xml_text: str) -> Dict[str, Dict[str,Any]]:
    """
    Return mapping: key -> runner entry
    Key is EntryId if available, otherwise "SI:<card>" if SI exists.
    Each entry includes category (or None).
    Supports IOF PersonStart under ClassStart (IOF3), IOF ClassStart variants and ORIS StartList_*.
    """
    try:
        root = ET.fromstring(xml_text)
    except Exception as e:
        log_error("parse_startlist: XML parse error:", e)
        return {}

    runners: Dict[str, Dict[str, Any]] = {}

    # 1) ORIS StartList_* detection (tags starting with StartList_)
    for node in root.iter():
        tag = local_name(node.tag)
        if tag.startswith("StartList_"):
            # ORIS variant
            # fields: ClassDesc, StartNumber, Name, ClubNameStartLists, EntryId, SI, StartTime
            entry_id = find_desc_text(node, "EntryId") or ""
            si = find_desc_text(node, "SI") or ""
            name = find_desc_text(node, "Name") or ""
            if not name or name.lower().startswith(("vacant","vakant")):
                continue
            key = entry_id or (f"SI:{si}" if si else None)
            if not key:
                continue
            runners[key] = {
                "id": entry_id or None,
                "reg": find_desc_text(node, "Id") or None,
                "si": si or None,
                "bib": find_desc_text(node, "StartNumber") or None,
                "category": find_desc_text(node, "ClassDesc") or None,
                "name": name or None,
                "club": find_desc_text(node, "ClubNameStartLists") or None,
                "start": find_desc_text(node, "StartTime") or None,
            }
    if runners:
        return runners

    # 2) IOF: look for ClassStart blocks (IOF3 and IOF2 patterns)
    # Go through ClassStart elements; within them, Class/Name gives category,
    # and PersonStart elements contain EntryId and Start/... info.
    for cs in root.iter():
        if local_name(cs.tag) != "ClassStart":
            continue
        cat = find_desc_text(cs, "Class/Name") or ""
        # iterate children of ClassStart to find PersonStart or Start (IOF2)
        for child in cs:
            if local_name(child.tag) == "PersonStart":
                ps = child
                # name: Person/Name/Family + Given (family first)
                family = find_desc_text(ps, "Person/Name/Family")
                given = find_desc_text(ps, "Person/Name/Given")
                name = " ".join(x for x in [family, given] if x).strip()
                if not name or name.lower().startswith(("vacant","vakant")):
                    continue
                entry_id = find_desc_text(ps, "EntryId") or ""
                si = find_desc_text(ps, "Start/ControlCard") or find_desc_text(ps, "ControlCard") or ""
                bib = find_desc_text(ps, "Start/BibNumber") or ""
                start = find_desc_text(ps, "Start/StartTime") or ""
                key = entry_id or (f"SI:{si}" if si else None)
                if not key:
                    continue
                runners[key] = {
                    "id": entry_id or None,
                    "reg": find_desc_text(ps, "Person/Id") or None,
                    "si": si or None,
                    "bib": bib or None,
                    "category": cat or None,
                    "name": name or None,
                    "club": find_desc_text(ps, "Organisation/ShortName") or None,
                    "start": start or None,
                }
            # IOF older variant: Start element directly (in some IOF2 files Start under ClassStart)
            elif local_name(child.tag) == "Start":
                st = child
                # Person info may be nested under Start
                family = find_desc_text(st, "Person/Name/Family")
                given = find_desc_text(st, "Person/Name/Given")
                name = " ".join(x for x in [family, given] if x).strip()
                if not name or name.lower().startswith(("vacant","vakant")):
                    continue
                entry_id = find_desc_text(st, "EntryId") or ""
                si = find_desc_text(st, "ControlCard") or ""
                bib = find_desc_text(st, "BibNumber") or ""
                start = find_desc_text(st, "StartTime") or ""
                key = entry_id or (f"SI:{si}" if si else None)
                if not key:
                    continue
                runners[key] = {
                    "id": entry_id or None,
                    "reg": find_desc_text(st, "Person/Id") or None,
                    "si": si or None,
                    "bib": bib or None,
                    "category": cat or None,
                    "name": name or None,
                    "club": find_desc_text(st, "Organisation/ShortName") or None,
                    "start": start or None,
                }
    if runners:
        return runners

    # 3) IOF minimal PersonStart anywhere (fallback)
    for ps in root.iter():
        if local_name(ps.tag) != "PersonStart":
            continue
        family = find_desc_text(ps, "Person/Name/Family")
        given = find_desc_text(ps, "Person/Name/Given")
        name = " ".join(x for x in [family, given] if x).strip()
        if not name or name.lower().startswith(("vacant","vakant")):
            continue
        entry_id = find_desc_text(ps, "EntryId") or ""
        si = find_desc_text(ps, "ControlCard") or find_desc_text(ps, "Start/ControlCard") or ""
        bib = find_desc_text(ps, "BibNumber") or find_desc_text(ps, "Start/BibNumber") or ""
        start = find_desc_text(ps, "Start/StartTime") or ""
        # try to find category via ancestor Class element
        cat = ""
        parent = ps
        # walk up searching for Class element
        # Note: ElementTree has no parent pointer, so we search from root
        if entry_id:
            # best-effort: search for Class that contains this PersonStart
            for cs in root.iter():
                if local_name(cs.tag) in ("ClassStart","Class"):
                    for node in cs.iter():
                        if node is ps:
                            cat = find_desc_text(cs, "Class/Name") or cat
        key = entry_id or (f"SI:{si}" if si else None)
        if not key:
            continue
        runners[key] = {
            "id": entry_id or None,
            "reg": find_desc_text(ps, "Person/Id") or None,
            "si": si or None,
            "bib": bib or None,
            "category": cat or None,
            "name": name or None,
            "club": find_desc_text(ps, "Organisation/ShortName") or None,
            "start": start or None,
        }

    return runners

def parse_results(xml_text: str) -> Dict[str, Dict[str,Any]]:
    """
    Parse IOF ResultList / PersonResult entries.
    Returns mapping key -> result info. Key is EntryId if available, otherwise "SI:<card>".
    """
    try:
        root = ET.fromstring(xml_text)
    except Exception as e:
        log_error("parse_results: XML parse error:", e)
        return {}

    results: Dict[str, Dict[str,Any]] = {}
    for pr in root.iter():
        if local_name(pr.tag) != "PersonResult":
            continue
        entry_id = find_desc_text(pr, "EntryId") or ""
        si = find_desc_text(pr, "Result/ControlCard") or find_desc_text(pr, "ControlCard") or ""
        start = find_desc_text(pr, "Result/StartTime") or ""
        finish = find_desc_text(pr, "Result/FinishTime") or ""
        time_text = find_desc_text(pr, "Result/Time") or ""
        pos_text = find_desc_text(pr, "Result/Position") or ""
        status_raw = find_desc_text(pr, "Result/Status") or ""
        status = normalize_status(status_raw)

        try:
            time_sec = int(time_text) if time_text else None
        except Exception:
            time_sec = None
        try:
            pos = int(pos_text) if pos_text else None
        except Exception:
            pos = None
        key = entry_id or (f"SI:{si}" if si else None)
        if not key:
            continue
        results[key] = {
            "entryId": entry_id or None,
            "si": si or None,
            "start": start or None,
            "finish": finish or None,
            "time": time_sec,
            "position": pos,
            "status": status,
        }
    return results

def parse_ochecklist_obj(data: Any) -> Dict[str, Dict[str, Any]]:
    """
    Parse already-loaded ochecklist JSON object into dict: reg -> {newSI, comment}.
    Expected format: list of persons with keys like 'reg' or 'id', optional 'NewCard', 'Comment'.
    """
    persons: Dict[str, Dict[str, Any]] = {}
    try:
        if not isinstance(data, list):
            # ochecklist should always be a list
            return persons

        for p in data:
            if not isinstance(p, dict):
                continue
            reg = p.get("reg") or p.get("id")
            if not reg:
                continue
            persons[reg] = {
                "newSI": p.get("NewCard"),
                "comment": p.get("Comment"),
            }
    except Exception as e:
        print(f"[WARN] Failed to parse ochecklist object: {e}")

    return persons



# ---------- Punch parser ----------
def parse_punches_from_obj(obj: Any) -> List[Dict[str,Any]]:
    out: List[Dict[str,Any]] = []
    if isinstance(obj, dict) and isinstance(obj.get("punches"), list):
        arr = obj["punches"]
    elif isinstance(obj, list):
        arr = obj
    else:
        return out
    for p in arr:
        if not isinstance(p, dict):
            continue
        si = str(p.get("si") or p.get("SI") or "").strip()
        code = p.get("code")
        ts = p.get("ts") or p.get("time") or p.get("timestamp")
        if not si or code is None or not ts:
            continue
        try:
            code = int(code)
        except Exception:
            pass
        out.append({"si": si, "code": code, "ts": ts})
    return out

# ---------- Merge / build runners ----------
def build_runners(startlist_map: Dict[str,Dict[str,Any]],
                  results_map: Dict[str,Dict[str,Any]],
                  punches_map: Dict[str,List[Dict[str,Any]]]) -> List[Dict[str,Any]]:
    """
    Merge startlist, results and punches into runner objects.
    Priority: startlist provides identity & category; results override status/time/finish/start/position;
    punches used to fill missing check/start/finish and controls.
    """
    # use dict keyed by an internal key (prefer entryId, else SI:<>)
    runners: Dict[str, Dict[str,Any]] = {}

    # 1) startlist entries
    for key, s in startlist_map.items():
        eid = s.get("id") or None
        r = {
            "id": eid,
            "entryId": eid,
            "reg": s.get("reg"),
            "si": s.get("si"),
            "bib": s.get("bib"),
            "category": s.get("category"),
            "name": s.get("name"),
            "club": s.get("club"),
            "check": None,
            "start": s.get("start"),
            "controls": {},
            "finish": None,
            "time": None,
            "loss": None,
            "position": None,
            "status": None,
        }
        runners[key] = r

    # 2) merge results (prefer results for time/status/finish/position)
    for rkey, res in results_map.items():
        # try to match to existing runner by entryId or si
        matched_key = None
        if rkey in runners:
            matched_key = rkey
        else:
            # try find by entryId or si in existing runners
            for k, rr in runners.items():
                if res.get("entryId") and rr.get("entryId") and res.get("entryId") == rr.get("entryId"):
                    matched_key = k
                    break
                if res.get("si") and rr.get("si") and res.get("si") == rr.get("si"):
                    matched_key = k
                    break
        if matched_key:
            # update fields (only those present in results)
            rr = runners[matched_key]
            if res.get("start"): rr["start"] = res.get("start")
            if res.get("finish"): rr["finish"] = res.get("finish")
            if res.get("time") is not None: rr["time"] = res.get("time")
            if res.get("position") is not None: rr["position"] = res.get("position")
            if res.get("status"): rr["status"] = res.get("status")
        else:
            # create a new runner (not on startlist)
            runners[rkey] = {
                "id": res.get("entryId") or None,
                "entryId": res.get("entryId") or None,
                "reg": None,
                "si": res.get("si"),
                "bib": None,
                "category": None,
                "name": None,
                "club": None,
                "check": None,
                "start": res.get("start"),
                "controls": {},
                "finish": res.get("finish"),
                "time": res.get("time"),
                "loss": None,
                "position": res.get("position"),
                "status": res.get("status"),
            }

    # 3) apply punches: for each SI, find runner (by si) and apply punches chronological
    for si, punch_list in punches_map.items():
        # sort by ts (string ISO assumed) - best-effort
        try:
            punch_list_sorted = sorted(punch_list, key=lambda x: x["ts"])
        except Exception:
            punch_list_sorted = punch_list
        # find runner by si
        matched_key = None
        for k, rr in runners.items():
            if rr.get("si") and rr.get("si") == si:
                matched_key = k
                break
        if matched_key:
            rr = runners[matched_key]
            for p in punch_list_sorted:
                code = p["code"]
                ts = p["ts"]
                if code == 30:
                    # check
                    if not rr.get("check"):
                        rr["check"] = ts
                    # if status not set by results, mark Checked/Start
                    if not rr.get("status"):
                        rr["status"] = "Checked"
                elif code == 29:
                    # start override - update start time
                    rr["start"] = ts
                    if not rr.get("status"):
                        rr["status"] = "Checked"
                elif isinstance(code, int) and code < 29:
                    # finish
                    if not rr.get("finish"):
                        rr["finish"] = ts
                    # override status if missing or provisional
                    if rr.get("status") in (None, "UnknownSI", "Checked"):
                        rr["status"] = "Finished"
                elif isinstance(code, int) and code > 30:
                    # control on course
                    rr["controls"].setdefault(str(code), []).append(ts)
            # compute time if possible and missing
            if rr.get("start") and rr.get("finish") and rr.get("time") is None:
                try:
                    st = datetime.fromisoformat(rr["start"])
                    fi = datetime.fromisoformat(rr["finish"])
                    rr["time"] = int((fi - st).total_seconds())
                except Exception:
                    pass
        else:
            # unknown SI -> create a runner entry (will be category None)
            # use first/last punches as start/finish best-effort
            rnew = {
                "id": None,
                "entryId": None,
                "reg": None,
                "si": si,
                "bib": None,
                "category": None,
                "name": None,
                "club": None,
                "check": None,
                "start": punch_list_sorted[0]["ts"] if punch_list_sorted else None,
                "controls": {},
                "finish": punch_list_sorted[-1]["ts"] if punch_list_sorted else None,
                "time": None,
                "loss": None,
                "position": None,
                "status": "UnknownSI",
            }
            # apply punch details
            for p in punch_list_sorted:
                code = p["code"]; ts = p["ts"]
                if code == 30 and not rnew["check"]: rnew["check"] = ts
                elif code == 29 and not rnew["start"]: rnew["start"] = ts
                elif isinstance(code, int) and code < 29 and not rnew["finish"]: rnew["finish"] = ts
                elif isinstance(code, int) and code > 30:
                    rnew["controls"].setdefault(str(code), []).append(ts)
            # compute time if possible
            if rnew["start"] and rnew["finish"]:
                try:
                    st = datetime.fromisoformat(rnew["start"])
                    fi = datetime.fromisoformat(rnew["finish"])
                    rnew["time"] = int((fi - st).total_seconds())
                except Exception:
                    pass
            runners[f"SI:{si}"] = rnew

    # 4) compute positions per category (only for status Ok or Finished)
    # group by category (None -> "Unknown" in web; keep None here)
    categories: Dict[Optional[str], List[Dict[str,Any]]] = {}
    for r in runners.values():
        categories.setdefault(r.get("category"), []).append(r)

    for cat, arr in categories.items():
        # consider only those with valid time and status Ok/Finished for placing
        finished = [x for x in arr if x.get("time") is not None and (x.get("status") in ("Ok","OK","Finished"))]
        finished.sort(key=lambda x: x["time"])
        for i, rr in enumerate(finished, start=1):
            rr["position"] = i
        if finished:
            best = finished[0]["time"]
            for rr in finished:
                try:
                    rr["loss"] = rr["time"] - best if rr.get("time") is not None else None
                except Exception:
                    rr["loss"] = None

    # 5) return as list (stable order: category, position/start)
    def sort_key(r):
        cat = r.get("category") or ""
        pos = r.get("position") or 10**9
        start = r.get("start") or ""
        return (cat, pos, start)

    return sorted(list(runners.values()), key=sort_key)

# ---------- Main processing loop ----------
def process_loop(indir: str, outdir: str, period: int):
    last_hash = None
    counter = 0

    startlist_map: Dict[str,Dict[str,Any]] = {}
    results_map: Dict[str,Dict[str,Any]] = {}
    punches_map: Dict[str, List[Dict[str,Any]]] = {}
    ochecklist_map: Dict[str,Dict[str,Any]] = {}

    log_info("Processor started", f"input={indir}", f"output={outdir}", f"period={period}s")

    while True:
        try:
            try:
                files = [fn for fn in os.listdir(indir) if os.path.isfile(os.path.join(indir, fn))]
            except Exception as e:
                log_error("Failed to list input dir:", e)
                files = []

            # --- handle JSON files (punches + ochecklist) ---
            punches_map.clear()
            ochecklist_map.clear()

            for jf in [fn for fn in files if fn.lower().endswith(".json")]:
                jpath = os.path.join(indir, jf)
                try:
                    with open(jpath, encoding="utf-8") as fh:
                        data = json.load(fh)
                except Exception as e:
                    log_warn("Bad JSON file (skipping):", jf, e)
                    continue

                if jf.lower() == "ochecklist.json":
                    try:
                        persons = {}
                        for p in data:
                            reg = p.get("Id")
                            if not reg:
                                continue
                            persons[reg] = {
                                "newSI": p.get("NewCard"),
                                "comment": p.get("Comment"),
                            }
                        ochecklist_map.update(persons)
                        log_info("Loaded ochecklist.json count=", len(persons))
                    except Exception as e:
                        log_warn("Failed to parse ochecklist.json:", e)
                    continue

                parsed = parse_punches_from_obj(data)
                if not parsed:
                    log_info("Skipping non-punches JSON:", jf)
                    continue

                for p in parsed:
                    punches_map.setdefault(p["si"], []).append(p)

            # --- handle XML files ---
            for xf in [fn for fn in files if fn.lower().endswith(".xml")]:
                xpath = os.path.join(indir, xf)
                try:
                    with open(xpath, encoding="utf-8") as fh:
                        txt = fh.read()
                except Exception as e:
                    log_warn("Failed to read XML file:", xf, e)
                    continue

                try:
                    root = ET.fromstring(txt)
                except Exception as e:
                    log_warn("Failed to parse XML (not well-formed):", xf, e)
                    continue

                lname = local_name(root.tag)
                is_startlist = lname == "StartList" or any(local_name(n.tag).startswith("StartList_") for n in root.iter())
                is_results = lname == "ResultList" or any(local_name(n.tag) == "PersonResult" for n in root.iter())

                if is_startlist:
                    parsed = parse_startlist(txt)
                    if parsed:
                        startlist_map.update(parsed)
                        log_info("Processed startlist file:", xf, "entries:", len(parsed))
                    else:
                        log_warn("Startlist parsed but yielded no entries:", xf)
                    try:
                        os.remove(xpath)
                        log_info("Deleted startlist file:", xf)
                    except Exception as e:
                        log_warn("Failed to delete startlist file:", xf, e)

                elif is_results:
                    parsed = parse_results(txt)
                    if parsed:
                        results_map.update(parsed)
                        log_info("Processed results file:", xf, "entries:", len(parsed))
                    else:
                        log_warn("Results parsed but yielded no entries:", xf)
                    try:
                        os.remove(xpath)
                        log_info("Deleted results file:", xf)
                    except Exception as e:
                        log_warn("Failed to delete results file:", xf, e)

                else:
                    log_info("XML file not recognized as StartList/ResultList, skipping:", xf)

            # --- merge and write outputs if changed ---
            runners = build_runners(startlist_map, results_map, punches_map)

            # apply ochecklist info
            for r in runners:
                reg = r.get("reg")
                if not reg:
                    continue
                if reg in ochecklist_map:
                    newSI = ochecklist_map[reg].get("newSI")
                    comment = ochecklist_map[reg].get("comment")
                    # if newSI is same as current SI, ignore it
                    if newSI and str(newSI) == str(r.get("si")):
                        newSI = None
                    r["newSI"] = newSI
                    r["comment"] = comment

            js = json.dumps(runners, ensure_ascii=False, indent=2)
            h = file_hash(js)

            if h != last_hash:
                atomic_write(os.path.join(outdir, "runners.json"), js)
                last_hash = h
                counter += 1
                status_obj = {"counter": counter, "last_update": iso_now()}
                atomic_write(os.path.join(outdir, "status.json"), json.dumps(status_obj, ensure_ascii=False, indent=2))
                log_info("Updated runners.json", f"counter={counter}", f"runners={len(runners)}", f"time={iso_now()}")

        except Exception as e:
            log_error("Processing loop error:", e)

        time.sleep(period)


# ---------- CLI ----------
if __name__ == "__main__":
    # Simulated arguments for testing
    # import sys
    # sys.argv = [
    #     "processor.py",
    #     "--period", "10",
    #     "../input/",
    #     "../output/"
    # ]

    ap = argparse.ArgumentParser(description="Monitor input dir and build runners.json/status.json")
    ap.add_argument("input_dir", help="Input directory to watch (startlist/results/punches)")
    ap.add_argument("output_dir", help="Output directory for runners.json and status.json")
    ap.add_argument("--period", type=int, default=20, help="Polling period in seconds (default 20)")
    args = ap.parse_args()

    os.makedirs(args.output_dir, exist_ok=True)
    process_loop(args.input_dir, args.output_dir, args.period)
