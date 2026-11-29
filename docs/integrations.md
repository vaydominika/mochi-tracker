# Platform integrations and feasibility

Status: confirmed initial behavior in DEC-19/32/33; remaining contracts and test plans are proposed, not verified compatibility (DEC-18/21–23). No external calendar credentials, registered provider apps, real-device calendar tests or calendar API calls have been performed. CORE-02's local account SMTP and Electron auth integration are recorded separately below. Check current official documentation and terms during each spike. External calendar accounts are optional; the core application must work without them.

## Account email and desktop sign-in (implemented CORE-02)

Better Auth uses the Prisma/PostgreSQL account store. Nodemailer delivers verification/recovery messages through configurable SMTP; local Docker Mailpit captures them at `http://127.0.0.1:8025` without sending real mail. Production mail-provider selection, sender/domain setup and delivery/retry operations remain open. Electron registration and email/password sign-in use the main-process SDK directly (DEC-38), with web-based email confirmation/reset links. Google replaces the generic browser login (DEC-39), using server-side OAuth and a PKCE desktop handoff; troubleshooting code entry is shown after initiation. Both flows store desktop session strings with OS encryption. Local Windows automation verifies account exchange/storage/logout; real Google consent/provider exchange, packaged OS protocol registration, macOS and real SMTP delivery remain unverified. See [CORE-02 evidence](core-02-verification.md) and [Google configuration](google-sign-in.md). Google identity does not authorise Google Calendar access.

## Calendar connection model

| Provider | Candidate | Feasibility questions |
|---|---|---|
| iPhone/macOS calendars | CalDAV if the underlying account is iCloud; user-authorized authentication (app-specific password candidate) | Confirm account provider, discovery, read/write, recurrence exceptions, credentials and revocation, provider limits |
| Windows calendar | Microsoft Graph if the underlying account is Outlook/Microsoft 365 | Confirm account type, personal vs work tenant consent, OAuth scopes, recurrence/delta sync |
| Google Calendar | Google Calendar API (SHOULD) | OAuth consent, scopes, quotas and incremental sync |
| Other | ICS import/export (SHOULD) | Static import/export vs read-only feed; not two-way sync |

