"use client";
import { useId, useState } from "react";
import { categoryColors, categoryIcons, categoryDraftSchema, type TaskCategory, type CategoryDraft } from "@mochi/api-contracts";
import { Button } from "./components/button";
import { PreferenceSelect } from "./components/preference-picker";

export const categorySymbols = { home: "⌂", paw: "🐾", heart: "♡", book: "▤", work: "▣", leaf: "♧" } as const;
const emptyCategory: CategoryDraft = { name: "", color: "matcha", icon: "home" };
export function CategoryEditor({ categories, busy, onSave }: { categories: TaskCategory[]; busy: boolean; onSave: (draft: CategoryDraft, current: TaskCategory | null, commandId: string) => Promise<TaskCategory | null> }) {
  const id = useId();
  const [editing, setEditing] = useState<TaskCategory | null>(null);
  const [draft, setDraft] = useState<CategoryDraft>(emptyCategory);
  const [commandId, setCommandId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  return <>
    <div className="category-list" aria-label="Your categories">{categories.length ? categories.map((category) => <button key={category.id} type="button" className={`category-chip category-${category.color}`} disabled={busy} onClick={() => { setEditing(category); setDraft({ name: category.name, color: category.color, icon: category.icon }); setError(""); }} aria-label={`Edit category ${category.name}`}><span aria-hidden="true">{categorySymbols[category.icon]}</span> {category.name}</button>) : <p className="field-help">Create a category to give related tasks a home.</p>}</div>
    <form className="task-editor" onSubmit={(event) => {
      event.preventDefault(); const parsed = categoryDraftSchema.safeParse(draft);
      if (!parsed.success) { setError("Enter a category name up to 60 characters."); return; }
      setError(""); void onSave(parsed.data, editing, commandId).then((category) => { if (category) { setEditing(category); } });
    }}>
      {error && <p className="account-error" role="alert">{error}</p>}
      <fieldset disabled={busy} className="task-fields">
        <div className="account-field"><label htmlFor={`${id}-name`}>Category name</label><input id={`${id}-name`} required maxLength={60} value={draft.name} onChange={(event) => { setDraft({ ...draft, name: event.target.value }); }} /></div>
        <div className="preferences-pair">
          <div className="account-field"><label htmlFor={`${id}-color`}>Colour</label><PreferenceSelect id={`${id}-color`} value={draft.color} onChange={(value) => { setDraft({ ...draft, color: value as CategoryDraft["color"] }); }} disabled={busy} options={categoryColors.map((color) => ({ value: color, label: color[0]!.toUpperCase() + color.slice(1) }))} /></div>
          <div className="account-field"><label htmlFor={`${id}-icon`}>Icon</label><PreferenceSelect id={`${id}-icon`} value={draft.icon} onChange={(value) => { setDraft({ ...draft, icon: value as CategoryDraft["icon"] }); }} disabled={busy} options={categoryIcons.map((icon) => ({ value: icon, label: ({ home: "Home", paw: "Pets", heart: "Health", book: "Learning", work: "Work", leaf: "Personal" })[icon] }))} /></div>
        </div>
        <Button type="submit">{busy ? "Saving…" : editing ? "Save category" : "Add category"}</Button>
        {editing && <Button variant="outline" onClick={() => { setEditing(null); setDraft(emptyCategory); setCommandId(crypto.randomUUID()); }}>New category</Button>}
      </fieldset>
    </form>
  </>;
}
