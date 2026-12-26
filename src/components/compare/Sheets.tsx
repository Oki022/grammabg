import { HouseLogo, Signature } from "@/components/SampleDrawings";
import type { Language } from "@/i18n/languages";
import { Flip, FlipText } from "./Flip";

/** A sheet of paper stays white in both themes. */
const Paper = ({ className, children }: { className: string; children: React.ReactNode }) => (
  <div className={`flex h-full flex-col bg-white px-[9%] py-[6%] sm:px-[7%] text-[#17231d] ${className}`}>{children}</div>
);

const signature = "mb-6 ml-auto mt-auto h-9 w-28 shrink-0 sm:mb-3 sm:h-12 sm:w-36";

/** A wrong word and its correction in the same place. */
const Fixed = ({ wrong, right }: { wrong: string; right: string }) => (
  <span className="inline-grid text-center align-baseline [&>*]:[grid-area:1/1]">
    <Flip side="before" className="rounded-sm bg-[#fde0de] !text-[#b3261e]">{wrong}</Flip>
    <Flip side="after" className="rounded-sm bg-[#cdf3df] !text-[#0a5f38]">{right}</Flip>
  </span>
);

/** The Bulgarian sample: an offer from a Word file in which only the wrong words change. */
export const OfferSheet = () => (
  <Paper className="text-[clamp(12px,3.55vw,17px)] leading-[1.75] md:text-[clamp(13px,1.25vw,17px)]">
    <div className="flex items-start justify-between">
      <HouseLogo className="h-10 w-12" />
      <p className="font-bold">Оферта № 24</p>
    </div>
    <table className="mt-[6%] w-full border-collapse">
      <tbody>
        {([
          ["Монтаж", "480 €"],
          [<Fixed key="word" wrong="Материяли" right="Материали" />, "215 €"],
          ["Общо", "695 €"],
        ] as const).map(([name, price]) => (
          <tr key={price} className="last:font-bold">
            <td className="border border-[#c5cfc9] px-3 py-1">{name}</td>
            <td className="w-[32%] border border-[#c5cfc9] px-3 py-1 text-right tabular-nums">{price}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <div className="mt-[6%] whitespace-nowrap">
      <p><Fixed wrong="Срока" right="Срокът" /> за изпълнение е десет дни. <Fixed wrong="Аванса" right="Авансът" /></p>
      <p>е 200 €.</p>
      <p><Fixed wrong="Незнам" right="Не знам" /> дали <strong>цената</strong> ще се промени, но</p>
      <p>ще ви се обадя утре.</p>
    </div>
    <Signature className={signature} />
  </Paper>
);

/** The sample of the other languages: a letter that becomes Bulgarian, sentence under sentence. */
export const LetterSheet = ({ from, to, language, dir }: { from: readonly string[]; to: readonly string[]; language: Language; dir: "ltr" | "rtl" }) => (
  <Paper className="text-[clamp(14px,4.2vw,22px)] leading-[1.5] md:text-[clamp(14px,1.5vw,22px)]">
    <div className="space-y-[0.75em] sm:space-y-[1em]">
      {from.map((line, i) => (
        <div key={line} className="grid [&>*]:[grid-area:1/1]">
          <p lang={language} dir={dir}><FlipText text={line} side="before" language={language} /></p>
          <p lang="bg"><FlipText text={to[i]} side="after" language="bg" /></p>
        </div>
      ))}
    </div>
    <Signature className={signature} />
  </Paper>
);
