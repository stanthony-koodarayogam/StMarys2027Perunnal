# St. Anthony Koodarayogam · Perunnal 2027 site

Phone-first site for the 2027 Perunnal (Aug 13–15, 2027; Kodiyettu Aug 8) at St. Mary's Knanaya Catholic Church, Morton Grove. Members order procession outfits; the committee tracks payments and delivery. The spelling is "Koodarayogam" (one word). The group hosts 2027 only, so the year in the repo name is intentional.

- Repo `stanthony-koodarayogam/StMarys2027Perunnal` → GitHub Pages (main, root). Firebase project `st-anthony-koodarayogam`, Spark plan. **No billing, ever.**
- The plan, decisions and open questions live outside the repo in `../PLAN.md`. The private Prasudenthi list is in `../private-data/`. Never commit personal data.

## Working with Sanish
Not a developer. Spell out click-by-click steps, explain commands before running them, and keep changes small. He reviews on localhost before anything goes live. Commit and push only when asked.

## How it's built
- Vanilla HTML/CSS/JS with no build step. Firebase **compat** SDK 10.12.2 from gstatic. Hash routes: `#/`, `#/order`, `#/status/<code>`, `#/dress-code`, `#/perunnal`, `#/prasudenthis`, `#/more`, `#/admin`.
- Data lives under `envs/live/...` (the real site) or `envs/dev/...` (any localhost). `?emulator=1` on localhost uses the local emulator (`npm run emulators` + `npm run seed`). Fake Google login in the emulator console: `firebase.auth().signInWithCredential(firebase.auth.GoogleAuthProvider.credential(JSON.stringify({sub:'o1',email:'owner@example.com',email_verified:true})))`.
- `envs/{env}/config/site`: public settings. Holds ordersOpen, deadline (Timestamp, end of day), items[{id,name,desc,who,price|null,maxQty,active,sizes[]}], payees[{name,zelle}], contacts[{name,role,phone}], announcement, shippingNote, keralaDisclaimer. The defaults in `js/config.js` apply until the first save, and ordering stays closed until then (the rules need the doc to exist).
- `envs/{env}/orders/{autoId}`: created by members through anonymous auth, only at submit time. Readable by staff only. `lines[{item,size,qty,price|null}]`. Totals are always recomputed from the **current** prices (`KY.orderTotal`), so entering the TBD shawl price later updates every total. The stored `total` is a snapshot.
- `envs/{env}/status/{12-char code}`: the public status card. It's fetched by code, can't be listed, and holds no phone, email or address. Members create it in the same batch as the order (the rules check it against `getAfter`), and staff edits mirror into it.
- `envs/{env}/pledges/{autoId}` = `{name, amount, payments[{id,amount,method:Zelle|Cash|Check|'',date:'YYYY-MM-DD',receivedBy,note,by}]}`: private Prasudenthi pledge records, managed in the committee Prasudenthis tab by treasurers, managers and owners only. At most 8 payments each (the rules' 1,000-check limit). The default pledge is in `envs/{env}/pledgeSettings/2027`. After every change the dashboard rebuilds the public `prasudenthis/2027` list (names plus Pledged/Paid only, no amounts and no editor email). Paid means received >= pledged.
- `allowedUsers/{email}` = `{ name, owner?: true, access: { outfits: manager|treasurer|distribution|viewer } }`. Owners manage it in the Staff access tab but can't edit their own record.
- Email: `apps-script/Code.gs` runs in the group Gmail on a 5-minute trigger. It finds orders with `emailStatus == 'pending'` through the Firestore REST API (owner OAuth, so it bypasses the rules), sends with MailApp (CC the group Gmail, about 50 orders a day), and marks them `sent` or `failed`.
- Admin Google sign-in uses a popup. That popup fails inside iPhone home-screen apps, so the login screen tells iPhone users to sign in from Safari.

## Rules
- Run `npm run test:rules` (emulator, needs Java) before every rules change. Deploy by pasting into the console or `npm run deploy:rules` (needs `firebase login` as the group account).
- Keep the order form mobile-first: 17px inputs (stops iOS zoom), 44px+ tap targets, steppers instead of dropdowns, and the sticky total bar.
