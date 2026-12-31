# TPMS Defense Deck — Screenshot Checklist

Companion checklist for [index.html](file:///c:/riyal/github%20project/TPMS-Thesis%20and%20project%20management%20system/presentation/defense_deck/index.html).

| Slide | Asset Filename (`assets/`) | Status | Route / View | Required App State & Role |
| :---: | :--- | :--- | :--- | :--- |
| 1, 9 | `live_home.png` | **Captured (Live)** | `/` | Public landing page at `1280×720` with the Faculty Leaderboard populated from `/api/faculty/rankings/?limit=5`. |
| 3 | `fig2_lifecycle.png` | **Verified Diagram** | `paper/figures/fig2_lifecycle.png` | 12-state `Project.Status` lifecycle state machine matching `backend/apps/projects/models.py`. |
| 4 | `team_matching.png` | **Placeholder Mockup** | `/team` or `/faculty` | Log in as **STUDENT** with a `FORMED` team (2–4 members). Capture team status plus supervisor quota progress bars / open supervision request. |
| 5 | `milestone_versions.png` | **Placeholder Mockup** | `/projects/:id/submissions` (or `/submissions`) | Log in as **STUDENT** or **FACULTY** on an active project with 2+ immutable `DocumentVersion` uploads (`v1`, `v2`...) and a visible review/reply thread. |
| 6 | `rubric_defense.png` | **Placeholder Mockup** | `/defenses/:id/evaluate` (or `/coordinator/defenses`) | Log in as **DEFENSE_PANEL**, **FACULTY**, or **COORDINATOR** on a scheduled defense showing assigned panel roles and `TEAM` + `INDIVIDUAL` rubric criteria. |
| 7 | `notifications_dashboard.png` | **Placeholder Mockup** | `/dashboard/student` | Log in as **STUDENT** with 3+ recent notifications (e.g., supervision confirmed, revision requested, defense scheduled). Open the notification bell dropdown before capturing. |
| 8 | `fig1_architecture.png` | **Verified Diagram** | `paper/figures/fig1_architecture.png` | 3-tier architecture diagram: React 19 + TS + Vite 8 → Django 6.1 + DRF → Supabase PostgreSQL + Brevo HTTPS API. |
| 8 | `db_table.png` | **Captured (Repo)** | Supabase Table Editor | Live query snapshot of `research_researchopportunity`. *Optional:* replace or pair with **Supabase → Database → Schema Visualizer** if you want an interactive ERD (no built-in ERD route exists inside the React app). |
| 9 | `network_api.png` | **Captured (Repo)** | Chrome DevTools → Network | Real HTTP `200 OK` JSON response from `GET /api/faculty/rankings/?limit=5`. |

## Quick Notes Before Presenting
1. Save any replacement PNGs into `presentation/defense_deck/assets/` at `1280×720` (or `2×` Retina) using the exact filenames above.
2. In `presentation/defense_deck/index.html`, replace the `<div class="mockup-body">...</div>` inside the corresponding slide's `.vf-content` block with:
   ```html
   <img src="assets/FILENAME.png" alt="Real screenshot description" />
   ```
   and change the badge from `placeholder` (`UI Mockup · Replace`) to `live` (`Live Capture`).
3. Presenter info on **Slide 1** is filled in (**MD Sazzad Hossain Khan Riyal** · `41240102058`, **Radia Sultana** · `41240102007`, **CSE Department**). Update `[Repository / Demo URL]` on **Slide 10** if needed.
4. Click **↓ Export PPTX** in the top bar of `index.html` to download the matching editable PowerPoint deck (`TPMS_Defense_Deck.pptx`) with embedded screenshots, blue gradient backgrounds, and speaker notes.
4. Accuracy reminders baked into the slides:
   - Outbound email supports **Brevo HTTPS API**, **SMTP (e.g., Gmail SMTP)**, and **console fallback** — currently wired to **password reset** emails only; workflow event alerts live in the **in-app `Notification` feed** (28 event types + `SYSTEM`).
   - There is **no dedicated interactive ERD viewer route** inside the React frontend; use Supabase Schema Visualizer when demonstrating an ERD live.
   - `StoredMedia` persists uploaded **avatars** in PostgreSQL; milestone deliverable files (`DocumentVersion`) currently write to local disk (`MEDIA_ROOT`).
