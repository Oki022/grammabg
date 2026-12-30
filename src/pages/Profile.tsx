import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import Account from "@/components/profile/Account";
import LetterFrame from "@/components/profile/LetterFrame";
import Mistakes from "@/components/profile/Mistakes";
import RecentTexts from "@/components/profile/RecentTexts";
import { useAuth } from "@/hooks/useAuth";
import { usePageTitle } from "@/hooks/usePageTitle";
import { homePath } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";
import { clearHistory, deleteFromHistory, loadHistory, MAX_ITEMS, type HistoryItem } from "@/lib/history";

/** Three things, one under the other: the own mistakes, the latest texts and the account. */
const Profile = () => {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { t, language } = useLanguage();
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [limit, setLimit] = useState(MAX_ITEMS);
  const isRemoved = useRef(false);
  usePageTitle(`${t.nav.profile} | GrammaBG`);

  useEffect(() => {
    if (!loading && !user) navigate(isRemoved.current ? homePath(language) : "/login", { replace: true });
  }, [user, loading, navigate, language]);

  const userId = user?.id;
  const load = useCallback(async (count: number) => {
    setItems(await loadHistory(userId, count));
    setLimit(count);
  }, [userId]);
  useEffect(() => {
    if (userId) load(MAX_ITEMS).catch(() => setItems([]));
  }, [userId, load]);

  // Older texts in the list do not shake up the pile of words.
  const latestIds = items?.slice(0, MAX_ITEMS).map(({ id }) => id).join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const latest = useMemo(() => items?.slice(0, MAX_ITEMS), [latestIds]);

  if (loading || !user) {
    return <div className="grid min-h-screen place-items-center text-muted-foreground">{t.profile.loading}</div>;
  }

  const meta = user.user_metadata as { display_name?: string; full_name?: string };
  const name = meta.display_name || meta.full_name || user.email?.split("@")[0] || "";

  return (
    <div className="page-glow flex min-h-screen flex-col">
      <Header />
      <main className="page-width flex-1 pb-20 pt-24 lg:pt-32">
        <h1 className="mb-6 break-words text-3xl font-bold tracking-tight md:text-4xl">{t.profile.hello.replace("{name}", () => name)}</h1>
        {user.app_metadata?.is_owner === true && <p className="-mt-3 mb-6"><Link to="/visits" className="font-medium text-primary hover:underline">Ziyaretler</Link></p>}
        {latest ? <Mistakes items={latest} /> : <div className="h-[430px] rounded-2xl border border-border bg-card" />}

        {!!items?.length && (
          <Section title={t.profile.recent}>
            <RecentTexts
              items={items}
              hasOlder={items.length >= limit}
              onOpen={(item) => navigate(homePath(language), { state: { earlier: item } })}
              onOlder={() => load(limit + MAX_ITEMS)}
              onDelete={async (item) => { await deleteFromHistory(item, user.id); await load(limit); }}
              onDeleteAll={async () => { await clearHistory(user.id); setItems([]); }}
            />
          </Section>
        )}

        <Section title={t.profile.account} aside={<LetterFrame name={name} email={user.email} />}><Account name={name} onRemoved={() => { isRemoved.current = true; }} /></Section>
      </main>
      <Footer />
    </div>
  );
};

const Section = ({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) => (
  <section className="mt-14 grid gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)]">
    <div>
      <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
      {/* Only where the column beside the lines would be empty. */}
      {aside && <div className="mt-6 hidden lg:block">{aside}</div>}
    </div>
    <div className="min-w-0">{children}</div>
  </section>
);

export default Profile;
