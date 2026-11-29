# Design system and UX direction

Status: proposed visual direction (DEC-24), not a final Figma design. English interface and optional mascot are confirmed. Theme, artwork, layout and exact tokens need review.

## Principles

Cozy, cute, minimal, calm and practical. Prioritize readable information over decoration. No guilt-inducing streaks, excessive badges or alarming overdue screens. Make common actions one or two steps; advanced controls use progressive disclosure. Provide consistent empty/loading/error/offline states and undo where safe. Do not require the mascot or animation to understand any feature.

Confirmed wordmark preference: lowercase `mochi` without a trailing dot, alongside the existing pink mochi mark.

Confirmed interface preference: omit eyebrow text above headings and navigation; use the main headings and navigation labels directly.

Enabled buttons use a pointer cursor, including links rendered as buttons; disabled states retain their non-interactive cursor treatment.

Account disclosures open and close with a restrained 200ms height transition, a gentle fade and a rotating arrow. Reduced-motion preference disables these transitions; collapsed controls are inert and excluded from the accessibility tree.

Reserve symmetrical scrollbar gutters so centred content stays horizontally fixed when expanding sections introduce vertical scrolling.

Verification resend uses a labelled email field with a compact **Resend** button alongside the input, aligned on one row.

Google sign-in uses a clearly labelled **Continue with Google** button with the standard multicolour G. It replaces the generic browser disclosure; manual code entry is disclosed only for troubleshooting an already-started Google sign-in.

The browser handoff card separates its code field and **Open Mochi** action by 16px. Long codes display an ellipsis without truncating the underlying value; focusing the read-only field selects the complete code for copying.

## Candidate palette and typography

| Token family | Candidate | Use |
|---|---|---|
| Rice Milk | #F8F5EF | Light canvas |
| Sakura | #EFC6D1 | Decorative accent |
| Matcha | #C5D5B5 | Soft accent/completion background |
| Taro | #D4C7E9 | Secondary accent |
| Sesame | #49433F | Dark foreground |
| Surface | #FFFFFF | Cards, dialogs |
| Strong accent | #456344 | Candidate primary button background |

Pastels are surface accents, not small foreground text or the sole status indicator. Validate all semantic foreground/background pairs, focus rings and disabled states before approval. Use semantic CSS variables (`background`, `foreground`, `surface`, `muted`, `primary`, `primary-foreground`, `border`, `focus`, `success`, `warning`, `destructive`) rather than palette hex values in components. Dark theme later; define semantic mappings separately, not inverted colors. Candidate typography: readable rounded sans or system sans; no font dependency before approval. Type scale 12/14/16/20/24/32px, body 14–16, comfortable line height. Spacing base 4px; radii 8/12/16px; restrained shadows; subtle motion 120–200ms, reduced-motion alternative. All numbers are proposals.

## Information architecture

| Screen | Content / flow |
|---|---|
| My Day | Today schedule, overdue section, flexible weekly/monthly tasks, upcoming events, quick add, completion summary |
| Tasks | All, upcoming, overdue, completed, archived, search, categories; Inbox later |
| Routines | Recurring task definitions, rule preview, history and edit scope |
| Calendar | Day/week/month, calendar source toggles, task visibility, event details |
| Stickies | Create text/manual/smart note, select filters, preview, desktop connection status |
| Lists / Progress | Later enhancements; do not ship empty navigation for unavailable features |
| Settings | Account, Appearance, Notifications, Calendars, Devices where available, Privacy |

Desktop/web: sidebar + content + optional detail panel; mobile: prioritize My Day, Tasks, Calendar and More, prominent quick-add action. Do not force desktop layout onto mobile. Responsive layouts tested on narrow phone, tablet and desktop; sticky windows have a compact independent layout and scroll when content exceeds window height.

The foundation shell adapts spacing to window height as well as width. Its header and sidebar share the viewport height; compact desktop windows move the welcome symbol beside the text, and small phones use tighter gaps. Keep content readable and accessible rather than hiding overflow or scaling the entire interface to fit.

CORE-02 extends the same theme with a centred account card, labelled fields, inline status/error messages and keyboard-accessible Radix profile/email/password tabs. Electron uses the same registration/email-password forms directly in the app (DEC-38), alongside a Google sign-in button (DEC-39); its one-time-code fallback is disclosed only after starting Google sign-in. Email links require an explicit confirmation action; registration returns to sign-in with a neutral email instruction. Account names truncate in the header and long email addresses wrap. Sign-out clears the shared account view, including other browser tabs through the auth library's session observer. Later onboarding and lifecycle/privacy screens remain unimplemented.

## Components and states

| Component | Behavior |
|---|---|
| TaskRow | Checkbox, title, due time/window, optional category, menu, clear status; timed tasks become overdue after their due time, all-day tasks at the end of their local due day (DEC-35); optimistic UI only with rollback and server confirmation |
| TaskEditor | Title first, optional due date, category, priority, notes; advanced recurrence/reminders disclosed on demand |
| RecurrenceEditor | Mode, interval, slots/count, timezone, window, end date, missed policy; human-readable next occurrences preview; invalid combinations explained |
| CalendarEvent | Source, time, all-day, permission; read-only badge/text and disabled editing with reason |
| StickyWindow | Drag region separate from controls; accessible resize alternative/settings; checkbox targets actual occurrence |
| EmptyState | Plain explanation and relevant action; mascot optional |
| SyncIndicator | Offline/pending/synced/error text and retry; never use color alone |
| Dialog / Drawer | Focus trap where modal, ESC, focus return; confirm destructive actions and scope |
| ReminderSettings | Device status, permission, test notification, time and snooze; clear limitations |

## Key flows to design

1. Register → verify → optional onboarding → My Day → first task.
2. Quick add → choose repeating daily twice → choose scheduled times or count → preview → save → complete morning only.
3. Weekly flexible task → completion → next week; edit future series vs this occurrence.
4. Connect calendar → select source and read/write permissions → view imported events → opt into specific task export.
5. Create smart sticky → filter Today → pin on desktop → check task → web reflects completion.
6. Denied push → understandable fallback → permission instructions; snooze does not move deadline.
7. Disable mascot → all core functions remain; export/delete account with explicit confirmation.

## Accessibility and content

Target WCAG 2.2 AA as a proposed review standard, not a compliance claim. Provide keyboard access, semantic controls, labels, visible focus, screen-reader status announcements, sufficient contrast, adequate touch targets (prefer 44px), non-color indicators, reduced motion and zoom/reflow. Avoid drag-only actions. Use plain English: “Today”, “This week”, “Overdue”, “Skip this occurrence”, “Repeat after completion”, “You're offline”. Neutral completion and overdue copy; no shame. Use date/time formats and timezone settings independent of English copy.

## Mascot

Candidate: simple rounded mochi illustration with subtle expression; create original artwork later. Optional non-blocking greetings and completion feedback; no modal interruption, no required mascot interaction. Account setting persists across clients. Respect reduced motion and keep decorative art hidden from assistive technology where appropriate. No actual artwork or Figma assets supplied here.

## Figma deliverables before implementation

Token sheet, components with variants/states, responsive My Day, Tasks/editor, recurrence editor, calendar, settings/onboarding, sticky window, permissions/error/empty states, clickable core flows. Review contrast, real long titles, localization-independent dates, small windows and keyboard behavior. Approve visual direction before coding; existing shadcn primitives are candidates, not a mandate to ship their default appearance unchanged.
