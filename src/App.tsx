import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Index from "./pages/Index.tsx";
import NotFound from "./pages/NotFound.tsx";
import Auth from "./pages/Auth.tsx";
import Profile from "./pages/Profile.tsx";
import Password from "./pages/Password.tsx";
import Contact from "./pages/Contact.tsx";
import { AuthProvider, useAuth } from "./hooks/useAuth.tsx";
import { ThemeProvider } from "./hooks/useTheme.tsx";
import PricingPage from "./pages/PricingPage";
import CookieBanner from "./components/CookieBanner";
import { homePath, LANGUAGE_CODES, languageOfHome } from "@/i18n/languages";
import { LanguageProvider, useLanguage } from "@/i18n/LanguageContext";
import type { LoadedLanguage } from "@/i18n/load";
import { startVisit, visitPage } from "@/lib/visit";
import Privacy from "./pages/Privacy";
import Rules from "./pages/Rules";
import Terms from "./pages/Terms";
import { lazy, Suspense, useEffect } from "react";

/** The letters come with their texts in four languages, so they load only on their own pages. */
const Letters = lazy(() => import("./pages/Letters"));
/** Only the owner of the site ever opens it. */
const Visits = lazy(() => import("./pages/Visits"));

const queryClient = new QueryClient();
const ScrollToTop = () => {
  const { pathname } = useLocation();
  // The home page is one page in every language, so changing the language does not move it.
  const page = languageOfHome(pathname) ? "home" : pathname;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);
  return null;
};

/** Keeps the address of the home page in step with the language: "/" for Bulgarian, "/tr" for Turkish. */
const HomeAddress = () => {
  const { language } = useLanguage();
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const home = homePath(language);
  useEffect(() => {
    if (languageOfHome(pathname) && pathname !== home) navigate(home + search + hash, { replace: true });
  }, [home, pathname, search, hash, navigate]);
  return null;
};

/** Counts the visit without a name. The owner's own visits do not count. */
const VisitCounter = () => {
  const { user, loading } = useAuth();
  const { language } = useLanguage();
  const { pathname } = useLocation();
  useEffect(() => visitPage(pathname, language), [pathname, language]);
  const isVisitor = !loading && user?.app_metadata?.is_owner !== true;
  useEffect(() => { if (isVisitor) startVisit(); }, [isVisitor]);
  return null;
};

const App = ({ first }: { first: LoadedLanguage }) => {
  const isLocal = import.meta.env.DEV;
  const bakimda = false;

  if (bakimda && !isLocal) {
    return (
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', backgroundColor: '#050505', color: 'white', fontFamily: 'sans-serif', textAlign: 'center', padding: '20px' }}>
        <h1 style={{ fontSize: '3rem', marginBottom: '1rem' }}>🚀 Grammabg Hazırlanıyor</h1>
        <p style={{ fontSize: '1.2rem', color: '#888' }}>Şu an içeride efsane özellikler ekliyoruz. Çok yakında buradayız kanka!</p>
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <LanguageProvider first={first}>
          <TooltipProvider>
            <Toaster />
            <Sonner />
            <BrowserRouter>
              <AuthProvider>
                <ScrollToTop />
                <HomeAddress />
                <VisitCounter />
                <Routes>
                  {LANGUAGE_CODES.map((code) => <Route key={code} path={homePath(code)} element={<Index />} />)}
                  <Route path="/pricing" element={<PricingPage />} />
                  <Route path="/auth" element={<Auth mode="signin" />} />
                  <Route path="/login" element={<Auth mode="signin" />} />
                  <Route path="/register" element={<Auth mode="signup" />} />
                  <Route path="/forgot-password" element={<Password mode="forgot" />} />
                  <Route path="/new-password" element={<Password mode="new" />} />
                  <Route path="/profile" element={<Profile />} />
                  <Route path="/visits" element={<Suspense fallback={null}><Visits /></Suspense>} />
                  <Route path="/contact" element={<Contact />} />
                  <Route path="/privacy" element={<Privacy />} />
                  <Route path="/terms" element={<Terms />} />
                  <Route path="/pravila" element={<Rules />} />
                  <Route path="/pravila/:slug" element={<Rules />} />
                  <Route path="/:language/:slug" element={<Suspense fallback={null}><Letters /></Suspense>} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
                <CookieBanner />
              </AuthProvider>
            </BrowserRouter>
          </TooltipProvider>
        </LanguageProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
};

export default App;