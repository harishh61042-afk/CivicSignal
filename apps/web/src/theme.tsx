import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

type ThemeValue = { theme: 'light'|'dark'; toggle(): void };
const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({children}:{children:ReactNode}) {
  const [theme,setTheme] = useState<'light'|'dark'>(() => {
    const saved = localStorage.getItem('civicsignal-theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('civicsignal-theme', theme);
    const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeColor) themeColor.content = theme === 'dark' ? '#1d1e1c' : '#f6f4ec';
  }, [theme]);
  const value=useMemo(()=>({theme,toggle:()=>setTheme((current)=>current==='light'?'dark':'light')}),[theme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
export function useTheme(){const context=useContext(ThemeContext);if(!context)throw new Error('useTheme must be inside ThemeProvider.');return context;}
