"use client";
import { useId, useState } from "react";
import type { TaskRecord } from "@mochi/api-contracts";

// A task's little checklist in a list row: a "2 of 5" pill that opens the
// steps, each tickable on its own. Ticking a step never finishes the task.
export function TaskSteps({ task, busy, onTick }: { task: TaskRecord; busy: boolean; onTick: (task: TaskRecord, stepId: string, done: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (task.steps.length === 0) { return null; }
  const done = task.steps.filter((step) => step.done).length;
  return <div className="task-steps">
    <button type="button" className={`steps-pill${done === task.steps.length ? " is-complete" : ""}`} aria-expanded={open} aria-controls={listId} onClick={() => { setOpen(!open); }}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7l2 2 3-4M4 16l2 2 3-4M13 7h7M13 16h7" /></svg>
      <span>{done} of {task.steps.length}<span className="sr-only"> steps done for {task.title}</span></span>
    </button>
    <ul id={listId} hidden={!open} className="steps-list" aria-label={`Steps for ${task.title}`}>
      {task.steps.map((step) => <li key={step.id} className={step.done ? "is-done" : undefined}>
        <button type="button" role="checkbox" aria-checked={step.done} className="step-check" aria-disabled={busy} onClick={() => { if (!busy) { onTick(task, step.id, !step.done); } }}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 12.5l4 4 8-9" /></svg>
          <span>{step.title}</span>
        </button>
      </li>)}
    </ul>
  </div>;
}
