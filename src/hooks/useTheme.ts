import { useCallback, useEffect, useState } from 'react';
import { BRAND } from '../brand';

export type Theme = 'light' | 'dark';

/**
 * Light is the default for everyone; dark only when the person picks it.
 * Only an explicit toggle is saved. (The old `{slug}-theme` key also stored
 * the system preference, so it is ignored and cleared.)
 */
export const THEME_STORAGE_KEY = `${BRAND.slug}-theme-choice`;
const LEGACY_KEY = `${BRAND.slug}-theme`;

function readStored(): Theme | null {
  try {
    localStorage.removeItem(LEGACY_KEY);
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : null;
  } catch {
    return null; // storage blocked (private mode, strict settings)
  }
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => readStored() ?? 'light');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  return { theme, toggleTheme };
}
