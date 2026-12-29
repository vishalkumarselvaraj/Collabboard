const KEY = 'collabboard-theme';
const system = () => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

export const currentTheme = () => document.documentElement.dataset.theme;
export function applyTheme(theme = saved() ?? system()) {
  document.documentElement.dataset.theme = theme;
}
export function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try { localStorage.setItem(KEY, next); } catch { /* private mode: the choice lasts until reload */ }
  return next;
}
