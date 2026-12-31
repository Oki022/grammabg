import fs from "node:fs";
import type { Plugin } from "vite";
import { BASICS, BULGARIAN, LETTER_IDS, LETTERS, lettersPath, type LetterId, type LetterTexts } from "../src/content/letters";
import { relatedTo, RULES, RULES_TEXT, rulePath, type Rule } from "../src/content/rules";
import { homePath, LANGUAGE_CODES, LANGUAGES, type Language } from "../src/i18n/languages";
import { ar } from "../src/i18n/texts/ar";
import { bg, type Texts } from "../src/i18n/texts/bg";
import { de } from "../src/i18n/texts/de";
import { en } from "../src/i18n/texts/en";
import { ru } from "../src/i18n/texts/ru";
import { tr } from "../src/i18n/texts/tr";
import { uk } from "../src/i18n/texts/uk";
import { zh } from "../src/i18n/texts/zh";
import { PROFILES } from "../src/lib/social";

const SITE = "https://grammabg.com";
const TEXTS: Record<Language, Texts> = { ar, bg, de, en, ru, tr, uk, zh };
/** Pages with one address for all languages. Search engines get them in Bulgarian. */
const SINGLE_PAGES = {
  pricing: bg.meta.pricing,
  terms: { title: bg.meta.terms, description: undefined },
  privacy: { title: bg.meta.privacy, description: undefined },
};

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const replace = (page: string, pattern: RegExp, text: string) => {
  if (!pattern.test(page)) throw new Error(`index.html has no ${pattern}`);
  return page.replace(pattern, () => text);
};

const setMeta = (page: string, names: string[], text: string) =>
  names.reduce((out, name) => replace(out, new RegExp(`<meta ${name} content=".*?" />`), `<meta ${name} content="${escape(text)}" />`), page);

const setTitle = (page: string, title: string, headTags: string) =>
  setMeta(
    replace(page, /<title>.*?<\/title>/, `<title>${escape(title)}</title>\n    ${headTags}`),
    ['property="og:title"', 'name="twitter:title"'], title,
  );

const setDescription = (page: string, description: string) =>
  setMeta(page, ['name="description"', 'property="og:description"', 'name="twitter:description"'], description);

const setAddress = (page: string, title: string, address: string) =>
  setMeta(setTitle(page, title, `<link rel="canonical" href="${address}" />`), ['property="og:url"'], address);

/** Tells a search engine where the page belongs: GrammaBG, the list, the page itself. */
const addTrail = (page: string, steps: [name: string, path: string][]) => {
  const trail = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: steps.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + path })),
  };
  return replace(page, /<\/head>/, `<script type="application/ld+json">${JSON.stringify(trail).replace(/</g, "\\u003c")}</script>\n  </head>`);
};

/**
 * The words of the home page, there before any script runs. Search engines, assistants and slow phones read them at once,
 * then the page itself takes their place. The first lines stand exactly where the page puts them.
 */
const firstView = (language: Language) => {
  const t = TEXTS[language];
  const h2 = (text: string) => `<h2 class="font-display text-3xl font-bold tracking-tight">${escape(text)}</h2>`;
  const item = (title: string, text: string) =>
    `<h3 class="mt-6 text-lg font-semibold">${escape(title)}</h3><p class="mt-1 text-muted-foreground">${escape(text)}</p>`;
  const { free, pro } = t.pricing.plans;
  const links = [
    ...LANGUAGE_CODES.map((code) => [homePath(code), LANGUAGES[code].name]),
    ["/pricing", t.nav.pricing], [rulePath(), t.footer.rules], ...(t.footer.letters ? [[t.footer.letters.path, t.footer.letters.label]] : []), ["/terms", t.footer.legal.terms.label], ["/privacy", t.footer.legal.privacy.label],
    ...PROFILES.map(({ name, url }) => [url, name]),
  ];
  const section = (content: string) => `<section class="page-width py-16">${content}</section>`;
  return `<div class="page-glow min-h-screen"><main>
<div class="page-width pb-8 pt-24 text-center md:pb-10 md:pt-28 lg:pt-32">
<h1 class="text-balance font-display text-[1.75rem] font-bold leading-[1.12] tracking-tight sm:text-4xl lg:text-5xl">${escape(t.hero.h1)}${language === "zh" ? "" : " "}<span class="inline-block max-w-full text-balance text-primary">${escape(t.hero.h1Accent)}</span></h1>
<p class="mx-auto mt-4 max-w-2xl text-balance text-base leading-relaxed text-muted-foreground md:text-lg">${escape(t.hero.subtitle)}</p>
</div>
<div class="page-width"><div class="rounded-2xl border border-border bg-card" style="height:480px"></div></div>
${section(h2(t.document.title) + t.document.facts.map((fact) => item(fact.title, fact.text)).join(""))}
${section(h2(t.pricing.title) + [free, pro].map((plan) => item(plan.name, plan.features.join(". "))).join(""))}
${section(h2(`${t.faq.title} ${t.faq.titleAccent}`) + t.faq.items.map(({ q, a }) => item(q, a)).join(""))}
${section(links.map(([path, name]) => `<a class="me-4" href="${path}">${escape(name)}</a>`).join(" "))}
</main></div>`;
};

