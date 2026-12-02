import { useState } from "react";
import { applyTheme, saveTheme } from "../theme.js";

// Switches between the light and dark themes and remembers the choice.
export default function ThemeToggle() {
  const [theme, setTheme] = useState(
    () => document.documentElement.dataset.theme || "light",
  );
  const dark = theme === "dark";
  function toggle() {
    const next = dark ? "light" : "dark";
    applyTheme(next);
    saveTheme(next);
    setTheme(next);
  }
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-pressed={dark}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={toggle}
    >
      <span aria-hidden="true">{dark ? "☀" : "☾"}</span> Dark mode
    </button>
  );
}
