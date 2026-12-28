import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import LetterToy from "@/components/letter/LetterToy";
import { useLanguage } from "@/i18n/LanguageContext";

const FAQ = () => {
  const { t } = useLanguage();

  return (
    <section id="faq" className="scroll-mt-16 lg:scroll-mt-20 border-t border-border">
      <div className="page-width grid gap-8 py-16 md:grid-cols-[4fr_8fr] md:gap-12 md:py-24">
        <div className="self-start md:sticky md:top-24">
          <h2 className="font-display text-3xl font-bold tracking-tight md:text-4xl">
            {t.faq.title} {t.faq.titleAccent}
          </h2>
          <LetterToy />
        </div>
        <Accordion type="single" collapsible className="w-full">
          {t.faq.items.map((item, i) => (
            <AccordionItem key={item.q} value={`item-${i}`} className="rise">
              <AccordionTrigger className="gap-4 py-5 text-start text-base font-semibold hover:text-primary hover:no-underline md:text-lg">
                {item.q}
              </AccordionTrigger>
              <AccordionContent className="max-w-2xl pb-6 text-base leading-relaxed text-muted-foreground">
                {item.a}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
};

export default FAQ;
