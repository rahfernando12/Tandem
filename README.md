# Tandem — Daily Ledger (Phase 1)

A tactile, mobile-first personal ledger for **Mood** and **Habits**, hosted free on GitHub Pages and backed by Google Sheets via Google Apps Script.

## Quick Setup (5 Minutes)

### 1. Deploy the Google Sheets Backend
1. Create a new Google Sheet at [sheets.new](https://sheets.new) named **Tandem Database**.
2. Click **Extensions → Apps Script**.
3. Copy the contents of `backend/ALL_IN_ONE_Code.gs` (or create separate files `Code.gs`, `auth.gs`, and `db.gs`) and click **Save**.
4. Click **Deploy → New deployment → Web app**:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
5. Authorize access and copy the `/exec` Web App URL.

### 2. Host on GitHub Pages
1. Create a new **Public** repository named `tandem` on GitHub.
2. Upload all files from this folder (keeping the `css/`, `js/`, `assets/`, and `backend/` folders intact).
3. Go to **Settings → Pages → Branch: `main` → Save**.
4. Open `https://<your-username>.github.io/tandem/` in **Safari on iPhone**, tap **Share → Add to Home Screen**.

### 3. Connect Your Phone
1. Open **Tandem** from your Home Screen.
2. Tap **Menu** (bottom-right) → paste your `/exec` URL under **Google Sheets Backend** → tap **Save & Sync Sheet**.
