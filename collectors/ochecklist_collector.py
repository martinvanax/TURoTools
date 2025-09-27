#!/usr/bin/env python3
import os
import sys
import json
import time
import argparse
import requests
import yaml

# ---------- utils ----------
def log_info(*args): print("[INFO]", *args)
def log_warn(*args): print("[WARN]", *args)
def log_error(*args): print("[ERROR]", *args)

# ---------- YAML processor ----------
def process_yaml(data, source_url=None):
    """Process OChecklist YAML into normalized list of persons with selected keys only."""
    persons = []
    if not data:
        return persons

    for entry in data.get("Data", []):
        runner = entry.get("Runner")
        if not runner:
            continue

        person = {
            "NewCard": str(runner.get("NewCard") or ""),
            "StartStatus": str(runner.get("StartStatus") or ""),
            "Id": str(runner.get("Id") or ""),
            "Bib": str(runner.get("Bib") or ""),
            "Name": str(runner.get("Name") or ""),
            "Card": str(runner.get("Card") or ""),
            "Class": str(runner.get("ClassName") or ""),
            "Comment": str(runner.get("Comment") or ""),
        }

        persons.append(person)

    return persons

# ---------- main loop ----------
def main():
    ap = argparse.ArgumentParser(
        description="OChecklist collector – fetch YAML from one or more URLs and produce normalized JSON."
    )
    ap.add_argument("-d", "--dir", required=True,
                    help="Working directory for output files")
    ap.add_argument("-u", "--url", action="append", required=True,
                    help="YAML URL (can be used multiple times)")
    ap.add_argument("-p", "--period", type=int, default=300,
                    help="Polling period in seconds (default 300)")
    args = ap.parse_args()

    workdir = args.dir
    urls = args.url
    period = args.period
    os.makedirs(workdir, exist_ok=True)

    while True:
        all_persons = []
        for url in urls:
            try:
                r = requests.get(url, timeout=15)
                r.raise_for_status()
                data = yaml.safe_load(r.text)
                persons = process_yaml(data, source_url=url)
                all_persons.extend(persons)
                log_info("Fetched", url, "count:", len(persons))
            except Exception as e:
                log_error("Failed to fetch/process", url, e)

        try:
            outpath = os.path.join(workdir, "ochecklist.json")
            with open(outpath, "w", encoding="utf-8") as f:
                json.dump(all_persons, f, ensure_ascii=False, indent=2)
            log_info("Wrote", outpath, "total persons:", len(all_persons))

            state = {
                "last_update": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "sources": urls,
                "count": len(all_persons)
            }
            with open(os.path.join(workdir, "ochecklist_state.json"), "w", encoding="utf-8") as f:
                json.dump(state, f, ensure_ascii=False, indent=2)
        except Exception as e:
            log_error("Failed to write output:", e)

        time.sleep(period)

if __name__ == "__main__":
    # Simulated arguments for testing
    # import sys
    # sys.argv = [
    #     "ochecklist_collector.py",
    #     "-d", "../input/",
    #     "-u", "https://exampledomain/start-1.yaml",
    #     "-u", "https://exampledomain/start-2.yaml",
    #     "-p", "60"
    # ]
    
    main()
