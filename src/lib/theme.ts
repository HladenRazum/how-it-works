/** Where the chosen theme ("light" or "dark") is saved in localStorage. */
export const THEME_KEY = "hiw:theme";

/**
 * Runs in the page's <head>, before anything is drawn, so a saved theme never flashes the wrong colours.
 * It is a string because the browser must run it before React loads.
 */
export const APPLY_SAVED_THEME = `try {
  var theme = localStorage.getItem("${THEME_KEY}");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch (e) {}`;
