// Light and dark color themes. The colors themselves live in theme.css.
// A person's choice is remembered in this browser; until they choose, the site
// follows their device's light/dark setting.

export const THEME_KEY = "steward-theme";
const META_COLORS = { light: "#315d42", dark: "#16201b" };

export function savedTheme(storage = globalThis.localStorage) {
  try {
    const value = storage?.getItem(THEME_KEY);
    return value === "dark" || value === "light" ? value : null;
  } catch {
    return null; // storage can be blocked (private mode, strict settings)
  }
}

export function systemTheme(media = globalThis.matchMedia) {
  return media?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function startingTheme(storage, media) {
  return savedTheme(storage) ?? systemTheme(media);
}

export function applyTheme(theme, doc = globalThis.document) {
  if (!doc) return;
  doc.documentElement.dataset.theme = theme;
  doc.querySelector('meta[name="theme-color"]')?.setAttribute("content", META_COLORS[theme]);
}

export function saveTheme(theme, storage = globalThis.localStorage) {
  try {
    storage?.setItem(THEME_KEY, theme);
  } catch {
    // the theme still changes for this visit
  }
}

// Called once before the app renders, so the page never flashes the wrong theme.
export function setUpTheme() {
  applyTheme(startingTheme());
  globalThis.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", () => {
    if (!savedTheme()) applyTheme(systemTheme());
  });
}
