"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Popover, Select } from "radix-ui";

function Chevron() {
  return <svg className="picker-chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function Check() {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3 8 3 3 7-7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export function PreferenceSelect({ id, value, onChange, options, disabled }: {
  id: string; value: string; onChange: (value: string) => void;
  options: ReadonlyArray<{ value: string; label: string; description?: string }>; disabled: boolean;
}) {
  return <Select.Root value={value} onValueChange={onChange} disabled={disabled}>
    <Select.Trigger id={id} className="picker-trigger"><Select.Value /><Select.Icon><Chevron /></Select.Icon></Select.Trigger>
    <Select.Portal>
      <Select.Content className="picker-menu picker-select-menu" position="popper" sideOffset={6} collisionPadding={12}>
        <Select.Viewport className="picker-viewport">
          {options.map((option) => <Select.Item className="picker-option" key={option.value} value={option.value} textValue={option.label} aria-label={option.label}>
            <span className="picker-option-copy"><Select.ItemText>{option.label}</Select.ItemText>{option.description && <span className="picker-option-description" aria-hidden="true">{option.description}</span>}</span>
            <Select.ItemIndicator className="picker-check"><Check /></Select.ItemIndicator>
          </Select.Item>)}
        </Select.Viewport>
      </Select.Content>
    </Select.Portal>
  </Select.Root>;
}

export function TimezonePicker({ id, value, onChange, timezones, describedBy, disabled }: {
  id: string; value: string; onChange: (value: string) => void; timezones: string[]; describedBy: string; disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const search = useRef<HTMLInputElement>(null);
  const highlighted = useRef<HTMLDivElement>(null);
  const listId = useId();
  const label = (timezone: string) => timezone.replaceAll("_", " ");
  const filtered = timezones.filter((timezone) => label(timezone).toLowerCase().includes(query.trim().toLowerCase().replaceAll("_", " ")));
  const activeTimezone = filtered[active];

  useEffect(() => {
    if (!open) { return; }
    const frame = requestAnimationFrame(() => { highlighted.current?.scrollIntoView({ block: "nearest" }); });
    return () => { cancelAnimationFrame(frame); };
  }, [open, active, query]);

  function choose(timezone: string) { onChange(timezone); setOpen(false); }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) { return; }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (filtered.length) { setActive((index) => (index + (event.key === "ArrowDown" ? 1 : -1) + filtered.length) % filtered.length); }
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (activeTimezone) { choose(activeTimezone); }
    }
  }

  return <Popover.Root open={open} onOpenChange={(next) => {
    setOpen(next);
    if (next) { setQuery(""); setActive(Math.max(0, timezones.indexOf(value))); }
  }}>
    <Popover.Trigger asChild><button id={id} type="button" className="picker-trigger" disabled={disabled} aria-describedby={describedBy}><span>{label(value)}</span><Chevron /></button></Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="picker-menu timezone-menu" align="start" sideOffset={6} collisionPadding={12} aria-label="Choose timezone" onOpenAutoFocus={(event) => { event.preventDefault(); search.current?.focus({ preventScroll: true }); }}>
        <div className="picker-search">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.5" /><path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
          <input ref={search} role="combobox" aria-label="Search timezones" aria-autocomplete="list" aria-expanded={open} aria-controls={listId} aria-activedescendant={activeTimezone ? `${listId}-${active}` : undefined} placeholder="Search city or timezone…" value={query} onChange={(event) => { setQuery(event.target.value); setActive(0); }} onKeyDown={onKeyDown} autoComplete="off" spellCheck={false} />
        </div>
        <div className="timezone-options" id={listId} role="listbox" aria-label="Timezones">
          {filtered.map((timezone, index) => <div key={timezone} id={`${listId}-${index}`} role="option" aria-selected={timezone === value} ref={index === active ? highlighted : undefined} data-highlighted={index === active ? "" : undefined} className="picker-option" onPointerMove={() => { setActive(index); }} onMouseDown={(event) => { event.preventDefault(); }} onClick={() => { choose(timezone); }}>
            <span className="picker-option-copy">{label(timezone)}</span>{timezone === value && <span className="picker-check"><Check /></span>}
          </div>)}
        </div>
        {!filtered.length && <p className="picker-empty" role="status">No matching timezones. Try another city.</p>}
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
