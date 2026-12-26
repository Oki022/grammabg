import { useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import Header from "@/components/Header";
import Hero from "@/components/Hero";
import Editor from "@/components/Editor";
import DocumentCompare from "@/components/DocumentCompare";
import Pricing from "@/components/Pricing";
import FAQ from "@/components/FAQ";
import Footer from "@/components/Footer";

const Index = () => {
  const { refreshUser } = useAuth();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("success") === "true") {
      setTimeout(() => {
        refreshUser();
        window.history.replaceState({}, "", "/");
      }, 2000);
    }
    // Runs once: it only reads the address Stripe sent the user back to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const uploadFile = () => {
    document.getElementById("editor")?.scrollIntoView({ behavior: "smooth" });
    document.getElementById("file-input")?.click();
  };

  return (
    <div className="page-glow min-h-screen">
      <Header />
      <main>
        <Hero />
        <Editor />
        <DocumentCompare onUpload={uploadFile} />
        <Pricing />
        <FAQ />
      </main>
      <Footer />
    </div>
  );
};

export default Index;
