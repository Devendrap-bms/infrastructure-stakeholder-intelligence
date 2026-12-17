"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

/** Same codes the backend stores in citizen_feedback.language. */
export type AppLanguage = "en" | "te" | "te-Latn" | "kn" | "kn-Latn";

export const LANGUAGE_OPTIONS: ReadonlyArray<{
  code: AppLanguage;
  label: string;
  hint: string;
}> = [
  { code: "en", label: "English", hint: "English" },
  { code: "te", label: "తెలుగు", hint: "Telugu script" },
  {
    code: "te-Latn",
    label: "Telugu (Roman)",
    hint: "Telugu in English letters",
  },
  { code: "kn", label: "ಕನ್ನಡ", hint: "Kannada script" },
  {
    code: "kn-Latn",
    label: "Kannada (Roman)",
    hint: "Kannada in English letters",
  },
];

const STORAGE_KEY = "isi.language";

function isAppLanguage(value: unknown): value is AppLanguage {
  return LANGUAGE_OPTIONS.some((option) => option.code === value);
}

type LanguageContextValue = {
  language: AppLanguage;
  setLanguage: (language: AppLanguage) => void;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>("en");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (isAppLanguage(stored)) setLanguageState(stored);
    } catch {
      // Storage can be blocked; English stays selected.
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((next: AppLanguage) => {
    setLanguageState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore: the choice still applies for this visit.
    }
  }, []);

  const value = useMemo(
    () => ({ language, setLanguage }),
    [language, setLanguage],
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within LanguageProvider");
  }
  return context;
}