/** Takes the prepared words away when this visitor will get another language or another page. The rules are those of src/i18n/load.ts. */
const keepOnlyWhenRight = (language: Language) => `<script>
      (function () {
        var saved = null, wished = (navigator.languages || []).map(function (code) { return code.slice(0, 2).toLowerCase(); });
        try { saved = localStorage.getItem("gramma_lang"); } catch (e) {}
        var right = ${language === "bg" ? 'saved ? saved === "bg" : wished.indexOf("bg") >= 0 || wished[0] === "en"' : "true"};
        if (!right || location.pathname.replace(/(.)\\/$/, "$1") !== "${homePath(language)}") document.getElementById("root").textContent = "";
      })();
    </script>`;

const EMPTY_ROOT = /<div id="root"><\/div>/;

/** The home page as a search engine or a chat preview reads it. */
const homePage = (html: string, language: Language) => {
  const { title, description } = TEXTS[language].meta;
  let page = replace(html, /<html lang="bg">/, `<html lang="${language}" dir="${LANGUAGES[language].dir}">`);
  page = setDescription(setAddress(page, title, SITE + homePath(language)), description);
  page = setMeta(page, ['property="og:image"', 'name="twitter:image"'], `${SITE}/share/${language}.png`);
  return replace(page, EMPTY_ROOT, `<div id="root">${firstView(language)}</div>\n    ${keepOnlyWhenRight(language)}`);
};

const LETTER_LANGUAGES = Object.keys(LETTERS) as Language[];

/** The words of a letter page, there before any script runs. */
const letterView = (language: Language, texts: LetterTexts, id?: LetterId) => {
  const p = (text: string) => `<p class="mt-3 text-lg">${escape(text)}</p>`;
  const h2 = (text: string) => `<h2 class="mt-10 text-2xl font-bold tracking-tight">${escape(text)}</h2>`;
  const h1 = (text: string) => `<h1 class="mt-3 text-balance font-display text-[1.75rem] font-bold leading-[1.12] tracking-tight sm:text-4xl lg:text-5xl">${escape(text)}</h1>`;
  const pairs = (lines: string[], meanings: string[]) => lines.map((line, i) => `<p class="mt-3 font-medium" lang="bg">${escape(line)}</p><p class="text-sm text-muted-foreground">${escape(meanings[i])}</p>`);
  const links = LETTER_IDS.filter((other) => other !== id).map((other) => `<p class="mt-3 text-lg"><a href="${lettersPath(language, other)}">${escape(texts.letters[other].heading)}</a></p>`);
  const letter = id && texts.letters[id];
  const content = letter
    ? [
        `<a class="text-sm font-medium text-primary" href="${lettersPath(language)}">${escape(texts.all)}</a>`, h1(letter.heading), p(letter.intro),
        h2(texts.letterHeading), p(texts.brackets), ...pairs(BULGARIAN[id].lines, letter.lines),
        h2(texts.tips), ...letter.tips.map(p), h2(texts.phrases), ...pairs(BULGARIAN[id].phrases, letter.phrases),
        h2(texts.questions), ...letter.questions.flatMap(({ q, a }) => [`<h3 class="mt-6 text-lg font-semibold">${escape(q)}</h3>`, p(a)]), h2(texts.more), ...links,
      ]
    : [
        h1(texts.heading), p(texts.intro), ...LETTER_IDS.map((other) => `<p class="mt-3 text-lg"><a href="${lettersPath(language, other)}">${escape(texts.letters[other].heading)}</a> ${escape(texts.letters[other].description)}</p>`),
        h2(texts.basics.title), p(texts.basics.text), ...pairs(BASICS, texts.basics.meanings),
      ];
  return `<div class="page-glow min-h-screen"><main class="page-width pb-20 pt-24 md:pt-28 lg:pt-32">\n${content.join("\n")}\n<p class="mt-10"><a href="${homePath(language)}">GrammaBG</a></p>\n</main></div>`;
};

