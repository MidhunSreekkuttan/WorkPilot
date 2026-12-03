import { createContext, useContext, useEffect, useState } from "react";

export const ThemeContext = createContext();

const DEFAULT_UI_PREFS = {
  density: "comfortable", // "comfortable" | "compact"
  defaultView: "/dashboard", // "/dashboard" | "/work-space"
  reducedMotion: false,
  codeFontLigatures: true,
};

const readStoredUiPrefs = () => {
  if (typeof window === "undefined") return DEFAULT_UI_PREFS;
  try {
    const raw = localStorage.getItem("workpilot_ui_prefs");
    if (!raw) return DEFAULT_UI_PREFS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_UI_PREFS,
      ...(parsed && typeof parsed === "object" ? parsed : {}),
    };
  } catch {
    return DEFAULT_UI_PREFS;
  }
};

const ThemeContextProvider = ({ children }) => {
  const [theme, setTheme] = useState(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("theme");
      if (stored) return stored;
    }
    return "dark";
  });

  const [uiPrefs, setUiPrefs] = useState(readStoredUiPrefs);

  useEffect(() => {
    const root = document.documentElement;

    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }

    localStorage.setItem("theme", theme);
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    if (uiPrefs.reducedMotion) {
      root.classList.add("reduce-motion");
    } else {
      root.classList.remove("reduce-motion");
    }
    root.dataset.density = uiPrefs.density || "comfortable";
    root.dataset.ligatures = uiPrefs.codeFontLigatures ? "true" : "false";

    try {
      localStorage.setItem("workpilot_ui_prefs", JSON.stringify(uiPrefs));
    } catch {
      // Ignore storage quota issues
    }
  }, [uiPrefs]);

  const toggleTheme = () =>
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));

  const updateUiPrefs = (patch) =>
    setUiPrefs((prev) => ({ ...prev, ...patch }));

  const resetUiPrefs = () => setUiPrefs(DEFAULT_UI_PREFS);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        setTheme,
        toggleTheme,
        uiPrefs,
        updateUiPrefs,
        resetUiPrefs,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export default ThemeContextProvider;

export const useTheme = () => {
  const context = useContext(ThemeContext);
  return context;
};