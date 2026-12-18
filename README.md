# BioMed Careers Global — 5-Min Live Job Monitor & AI Resume Matcher

A complete front-end + Node.js back-end Biomedical Engineering job portal with mandatory user sign-in, dynamic per-user email alerts, full direct employer application submission, and direct original source website links.

## Key Features

1. **Mandatory Login & Account Authentication**:
   - Users must sign in or create a candidate account on the login gate before accessing the BioMed Job Portal.
   - Candidate profiles, CV data, alert email preferences, and submitted applications are scoped per signed-in user account.

2. **Dynamic User-Configured Email Alerts (Zero Hardcoded Recipients)**:
   - Each authenticated user configures their own alert email address dynamically on login, in the quick alert bar, or inside Candidate Profile & CV settings.
   - Supports instant >=75% High Match and >=85% Top Match email alert digests and one-click manual digest dispatch.
   - For the Node.js background daemon (`backend-monitor.mjs`), configure recipients dynamically via `ALERT_EMAIL="you@example.com"` or `./biomed-subscribers.json`.

3. **Full Direct Application Submission to Employer Contact Email**:
   - Opening any job displays a full Direct Application Submission form pre-filled with the candidate's name, reply-to email, phone number, tailored cover letter, attached CV, and verified company contact email address.
   - Submitting sends the application details directly to the hiring company's contact address, records a timestamped submission receipt, and updates the Application & Employer Response Tracker.

4. **Direct Original Source Website Links**:
   - Every job card, job details modal, and all 36 monitored biomedical portals include direct external links (`target="_blank"`) to the original source website and career portal.

## Project Files

- `index.html` — Semantic portal UI with mandatory login gate, dynamic email alert bar, CV match analyzer, and Full Job Details & Direct Application modal.
- `styles.css` — Responsive medical-tech UI styles including authentication gate, source links, and direct application forms.
- `app.js` — Main front-end controller managing authentication sessions, per-user dynamic email alerts, 5-minute polling, CV parsing, and direct employer application dispatch.
- `scraper.js` — 36-source global biomedical job aggregator with direct original source URLs and verified employer contact email addresses.
- `matcher.js` — Resume & skill percentage matching engine (>=75% and >=85% alert builder).
- `backend-monitor.mjs` — Node.js 18+ background monitor daemon (`ALERT_EMAIL="you@example.com" node backend-monitor.mjs`).
