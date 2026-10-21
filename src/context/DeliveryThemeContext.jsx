import { createContext, useCallback, useContext, useEffect, useState } from 'react';

const DeliveryThemeContext = createContext(undefined);
const STORAGE_KEY = 'trustnest-delivery-theme';

export function DeliveryThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'light' || stored === 'dark') return stored;
    } catch { /* localStorage may be unavailable in privacy mode */ }
    return 'light';
  });

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, theme); } catch { /* storage is optional */ }
  }, [theme]);

  const setTheme = useCallback((next) => setThemeState(next === 'dark' ? 'dark' : 'light'), []);
  const toggleTheme = useCallback(() => {
    setThemeState((current) => current === 'dark' ? 'light' : 'dark');
  }, []);

  return <DeliveryThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
    {children}
  </DeliveryThemeContext.Provider>;
}

export function useDeliveryTheme() {
  const context = useContext(DeliveryThemeContext);
  if (!context) throw new Error('useDeliveryTheme must be used within DeliveryThemeProvider');
  return context;
}
