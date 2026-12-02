# Class Expectations Check-In

A responsive, zero-login classroom web portal built from `Class Expectations rubric.pdf` with two views:

1. **Student Check-In View** — Zero login required. Students pick their **Class Period (1–7)**, optionally enter a nickname or initials, answer the Essential Question (*"EQ: How can we work together to earn class rewards?"*), rate all 3 rubric standards (**1. Starting Class**, **2. During Class**, **3. End of Class**) across **HP (4)**, **PR (3)**, **CP (2)**, or **DP (1)**, and check off the specific observable indicators under their chosen level. Includes a live personal total out of **12 points** and a per-period daily `localStorage` lock so Chromebooks can't spam duplicate votes.
2. **Live Class Totals Dashboard View** — Classroom-displayable dashboard (openly viewable on the screen, with a **Teacher PIN — default `2026`** protecting period resets, sample data, reward goal editing, and device unlocks). Filterable by **Class Period (1–7)** and **Date (defaulting to Today)**, showing:
   - **Total Students Checked In**, **Average Class Score for each of the 3 standards (out of 4.0)**, and **Combined Class Total (out of 12.0)**
   - **Cumulative Class Reward Progress Bar** tracking points earned toward your class reward goal
   - **Most-Checked & Least-Checked Rubric Indicators** highlighting which behaviors earned or cost points today
   - **Scrollable Feed** of student answers to *"How can we work together to earn class rewards?"* with **Projector Mode** (hides names) and **CSV Export**

## Quick Start

### Option A: Open Directly (Standalone Browser Mode)
Double-click `index.html` (or deploy this folder to any static host such as GitHub Pages, Netlify, or Firebase Hosting). All check-ins save to browser `localStorage` and sync across open tabs.

### Option B: Live Multi-Chromebook Classroom Server (Recommended for Classroom Use)
Run the built-in zero-dependency Python 3 server on your classroom computer:

```bash
python3 server.py
```

- Open the **Teacher Dashboard** on your computer/projector: `http://localhost:8080/?view=teacher`
- Share the **Student-Only Link** with student Chromebooks on the same network (or click **Copy Student Link** in the Teacher Dashboard): `http://<your-ip>:8080/?view=student&lock=1`
- All Chromebook submissions save live to `checkin_data.db` and auto-refresh on the Teacher Dashboard every 5 seconds.

## Files

- `index.html` — Semantic page structure for Student Check-In and Teacher Dashboard
- `styles.css` — Responsive classroom & projector styling
- `rubric-data.js` — Complete rubric standards, levels, observable indicators, and sample classroom dataset
- `app.js` — Interactive check-in logic, live `/12` scoring, Chromebook `localStorage` lock, dashboard analytics, and CSV export
- `server.py` — Optional Python 3 standard-library server with SQLite persistence
