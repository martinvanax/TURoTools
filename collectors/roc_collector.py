#!/usr/bin/env python3
import argparse, json, os, sys, time
from urllib.parse import urlencode, urlparse, parse_qs, urlunparse
from urllib.request import urlopen

STATE_FN = "roc_state.json"
CSV_FN = "punches.csv"
JSON_FN = "punches.json"


def load_state(dirpath):
    p = os.path.join(dirpath, STATE_FN)
    if os.path.exists(p):
        with open(p, "r", encoding="utf-8") as f:
            return json.load(f)
    return {"lastId": 0}


def save_state(dirpath, state):
    with open(os.path.join(dirpath, STATE_FN), "w", encoding="utf-8") as f:
        json.dump(state, f)


def append_csv(dirpath, items):
    with open(os.path.join(dirpath, CSV_FN), "a", encoding="utf-8") as f:
        for it in items:
            line = f"{it['id']};{it['code']};{it['si']};{it['ts']}\n"
            f.write(line)


def write_json(dirpath, lastId, items):
    data = {"lastId": lastId, "punches": items}
    tmp = os.path.join(dirpath, JSON_FN + ".tmp")
    out = os.path.join(dirpath, JSON_FN)
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    os.replace(tmp, out)


def fetch_roc(base_url, lastId):
    """Fetch ROC feed data, adding lastId parameter."""
    parsed = urlparse(base_url)
    qs = parse_qs(parsed.query)
    qs["lastId"] = [str(lastId)]
    url = urlunparse(parsed._replace(query=urlencode(qs, doseq=True)))

    with urlopen(url) as resp:
        text = resp.read().decode("utf-8")

    items = []
    max_id = lastId
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        parts = line.split(";")
        if len(parts) < 4:
            continue
        pid, code, si, ts = parts[0], parts[1], parts[2], parts[3]
        item = {
            "id": int(pid),
            "code": int(code),
            "si": str(si).strip(),
            "ts": ts.replace("/", "-"),
        }
        items.append(item)
        if item["id"] > max_id:
            max_id = item["id"]
    return max_id, items


def main():
    ap = argparse.ArgumentParser(description="ROC collector -> local race directory")
    ap.add_argument(
        "-d", "--dir", required=True,
        help="Working directory to store collected data"
    )
    ap.add_argument(
        "-u", "--urls", nargs="+", required=True,
        help="One or more ROC feed URLs (full URL including unitId)"
    )
    ap.add_argument(
        "-p", "--period", type=float, default=20.0,
        help="Refresh interval in seconds (default=20)"
    )
    args = ap.parse_args()

    os.makedirs(args.dir, exist_ok=True)

    state = load_state(args.dir)
    lastId = int(state.get("lastId", 0))

    print(f"ROC collector: urls={args.urls} dir={args.dir} refresh={args.period}s")
    try:
        while True:
            try:
                all_items = []
                newLast = lastId
                for url in args.urls:
                    newLastU, items = fetch_roc(url, lastId)
                    if items:
                        all_items.extend(items)
                        if newLastU > newLast:
                            newLast = newLastU
                if all_items:
                    append_csv(args.dir, all_items)
                    existing = []
                    json_path = os.path.join(args.dir, JSON_FN)
                    if os.path.exists(json_path):
                        with open(json_path, "r", encoding="utf-8") as f:
                            try:
                                existing = json.load(f).get("punches", [])
                            except Exception:
                                existing = []
                    merged = existing + all_items
                    write_json(args.dir, newLast, merged)
                    lastId = newLast
                    state["lastId"] = lastId
                    save_state(args.dir, state)
                    print(f"+{len(all_items)} punch(es), lastId={lastId}")
            except Exception as e:
                print("warn:", e, file=sys.stderr)
            time.sleep(max(0.5, args.period))
    except KeyboardInterrupt:
        print("bye")


if __name__ == "__main__":
    # Simulated arguments for testing
    # import sys
    # sys.argv = [
    #     "roc_collector.py",
    #     "-d", "../input/",
    #     "-u", "https://api.oresults.eu/roc?unitId=2306",
    #     "-p", "20"
    # ]
    main()
