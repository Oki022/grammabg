import Footer from "@/components/Footer";
import Header from "@/components/Header";
import Pricing from "@/components/Pricing";

const PricingPage = () => (
  <div className="flex min-h-screen flex-col">
    <Header />
    <main className="flex-1 pt-16">
      <Pricing />
    </main>
    <Footer />
  </div>
);

export default PricingPage;
