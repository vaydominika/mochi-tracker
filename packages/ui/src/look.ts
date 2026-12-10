import { lookSchema, type Look } from "@mochi/api-contracts";

/** The last signed-in look, kept on this device so the next visit opens in it before settings load. */
const storageKey = "mochi-look";

function paint(look: Look | null) {
  const root = document.documentElement;
  if (look && look.appearance !== "system") { root.dataset.theme = look.appearance; }
  else { delete root.dataset.theme; }
  if (look && !look.showMascot) { root.dataset.mascot = "hidden"; }
  else { delete root.dataset.mascot; }
}

/** Shows the account's synced look, or the default look when signed out. */
export function applyLook(look: Look | null) {
  paint(look ? { showMascot: look.showMascot, appearance: look.appearance } : null);
  try {
    if (look) { localStorage.setItem(storageKey, JSON.stringify({ showMascot: look.showMascot, appearance: look.appearance })); }
    else { localStorage.removeItem(storageKey); }
  } catch { /* Storage may be unavailable; the synced setting still applies once loaded. */ }
}

/** Reapplies the cached look while the account and its settings are still loading. */
export function restoreLook() {
  try {
    const stored = localStorage.getItem(storageKey);
    const parsed = stored ? lookSchema.safeParse(JSON.parse(stored)) : null;
    paint(parsed?.success ? parsed.data : null);
  } catch { paint(null); }
}
