import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { formatPrice } from "@/lib/plans";

export type LimitKind = "history" | "pdf" | "word" | "text" | "anon" | "anonWord" | "textCredits" | "wordCredits" | "pdfCredits";

const CREDIT_PACKS = {
  textCredits: { type: "extra_text_credits", price: 1.99 },
  wordCredits: { type: "extra_word_credits", price: 2.99 },
  pdfCredits: { type: "extra_pdf_credits", price: 3.99 },
} as const;

const isPack = (kind: LimitKind): kind is keyof typeof CREDIT_PACKS => kind in CREDIT_PACKS;

/** One dialog for every "you need an account, Pro or more credits" moment. */
const LimitDialog = ({ kind, onClose }: { kind: LimitKind | null; onClose: () => void }) => {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const [buying, setBuying] = useState(false);
  const d = t.editor.dialogs;

  const buy = async (type: string) => {
    setBuying(true);
    try {
      const { data, error } = await supabase.functions.invoke("buy-credits", { body: { type } });
      if (error || data?.error || !data?.url) throw error ?? new Error(data?.error);
      window.location.href = data.url;
    } catch {
      toast.error(t.pricing.checkoutError);
      setBuying(false);
    }
  };

  const goTo = (path: string) => {
    onClose();
    navigate(path);
  };

  const seePro = () => {
    onClose();
    // Wait until the dialog gives scrolling back to the page.
    setTimeout(() => document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth" }), 250);
  };

  const needsAccount = kind === "anon" || kind === "anonWord";
  const pack = kind && isPack(kind) ? CREDIT_PACKS[kind] : null;

  return (
    <Dialog open={kind !== null} onOpenChange={(open) => !open && onClose()}>
      {kind && (
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="pr-6 text-left text-xl leading-snug">{d[kind].title}</DialogTitle>
            <DialogDescription className="text-left text-base">
              {pack ? d[kind].desc.replace("{price}", formatPrice(pack.price, language)) : d[kind].desc}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2 gap-2 sm:justify-start sm:space-x-0">
            {pack ? (
              <Button variant="emerald" size="lg" className="px-5" disabled={buying} onClick={() => buy(pack.type)}>
                {buying ? d.redirecting : (d[kind] as { cta: string }).cta}
              </Button>
            ) : needsAccount ? (
              <>
                <Button variant="emerald" size="lg" className="px-5" onClick={() => goTo("/register")}>{d.createAccount}</Button>
                <Button variant="outline" size="lg" className="px-5" onClick={() => goTo("/login")}>{d.signIn}</Button>
              </>
            ) : (
              <Button variant="emerald" size="lg" className="px-5" onClick={seePro}>{d.seePro}</Button>
            )}
            {!needsAccount && (
              <Button variant="ghost" size="lg" className="px-5" onClick={onClose}>{d.close}</Button>
            )}
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
};

export default LimitDialog;
