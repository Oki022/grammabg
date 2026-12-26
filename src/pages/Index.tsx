import { useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import Header from "@/components/Header";
import Hero from "@/components/Hero";
import Editor from "@/components/Editor";
import CompareSection from "@/components/compare/CompareSection";
import Pricing from "@/components/Pricing";
import FAQ from "@/components/FAQ";
import Footer from "@/components/Footer";

const Index = () => {
  const { refreshUser } = useAuth();
  const { t } = useLanguage();

  useEffect(() => {
    document.title = t.meta.title;
    document.querySelector("meta[name=description]")?.setAttribute("content", t.meta.description);
  }, [t]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("success") === "true") {
      setTimeout(() => {
        refreshUser();
        window.history.replaceState({}, "", window.location.pathname);
      }, 2000);
    }
    // Runs once: it only reads the address Stripe sent the user back to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="page-glow min-h-screen">
      <Header />
      <main>
        <Hero />
        <Editor />
        <CompareSection onSample={() => window.dispatchEvent(new Event("grammabg:sample"))} />
        <Pricing />
        <FAQ />
      </main>
      <Footer />
    </div>
  );
};

export default Index;
