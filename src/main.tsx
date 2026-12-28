import { createRoot } from "react-dom/client";
import { loadFirstLanguage } from "@/i18n/load";
import App from "./App.tsx";
import "./index.css";

/** The pages of the letters load separately. When the visit starts there, the prepared words stay until they are ready. */
const firstPage = /^\/(tr|en|ru|uk)\/./.test(window.location.pathname) ? import("./pages/Letters").catch(() => undefined) : undefined;

Promise.all([loadFirstLanguage(), firstPage]).then(([first]) => createRoot(document.getElementById("root")!).render(<App first={first} />));
