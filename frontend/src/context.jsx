import { createContext, useContext, useEffect, useState } from "react";

const ThemeContext = createContext(null);
const BlindContext = createContext(null);

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(document.documentElement.classList.contains("dark") ? "dark" : "light");

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("tl-theme", theme);
  }, [theme]);

  const toggle = () => setTheme(theme === "dark" ? "light" : "dark");
  return <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>;
}

export function BlindProvider({ children }) {
  const [blind, setBlind] = useState(localStorage.getItem("tl-blind") === "1");

  useEffect(() => {
    localStorage.setItem("tl-blind", blind ? "1" : "0");
  }, [blind]);

  return <BlindContext.Provider value={{ blind, setBlind }}>{children}</BlindContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
export const useBlind = () => useContext(BlindContext);
