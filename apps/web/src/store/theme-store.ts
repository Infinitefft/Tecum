import { create } from 'zustand';

export type ThemePreference = 'light' | 'dark' | 'system';

export function parseThemePreference(value: unknown): ThemePreference {
  return value === 'dark' || value === 'system' ? value : 'light';
}

function readPreference(): ThemePreference {
  try {
    return parseThemePreference(localStorage.getItem('tecum.theme'));
  } catch {
    return 'light';
  }
}

export function resolveTheme(preference: ThemePreference, systemDark: boolean) {
  return preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;
}

export const useThemeStore = create<{
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
}>()((set) => ({
  preference: readPreference(),
  setPreference: (preference) => {
    try {
      localStorage.setItem('tecum.theme', preference);
    } catch {
      /* Storage can be unavailable; the current page still changes appearance. */
    }
    set({ preference });
  },
}));

let cleanup: (() => void) | undefined;

export function initializeTheme() {
  if (cleanup) return cleanup;
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    const theme = resolveTheme(useThemeStore.getState().preference, media.matches);
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    root.style.backgroundColor = theme === 'dark' ? '#171717' : '#ffffff';
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'dark' ? '#171717' : '#ffffff');
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === 'tecum.theme' || event.key === null) {
      useThemeStore.setState({ preference: readPreference() });
    }
  };
  const unsubscribe = useThemeStore.subscribe(apply);
  media.addEventListener('change', apply);
  window.addEventListener('storage', onStorage);
  apply();
  cleanup = () => {
    unsubscribe();
    media.removeEventListener('change', apply);
    window.removeEventListener('storage', onStorage);
    cleanup = undefined;
  };
  return cleanup;
}

if (import.meta.hot) import.meta.hot.dispose(() => cleanup?.());
