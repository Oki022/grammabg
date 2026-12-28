/**
 * Signs that a message only pretends to come from an office, a bank or a courier. They are read from the message
 * in the browser, without opening any link. Finding none never proves that a message is real.
 */

export type ScamSign =
  /** The text of the link names another site than the one it opens. */
  | { kind: "hidden"; shown: string; host: string }
  /** The message names an institution, but the link or the address belongs to somebody else. */
  | { kind: "imitates"; host: string; official: string }
  /** An address made of look-alike letters or of bare numbers. */
  | { kind: "disguised"; host: string }
  | { kind: "freeMail"; address: string; official?: string }
  | { kind: "short"; host: string };

export interface Link {
  /** The words of the link, when it was pasted from an e-mail. */
  text: string;
  host: string;
}

/** Whose name is misused most. "name" is searched in the message, "label" in the addresses. */
const INSTITUTIONS: { name: RegExp; label: RegExp; sites: string[] }[] = [
  { name: /НАП|Национална(?:та)? агенция за приходите/, label: /^(nap|nra)$/, sites: ["nra.bg", "nap.bg"] },
  { name: /НОИ|Национал(?:ен|ния[т]?) осигурителен институт/, label: /^(noi|nssi)$/, sites: ["noi.bg", "nssi.bg"] },
  { name: /МВР|КАТ|Пътна полиция|Министерство(?:то)? на вътрешните работи/, label: /^(mvr|kat)$/, sites: ["mvr.bg", "egov.bg"] },
  { name: /БГ ?ТОЛ|BGTOLL|Агенция „?Пътна инфраструктура|Български пътен/i, label: /^(bgtoll|api)$/, sites: ["bgtoll.bg", "api.bg"] },
  { name: /НЗОК|здравноосигурителна каса/, label: /^(nhif|nzok)$/, sites: ["nhif.bg"] },
  { name: /електронно(?:то)? управление/i, label: /^(egov|government|gov)$/, sites: ["egov.bg", "government.bg"] },
  { name: /Български(?:те)? пощи/i, label: /^(bgpost|bgposts|bulgarianposts?)$/, sites: ["bgpost.bg"] },
  { name: /Еконт|Econt/i, label: /^econt$/, sites: ["econt.com", "econt.bg"] },
  { name: /Спиди|Speedy/, label: /^speedy$/, sites: ["speedy.bg"] },
  { name: /Банка ДСК|DSK/, label: /^(dsk|dskbank|dskdirect)$/, sites: ["dskbank.bg", "dskdirect.bg"] },
  { name: /УниКредит|UniCredit/i, label: /^(unicredit|unicreditbulbank|bulbank)$/, sites: ["unicreditbulbank.bg", "unicreditgroup.eu"] },
  { name: /Пощенска банка|Postbank/i, label: /^postbank$/, sites: ["postbank.bg"] },
  { name: /ОББ|UBB/, label: /^ubb$/, sites: ["ubb.bg"] },
  { name: /Fibank|Първа инвестиционна банка/i, label: /^(fibank|fib)$/, sites: ["fibank.bg", "fibank.com"] },
];
const OFFICE = /община|министерство|агенция|полиция|прокуратура|съдебен изпълнител|районен съд|банка/i;

const FREE_MAIL = /^(gmail|googlemail|yahoo|hotmail|outlook|live|icloud|abv|mail|dir|proton|protonmail|gmx|aol|yandex)\.[a-z.]+$/;
const SHORTENERS = new Set(["bit.ly", "tinyurl.com", "t.ly", "is.gd", "cutt.ly", "rb.gy", "ow.ly", "goo.su", "shorturl.at", "rebrand.ly", "s.id", "tiny.cc", "qrco.de"]);
/** Sites that offices link to as well. */
const COMMON = new Set(["facebook.com", "google.com", "youtube.com", "instagram.com", "linkedin.com", "apple.com", "microsoft.com", "viber.com", "europa.eu"]);
const ENDINGS = "bg|com|net|org|info|eu|app|dev|xyz|top|site|online|shop|store|link|click|ru|cn|io|me|co|live|icu|vip|cc|club|pro|biz|life|page|web|ly|gd|gy|su|tk|ml|ga|cf";
const WEB = new RegExp(String.raw`(?<![\p{L}\d@.-])(?:https?:\/\/[^\s<>"'„“”()]+|(?:[\p{L}\d-]+\.)+(?:${ENDINGS})(?![\p{L}\d-])(?!\.[\p{L}\d]))`, "giu");
const MAIL = /[\p{L}\d._%+-]+@((?:[\p{L}\d-]+\.)+[a-z]{2,})/giu;

