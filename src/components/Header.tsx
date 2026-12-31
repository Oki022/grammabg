import { useState, useEffect } from "react";
import { ChartNoAxesColumn, Menu, X, LogOut, User as UserIcon } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import Logo from "./Logo";
import ThemeToggle from "./ThemeToggle";
import LanguageSwitcher from "./LanguageSwitcher";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { homePath, LANGUAGE_CODES, LANGUAGES } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";
 
const Header = () => {
  const [isVisible, setIsVisible] = useState(true);
  const [open, setOpen] = useState(false);
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const home = homePath(language);
  /** Only shows the way. The database itself decides who may read the visits. */
  const isOwner = user?.app_metadata?.is_owner === true;
 
  const links = [
    { href: `${home}#editor`, label: t.nav.editor },
    { href: `${home}#pricing`, label: t.nav.pricing },
    { href: `${home}#faq`, label: t.nav.faq },
    { href: "/contact", label: t.nav.contact },
  ];
 
  useEffect(() => {
    let lastScrollY = window.scrollY;
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      if (currentScrollY < 50) setIsVisible(true);
      else if (currentScrollY > lastScrollY) setIsVisible(false);
      else setIsVisible(true);
      lastScrollY = currentScrollY;
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);
 
  const handleSignOut = async () => {
    await signOut();
    toast.success(t.success.signedOut);
    setOpen(false);
  };
 
  return (
    <header
      className={`fixed top-0 z-40 w-full border-b border-border/60 bg-background/85 backdrop-blur-md transition-transform duration-300 ${
        isVisible || open ? "translate-y-0" : "-translate-y-full"
      }`}
    >
      <div className="page-width flex h-16 items-center lg:h-20 justify-between">
        <Logo />
 
        <nav className="hidden lg:flex items-center gap-4 xl:gap-8">
          {links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="whitespace-nowrap text-[15px] font-medium xl:text-[17px] text-muted-foreground hover:text-foreground transition-smooth"
            >
              {l.label}
            </a>
          ))}
        </nav>
 
        {/* The menu of languages is empty until it opens. Search engines find the same addresses here. */}
        <nav hidden>
          {LANGUAGE_CODES.map((code) => <a key={code} href={homePath(code)} hrefLang={code} lang={code}>{LANGUAGES[code].name}</a>)}
        </nav>

        {/* Desktop */}
        <div className="hidden lg:flex items-center xl:gap-2">
          <LanguageSwitcher />
          <ThemeToggle />
          {user ? (
            <>
              {isOwner && (
                <Button asChild variant="outline" className="me-2 h-11 px-3 text-[15px] xl:text-base">
                  <Link to="/visits"><ChartNoAxesColumn className="h-4 w-4" /> {t.nav.admin}</Link>
                </Button>
              )}
              <Link
                to="/profile"
                aria-label={t.nav.profile}
                title={user.email ?? "Profile"}
                className="h-11 w-11 rounded-full bg-gradient-emerald flex items-center justify-center text-primary-foreground hover:opacity-90 transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <UserIcon className="h-5 w-5" strokeWidth={2.25} />
              </Link>
              <Button variant="ghost" className="h-11 px-2.5 text-[15px] xl:px-3 xl:text-base" onClick={handleSignOut}>
                <LogOut className="h-4 w-4" /> {t.nav.signout}
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" className="h-11 px-2.5 text-[15px] xl:px-4 xl:text-base" onClick={() => navigate("/login")}>
                {t.nav.login}
              </Button>
              <Button variant="emerald" className="h-11 px-3 text-[15px] xl:px-5 xl:text-base" onClick={() => navigate("/register")}>
                {t.nav.signup}
              </Button>
            </>
          )}
        </div>
 
        {/* Mobile: the languages stay visible, because a visitor who cannot read the page looks for them first. */}
        <div className="lg:hidden flex items-center gap-1">
          <LanguageSwitcher />
          <ThemeToggle />
          <button
            aria-label={t.nav.menu}
            aria-expanded={open}
            className="grid h-11 w-11 place-items-center text-foreground"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </div>
 
      {open && (
        <div className="lg:hidden border-t border-border bg-background">
          <div className="page-width py-4 flex flex-col gap-3">
            {links.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="text-base font-medium text-foreground hover:text-primary py-2"
              >
                {l.label}
              </a>
            ))}

            {isOwner && (
              <Button asChild variant="outline" size="sm">
                <Link to="/visits" onClick={() => setOpen(false)}><ChartNoAxesColumn className="h-4 w-4" /> {t.nav.admin}</Link>
              </Button>
            )}

            <div className="flex gap-2 pt-1">
              {user ? (
                <>
                  <Link to="/profile" className="flex-1" onClick={() => setOpen(false)}>
                    <Button variant="outline" size="sm" className="w-full">
                      <UserIcon className="h-4 w-4 me-2" /> {t.nav.profile}
                    </Button>
                  </Link>
                  <Button variant="ghost" size="sm" className="flex-1 text-foreground border border-border" onClick={handleSignOut}>
                    <LogOut className="h-4 w-4 me-2" /> {t.nav.signout}
                  </Button>
                </>
              ) : (
                <>
                  <Link to="/login" className="flex-1" onClick={() => setOpen(false)}>
                    <Button variant="outline" size="sm" className="w-full">{t.nav.login}</Button>
                  </Link>
                  <Link to="/register" className="flex-1" onClick={() => setOpen(false)}>
                    <Button variant="emerald" size="sm" className="w-full">{t.nav.signup}</Button>
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
 
export default Header;