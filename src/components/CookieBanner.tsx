import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";
import { loadAnalytics, onConsentReset, readConsent, saveConsent } from "@/lib/consent";

const CookieBanner = () => {
  const { t } = useLanguage();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const consent = readConsent();
    if (consent === "accepted") loadAnalytics();
    if (consent === null) setVisible(true);
    return onConsentReset(() => setVisible(true));
  }, []);

  if (!visible) return null;

  const answer = (value: "accepted" | "declined") => {
    saveConsent(value);
    setVisible(false);
  };

  return (
    <div
      role="region"
      aria-label={t.footer.legal.cookies.label}
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card shadow-[0_-8px_30px_-16px_rgb(0_0_0/0.25)]"
    >
      <div className="container flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p className="text-sm text-muted-foreground">
          {t.cookies.text}{" "}
          <Link to="/privacy" className="font-medium text-foreground underline underline-offset-2 hover:text-primary">{t.cookies.more}</Link>
        </p>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => answer("declined")}>{t.cookies.decline}</Button>
          <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => answer("accepted")}>{t.cookies.accept}</Button>
        </div>
      </div>
    </div>
  );
};

export default CookieBanner;
