export type ThemeName = 'dark' | 'light';

export function currentTheme(): ThemeName {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

export function setTheme(t: ThemeName) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#1b1d22' : '#ffffff');
  try {
    localStorage.setItem('cs-theme', t);
  } catch {
    /* storage unavailable */
  }
}
