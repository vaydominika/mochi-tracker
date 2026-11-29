"use client";

import { useState, type ReactNode } from "react";
import { Collapsible } from "radix-ui";

export function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <Collapsible.Root className="account-fallback" open={open} onOpenChange={setOpen}>
      <Collapsible.Trigger className="account-disclosure-trigger">
        <svg className="account-disclosure-arrow" viewBox="0 0 8 8" aria-hidden="true"><path d="M2 1 6 4 2 7Z" fill="currentColor" /></svg>
        <span>{label}</span>
      </Collapsible.Trigger>
      <Collapsible.Content forceMount className="account-disclosure-panel" inert={!open} aria-hidden={!open}>
        {/* Animate an inner wrapper so Radix's measurement cannot interrupt it. */}
        <div className="account-disclosure-content" data-state={open ? "open" : "closed"}>
          <div className="account-disclosure-clip"><div className="account-disclosure-body">{children}</div></div>
        </div>
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
