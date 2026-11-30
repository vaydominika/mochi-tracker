# CORE-03 settings and onboarding verification

Date: 2026-11-29. Authorized scope: DEC-40, AUTH-12, SYS-05, PLT-01/08 and AC-15. Work is based on the merged CORE-02 commit on branch `feature/core-03-settings`.

## Behavior

- Verified accounts without a settings row see a single optional setup form before My Day. Account management and sign-out remain available. Save and continue stores the selected preferences; Skip setup stores the suggested defaults. Neither path creates tasks, connects providers or requests notification permission.
- Implementation defaults: device timezone, with UTC fallback, Monday and DD/MM/YYYY. These are editable defaults, not additional confirmed product requirements. Named zones are canonicalized; UTC and supported IANA aliases are accepted, numeric offsets are rejected. Sunday/Monday and three date formats are supported.
- Settings contains Account and Preferences tabs in Electron and the responsive website. A separate settings icon beside the account name in the header is its only entry point; neither Settings nor Preferences appears in the sidebar. A date/time preview and My Day date use the saved timezone independently of the device timezone and English interface language. Month-first preview uses 12-hour time; other formats use 24-hour time.
- Account-scoped `UserSettings` is added by migration `20261129000300_settings`. The PK is the authenticated owner's FK. GET is read-only; PUT atomically upserts strict validated fields. Repeated saves preserve onboardingCompletedAt. Existing accounts are offered setup once; no backfill guesses their preferences.
- Mutations require a verified session, trusted Origin, JSON content type and at most 2 KiB of streamed body. Owner IDs and unknown fields are rejected. Responses are uncached and contain only preferences/completion date. Electron accepts only bounded get-settings/save-settings commands; its session remains in the main process. User-keyed UI state is discarded on account change.
- Failed loads show Retry without substituting defaults; failed saves retain the draft and leave onboarding incomplete. Other clients reload server preferences on refresh/sign-in. Concurrent full preference saves use last-write-wins; live updates/conflict handling remain SYNC-01 scope.

## Executed checks

| Check | Result |
|---|---|
| Local services / migration | Existing PostgreSQL/Mailpit healthy; additive migration applied to `mochi_dev` and isolated `mochi_test`, with no resets |
| `npm run check` | Prisma validation, zero-warning lint, workspace/tools TypeScript and all 13 unit/security tests passed |
| Web / desktop production builds | Passed; final styling rebuilt in both workspaces |
| Existing browser regression coverage | All 40 CORE-01/02 cases passed across desktop and phone-sized Chromium |
| CORE-03 browser coverage | All 10 cases passed across desktop and phone-sized Chromium |
| Windows `npm run test:desktop` | Passed: onboarding save, Preferences readback, forged-owner IPC rejection, ordinary-window fit, account switching, skipped setup, browser/desktop readback, encrypted restart and signed-out settings denial, alongside the existing auth/security checks |
| Updated smoke-script lint / tools TypeScript | Passed |
| Visual review | Desktop/phone onboarding and Preferences screenshots inspected; date-format control widened to show its complete value and standard desktop spacing tightened to avoid scrolling |
| Git checks | `git diff --check` clean; local `.env` and test artifacts remain ignored |

Browser coverage includes unauthenticated/unverified denial, two-owner reads/writes with forged IDs, read-only GET, no-store responses, invalid zones/formats/week starts, unknown fields, hostile/missing Origin, incorrect content type, malformed/oversized JSON, concurrent saves with one row and preserved completion time, logout rejection, skip/reload/another device timezone, keyboard traversal/submission, displayed dates and failed-load/save recovery. Unit coverage checks year/day rollover and spring/fall DST date/time formatting; this is not recurrence scheduling evidence.

The first full browser run passed 48/50 cases; two test locators also matched Next.js's hidden route announcer. Restricting them to the main content made both recovery cases pass; the complete CORE-03 suite subsequently passed 10/10. Intermediate failed runs are not counted as successful runs.

The native viewport assertion caught excess vertical scrolling during visual refinement. Final spacing passed the ordinary-window width/height assertion and the full native account/preferences smoke. Integration checks use disposable identities in `mochi_test`, separate API ports and temporary Electron user-data directories; real user sessions and development data were not reset. Screenshots are ignored and contain fixture identities only.

Dropdown follow-up: the user requested better dropdowns. Replaced native controls with themed Radix Select menus and a searchable timezone popover, using the existing dependency and shared tokens. Added selected checkmarks, date-order descriptions, restrained animation, viewport collision handling and focus restoration. Scoped lint, workspace/tools TypeScript and both production builds passed. The updated browser suite passed its 10 existing cases; the two new keyboard/search/dismissal/placement cases passed after synchronizing test keypresses with Radix's asynchronous focus transitions. Both viewport projects confirm opening menus does not shift the form. The Windows Electron smoke passed with the custom controls, saved settings and standard window fit; the fully opened dropdown screenshot was visually inspected. No auth, schema or dependency changes were needed for this refinement.

Settings navigation follow-up: following the user's request, Preferences now lives in a Settings tab alongside Account. Account retains profile/email/password controls; sign-out and Back to My Day are shared actions. Settings replaces the standalone Preferences shortcut in the desktop rail and is also available from the desktop/mobile header. The first-run setup stays skippable. Scoped lint, workspace/tools TypeScript, both production builds and all 12 affected desktop/phone browser cases passed, including navigation, saving, profile editing, cross-tab sign-out and picker controls. The Windows Electron smoke also passed, including Settings navigation, saved preference readback and the normal-window fit assertion. No API, schema or credential changes were needed for this move.

Header-entry clarification: the user subsequently requested a separate Settings icon beside their name, available only there. Replaced the combined name/settings button with a passive, truncating account name and a labelled 44px gear button, shared by My Day and onboarding. Removed the sidebar Settings item. Scoped lint/UI TypeScript, both client builds and four affected desktop/phone browser cases passed; the navigation helper verifies exactly one Settings button before opening Preferences. Header screenshots were inspected on desktop and phone. This visual refinement did not require another native account integration run.

## Limits

- This record covers local CORE-03 execution. Earlier CORE-02 CI is recorded in the roadmap and does not establish CORE-03 cross-platform coverage. Publication of the combined CORE-03/04 work was explicitly requested on 2026-11-30; deployment and remote validation are not claimed here.
- Phone tests use Chromium device emulation, not physical iPhone/Safari. CORE-03 macOS account flows remain unverified locally.
- Timezone settings do not implement or settle recurrence rules, existing-series migration, reminder scheduling or calendar synchronization. Week start is persisted and previewed; calendar/week views are later stories.
- No tray lifecycle, tasks, providers, templates, appearance/mascot settings, notifications or account lifecycle expansion was implemented. Existing public-release limits still apply.
