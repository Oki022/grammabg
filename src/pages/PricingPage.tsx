import Footer from "@/components/Footer";
import Header from "@/components/Header";
import Pricing from "@/components/Pricing";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useLanguage } from "@/i18n/LanguageContext";

const PricingPage = () => {
  const { t } = useLanguage();
  usePageTitle(t.meta.pricing.title, t.meta.pricing.description);

  return (
  <div className="flex min-h-screen flex-col">
    <Header />
    <main className="flex-1 pt-16">
      <Pricing heading="h1" />
    </main>
    <Footer />
  </div>
  );
};

export default PricingPage;
