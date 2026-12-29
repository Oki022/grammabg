import { useEffect } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { usePageTitle } from "@/hooks/usePageTitle";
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

  usePageTitle(t.meta.title, t.meta.description);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // A sign-up with Google that was refused comes back here with the reason in the address.
    if (params.has("error")) {
      toast.error(params.get("error_description")?.includes("too_many_accounts") ? t.errors.tooManyAccounts : t.errors.generic);
      window.history.replaceState({}, "", window.location.pathname);
    }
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
