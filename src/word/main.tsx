import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AuthProvider } from "@/hooks/useAuth";
import { LanguageProvider, useLanguage } from "@/i18n/LanguageContext";
import { loadFirstLanguage } from "@/i18n/load";
import { startOffice } from "./office";
import WordPane from "./WordPane";
import "../index.css";

/** The pane beside the document in Microsoft Word. It has no router: Office takes the browser history away. */
const Pane = () => {
  const { t } = useLanguage();
  const [isReady, setIsReady] = useState<boolean | null>(null);
  useEffect(() => { startOffice().then(setIsReady, () => setIsReady(false)); }, []);
  if (isReady === null) return null;
  if (isReady) return <WordPane />;
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="text-lg font-semibold">{t.word.onlyInWord}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t.word.onlyInWordDesc}</p>
      <a className="mt-4 inline-block text-sm font-medium text-primary underline" href="/">grammabg.com</a>
    </main>
  );
};

loadFirstLanguage().then((first) => createRoot(document.getElementById("root")!).render(
  <LanguageProvider first={first}>
    <AuthProvider>
      <Pane />
    </AuthProvider>
  </LanguageProvider>,
));
