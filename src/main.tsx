import { createRoot } from "react-dom/client";
import { loadFirstLanguage } from "@/i18n/load";
import App from "./App.tsx";
import "./index.css";

loadFirstLanguage().then((first) => createRoot(document.getElementById("root")!).render(<App first={first} />));