const letterPage = (html: string, language: Language, texts: LetterTexts, id?: LetterId) => {
  const { title, description } = id ? texts.letters[id] : texts;
  let page = replace(html, /<html lang="bg">/, `<html lang="${language}" dir="${LANGUAGES[language].dir}">`);
  page = setDescription(setAddress(page, title, SITE + lettersPath(language, id)), description);
  page = setMeta(page, ['property="og:image"', 'name="twitter:image"'], `${SITE}/share/${language}.png`);
  page = addTrail(page, [["GrammaBG", homePath(language)], [texts.heading, lettersPath(language)!], ...(id ? [[texts.letters[id].heading, lettersPath(language, id)!] as [string, string]] : [])]);
  return replace(page, EMPTY_ROOT, `<div id="root">${letterView(language, texts, id)}</div>`);
};

const RULE_ADDRESSES = [rulePath(), ...RULES.map(({ slug }) => rulePath(slug))];

/** The words of a rule, there before any script runs, like those of the home page. */
const ruleView = (rule?: Rule) => {
  const p = (text: string) => `<p class="mt-3 text-lg">${escape(text)}</p>`;
  const h2 = (text: string) => `<h2 class="mt-10 text-2xl font-bold tracking-tight">${escape(text)}</h2>`;
  const h1 = (text: string) => `<h1 class="mt-3 text-balance font-display text-[1.75rem] font-bold leading-[1.12] tracking-tight sm:text-4xl lg:text-5xl">${escape(text)}</h1>`;
  const linksTo = (rules: Rule[]) => rules.map(({ slug, question }) => `<p class="mt-3 text-lg"><a href="${rulePath(slug)}">${escape(question)}</a></p>`).join("");
  const T = RULES_TEXT;
  const content = rule
    ? [
        `<a class="text-sm font-medium text-primary" href="${rulePath()}">${T.all}</a>`, h1(rule.question), p(rule.answer),
        h2(T.why), ...rule.why.map(p),
        h2(T.check), p(rule.check.text), ...rule.check.examples.map(p),
        h2(T.examples), ...rule.examples.map(({ original, corrected }) => p(`${T.wrong}: ${original} ${T.right}: ${corrected}`)),
        h2(T.exceptions), ...rule.exceptions.map(({ text, example }) => p(`${text} ${example}`)),
        h2(T.questions), ...rule.questions.flatMap(({ q, a }) => [`<h3 class="mt-6 text-lg font-semibold">${escape(q)}</h3>`, p(a)]),
        p(`${T.source}: ${rule.source.text}`), h2(T.more), linksTo(relatedTo(rule)),
      ].join("\n")
    : [h1(T.heading), p(T.intro), ...T.groups.flatMap(({ id, title, text }) => [h2(title), p(text), linksTo(RULES.filter(({ group }) => group === id))])].join("\n");
  return `<div class="page-glow min-h-screen"><main class="page-width pb-20 pt-24 md:pt-28 lg:pt-32">\n${content}\n<p class="mt-10"><a href="/">${T.tryButton}</a></p>\n</main></div>`;
};

const rulePage = (html: string, rule?: Rule) => {
  const { title, description } = rule ?? RULES_TEXT;
  const page = addTrail(
    setDescription(setAddress(html, title, SITE + rulePath(rule?.slug)), description),
    [["GrammaBG", "/"], [RULES_TEXT.heading, rulePath()], ...(rule ? [[rule.question, rulePath(rule.slug)] as [string, string]] : [])],
  );
  return replace(page, EMPTY_ROOT, `<div id="root">${ruleView(rule)}</div>`);
};

