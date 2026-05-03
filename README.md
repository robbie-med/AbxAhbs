# Antibiotic Armory

A browser-based antibiotic training tool built around direct manipulation — no multiple choice. You construct a regimen by dragging drugs onto a loadout, dialing in dose/interval/route, and submitting within a countdown timer.

**Live:** open `index.html` in any browser (no build step, no server required for local use).

![Start screen](docs/screenshot-start.png)

![Game screen — Armory Drill with ceftriaxone and doxycycline loaded](docs/screenshot-game.png)

---

## How the app works

### Three modes

| Mode | What happens |
|------|-------------|
| **Armory Drill** | Short clinical case, no culture data. Select empiric therapy from scratch. |
| **Culture Drop** | Organism + susceptibilities are shown. De-escalate, escalate, or convert to oral. |
| **Bug Drill** | Single organism + site. Pick targeted therapy fast (30s timer). |

**Random Mix** interleaves all three modes.

### Single-screen flow

1. Read the case summary and vitals
2. Note the **Bug Tag Strip** — organism tags are color-coded to their preferred drug class (same color = preferred coverage pathway)
3. Drag or click drugs from the **Antibiotic Shelf** into the **Loadout** (max 3 slots)
4. Use the **dials** on each slot to set dose and interval; toggle IV/PO
5. Set **Duration** with the bottom dial
6. Hit **Submit** before the timer runs out

### Color system

Colors are stable and intentional — the goal is to burn spatial + color memory.

| Color | Class |
|-------|-------|
| Blue | Penicillins / BL-BLI combos |
| Teal | Cephalosporins |
| Purple | Carbapenems |
| Red | MRSA agents (vancomycin, daptomycin, linezolid) |
| Orange | Atypical agents (doxycycline, azithromycin) |
| Yellow | Fluoroquinolones |
| Brown | Anaerobe-heavy agents (metronidazole, clindamycin) |
| Green | UTI-focused oral agents (nitrofurantoin, TMP-SMX) |

Bug tags use the color of their **preferred treatment class**, so seeing `[Strep pneumo]` in teal reinforces "cephalosporin pathway."

### Feedback screen

After submit, each submission is scored on five axes (each 0–5):

| Axis | What it measures |
|------|-----------------|
| **Activity** | At least one drug with coverage against each listed organism |
| **Site** | Tissue penetration appropriate for the infection site (e.g. daptomycin fails for pneumonia) |
| **Stewardship** | Narrowest effective regimen — penalizes unnecessary breadth |
| **Safety** | QTc interactions, pregnancy contraindications, renal adjustment flags, allergy conflicts |
| **Regimen** | Dose, interval, route, and duration match the best regimen |

The feedback screen shows: your loadout, the best regimen, a teaching point, common pitfalls, and per-axis score bars. Bug tags light up green/red based on whether they were covered.

### Progression

Progress is stored in `localStorage`. The app starts at **Level 1** (no constraints, no cultures) and automatically unlocks harder levels as your 10-case rolling average rises above 70%.

| Level | Added challenge |
|-------|----------------|
| 1 | No constraints, no cultures |
| 2 | Renal function, allergies |
| 3 | QTc, drug interactions, pregnancy |
| 4 | Culture Drop with de-escalation |
| 5 | Oral step-down, duration optimization |
| 6 | Broad empiric therapy correct, but failure to narrow is penalized |

---

## File structure

```
index.html          # Single-page app shell
css/style.css       # All styling — color variables at the top of :root
js/app.js           # All logic (no framework, no build step)
data/
  antibiotics.json  # Drug definitions
  bugs.json         # Organism definitions
  cases.json        # Case + culture event definitions
```

---

## Adding data

### Add an antibiotic

Edit `data/antibiotics.json` and append an object:

```json
{
  "id": "cefpodoxime",
  "displayName": "Cefpodoxime",
  "class": "Cephalosporin",
  "classColor": "teal",
  "routes": ["PO"],
  "doses": ["200 mg", "400 mg"],
  "intervals": ["BID"],
  "typicalDuration": {
    "CAP": "5 days",
    "UTI": "7 days"
  },
  "coverage": ["Strep pneumo", "H flu", "E coli", "Klebsiella"],
  "misses": ["MRSA", "Pseudomonas", "Enterococcus", "Atypicals"],
  "flags": [],
  "renalAdjust": true,
  "qtRisk": false
}
```

**Field reference:**