/** The host as it is written. URL would turn look-alike letters into "xn--…", which nobody recognises. */
const hostOf = (address: string) =>
  address.replace(/^[a-z]+:\/\//i, "").split(/[/?#]/)[0].split("@").pop()!.replace(/:\d+$/, "").replace(/^www\./i, "").replace(/\.+$/, "").toLowerCase();

const belongsTo = (host: string, site: string) => host === site || host.endsWith(`.${site}`);
const isDisguised = (host: string) =>
  /(^|\.)xn--/.test(host) || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.split(".").some((label) => /[a-z]/.test(label) && /\P{ASCII}/u.test(label))
  // "нап.com": Cyrillic letters before a Latin ending. Real Cyrillic addresses end in .бг.
  || (/[а-я]/.test(host) && /\.[a-z]+$/.test(host));

/** Outlook puts its own address in front of every link. */
const unwrap = (address: string) => {
  try {
    const url = new URL(address);
    return url.hostname.endsWith("safelinks.protection.outlook.com") ? url.searchParams.get("url") ?? address : address;
  } catch {
    return address;
  }
};

/** The links of a pasted e-mail. Their real addresses are not in its text. */
export const linksIn = (html: string): Link[] =>
  [...new DOMParser().parseFromString(html, "text/html").querySelectorAll("a[href]")]
    .map((link) => ({ text: link.textContent?.trim() ?? "", address: unwrap(link.getAttribute("href") ?? "") }))
    .filter(({ address }) => /^https?:/i.test(address))
    .map(({ text, address }) => ({ text, host: hostOf(address) }));

export const findScamSigns = (message: string, links: Link[] = []): ScamSign[] => {
  const named = INSTITUTIONS.filter(({ name }) => new RegExp(`(?<![\\p{L}\\d])(?:${name.source})(?![\\p{L}\\d])`, `${name.flags}u`).test(message));
  const signs: ScamSign[] = [];
  const seen = new Set<string>();
  const add = (key: string, sign: ScamSign) => {
    if (!seen.has(key)) signs.push(sign);
    seen.add(key);
  };

  const checkHost = (host: string) => {
    if (isDisguised(host)) return add(host, { kind: "disguised", host });
    if (SHORTENERS.has(host)) return add(host, { kind: "short", host });
    if (INSTITUTIONS.some(({ sites }) => sites.some((site) => belongsTo(host, site)))) return;
    if ([...COMMON].some((site) => belongsTo(host, site))) return;
    // "nra-bg.web.app" carries the name of the agency, but belongs to somebody else.
    const words = host.split(/[.-]/);
    const copied = INSTITUTIONS.find(({ label }) => words.some((word) => label.test(word)));
    // Municipalities and firms have their own .bg sites, so those are not suspicious by themselves.
    const owner = copied ?? (host.endsWith(".bg") ? undefined : named[0]);
    if (owner) add(host, { kind: "imitates", host, official: owner.sites[0] });
  };

  for (const { text, host } of links) {
    const [shown] = text.match(WEB) ?? [];
    const promised = shown && hostOf(shown);
    if (promised && promised !== host && !belongsTo(host, promised) && !belongsTo(promised, host)) add(host, { kind: "hidden", shown: promised, host });
    else checkHost(host);
  }
  for (const [address] of message.matchAll(WEB)) checkHost(hostOf(address));
  for (const [address, domain] of message.matchAll(MAIL)) {
    const host = domain.toLowerCase();
    if (!FREE_MAIL.test(host)) checkHost(host);
    // An office may name the address of a citizen, so only the sender of the message counts.
    else if ((named.length || OFFICE.test(message)) && /(^|\n)\s*(от|from|подател|sender)\s*:[^\n]*$/i.test(message.slice(0, message.indexOf(address)))) {
      add(address, { kind: "freeMail", address, official: named[0]?.sites[0] });
    }
  }
  return signs;
};
