import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useInstallPrompt } from "@/hooks/useInstallPrompt";
import { rulePath } from "@/content/rules";
import { useLanguage } from "@/i18n/LanguageContext";
import { askConsentAgain } from "@/lib/consent";
import { PROFILES } from "@/lib/social";
import Logo from "./Logo";

const LINK = "rounded-sm py-2 md:py-0 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const Footer = () => {
  const [open, setOpen] = useState(false);
  const { t } = useLanguage();
  const install = useInstallPrompt();
  const { cookies, terms, privacy } = t.footer.legal;

  return (
    <footer className="border-t border-border">
      <div className="page-width flex flex-col items-center justify-between gap-6 py-10 md:flex-row">
        <div className="flex shrink-0 flex-col items-center gap-2 md:items-start">
          <Logo />
          <p className="text-sm text-muted-foreground">{t.footer.rights}</p>
          <div className="flex gap-x-4 text-sm">
            {PROFILES.map(({ name, url }) => <a key={name} href={url} target="_blank" rel="me noopener" className={LINK}>{name}</a>)}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-sm md:justify-end md:gap-y-3">
          {install && <button type="button" onClick={install} className="font-medium text-primary hover:underline">{t.install}</button>}
          {t.footer.letters && <Link to={t.footer.letters.path} className={LINK}>{t.footer.letters.label}</Link>}
          <Link to={rulePath()} className={LINK}>{t.footer.rules}</Link>
          <Link to="/contact" className={LINK}>{t.footer.contact}</Link>
          <Link to="/terms" className={LINK}>{terms.label}</Link>
          <Link to="/privacy" className={LINK}>{privacy.label}</Link>
          <button type="button" onClick={() => setOpen(true)} className={LINK}>{cookies.label}</button>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-start text-xl">{cookies.title}</DialogTitle>
            <DialogDescription className="text-start">{t.footer.lastUpdated}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {cookies.body.map((p) => <p key={p} className="text-sm leading-relaxed">{p}</p>)}
          </div>
          <Button variant="outline" className="mt-2 w-fit" onClick={() => { setOpen(false); askConsentAgain(); }}>{t.cookies.change}</Button>
        </DialogContent>
      </Dialog>
    </footer>
  );
};

export default Footer;
