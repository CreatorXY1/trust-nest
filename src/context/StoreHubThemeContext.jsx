import { createContext, useCallback, useContext, useEffect, useState } from 'react';

const StoreHubThemeContext = createContext(undefined);
const STORAGE_KEY = 'trustnest-store-hub-theme';

export function StoreHubThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'light' || stored === 'dark') return stored;
    } catch { /* localStorage may be unavailable in privacy mode */ }
    return 'light';
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch { /* Theme still applies for this session */ }
  }, [theme]);

  const setTheme = useCallback((next) => {
    setThemeState(next === 'dark' ? 'dark' : 'light');
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((current) => (current === 'dark' ? 'light' : 'dark'));
  }, []);

  return (
    <StoreHubThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      <div className="store-hub-theme-root" data-theme={theme}>
        {children}
      </div>
    </StoreHubThemeContext.Provider>
  );
}

export function useStoreHubTheme() {
  const context = useContext(StoreHubThemeContext);
  if (!context) throw new Error('useStoreHubTheme must be used within StoreHubThemeProvider');
  return context;
}
