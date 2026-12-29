import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import HistoryDrawer from "@/components/HistoryDrawer";
import Account from "@/components/profile/Account";
import Mistakes from "@/components/profile/Mistakes";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { usePageTitle } from "@/hooks/usePageTitle";
import { homePath, LANGUAGES } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";
import { describeItem, loadHistory, type HistoryItem } from "@/lib/history";

const RECENT_TEXTS = 3;

/** Three things, one under the other: the own mistakes, the latest texts and the account. */
const Profile = () => {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { t, language } = useLanguage();
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const isRemoved = useRef(false);
  usePageTitle(`${t.nav.profile} | GrammaBG`);

  useEffect(() => {
    if (!loading && !user) navigate(isRemoved.current ? homePath(language) : "/login", { replace: true });
  }, [user, loading, navigate, language]);

  // Read again when the drawer closes, because the history can be deleted there.
  useEffect(() => {
    if (user && !historyOpen) loadHistory(user.id).then(setItems, () => setItems([]));
  }, [user, historyOpen]);

  if (loading || !user) {
    return <div className="grid min-h-screen place-items-center text-muted-foreground">{t.profile.loading}</div>;
  }

  const meta = user.user_metadata as { display_name?: string; full_name?: string };
  const name = meta.display_name || meta.full_name || user.email?.split("@")[0] || "";
  const openItem = (item: HistoryItem) => navigate(homePath(language), { state: { earlier: item } });

  return (
    <div className="page-glow flex min-h-screen flex-col">
      <Header />
      <main className="page-width flex-1 pb-20 pt-24 lg:pt-32">
        <h1 className="mb-6 break-words text-3xl font-bold tracking-tight md:text-4xl">{t.profile.hello.replace("{name}", () => name)}</h1>
        {items ? <Mistakes items={items} /> : <div className="h-[430px] rounded-2xl border border-border bg-card" />}

        {!!items?.length && (
          <Section title={t.profile.recent}>
            <ul className="-mx-3">
              {items.slice(0, RECENT_TEXTS).map((item) => {
                const { Icon, label } = describeItem(item, t);
                return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => openItem(item)}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-start text-lg transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span dir="auto" className="min-w-0 flex-1 truncate">{item.title ?? item.corrected}</span>
                    <span className="shrink-0 text-sm font-medium">{label}</span>
                    <span className="shrink-0 text-sm text-muted-foreground">
                      {new Date(item.createdAt).toLocaleDateString(LANGUAGES[language].locale, { day: "numeric", month: "short" })}
                    </span>
                  </button>
                </li>
                );
              })}
            </ul>
            {items.length > RECENT_TEXTS && <Button variant="outline" className="mt-4" onClick={() => setHistoryOpen(true)}>{t.profile.seeAll}</Button>}
          </Section>
        )}

        <Section title={t.profile.account}><Account name={name} onRemoved={() => { isRemoved.current = true; }} /></Section>
      </main>
      <Footer />
      <HistoryDrawer open={historyOpen} onOpenChange={setHistoryOpen} onSelect={openItem} />
    </div>
  );
};

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-14 grid gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)]">
    <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
    <div className="min-w-0">{children}</div>
  </section>
);

export default Profile;
