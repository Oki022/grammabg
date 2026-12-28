import { useLanguage } from "@/i18n/LanguageContext";

const Hero = () => {
  const { language, t } = useLanguage();

  return (
    <section id="top" className="page-width pb-8 pt-24 text-center md:pb-10 md:pt-28 lg:pt-32">
      <h1 className="text-balance font-display text-[1.75rem] font-bold leading-[1.12] tracking-tight sm:text-4xl lg:text-5xl">
        {/* The second half stays together when it fits. Chinese has no space after a comma. */}
        {t.hero.h1}{language === "zh" ? "" : " "}<span className="inline-block max-w-full text-balance text-primary">{t.hero.h1Accent}</span>
      </h1>
      <p className="mx-auto mt-4 max-w-2xl text-balance text-base leading-relaxed text-muted-foreground md:text-lg">
        {t.hero.subtitle}
      </p>
    </section>
  );
};

export default Hero;
