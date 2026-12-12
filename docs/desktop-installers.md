# Desktop installers

Mochi's desktop app can be packaged as an installer that anyone can download:

| System | File | Notes |
|---|---|---|
| Windows | `Mochi-Setup-<version>.exe` | Installs for the current user, lets them pick the folder, adds Start menu and desktop shortcuts |
| macOS | `Mochi-<version>-mac-universal.dmg` | One file for Intel and Apple silicon |
| Linux | `Mochi-<version>-linux-x86_64.AppImage` and `.deb` | AppImage runs anywhere; the .deb installs on Debian and Ubuntu |

## Which server the app talks to

A downloaded app has no local server, so it must know the address of yours. It looks in these places, first match wins:

1. The `MOCHI_API_URL` environment variable (for development and tests).
2. A `server.json` file in the person's Mochi folder, which points one computer at another server without a new build:
   - Windows: `%APPDATA%\Mochi\server.json`
   - macOS: `~/Library/Application Support/Mochi/server.json`
   - Linux: `~/.config/Mochi/server.json`
3. The address built into the installer from `MOCHI_SERVER_URL` when it was made.

`server.json` looks like this:

```json
{ "serverUrl": "https://mochi.example.com" }
```

A distributed app only talks to an **https** address with nothing after the name. If it has no address, or one it can't use, it doesn't open a window: it says what is missing, leaves an empty `server.json` to fill in and offers to show it.

## Building the installers

### On GitHub (recommended)

1. In the repository, open **Settings → Secrets and variables → Actions → Variables** and add `MOCHI_SERVER_URL` with your server's address, such as `https://mochi.example.com`.
2. To try a build: **Actions → desktop installers → Run workflow**. When it finishes, the installers are under **Artifacts** on that run.
3. To publish a version: push a tag such as `v0.1.0` (`git tag v0.1.0 && git push origin v0.1.0`). The version in the tag becomes the app's version, and the installers are attached to a **draft** release. Check it, then press **Publish release**.

Download links of a published release look like
`https://github.com/vaydominika/mochi-tracker/releases/latest/download/Mochi-Setup-0.1.0.exe`,
which a download page can link to directly. Remember the version is part of the file name.

### On your own computer

```bash
npm run desktop:install
MOCHI_SERVER_URL=https://mochi.example.com npm run package:desktop
```

On Windows PowerShell set the address first with `$env:MOCHI_SERVER_URL = "https://mochi.example.com"`. The installer for the computer's own system lands in `apps/desktop/release/`. Add `-- --win`, `-- --mac` or `-- --linux` to pick one; macOS installers can only be made on a Mac.

How it works: `scripts/package-desktop.mjs` builds the app, bundles the main and preload code with esbuild (so the installer needs none of the workspace's `node_modules`), copies the renderer into `apps/desktop/stage/`, writes the built-in `server.json` and runs electron-builder with `apps/desktop/electron-builder.yml`.

## Unsigned for now

The installers are not code-signed yet, so the first start shows a warning:

- **Windows:** SmartScreen says "Windows protected your PC". Choose **More info → Run anyway**.
- **macOS:** right-click Mochi in Applications and choose **Open**, then **Open** again. If macOS says the app is damaged, run `xattr -cr /Applications/Mochi.app` in Terminal.
- **Linux:** make the AppImage executable (`chmod +x`), then run it.

Signing removes these warnings. Later options: an Apple Developer ID (99 USD a year) plus notarization for macOS, and a code-signing certificate or Azure Trusted Signing for Windows. electron-builder supports both through environment variables in the workflow.

## What the server on the VPS needs

The desktop app is a client; everything lives on the server. On the VPS:

- **Node 24** and **PostgreSQL** (16 or newer).
- The repository, then `npm ci`, `npm run db:generate` and `npm run build --workspace @mochi/web`.
- A `.env` (or service environment) with at least:
  - `DATABASE_URL` for the production database
  - `BETTER_AUTH_SECRET`, a fresh random value of at least 32 characters (not the one from your PC)
  - `BETTER_AUTH_URL=https://mochi.example.com`, exactly the address the app is built with
  - `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_USER`, `SMTP_PASSWORD`: a **real mail service**. New accounts must confirm their email before signing in, so without working email nobody else can join.
  - optionally `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, with `https://mochi.example.com/api/auth/callback/google` registered at Google
- Migrations: `npm run db:migrate` only accepts a local `mochi_dev` database on purpose, so on the VPS run `npx prisma migrate deploy` after each update.
- Start it with `npm run start:web` (port 3000) under a service manager such as systemd or pm2, so it restarts on reboot.
- A reverse proxy with HTTPS in front of port 3000. Caddy does certificates by itself: a `Caddyfile` of `mochi.example.com { reverse_proxy 127.0.0.1:3000 }` is enough. Keep port 3000 and PostgreSQL closed to the outside.
- Back up the database regularly, for example a nightly `pg_dump`.

The same address also serves the Mochi website, so phones can use it and get reminders. The download page can be any static page on the VPS that links to the release files.
