import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";

/** daily: the free checks are used up. long, batch: only Pro does this. monthly: the pages of Pro are used up. */
export type LimitKind = "daily" | "long" | "batch" | "monthly";

const LimitDialog = ({ kind, onClose }: { kind: LimitKind | null; onClose: () => void }) => {
  const { isPro } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const d = t.editor.dialogs;

  const seePro = () => {
    onClose();
    // Wait until the dialog gives scrolling back to the page.
    setTimeout(() => {
      const pricing = document.getElementById("pricing");
      if (pricing) pricing.scrollIntoView({ behavior: "smooth" });
      else navigate("/pricing");
    }, 250);
  };

  return (
    <Dialog open={kind !== null} onOpenChange={(open) => !open && onClose()}>
      {kind && (
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="pe-6 text-start text-xl leading-snug">{d[kind].title}</DialogTitle>
            <DialogDescription className="text-start text-base">{d[kind].desc}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2 gap-2 sm:justify-start sm:space-x-0">
            {!isPro && <Button variant="emerald" size="lg" className="px-5" onClick={seePro}>{d.seePro}</Button>}
            <Button variant={isPro ? "outline" : "ghost"} size="lg" className="px-5" onClick={onClose}>{d.close}</Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
};

export default LimitDialog;
