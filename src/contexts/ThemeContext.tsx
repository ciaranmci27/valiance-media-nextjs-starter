'use client';

import React, { createContext, useContext, useSyncExternalStore } from 'react';
import { lightTheme, darkTheme, ThemeMode, ThemeColors } from '@/styles/themes';

interface ThemeContextType {
  colors: ThemeColors;
  mode: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}

/**
 * Suppress every CSS transition for one frame so the theme flip is instant.
 * Without this, elements with large color deltas between themes (e.g. a
 * surface going #FFFFFF → #0A0A0A) animate via their `transition-colors`
 * rule and visibly fade. We restore transitions immediately after, so
 * hover/focus animations still work normally.
 */
function flipThemeWithoutAnimation() {
  const css = document.createElement('style');
  css.appendChild(
    document.createTextNode(
      '*,*::before,*::after{transition:none !important}'
    )
  );
  document.head.appendChild(css);
  // Force a reflow so the no-transition rule is committed before the theme flips.
  void window.getComputedStyle(document.body);
  // Remove on next tick — by then the theme attribute change has been painted.
  // `Element.remove()` (vs `parent.removeChild`) is a no-op if the node has
  // already been detached, so this can't throw if some other code removed
  // our style element first.
  window.setTimeout(() => {
    css.remove();
  }, 1);
}

function subscribe(onChange: () => void) {
  document.addEventListener('themechange', onChange);
  return () => document.removeEventListener('themechange', onChange);
}

function currentTheme(): ThemeMode {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Match server markup during hydration, then use the theme applied before paint.
  const mode = useSyncExternalStore<ThemeMode>(subscribe, currentTheme, () => 'light');

  const setTheme = (theme: ThemeMode) => {
    flipThemeWithoutAnimation();
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.dataset.theme = theme;
    document.dispatchEvent(new Event('themechange'));
    try {
      document.cookie = `theme=${theme}; path=/; max-age=31536000; samesite=lax`;
    } catch {
      // Cookies are optional. The current page can still switch themes.
    }
  };
  const toggleTheme = () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark');

  const colors = mode === 'light' ? lightTheme : darkTheme;

  return (
    <ThemeContext.Provider value={{ colors, mode, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}