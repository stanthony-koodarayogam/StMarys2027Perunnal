# St. Anthony Koodarayogam · Perunnal 2027

Phone-first website for the 2027 Perunnal at St. Mary's Knanaya Catholic Church, Morton Grove: procession outfit orders (saree, kurta, shawl/dhawani), dress code, feast details, and a committee area with reports. It runs on GitHub Pages and Firebase's free plan, so it costs $0.

Live address (once published): https://stanthony-koodarayogam.github.io/StMarys2027Perunnal/

## Going live: one-time steps (with Claude's help)

Do these signed in as the **group Gmail** (Koodarayogam Chrome profile).

1. **Security rules.** Firebase console → **Databases & Storage → Firestore → Rules**. Replace everything with the contents of `firestore.rules` → **Publish**.
2. **First owner.** Firestore → **Data** → **+ Start collection**:
   - Collection ID: `allowedUsers`
   - Document ID: the group Gmail address
   - Fields: `owner` (boolean) = `true` and `name` (string) = `St. Anthony Koodarayogam`

   Add your personal Google email the same way, as a second owner.
3. **Publish the site.** Push this folder to GitHub (Claude walks you through it with a repo-only token). Then go to the repo's **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save**.
4. **Settings.** Open the site → **More → Committee login** → **Settings**:
   - Add the people members pay (name + Zelle number) and the Contacts.
   - Set the last day to order.
   - Save, with **Ordering is open** still OFF.
5. **Staff.** Under **Staff access**, add committee members with a role (Manager, Treasurer, Distribution or Viewer).
6. **Emails.** Set up the confirmation-email script (below).
7. **Open ordering.** Settings → turn **Ordering is open** ON, then share the link on WhatsApp.

## Order confirmation emails (free)

A small Google Apps Script inside the group Gmail sends each member a copy of their order (CC the group Gmail) within about 5 minutes.

1. Signed in as the group Gmail, go to https://script.google.com → **New project**. Name it `Perunnal order emails`.
2. Replace `Code.gs` with `apps-script/Code.gs` from this repo.
3. ⚙ **Project Settings** → tick **Show "appsscript.json" manifest file**. Go back to the Editor and replace `appsscript.json` with `apps-script/appsscript.json`.
4. Pick `setup` in the function menu → **Run**.
5. Approve the permissions. Google warns the app is "unverified" because it's your own script: **Advanced → Go to Perunnal order emails**.
6. The log should say `live: settings found, 0 email(s) waiting`.

Gmail's free limit is about 50 order emails a day; the script uses about 40 and keeps the rest in reserve. Extras go out the next day automatically, and members always see the confirmation on screen right away.

**Guard rails against fake orders** (anyone can type any email address into the form):
- **At most 2 emails to the same address per day.** Extra orders show **Email copy: held** in the committee area. If the order is real, a manager opens it and taps **Send the confirmation email again**, which skips the limit.
- **Too many orders at once** (more than 20 in 10 minutes) **pauses all emails**, and the group inbox gets one "Order emails paused" alert. If the orders are fake, an owner deletes them and emails resume on their own. If they're real, open the script, pick `resumeEmails` in the function menu and click **Run**.
- The email doesn't repeat the Kerala address text, so it can't be used to send someone else's message.

## Testing on this computer

```
npm install          (once)
npm run emulators    (window 1: local fake database)
npm run seed         (window 2: fake orders, staff and settings)
npm run serve        (window 2: http://localhost:5510/?emulator=1)
```
- `localhost` without `?emulator=1` uses the real project's separate **dev** data set (`envs/dev`), never the live orders.
- Security rule tests: `npm run test:rules` (needs Java). Run them before every rules change.

## How it's organized

| File | What it does |
|---|---|
| `index.html`, `css/app.css` | Page shell, bottom tabs, cream/brown/gold theme |
| `js/config.js` | Firebase setup, default items and prices, money helpers |
| `js/order.js` | Order form, confirmation, "My order" status page |
| `js/admin.js` | Committee area: dashboard, orders, exports, settings, staff access |
| `js/install.js`, `sw.js`, `manifest.webmanifest` | Add to Home Screen (iPhone + Android), offline shell |
| `firestore.rules`, `tests/` | Who can read and write what, plus the tests that prove it |
| `apps-script/` | Free confirmation emails from the group Gmail |

There's no personal data in this repo. Prices, the people members pay, contacts and staff are all stored in the database and edited in **Settings**.