Confirmed scope (DEC-09): synchronize the calendars the user uses in the default Windows calendar app and the default Apple Calendar app on iPhone/MacBook. The user does not yet know which account providers store those calendars. Device/app names do not confirm Microsoft or iCloud accounts; identify the underlying account(s) during integration discovery (DEC-18), then confirm connector priorities. Do not promise universal compatibility with all calendar accounts or organizational policies. Official references to review: [Apple app-specific passwords](https://support.apple.com/en-us/102654), [Microsoft Graph calendar overview](https://learn.microsoft.com/en-us/graph/outlook-calendar-concept-overview), [Google Calendar API](https://developers.google.com/workspace/calendar/api/guides/overview).

### Connect and authorize

Use provider-specific connection adapter; credentials encrypted server-side. Discover calendars, show name/account, permission status and explicit selection. Confirmed delivery sequence (DEC-19): initial integration only reads/synchronizes external events into Mochi; introduce two-way editing later. Request minimum scopes and enable writes only once that later capability is delivered, explicitly enabled by the user and permitted by the provider. Task export remains explicit opt-in. Visibility is independent of sync/access mode. Disable or disconnect stops future jobs, revokes credentials where supported and offers removal of local cached provider data. Do not delete external events on disconnect or account deletion. Display last successful sync, pending state, error, retry and reauthorization action.

### Import and export

Provider event and local task are distinct. Store provider identifiers, recurrence instance identity, version/ETag and last-synced baseline. Preserve all-day dates, timezone, cancellation and recurrence exceptions. Import provider events into their own selected calendar; do not make a task out of every event. Task export is opt-in per task/occurrence and destination calendar; no work calendar exports by default. Proposed initial task export is one linked event per scheduled occurrence, not an external task object; unscheduled tasks are not exported unless user sets a time or all-day date. Changing external event time must not silently change recurrence or complete a task; surface a conflict/explicit reschedule option. Define export deletion policy before enabling write.

### Sync protocol

1. Fetch bounded initial range; apply provider events and tombstones transactionally, save cursor after successful commit.
2. Use provider incremental mechanisms where supported; otherwise bounded polling/reconciliation. Expired cursor triggers safe resync without duplicate records.
3. Outbound mutations use durable jobs, stable local link ID and provider conditional updates where available. Retry with backoff; handle ambiguous create outcomes by reconciliation before retrying create.
4. If local and remote both changed since baseline, show conflict (proposed), retain both versions until user chooses. Never silently overwrite or delete. A failed operation remains pending with a visible status; other calendars continue.
5. Periodic recovery handles missed webhooks, expired subscriptions, rate limits and connection revocation. No tokens or event descriptions in operational logs.

Calendar spike: test the actual authorized account provider(s) used in the Windows and iPhone/MacBook calendar apps, including iCloud/Microsoft if applicable. Create/read/edit/delete a disposable event and test a recurring exception, all-day event, external edit, duplicate retry, concurrent edit, revoked credential and disconnect. Test work account consent only if available and authorized. Document capability matrix and limitations; no production data writes during testing.

## Mobile PWA and push

Manifest, install guidance, service worker, secure origin and per-device permission/subscription lifecycle. Candidate Web Push + VAPID with server-side scheduler. On supported iOS environments installation to Home Screen may be required for push; check actual target versions. Do not rely on client timers or background sync to deliver scheduled reminders. Request notification permission from an intentional user action, not silently on page load. Provide test notification, permission status and in-app reminder list. Cache app shell only initially; private data caching requires approved isolation design. [Web Push reference](https://developer.mozilla.org/en-US/docs/Web/API/Push_API), [WebKit Web Push](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

## Desktop companion

Electron desktop app with bundled React frontend and authenticated API from the first usable milestone (DEC-14/29), alongside the phone-accessible website. Confirmed initial sticky behavior (DEC-32): ordinary independent windows with optional always-on-top; true desktop-layer behavior is deferred. Multiple notes, move/resize, tray/menu-bar controls, layout restoration and display-removal fallback follow their roadmap stories. Confirmed lifecycle (DEC-33): closing the main window keeps Mochi running in the tray/menu bar; explicit Quit exits it. Initial desktop reminders require the application to be running, including tray/menu-bar mode, and are not required while fully quit. The independently hosted website/backend and phone reminder worker continue regardless of desktop process state. Desktop reminder transport, autostart, shortcuts, signing/notarization and update channels still require platform validation. [Electron documentation](https://www.electronjs.org/docs/latest/).

## Reminder lifecycle

- A task/event may have several reminder rules. Generate reminder instances from committed occurrence/event state with stable IDs. Server worker dispatches due reminders, verifies owner, active subscription, current occurrence/version and preferences before sending.
- Proposed policy: fan out to all enabled devices; one logical delivery per device/reminder revision. Retries reuse delivery IDs; provider acceptance is not evidence that user saw a notification. Network/OS settings can delay or suppress delivery.
- Snooze creates a new reminder revision (proposed per reminder across devices); no deadline change. Complete/skip/archive/delete cancels unsent reminders. Already delivered OS notifications may remain; actions must revalidate current state.
- Quiet hours (SHOULD): proposed defer to end of window only if task is still actionable; otherwise skip. Include overnight windows and local timezone. Minimal lock-screen content by default is proposed; user can opt into task title.
- Expired subscription: disable and prompt reconnect; bounded transient retries; show failed/unsupported status without claiming delivered. Notification action buttons are optional where supported, authenticated and idempotent.

## Required platform spike matrix

| Environment | Verify |
|---|---|
| iPhone installed PWA | install, consent, push with page closed, denied/revoked permission, deep link |
| Android PWA | install, consent, background push, denied permission, deep link |
| Windows desktop | independent note windows, pin, tray, restart, monitor removal, notification with running/tray/quit states |
| macOS desktop | same tests plus Spaces, signing/notarization feasibility |
| Web on desktop | permission, tab closed/background conditions, sync and fallback |
| Two connected clients | complete from sticky/web, duplicate action, stale notification, logout isolation |

Record OS/browser versions, exact test conditions, results, unsupported states, workarounds and release blockers. Native mobile apps/widgets are outside scope. If requirements cannot be met on a platform, report and obtain approval for a revised behavior before implementation.
