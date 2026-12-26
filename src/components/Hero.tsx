import { useLanguage } from "@/i18n/LanguageContext";

const Hero = () => {
  const { t } = useLanguage();

  return (
    <section id="top" className="page-width pb-8 pt-24 text-center md:pb-10 md:pt-28">
      <h1 className="text-balance font-display text-[2rem] font-bold leading-[1.12] tracking-tight sm:text-4xl lg:text-5xl">
        {t.hero.h1} <span className="text-primary">{t.hero.h1Accent}</span>
      </h1>
      <p className="mx-auto mt-4 max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground md:text-lg">
        {t.hero.subtitle}
      </p>
    </section>
  );
};

export default Hero;
