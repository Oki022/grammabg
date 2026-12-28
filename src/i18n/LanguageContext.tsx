import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { DirectionProvider } from "@radix-ui/react-direction";
import { LANGUAGES, plural, type Language, type Plural } from "./languages";
import { loadLanguage, saveLanguage, type LoadedLanguage } from "./load";
import type { Texts } from "./texts/bg";

interface LanguageContextType {
  language: Language;
  setLanguage: (language: Language) => void;
  t: Texts;
  /** Fills a number into a text that depends on it. */
  count: (forms: Plural, n: number) => string;
}

const LanguageContext = createContext<LanguageContextType | null>(null);

export function LanguageProvider({ first, children }: { first: LoadedLanguage; children: ReactNode }) {
  const [{ language, t }, setLoaded] = useState(first);
  const { dir } = LANGUAGES[language];

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
  }, [language, dir]);

  const setLanguage = async (next: Language) => {
    try {
      setLoaded(await loadLanguage(next));
      saveLanguage(next);
    } catch {
      // The file did not arrive. The page stays as it is and the menu can be used again.
    }
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, count: (forms, n) => plural(forms, n, language) }}>
      <DirectionProvider dir={dir}>{children}</DirectionProvider>
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
