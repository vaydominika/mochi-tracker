<div align="center">

# 🍡 mochi

**Life happens. Mochi remembers.**

*A soft little room for your everyday things: tasks, routines and the gentle nudges in between.*

</div>

---

Mochi is a cosy personal tracker that lives in two places at once: a **desktop app** for Windows and macOS (Electron) and a **responsive website** that works on your phone too. Both share one account, one server and one sweet, strawberry-pink look, so what you tick off on one is waiting for you on the other.

It is built to be calm rather than pushy. Nothing is ever "overdue" here, only *still waiting*. There are no streaks to break and no red alarms, just a small round mochi who says hello, cheers when you finish something, and waits patiently with you when the day gets away.

> 🌱 **Status:** Mochi is a work in progress that runs on your own computer. It is not a public release, there is no hosted version yet, and nothing here is production-ready.

## ✨ What Mochi can do

### 🌤️ My Day
- A greeting for your morning, afternoon or evening, worked out from the timezone you saved (never just the device clock).
- Today's tasks gathered into **morning, afternoon, evening and any time** groups, with a little ring showing how far along you are.
- **Still waiting** for the things that slipped past their day, each with a kind **Do today** button.
- **Quick add** for anything you think of right there and then.
- Cards for the flexible repeats you can do *whenever* this week or month.
- **Coming up**, a little peek at today's events and the next six days (daily repeats left out, so the rarer things stand out).

### 📝 Tasks
- Add a task with just a title, or give it a date, a time, notes, a priority and a category.
- Categories come in your own colours and little icons. None are made for you without asking.
- Tick things off and Mochi gives a small cheer, with an **Undo** if your finger slipped.
- Search, filter by category, priority, dates or done-ness, and sort by soonest first (the default), importance, title, category, newest, oldest or recently changed.
- Archive what you would rather not see and restore it later, or delete it for good after a gentle "are you sure?".

### 🔁 Repeating tasks
- Daily, weekly, on chosen weekdays, monthly or yearly, every so many days, weeks, months or years.
- **Several times a day**, such as the litter box at 09:00 and 19:00. Each time is its own little tick, so the morning one can be done while the evening one waits ("1 of 2 today").
- "Any day this week" or "any day this month" for the flexible ones.
- An optional end date, and a **Let missed ones go** choice so a busy week does not pile up.
- Skip a single time without touching the rest.
- A **Routines** page gathers every repeating task in one place: its rule, the next three dates, a row of little dots for how the last ten went (done, skipped or still waiting), when you last did it and how often in the past 30 days. Tick it off or tweak it right there.

### 🍡 Little helpers
- **Little steps** inside a task, such as a shopping list under "Groceries". Tick them off right from My Day or Tasks.
- **Reminders:** up to three per task (at the time, a few minutes, an hour or a day before; all-day tasks from 9:00). Turn them on for each phone or browser in **Settings → Reminders**. The desktop app nudges you while it is open.
- **Stickies:** quick coloured notes for thoughts that aren't tasks yet, and a **Make a task** button for when they are.
- **Quick search:** press **Ctrl K** (or the search button on a phone) to find any task by name from anywhere.
- **Your week:** what you finished this week and the points you earned, with a little bar for each day. Find it on My Day or in the sidebar.

### 📅 Calendar
- A whole month of soft little day tiles, starting on your chosen first day of the week, with **Today** and arrows to wander.
- Or switch to **Week** to see seven days side by side, each with everything on it, and step a week at a time.
- Add your own **events**: timed (even past midnight) or all day, one day or several, with notes.
- Events can **repeat**: daily, weekly on chosen days, monthly or yearly (on a date or on, say, the first Monday or last Friday), every few days, weeks, months or years, until a date or forever, and even several times a day. Change or remove just one repeat, or all of them.
- Your **tasks sit on their days** too, and you can tick them off right there. Repeats that are not made yet show up as planned.
- Events still to come today and this week appear in My Day's **Coming up** card.

### 🎀 Make it yours
- **Timezone, week start and date format**, chosen once and used on every device you sign in on.
- **Appearance:** light (rice milk and strawberries), dark (warm cocoa) or **match this device**.
- **Show Mochi:** a switch to tuck the mascot away if you prefer a quieter screen. Everything works exactly the same without it.
- These settings belong to your account, so your other devices pick them up when they next refresh.

### 🔐 Your account
- Sign up with email and password (with email verification), or with **Continue with Google**.
- Change your name, email or password; reset a forgotten password; resend a verification email.
- Every task, category and setting belongs to you alone. Other accounts can never read or change them.
- The desktop app keeps its session in your operating system's encrypted storage.

### 🌙 Still to come
External calendars, desktop sticky windows, snoozing reminders, a tray icon, account export and deletion, signed installers and automatic updates. The [roadmap](docs/roadmap.md) has the full plan.

## 🧁 Getting started

### What you'll need
- **Node.js 24** (24.12 or newer within 24.x; `.node-version` has the exact one) and **npm 11**.
- **Docker** (Docker Desktop on Windows or macOS), running before any database command. It hosts PostgreSQL and a little local inbox called Mailpit.
- Windows or macOS for the desktop app. The website runs anywhere Node does.

### First-time setup
Run these from the project folder, one after another:

```sh
npm ci                   # install the pinned dependencies
npm run setup            # make your private .env file
npm run desktop:install  # fetch the Electron app itself
npm run db:up            # start PostgreSQL and Mailpit
npm run db:generate      # prepare the database client
npm run db:migrate       # create the tables
npm run db:check         # make sure everything is happy
npm run dev              # open the website and the desktop app
```

