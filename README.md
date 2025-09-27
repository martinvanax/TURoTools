# TURoTools Results Viewer & Collectors

**TURoTools** is a lightweight results processing and visualization system for orienteering events.  
It is designed to process standard IOF XML/JSON/YAML data (startlists, results, punches, checklists),  
merge them into a unified runner model, and display them in several web views optimized for organizers,  
competitors, and public TV screens.

---

## Features

- **Data collectors**
  - `processor.py`: merges IOF startlists/results and punch data into unified `runners.json`.
  - `roc_collector.py`: handles punch data collection (ROC).
  - `ochecklist_collector.py`: fetches YAML checklists (SI card changes, comments) and converts them into `ochecklist.json`.

- **Web frontend**
  - `categories` view: shows results grouped by categories.
  - `starter` view: startlist grouped by minute.
  - `oncourse` view: list of runners currently on course.
  - `fixchips` view: overview of runners with corrected SI cards.
  - `tvresults` view: rolling multi-column TV display with configurable categories and keyboard shortcuts.

- **Dynamic updates**
  - Frontend auto-refreshes when `status.json` changes.
  - TV configs can be reloaded remotely via `tv_status.json`.

- **Lightweight & portable**
  - Runs as plain Python scripts + static HTML/JS/CSS frontend.
  - No external services required except Python 3.9+ and a web server (e.g. Apache, nginx).

---

## Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/martinvanax/turotools.git
   cd turotools

2. Install required Python packages:
   pip install pyyaml

3. Make sure you have a working web server (Apache/nginx/XAMPP).  
   Place the `js/`, `css/`, and `index.html` into your document root.

---

## Usage

### Processor
Merge IOF XML and punches into results:

    python collectors/processor.py -i input_dir -o output_dir -p 5

- `-i` input directory with XML/JSON files  
- `-o` output directory (creates `runners.json` + `status.json`)  
- `-p` polling period in seconds  

### ROC Collector

Fetch ROC (radio control) punches from one or more ROC feed URLs and store them locally.  
The working directory is the same **input directory** that `processor.py` consumes.  

    python collectors/roc_collector.py -d workdir -u "https://api.oresults.eu/roc?unitId=2306" -p 20


- `d` Working directory (also the input dir for `processor.py`).
     Stores `punches.csv`, `punches.json`, and `roc_state.json`.
- `u` One or more ROC feed URLs (full URL including unitId).
     You can specify multiple URLs separated by spaces.
- `p` Polling period in seconds (default: 20).
 

### O-Checklist Collector
Fetch and process checklist YAMLs:

    python collectors/ochecklist_collector.py -d workdir -u http://start.comp.tur.cz/data/start-status.yaml -p 300

- `-d` Working directory (also the input dir for `processor.py`). Stores `ochecklist.json` and `ochecklist_state.json`. 
- `-u` One or more YAML URLs (space-separated).  
- `-p` Polling period in seconds (default: 300).  

### Web Viewer
Open `index.html` in your browser.  
Switch between views using the selector, or load directly by URL:
- `?view=categories`
- `?view=starter`
- `?view=oncourse`
- `?view=fixchips`
- `?view=tvresults&tv=TV1` (specific TV from `config.json`)

---

## Example Data Flow

IOF StartList/ResultList XML  -->  
Punch JSON (.json)           -->  processor.py  --> runners.json + status.json  
Checklist YAML (.yaml)       -->  ochecklist_collector.py --> ochecklist.json  
ROC feed JSON (.json)        -->  roc_collector.py --> roc.json  

Web (index.html + JS views)  <-- reads runners.json, status.json, ochecklist.json, roc.json, config.json

---

## License

This project is licensed under the MIT License.  
You are free to use, modify, and distribute it, but please keep a reference  
to this original project.  

---

## Credits

Developed as part of **TURoTools** by *maaca*.  
