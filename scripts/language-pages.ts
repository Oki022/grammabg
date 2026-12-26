import type { Plugin } from "vite";
import { homePath, LANGUAGE_CODES, LANGUAGES, type Language } from "../src/i18n/languages";
import { ar } from "../src/i18n/texts/ar";
import { bg } from "../src/i18n/texts/bg";
import { de } from "../src/i18n/texts/de";
import { en } from "../src/i18n/texts/en";
import { ru } from "../src/i18n/texts/ru";
import { tr } from "../src/i18n/texts/tr";
import { uk } from "../src/i18n/texts/uk";
import { zh } from "../src/i18n/texts/zh";

const SITE = "https://grammabg.com";
const TEXTS = { ar, bg, de, en, ru, tr, uk, zh };

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** The home page as a search engine or a chat preview reads it, before any script runs. */
const translatePage = (html: string, language: Language) => {
  const { title, description } = TEXTS[language].meta;
  const address = SITE + homePath(language);
  const replace = (page: string, pattern: RegExp, text: string) => {
    if (!pattern.test(page)) throw new Error(`index.html has no ${pattern}`);
    return page.replace(pattern, () => text);
  };
  let page = replace(html, /<html lang="bg">/, `<html lang="${language}" dir="${LANGUAGES[language].dir}">`);
  page = replace(page, /<title>.*?<\/title>/, `<title>${escape(title)}</title>\n    <link rel="canonical" href="${address}" />`);
  page = replace(page, /<meta property="og:url" content=".*?" \/>/, `<meta property="og:url" content="${address}" />`);
  page = replace(page, /\s*<meta name="keywords" content=".*?" \/>/, "");
  for (const name of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
    page = replace(page, new RegExp(`<meta ${name} content=".*?" />`), `<meta ${name} content="${escape(description)}" />`);
  }
  for (const name of ['property="og:title"', 'name="twitter:title"']) {
    page = replace(page, new RegExp(`<meta ${name} content=".*?" />`), `<meta ${name} content="${escape(title)}" />`);
  }
  return page;
};

/** Every address names all the others, so that a search engine shows each reader the page in their language. */
const sitemap = () => {
  const links = [...LANGUAGE_CODES.map((code) => [code, homePath(code)]), ["x-default", homePath("en")]]
    .map(([code, path]) => `    <xhtml:link rel="alternate" hreflang="${code}" href="${SITE}${path}" />`).join("\n");
  const urls = LANGUAGE_CODES.map((code) => `  <url>\n    <loc>${SITE}${homePath(code)}</loc>\n${links}\n  </url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`;
};

/** Writes the home page of every language (tr/index.html and so on) and the sitemap that connects them. */
export const languagePages = (): Plugin => ({
  name: "language-pages",
  apply: "build",
  enforce: "post",
  generateBundle(_, bundle) {
    const index = bundle["index.html"];
    if (index?.type !== "asset") throw new Error("index.html is missing in the build.");
    for (const code of LANGUAGE_CODES) {
      if (code !== "bg") this.emitFile({ type: "asset", fileName: `${code}/index.html`, source: translatePage(String(index.source), code) });
    }
    this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemap() });
  },
});
