import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import Logo from "@/components/Logo";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useLanguage } from "@/i18n/LanguageContext";

const NotFound = () => {
  const { t } = useLanguage();
  usePageTitle(`${t.notFound.title} | GrammaBG`);

  return (
    <main className="page-glow flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <Logo />
      <h1 className="mt-10 text-3xl font-bold tracking-tight sm:text-4xl">{t.notFound.title}</h1>
      <p className="mt-3 text-lg text-muted-foreground">{t.notFound.body}</p>
      <Button asChild size="lg" className="mt-8">
        <Link to="/">{t.notFound.action}</Link>
      </Button>
    </main>
  );
};

export default NotFound;