Then pop over to:

| Where | What |
|---|---|
| [http://127.0.0.1:3000](http://127.0.0.1:3000) | The Mochi website |
| The Electron window | The Mochi desktop app |
| [http://127.0.0.1:8025](http://127.0.0.1:8025) | Mailpit, where your verification and reset emails land |

`npm run dev` starts the website on port 3000, the desktop renderer on port 5173 and Electron, all together. Press **Ctrl+C** to stop them. To run just one, use `npm run dev:web` or `npm run dev:desktop`; the desktop app needs the website running, because that is where its server lives.

### Already have a copy?
After pulling new changes, run `npm ci`, `npm run setup` (it only adds what's missing) and `npm run db:migrate`, then restart `npm run dev`. Migrations only ever add things, so your accounts and tasks stay put.

### Your first visit
1. Choose **Create an account** and pick a password of 12 to 128 characters.
2. Open the email in [Mailpit](http://127.0.0.1:8025), follow the link and choose **Confirm email**.
3. Sign in, then save your timezone, week start and date format, or **Skip setup** to keep the suggestions. No sample tasks are ever added.
4. Say hello to My Day! The ⚙️ **Settings** button beside your name holds **Account**, **Preferences** and **Appearance**.

Mailpit catches every email locally and never sends to real inboxes. Links expire after an hour and work once.

### Signing in with Google (optional)
Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to `.env`, register `<BETTER_AUTH_URL>/api/auth/callback/google` as the redirect address with Google, and restart. The desktop app opens Google in your browser and brings you back safely. The details are in [Google sign-in](docs/google-sign-in.md).

### Reminders on your phone (optional)
Phones only accept reminders from a website with a secure **https** address, so Mochi has to be reachable at one (for example on a small server, or through a tunnel). Then open it on the phone, and on an iPhone add it to the Home Screen first (**Share → Add to Home Screen**) and open it from there. Turn reminders on in **Settings → Reminders** and press **Send a test**. On the computer that runs Mochi, `http://127.0.0.1:3000` works too. Mochi makes its own push keys the first time; set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` to use your own.

### The `.env` file
`npm run setup` writes it for you with a random database password and secret. Keep it to yourself and never commit it.

| Variable | What it's for |
|---|---|
| `DATABASE_URL` | How the server reaches PostgreSQL |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | The local Docker database |
| `MOCHI_API_URL` | Where the desktop app finds the server while developing |
| `MOCHI_SERVER_URL` | The https address built into installers made with `npm run package:desktop` |
| `BETTER_AUTH_SECRET` | The server's signing secret, at least 32 characters |
| `BETTER_AUTH_URL` | The website's own address, used in sign-in and email links |
| `AUTH_TRUSTED_ORIGINS` | Optional extra web addresses to trust, comma separated, no wildcards |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` | Where email goes; Mailpit on `127.0.0.1:1025` by default |
| `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` | Optional real mail server login; non-local delivery requires TLS |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional Google sign-in |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional push keys and contact for reminders (made automatically when left out) |
| `MOCHI_REMINDERS` | Set to `off` to keep a server process from sending reminders |

### Sharing the desktop app
`npm run package:desktop` makes an installer (Windows .exe, macOS .dmg, Linux AppImage/.deb), and the **desktop installers** workflow on GitHub builds all three. Set `MOCHI_SERVER_URL` to your server's https address so the app knows where to go. The steps, the `server.json` override and what a server needs are in [Desktop installers](docs/desktop-installers.md).

## 🧪 Checking everything works

```sh
npm run check                 # schema, lint, types and unit tests
npm run build                 # build the website and desktop app
npx playwright install chromium
npm run test:web              # browser tests, desktop and phone sized
npm run test:desktop          # desktop app smoke test
```

- `test:web` needs a finished build, the database and Mailpit running, and port 3300 free. It uses its own `mochi_test` database, so your real data is never touched.
- `test:desktop` needs a finished build and port 3101 free, and opens a hidden Electron window with its own temporary profile.
- Run the browser and desktop tests one after the other, not at the same time.
- For a built (non-dev) run, use `npm run start:web` and `npm run start:desktop` in two terminals.
- GitHub Actions runs the checks on every pull request and on `master`.

## 🗂️ Where things live

```text
apps/web/               Next.js website and the server API
apps/desktop/           Electron app (main, preload, renderer and installer settings)
packages/ui/            Shared screens, the Mochi mascot and styles.css design tokens
packages/api-contracts/ Shared types and validation for the API and desktop bridge
packages/db/            Prisma schema and migrations (server only)
scripts/                Setup, safe migrations and smoke checks
tests/                  Unit tests, plus browser tests in tests/e2e
docs/                   Product notes, decisions and verification records
```

## 🛡️ Keeping your data safe

- PostgreSQL listens only on your own computer (`127.0.0.1:54329`), in its own `mochi_dev` database and Docker volume.
- `npm run db:migrate` refuses to run against anything that isn't local, and never resets data.
- `npm run db:down` stops the database and Mailpit but keeps your data.
- Never reuse these local passwords anywhere real.

## 📚 Learn more

- [PROJECT.md](PROJECT.md) for the big picture, and [AGENTS.md](AGENTS.md) for how changes are made here
- [Design system](docs/design-system.md): colours, fonts, the mascot and dark mode
- [Decisions](docs/decisions.md), [requirements](docs/requirements.md) and the [roadmap](docs/roadmap.md)
- [Recurrence rules](docs/recurrence.md) and the [data model](docs/data-model.md)

<div align="center">

*Made with care, one little task at a time.* 🍓

</div>
