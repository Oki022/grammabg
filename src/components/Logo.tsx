import { Link } from "react-router-dom";
import { homePath } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";

const Logo = () => (
  <Link to={homePath(useLanguage().language)} dir="ltr" className="flex items-center" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
    <img src="/logo.png" width={44} height={44} className="mr-2.5 h-11 w-auto xl:h-[52px]" alt="" />
    <span className="font-brand text-xl font-bold xl:text-2xl tracking-tight text-foreground">
      Gramma<span className="text-primary">BG</span>
    </span>
  </Link>
);

export default Logo;
