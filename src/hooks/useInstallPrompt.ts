import { useEffect, useState } from "react";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

/** Gives a function that opens the browser's install window, or null where the browser does not offer it. */
export const useInstallPrompt = () => {
  const [event, setEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const offer = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallPromptEvent);
    };
    const done = () => setEvent(null);
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", done);
    };
  }, []);

  return event && (async () => {
    await event.prompt();
    setEvent(null);
  });
};
