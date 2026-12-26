/** Google Analytics loads only after the visitor agrees, as the privacy page promises. */
const STORAGE_KEY = "grammabg-cookie-consent";
const CHANGE_EVENT = "grammabg-consent-reset";
const GA_ID = "G-C4QP042ML4";

type Consent = "accepted" | "declined" | null;

/** Also reads the answers saved by the previous banner. */
export const readConsent = (): Consent => {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return null;
  if (stored === "accepted" || stored === "accepted-all") return "accepted";
  if (stored === "declined") return "declined";
  try {
    return JSON.parse(stored).analytics ? "accepted" : "declined";
  } catch {
    return null;
  }
};

let loaded = false;

export const loadAnalytics = () => {
  if (loaded || import.meta.env.DEV) return;
  loaded = true;
  const w = window as unknown as { dataLayer: unknown[]; gtag: (...args: unknown[]) => void };
  w.dataLayer = w.dataLayer || [];
  w.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer.push(arguments);
  };
  w.gtag("js", new Date());
  w.gtag("config", GA_ID);
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.appendChild(script);
};

const removeAnalyticsCookies = () => {
  const domain = window.location.hostname.replace(/^www\./, "");
  for (const name of document.cookie.split("; ").map((c) => c.split("=")[0]).filter((n) => n.startsWith("_ga"))) {
    document.cookie = `${name}=; Max-Age=0; path=/`;
    document.cookie = `${name}=; Max-Age=0; path=/; domain=.${domain}`;
  }
};

export const saveConsent = (value: "accepted" | "declined") => {
  localStorage.setItem(STORAGE_KEY, value);
  if (value === "accepted") loadAnalytics();
  else removeAnalyticsCookies();
};

/** Forgets the answer and asks again. An already loaded script stops with the reload. */
export const askConsentAgain = () => {
  localStorage.removeItem(STORAGE_KEY);
  if (loaded) window.location.reload();
  else window.dispatchEvent(new Event(CHANGE_EVENT));
};

export const onConsentReset = (listener: () => void) => {
  window.addEventListener(CHANGE_EVENT, listener);
  return () => window.removeEventListener(CHANGE_EVENT, listener);
};
