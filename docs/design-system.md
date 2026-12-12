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

## Palette and typography

Approved visual direction (December 2026): soft, cute and calm, "sweets on rice milk". Strawberry pink leads everywhere; the mochi mascot appears throughout unless the account turns it off; dark mode follows the device unless the account picks light or dark.

| Token family | Light | Dark | Use |
|---|---|---|---|
| Rice milk / night | #FBF7F2 | #241D20 | Canvas (`background`) |
| Surface | #FFFFFF | #33292D | Cards, dialogs |
| Sesame | #4A403B / #70645D | #F6ECEF / #BFAFB4 | Text / quiet text |
| Strawberry | #B8496F on #F9DDE5 | #F08CAB on #4A2C38 | `primary` buttons and soft secondary surfaces |
| Matcha | #4D6A44 on #F3F7EC | #B9D6A4 on #2E3A2B | Done, success, category colour |
| Taro | #68559A on #EEE6F8 | #CFC2EE on #383049 | Category colour |
| Kinako | #86601C on #FCF0D4 | #EDCB85 on #43381F | Warning, high priority, "Still waiting" |

Pastels are surfaces; text on them uses the matching deep shade (checked at 4.5:1 or better). Kinako replaces red for anything late, which is called "Still waiting", never "Overdue". Use the semantic CSS variables in `packages/ui/src/styles.css`, not palette hex values, in components. Dark mode is a separate semantic mapping, a warm cocoa night rather than inverted colours. Each token is written once as `light-dark(day, night)`; `:root` allows both schemes so the device decides, and **Settings → Appearance** can pin `data-theme="light"` or `"dark"` on the root element.

Typography: Fredoka (600/500) for headings and the wordmark, Nunito for everything else, both bundled through Fontsource variable packages so the Electron CSP needs no external font host. Shapes: radii 14/20/28px and full pills, no hard borders, soft pink-tinted shadows; primary buttons press down slightly (150ms) and stay still with reduced motion.

The mochi mascot (`Mochi` in `packages/ui/src/mascot.tsx`) has moods hello, cheer, waiting, empty and sleepy. It is decorative and hidden from assistive technology, so no feature depends on it. Ticking a task off shows Mochi cheering beside the written confirmation and an Undo action; the confirmation text alone carries the meaning. **Settings → Appearance → Show Mochi** turns it off per account (PLT-06): `data-mascot="hidden"` on the root element hides every `.mochi-mascot` and My Day's speech bubble, keeping only the small brand logo. The look is cached on the device (`mochi-look` in local storage) so the next visit opens in it, and cleared on sign-out. Concept boards: https://claude.ai/artifact/1UB8xdJBB959BWmBcjcs7u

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

CORE-02 extends the same theme with a centred account card, labelled fields, inline status/error messages and keyboard-accessible Radix profile/email/password tabs. Electron uses the same registration/email-password forms directly in the app (DEC-38), alongside a Google sign-in button (DEC-39); its one-time-code fallback is disclosed only after starting Google sign-in. Email links require an explicit confirmation action; registration returns to sign-in with a neutral email instruction. Account names truncate in the header and long email addresses wrap. Sign-out clears the shared account view, including other browser tabs through the auth library's session observer. Lifecycle/privacy screens remain unimplemented.

CORE-03 uses the same card and tokens for a single skippable setup form and Settings. Settings contains Account and Preferences tabs; profile/email/password controls sit under Account. On wide screens a separate 44px settings icon in the account card at the foot of the sidebar opens Settings; the name beside it truncates when necessary and is not part of the icon button. On phones Settings is the last item of the bottom tab bar. Week start and date order use themed Radix dropdowns with rounded menus, soft highlights, selected checkmarks and brief motion. Timezone uses a matching searchable popover with a labelled combobox, keyboard result navigation and an empty-results message. Escape closes menus and returns focus; popup placement stays inside the viewport. A quiet date/time preview with a sakura rule shows the result without changing the English interface. The two short fields share a row and stack on small phones; controls retain keyboard focus rings and 44px minimum heights. Save failures preserve the draft and offer retry; failed loads do not silently replace saved preferences with defaults. My Day displays the saved-zone date. No unavailable calendar/notification/template steps are shown.

Little helpers (2026-12-12): the rail adds Stickies, My week and a Search button (Ctrl K); the phone tab bar has six places (My Day, Tasks, Routines, Calendar, Stickies, Settings), a round search button floats at the top right, and the week opens from a "Your week" chip beside the level on My Day. Steps show as a "2 of 5" pill under a task that opens a tickable list. Stickies use the four soft surfaces (lemon from warning, sakura, matcha, taro) with a slight tilt that straightens on hover or focus (none with reduced motion). The week uses one sequential hue (strawberry) for its day bars, each labelled with its count and described in text for screen readers. Settings tabs sit two by two on narrow phones.

## Components and states

CORE-04 adds Tasks navigation beside My Day (a bottom tab bar on phones, see below). Tasks uses a calm list, Active/Archived tabs, labelled search, progressively disclosed filters/sorting, and explicit Add task/Categories actions. Task titles open a shared Radix editor; one-off tasks have optional date/time/timezone, priority, category and plain-text notes. Category names carry restrained semantic colour surfaces and decorative icons. Archive is reversible; permanent Delete has a separate dialog with Keep task focused initially. Dialogs return focus to the initiating control (or Add task when a deleted row no longer exists), scroll at small heights and keep their dropdowns above the modal. No nonfunctional completion checkbox or unimplemented calendar/routine navigation is shown.