| Field | Type | Notes |
|-------|------|-------|
| `id` | string | Unique identifier, used as key in case `bestRegimen` and culture susceptibilities |
| `displayName` | string | Shown on shelf tile and in loadout |
| `class` | string | Must be one of: `Penicillin`, `Cephalosporin`, `Carbapenem`, `MRSA Agent`, `Atypical Agent`, `Fluoroquinolone`, `Anaerobe Agent`, `UTI Agent` |
| `classColor` | string | Must match a key in `COLOR_MAP` in `app.js`: `blue`, `teal`, `purple`, `red`, `orange`, `yellow`, `brown`, `green` |
| `routes` | array | `["IV"]`, `["PO"]`, or `["IV", "PO"]` — the route toggle shows all listed options |
| `doses` | array | Ordered low→high. Dial ▲ goes up, ▼ goes down. Single-item arrays disable the dial. |
| `intervals` | array | e.g. `["q24h", "q12h", "q8h"]`. Same dial rules. |
| `typicalDuration` | object | Keys are syndrome IDs (e.g. `"CAP"`, `"pyelo"`). Used for teaching, not currently auto-populated. |
| `coverage` | array | Free-text strings. Matched against bug `displayName` and `preferredClasses` during scoring. |
| `misses` | array | Shown in the shelf tooltip. Not used in scoring. |
| `flags` | array | Short clinical warnings shown in the tooltip. |
| `renalAdjust` | bool | If `true` and the case has a `CrCl` constraint, Safety score may be penalized if not adjusted. |
| `qtRisk` | bool | If `true` and the case has a `QTc` constraint, Safety score is penalized (-3). |

**To add a new drug class** (e.g. antifungals): add entries with a new `class` value, add a new `classColor` (e.g. `pink`), add the color hex to `COLOR_MAP` in `app.js`, and add the shelf group label to the `order` array in `renderShelf()`.

---

### Add a bug / organism

Edit `data/bugs.json`:

```json
{
  "id": "candida",
  "displayName": "Candida",
  "gram": "fungus",
  "usualSites": ["candidemia", "UTI", "esophagitis"],
  "preferredClasses": ["Antifungal"],
  "preferredColor": "pink",
  "usualFirstLine": ["fluconazole", "micafungin"],
  "avoidIfAlternatives": [],
  "teaching": "Bloodstream Candida: echinocandin first-line. Step down to fluconazole if susceptible and patient stable."
}
```

**Field reference:**

| Field | Type | Notes |
|-------|------|-------|
| `id` | string | Unique identifier. Referenced in case `likelyBugs` array and culture event `organism`. |
| `displayName` | string | Shown on bug tags. |
| `preferredClasses` | array | Used in Activity scoring — a drug whose `class` matches one of these counts as covering this bug. |
| `preferredColor` | string | Color key for the bug tag. Must match a `bug-bg-{color}` CSS class. |
| `usualFirstLine` | array | Drug IDs. Informational — not used in scoring. |
| `avoidIfAlternatives` | array | Drug IDs or strings. Informational — shown in teaching, not enforced in scoring. |
| `teaching` | string | Shown in feedback if this bug appears in a culture event. |

**To add a bug tag color:** add `.bug-bg-{colorname}` CSS class in `style.css` following the existing pattern.

---

### Add a case

Edit `data/cases.json`. The minimal required shape:

```json
{
  "id": "fungemia_01",
  "mode": "bug_drill",
  "level": 5,
  "syndrome": "Candidemia",
  "summary": "55F, hematology, central line, Candida glabrata in blood culture.",
  "task": "Targeted therapy for Candida glabrata candidemia",
  "vitals": { "temp": 38.3, "hr": 102, "rr": 18, "bp": "118/74", "spo2": 97 },
  "constraints": [],
  "likelyBugs": ["candida"],
  "severity": "inpatient_nonICU",
  "bestRegimen": [
    { "drug": "micafungin", "dose": "100 mg", "route": "IV", "interval": "daily" }
  ],
  "duration": "14 days",
  "cultureEvent": null,
  "teaching": "Candida glabrata: echinocandin preferred over fluconazole (higher resistance rates). Continue 14 days from last negative blood culture.",
  "pitfalls": [
    "fluconazole - C. glabrata often resistant",
    "stopping early - minimum 14 days from clearance"
  ]
}
```

**Field reference:**

| Field | Type | Notes |
|-------|------|-------|
| `id` | string | Unique. |
| `mode` | string | `armory`, `culture_drop`, or `bug_drill`. Determines which mode queue the case appears in. |
| `level` | number | 1–6. Cases are filtered to `level <= player_level + 1`. Higher = harder constraints. |
| `syndrome` | string | Free-text label. Used in scoring to check site-appropriateness (e.g. daptomycin penalized for pneumonia syndromes). |
| `summary` | string | One-sentence case description shown in the case panel. |
| `task` | string | Bold instruction shown below the summary. |
| `vitals` | object | `temp`, `hr`, `rr`, `bp` (string), `spo2`. Values outside normal range are highlighted. |
| `constraints` | array | Strings shown as red warning tags. Parsed by the scoring engine: anything containing `"QTc"` or `"amiodarone"` triggers QT checks; `"PCN"` or `"penicillin"` triggers allergy checks; `"CrCl"` triggers renal checks; `"pregnan"` triggers pregnancy checks. |
| `likelyBugs` | array | Bug `id` values. Rendered as color-coded tags. Scored for Activity coverage. |
| `severity` | string | `outpatient`, `inpatient_nonICU`, or `ICU`. Not currently used in scoring, informational. |
| `bestRegimen` | array | Array of `{drug, dose, route, interval}`. Drug IDs must exist in `antibiotics.json`. The scoring engine compares the user's drug selection against these IDs for the Regimen score. |
| `duration` | string | Shown on the feedback screen. If the user sets no duration, they lose 1 Regimen point. |
| `cultureEvent` | object or null | See below. |
| `teaching` | string | Shown on the feedback screen teaching card. |
| `pitfalls` | array | Strings shown as warning items on the feedback screen. Write them as `"drug - reason"`. |
| `currentRegimen` | array | Optional. Same shape as `bestRegimen`. For `culture_drop` cases, this pre-populates the "current therapy" context shown to the user (not loaded into the loadout — the user still builds their own). |