/** Every address names all the others, so that a search engine shows each reader the page in their language. */
const sitemap = () => {
  const letters = [undefined, ...LETTER_IDS].flatMap((id) => {
    const links = [...LETTER_LANGUAGES.map((code) => [code, lettersPath(code, id)]), ["x-default", lettersPath("en", id)]]
      .map(([code, path]) => `    <xhtml:link rel="alternate" hreflang="${code}" href="${SITE}${path}" />`).join("\n");
    return LETTER_LANGUAGES.map((code) => `  <url>\n    <loc>${SITE}${lettersPath(code, id)}</loc>\n${links}\n  </url>`);
  });
  const links = [...LANGUAGE_CODES.map((code) => [code, homePath(code)]), ["x-default", homePath("en")]]
    .map(([code, path]) => `    <xhtml:link rel="alternate" hreflang="${code}" href="${SITE}${path}" />`).join("\n");
  const urls = [
    ...LANGUAGE_CODES.map((code) => `  <url>\n    <loc>${SITE}${homePath(code)}</loc>\n${links}\n  </url>`),
    ...[...Object.keys(SINGLE_PAGES).map((name) => `/${name}`), ...RULE_ADDRESSES].map((path) => `  <url>\n    <loc>${SITE}${path}</loc>\n  </url>`),
    ...letters,
  ].join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`;
};

/**
 * Writes one file for every address that a search engine may show, and the sitemap that connects them.
 * app.html opens the pages that belong to one person (sign-in, profile). 404.html is what the server answers
 * for an address that does not exist. Neither is meant for search engines.
 */
export const languagePages = (): Plugin => ({
  name: "language-pages",
  apply: "build",
  enforce: "post",
  generateBundle(_, bundle) {
    const index = bundle["index.html"];
    if (index?.type !== "asset") throw new Error("index.html is missing in the build.");
    const html = String(index.source);
    const emit = (fileName: string, source: string) => this.emitFile({ type: "asset", fileName, source });

    for (const code of LANGUAGE_CODES) {
      if (code !== "bg") emit(`${code}/index.html`, homePage(html, code));
    }
    for (const [name, { title, description }] of Object.entries(SINGLE_PAGES)) {
      const page = setAddress(html, title, `${SITE}/${name}`);
      emit(`${name}.html`, description ? setDescription(page, description) : replace(page, /\s*<meta name="description" content=".*?" \/>/, ""));
    }
    emit("pravila/index.html", rulePage(html));
    for (const rule of RULES) emit(`pravila/${rule.slug}.html`, rulePage(html, rule));
    // An address that the server does not know would answer 404 on the real site only.
    const known = fs.readFileSync("vercel.json", "utf8").split(/[^\w-]+/);
    const serve = (path: string) => {
      const missing = path.split("/").find((part) => part && !known.includes(part));
      if (missing) throw new Error(`${path} has no rewrite in vercel.json.`);
    };
    RULE_ADDRESSES.forEach(serve);
    for (const language of LETTER_LANGUAGES) {
      const texts = LETTERS[language]!;
      if (TEXTS[language].footer.letters?.path !== lettersPath(language)) throw new Error(`The footer in ${language} links to another address than its letters.`);
      for (const id of [undefined, ...LETTER_IDS]) {
        const letter = id && texts.letters[id];
        if (letter && (letter.lines.length !== BULGARIAN[id].lines.length || letter.phrases.length !== BULGARIAN[id].phrases.length)) throw new Error(`${language}/${id}: every Bulgarian line needs its translation.`);
        if (texts.basics.meanings.length !== BASICS.length) throw new Error(`${language}: every line of BASICS needs its meaning.`);
        const path = lettersPath(language, id)!;
        serve(path);
        emit(`${path.slice(1)}.html`, letterPage(html, language, texts, id));
      }
    }
    for (const name of ["app", "404"]) emit(`${name}.html`, setTitle(html, "GrammaBG", '<meta name="robots" content="noindex" />'));
    index.source = homePage(html, "bg");
    emit("sitemap.xml", sitemap());
    // The tests on Azure wait until the live site shows the commit they belong to.
    emit("version.txt", process.env.VERCEL_GIT_COMMIT_SHA ?? "local");
  },
});