CORE-06 fills My Day: the weekday and saved-format date, a time-of-day greeting with the first name, and Mochi with a short speech bubble whose mood follows the day (hello with tasks left, cheer when all are done, waiting when only older tasks wait, empty for a clear day, sleepy after 22:00; the bubble hides on phones). A pill quick-add adds an all-day task for today. Today's tasks sit in Morning/Afternoon/Evening/Any time today groups with round checkboxes; done rows turn matcha green and struck through, with the same cheer and Undo as Tasks. A side column holds "Today so far" (a matcha ring and count) and an amber "Still waiting for you" card with "since Tue"-style ages and a "Do today" action. On narrow screens the side column moves above the list.

The screens now follow the design canvas (boards 2–5, 7 and 10). Signed out, a phone-first column shows Mochi in a pink circle, the "mochi" name and tagline, one white card (Email, Password, Sign in, "or", Continue with Google) and, beneath it, "Forgot your password?", "New here? Create an account" and the verification-email disclosure; the sign-in heading stays for screen readers only. Signed in, there is no top bar: the sidebar holds the wordmark, My Day and Tasks, and the account card; on phones the same places become a floating bottom tab bar (My Day, Tasks, Settings) and the wordmark is not shown. Phone My Day shows a matcha progress bar ("2 of 7 done") instead of the ring card, and Today / This week / Waiting · n chips that show one part at a time. Tasks puts Categories and Add task in the heading, Active · n / Archived beside a search field that searches as you type, then one row of filter chips (Everything, each category, Important only, Has a date, Hide done) and a Sort button ("Sort: soonest first" with a small chevron) that opens a rounded menu headed "Sort tasks" with Soonest first (the default), Important first, A to Z, By category, Newest first, Oldest first and Recently changed, the chosen one ticked; rows are compact (title, one meta line with "Still waiting · was due …" in amber for late tasks, category chip) with Skip/Archive/Delete in a "more" menu. The task editor asks "What needs doing?", offers Today / Tomorrow / This weekend / Pick a date… chips (pressing the chosen one again clears the date; the date and timezone fields appear under Pick a date…), summarises the repeat in a lilac card whose Change button opens the full repeat settings, picks the category from chips (with + New to add one inline), sets importance with a Whenever / Normal / Important switch, and ends with Archive, Delete…, Cancel and Save. Category chips show names only. Not built yet, so not shown: Stickies and the phone add button.

My Day's side column ends with a **Coming up** card (board 2): a plain card with a lavender heading, one row per task due in the next six days (`Tmrw`, `Mon`… in lavender, then the title and any time), at most five rows and an "And N more. See them all" link to Tasks. On phones it sits in the This week tab, with a quiet line when nothing is coming up. Events still to come today show their start time in the label (`16:00`), as on the board.

Calendar (proposed CAL-CORE first slice; no canvas board yet) sits after Tasks in the sidebar and the phone tab bar. The heading matches Tasks (Mochi, "Calendar", a short line, Add event). Below it the month name with previous/next arrows and a Today chip, then a white card of 42 day tiles starting on the saved week start: rounded cream tiles, other months' days unfilled, today's number in a strawberry circle, the chosen day outlined. Each tile shows up to three labels (events in taro, tasks in sakura, done ones struck through, planned repeats dashed) and "+n"; on phones tiles show coloured dots instead. Each tile is a toggle button named with the date and its counts. Beside the month (below it under 1100px) the chosen day's card lists events as taro blocks (time range or "All day", a title that opens the editor, notes) and then Tasks with the usual round checkboxes; planned repeats show the repeat mark and cannot be ticked yet. A Month/Week segmented switch sits before the arrows; Week replaces the grid and panel with seven white day cards (four across on wide screens, one column on phones), each headed with the short weekday and date, today's card outlined in strawberry with "· Today", and each holding the same list as the day panel. A repeating event shows the repeat mark after its time (its rule in words for screen readers). The event editor has a Repeats group below Ends: Repeat (Does not repeat, Daily, Weekly, Monthly, Yearly), then in a lavender box Every n units, weekday toggles for weekly, an On select for monthly and yearly repeats (the date, or "The first Monday" / "The last Friday" when the start day allows), Times of day for timed one-day events (the start time first, then up to five more, each as long as the first), Ends on, and the rule in plain words. Opening a repeat ("Edit repeating event") starts with a Just this one / Every repeat segmented choice and a line saying which day or the whole series changes; Just this one hides the Repeats group; Delete asks "Delete this repeating event?" with Keep event, Just this one and Every repeat. Routines (proposed; no canvas board yet) sits between Tasks and Calendar. The Tasks-style heading ("Routines", "The little things that come round again.") sits over a grid of white cards, one per active repeating task, sorted by title: a round checkbox for the repeat shown now (the oldest still waiting, else today's or this period's), the title (opens the task editor as "Edit routine"), the rule in lavender with its time, a category chip, then a cream box of facts: Next (three dates: Tomorrow, "Fri 18", or the saved date format), Lately (up to ten dots, oldest first: matcha for done, an outlined pink ring for skipped, amber for still waiting, with the same words for screen readers) and Done ("Last done 2 days ago · 3 times in 30 days"). No streaks or red: a missed one is simply "still waiting". The empty state points to Tasks. On phones the tab bar has five places and labels stay on one line.

Several times a day: the repeat settings gain a "Times of day" row of pill time fields (the first is the time under When), each extra one with a × to remove it and a dashed "+ Add a time" chip (up to six); the collapsed repeat card lists every time. On My Day each time is its own row in its part of the day, with "09:00 · 1 of 2 today" as on board 2.

The event editor uses the task editor's dialog: "What’s happening?", an All day switch, Starts and Ends (date and time, or first and last day), notes, Delete…, Cancel and Add event/Save; deleting asks again with Keep event focused.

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