#### Culture event shape

```json
"cultureEvent": {
  "time": "post_submit",
  "organism": "e_coli",
  "susceptibilities": {
    "ceftriaxone": "S",
    "cefepime": "S",
    "meropenem": "S",
    "ciprofloxacin": "R"
  },
  "bestDeescalation": "ceftriaxone",
  "oralOption": "tmp_smx",
  "task": "Culture: E. coli susceptible to ceftriaxone. De-escalate.",
  "teaching": "E. coli susceptible to ceftriaxone — step down from cefepime."
}
```

| Field | Notes |
|-------|-------|
| `time` | `"post_submit"` shows the banner after the user hits Submit. `"at_start"` shows it immediately when the case loads (for `culture_drop` mode cases). |
| `organism` | Bug `id`. |
| `susceptibilities` | Object of `drug_id: "S" / "I" / "R"`. Chips are color-coded green/yellow/red. |
| `bestDeescalation` | Drug `id`. Shown in feedback teaching. |
| `oralOption` | Optional drug `id`. Mentioned in feedback for step-down cases. |
| `task` | Replaces the case task string when the banner appears. |
| `teaching` | Shown on the feedback screen culture section. |

---

## Scoring in detail

The scoring engine runs in `score()` in `app.js`. Each of the five axes scores 0–5, for a max of 25 points. The percentage determines the result label:

| % | Label |
|---|-------|
| ≥ 80 | Excellent |
| 60–79 | Acceptable |
| 40–59 | Needs Work |
| < 40 | Fail |

### Activity (0–5)
Checks each bug in `likelyBugs`. A drug covers a bug if:
- The bug's `displayName` appears in the drug's `coverage` array (substring match, case-insensitive), OR
- The bug's `preferredClasses` array includes the drug's `class`

Score = `(bugs covered / total bugs) × 5`, rounded. A loadout with zero coverage fails this axis entirely (score 0).

### Site (0–5)
Starts at 5. Deductions:
- **Daptomycin for pneumonia** (`syndrome` contains "pna" or "pneumonia"): −3
- **Nitrofurantoin for non-UTI** (syndrome is not "UTI" or "Cystitis"): −3

### Stewardship (0–5)
Starts at 5. For each drug in the loadout that is in `["meropenem", "pip_tazo", "cefepime"]` but is NOT in the case's `bestRegimen`: −2 per drug. Minimum 0.

*To penalize other drugs as unnecessarily broad in a specific case, add them to a future `avoidBroad` field and extend this function.*

### Safety (0–5)
Starts at 5. Checks `constraints` array for keywords:

| Constraint keyword | Triggered by | Penalty |
|-------------------|-------------|---------|
| `qtc` or `amiodarone` | Any drug with `"qtRisk": true` | −3 per drug |
| `pcn` or `penicillin` | Any drug with `class === "Penicillin"` | −2 per drug |
| `pregnan` | doxycycline, levofloxacin, or ciprofloxacin | −3 per drug |
| `crcl` + value < 30 | nitrofurantoin | −3 |

Minimum 0.

### Regimen (0–5)
- Drug match: `(bestRegimen drugs present in loadout / bestRegimen length) × 3` rounded
- Duration set: +2 if `state.duration` is not empty

Maximum 5.

---

## Local development

No build step needed. Open `index.html` directly in a browser, or serve the directory:

```bash
python3 -m http.server 8080
# then open http://localhost:8080
```

The only network request at runtime is loading the three JSON data files from `data/`. Everything else is inline JS/CSS.

To **reset progress**, run in the browser console:
```js
localStorage.removeItem('armory_progress')
```

---

## Design rules (don't break these)

- **Never add multiple choice.** The antibiotic shelf is the only answer input.
- **Colors are permanent.** Teal = cephalosporin everywhere, always. Same for every class. Changing a color after users have practiced defeats the memory system.
- **Bug tag colors match their preferred treatment class.** A bug tag color change is a clinical claim, not a style choice.
- **Keep cases under 60 seconds.** The timer is 45s for Armory/Culture, 30s for Bug Drill.
- **Stewardship is a separate axis from coverage.** Correct coverage + unnecessary breadth = partial score, not full score.
