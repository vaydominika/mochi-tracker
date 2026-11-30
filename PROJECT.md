# Mochi — Product overview

> Life happens. Mochi remembers.

Version: 0.6 | CORE-01–04 implemented locally through 2026-11-30; later stories require authorization

## Vision

Mochi is a personal life management application that reduces the mental load of everyday life. It combines recurring chores, one-off tasks, calendars, reminders and interactive desktop sticky notes. It should feel like a quiet, helpful companion rather than a workplace productivity dashboard. Missing a task should not trigger shame, punitive streaks or unnecessary red warnings.

## Confirmed decisions

- Canonical project directory: `C:\Users\boldi\Documents\ChatGPT\mochi`, with the documentation layout below (DEC-30).
- Product name: Mochi. Interface language: English.
- Responsive web application; installable mobile PWA is sufficient (no native mobile app required).
- Desktop clients for Windows and macOS, built with Electron (DEC-29).
- Registration and separate accounts are required, even for the expected initial audience of about two people; each account's private information must be isolated. Public self-registration remains supported.
- CORE-02 uses Better Auth with Prisma/PostgreSQL, email verification and recovery, local Mailpit and configurable SMTP (DEC-13/37). Electron supports registration and email/password sign-in directly in the app, with browser sign-in optional (DEC-38). Public release readiness and the production email provider remain open.
- Google sign-in replaces the generic browser sign-in option (DEC-39); it uses the same account service and keeps email/password available. Google Cloud client credentials and real consent must be configured/validated separately; no automatic account merging.
- CORE-03 adds skippable onboarding and account-scoped timezone, week-start and date-format preferences in both clients (DEC-40). New accounts are offered the device timezone, Monday and day-first dates as editable defaults. Saving or skipping completes setup; Preferences can change these later.
- CORE-04 adds one-off tasks with optional due date/time, category/colour/icon, priority and notes; search/filter/sort, archive/restore and confirmed permanent deletion of a task and its history (DEC-41). Completion, recurrence and a populated My Day remain later stories.
- Self-hosted deployment on a VPS using Coolify.
- Mochi mascot is optional and can be turned off.
- Core requested capabilities: daily/weekly/monthly tasks, configurable recurring tasks including multiple times a day, synchronization with the calendars used in the default Windows and iPhone/MacBook calendar apps, desktop sticky notes with checkable tasks, phone and desktop notifications. The underlying calendar account providers remain unverified (DEC-09/18).

## Scope and outcomes

- A user can create a twice-daily litter-cleaning task and complete each instance separately.
- Weekly and monthly tasks may be flexible within their period or use fixed dates. Completing a flexible task satisfies only that period (DEC-34).
- A timed task becomes overdue once its due time has passed. An all-day task becomes overdue when its local due day ends (the next local midnight). Flexible weekly/monthly tasks remain available until their period ends (DEC-35/34).
- Keep missed occurrences overdue by default; offer automatic skip for daily routines. Automatic carry-forward is deferred (DEC-16).
- The same task status appears on connected devices; a smart sticky is a view of the same occurrence, not a copied task.
- Calendar connections are optional, independently configurable and never silently export private tasks.
- Users can control reminder times, devices and appearance.
- Develop Electron from the first usable milestone alongside a responsive website for phone access (DEC-14). The website/backend must remain accessible independently of the desktop app. The foundation stack and CORE-01–04 are approved (DEC-20/36/37/40/41); subsequent story scope remains proposed. See the roadmap and README for current implementation status.
- Initial stickies use ordinary windows with optional always-on-top (DEC-32). Closing the main desktop window keeps Mochi in the tray/menu bar; explicit Quit exits it. Desktop reminders initially require Mochi to be running (DEC-33).
- External calendars begin with read-only event synchronization; introduce two-way editing later. Export Mochi tasks only through explicit opt-in (DEC-19).
- Shared households, collaboration, native mobile clients, subscriptions and public profiles are outside the proposed v1.0 scope. No business model has been chosen.

## Documentation map

| File | Authority |
|---|---|
| [requirements](docs/requirements.md) | Functional/non-functional requirement IDs, priority and acceptance criteria |
| [decisions](docs/decisions.md) | Confirmed decisions and outstanding proposals; approval status |
| [recurrence](docs/recurrence.md) | Proposed scheduling semantics and edge-case test matrix |
| [architecture](docs/architecture.md) | Candidate stack, boundaries, APIs, security and deployment |
| [data model](docs/data-model.md) | Logical entities and invariants; not a migration-ready schema |
| [integrations](docs/integrations.md) | Calendar, notifications and platform feasibility |
| [design system](docs/design-system.md) | Candidate visual language, navigation and component behavior |
| [roadmap](docs/roadmap.md) | Milestones, dependencies, stories and release gates |
| [AGENTS.md](AGENTS.md) | Agent workflow and engineering constraints |
| [README.md](README.md) | Repository status and setup guidance |

## Change control

Confirmed product decisions take precedence over proposals. Requirements priorities, detailed business rules, stack, design and release plan are proposed unless explicitly approved in the decision log. If two files conflict, report the discrepancy rather than silently choose one. Update the canonical document and relevant links after an approved change. Do not treat examples as additional approved scope.
