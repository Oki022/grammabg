import type { SituationId } from "@/content/situations";
import { readConsent } from "@/lib/consent";

/** Tells the owner that somebody was here and what they did. No name, no text, nothing kept in the browser. */
const VISIT_URL = "https://qpfrckcumebcvwljdxfw.supabase.co/functions/v1/visit";
const MAX_STEPS = 60;
/** Steps that follow each other quickly go together. */
const WAIT_MS = 2000;
/** A browser that leaves for another site often drops the last message, so the time is also sent on the way: after these seconds, then every minute. */
const TELL_AFTER = [5, 10, 20, 40, 60];

export type Action = `ready-${SituationId}` | "text" | "document" | "letter" | "copy" | "download" | "limit" | "failed" | "register" | "checkout" | "message";

const steps: { at: number; what: string }[] = [];
const began = Date.now();
let id = "";
let language = "";
let timer = 0;
let shownMs = 0;
let shownSince = document.visibilityState === "visible" ? Date.now() : 0;

const comesFrom = () => {
  // Facebook often hides where the visitor comes from, but marks its links.
  if (new URLSearchParams(window.location.search).has("fbclid")) return "facebook.com";
  try {
    const { hostname } = new URL(document.referrer);
    return hostname === window.location.hostname ? "" : hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
const source = comesFrom();

const shownSeconds = () => Math.round((shownMs + (shownSince ? Date.now() - shownSince : 0)) / 1000);

const send = () => {
  window.clearTimeout(timer);
  timer = 0;
  if (!id || readConsent() === "declined") return;
  const seconds = shownSeconds();
  const device = window.matchMedia("(pointer: coarse)").matches ? "phone" : "computer";
  navigator.sendBeacon?.(VISIT_URL, JSON.stringify({ id, seconds, device, language, source, steps }));
};

/** Remembers a page or something that was done. The same thing twice in a row is one step. */
const add = (what: string) => {
  if (steps.length >= MAX_STEPS || steps[steps.length - 1]?.what === what) return;
  steps.push({ at: Math.round((Date.now() - began) / 1000), what });
  if (id && !timer) timer = window.setTimeout(send, WAIT_MS);
};

export const visitPage = (path: string, shownIn: string) => {
  language = shownIn;
  add(path);
};
export const visitAction = (action: Action) => add(action);

/** Nothing is sent before this: not from the Word pane, not from automatic browsers. */
export const startVisit = () => {
  if (id || import.meta.env.DEV || navigator.webdriver) return;
  id = crypto.randomUUID();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") { shownSince = Date.now(); return; }
    if (shownSince) shownMs += Date.now() - shownSince;
    shownSince = 0;
    send();
  });
  send();
  let told = 0;
  window.setInterval(() => {
    if (!shownSince || shownSeconds() < (TELL_AFTER[told] ?? (told - TELL_AFTER.length + 2) * 60)) return;
    told++;
    send();
  }, 1000);
};
