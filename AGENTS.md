# Mochi — Agent instructions

## Read before acting

Read `PROJECT.md`, `docs/decisions.md`, `docs/requirements.md` and `docs/roadmap.md` before planning or implementing. Read the relevant domain document (`recurrence.md`, `architecture.md`, `data-model.md`, `integrations.md`, `design-system.md`) before changing that area. Respect any narrower instructions in the repository. Treat these as product context; never assume proposed decisions are approved.

## Current mode

Planning only until the user explicitly authorizes implementation of a specific scope. Do not initialize a project, install dependencies, edit source files, provision infrastructure or contact external providers merely because a document suggests them. If implementation is authorized, only implement the named story/requirement. Distinguish confirmed facts, assumptions and recommendations. Surface ambiguity, contradictions, security risks and dependencies; ask for approval of consequential unresolved product/architecture choices before relying on them.

## Engineering rules

- Keep changes focused and minimal; preserve unrelated formatting, comments and behavior.
- Inspect and reuse existing logic, components and services before creating new ones. Avoid duplicate business rules and unnecessary abstractions or dependencies.
- Use descriptive names; always use braces for if/else statements. Prefer explicit types at domain and API boundaries; avoid `any` unless justified.
- Keep recurrence, ownership, synchronization and notification rules centralized and independent of UI. Never implement security checks only in clients.
- Prefer existing component primitives and tokens; do not hardcode a separate theme per screen. All UI copy is English.
- Never trust client-supplied user IDs. Scope queries, jobs, push subscriptions and exports to the authenticated owner. No secrets in code, logs, screenshots or commits.
- Preserve occurrence identity and historical completions. Make retries idempotent and avoid mutating fetched caches as a source of truth.
- Add focused tests for critical rules, boundary conditions and negative authorization cases. Run only relevant checks; do not claim tests passed unless executed.
- Do not overwrite user changes, perform destructive migrations, reset data, commit/push, deploy, or change credentials without explicit authorization.

## Workflow

1. Identify requirement IDs, acceptance criteria, phase and decision status.
2. Inspect existing implementation and relevant docs. If no implementation exists, say so.
3. Present a short plan, files affected, risks, proposed tests and open decisions. For planning requests, stop here; no edits.
4. On authorization, make scoped changes and run available checks. Use existing package manager and scripts; do not invent commands or results.
5. Report changed files, behavior, checks run, unresolved risks and follow-ups. Update canonical docs only for approved changes.

## Review mode

When asked to review, do not edit files. Prioritize correctness, security, regressions and missing tests. Report severity, file/line, impact and a friendly actionable suggestion. Skip whitespace-only findings. Distinguish observed defects from hypotheses.

## Definition of done

Acceptance criteria pass; user isolation and edge cases are tested; UI covers loading/error/empty states and accessibility; no unrelated changes; documented behavior remains accurate. If blocked, explicitly report what was not verified.
