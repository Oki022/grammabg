import { useState } from "react";
import { Check, Globe } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { homePath, LANGUAGE_CODES, LANGUAGES, type Language } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";
import { cn } from "@/lib/utils";

/** The menu of languages. Each one is written the way its readers write it, so they find it on a page they cannot read. */
const LanguageSwitcher = ({ className }: { className?: string }) => {
  const { language, setLanguage, t } = useLanguage();
  const [open, setOpen] = useState(false);

  const choose = (code: Language) => {
    setOpen(false);
    setLanguage(code);
  };

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        aria-label={`${t.nav.language}: ${LANGUAGES[language].name}`}
        className={cn(
          "inline-flex h-11 items-center gap-1.5 rounded-md px-2.5 text-base font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-secondary data-[state=open]:text-foreground",
          className,
        )}
      >
        <Globe className="h-5 w-5" aria-hidden="true" />
        <span>{LANGUAGES[language].short}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[11rem]">
        {LANGUAGE_CODES.map((code) => (
          <DropdownMenuItem key={code} asChild className={cn("min-h-10 cursor-pointer justify-between text-[15px]", code === language && "font-semibold")}>
            <a
              href={homePath(code)}
              lang={code}
              hrefLang={code}
              aria-current={code === language || undefined}
              onClick={(event) => {
                // A new tab opens the address. A plain click changes the language and stays on the page.
                if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                event.preventDefault();
                choose(code);
              }}
            >
              {LANGUAGES[code].name}
              {code === language && <Check className="h-4 w-4 text-primary" aria-hidden="true" />}
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default LanguageSwitcher;
