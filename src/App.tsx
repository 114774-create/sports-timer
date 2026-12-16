import { useEffect, useState } from 'react';
import { ChevronDown, ClipboardList, Database, Timer, Trophy, type LucideIcon } from 'lucide-react';
import { useHeaderInfo } from './components/headerStore';
import { SubstituteDialog } from './components/SubstituteDialog';
import { useSync } from './hooks/useSync';
import { SyncBadge } from './components/SyncBadge';
import { Btn, Toaster } from './components/ui';
import { isUnlocked, tryUnlock } from './lib/pin';
import TimingPage from './pages/TimingPage';
import RosterPage from './pages/RosterPage';
import RankingPage from './pages/RankingPage';
import DataPage from './pages/DataPage';
import MCBoard from './pages/MCBoard';

type Route = 'timing' | 'roster' | 'ranking' | 'data' | 'mc'; // mc＝起點（/#/mc 與 /#/start 皆可）
const TABS: { id: Route; label: string; icon: LucideIcon }[] = [
  { id: 'timing', label: '計時', icon: Timer },
  { id: 'roster', label: '名單', icon: ClipboardList },
  { id: 'ranking', label: '排名', icon: Trophy },
  { id: 'data', label: '資料', icon: Database },
];

function readRoute(): Route {
  const h = window.location.hash.replace(/^#\/?/, '');
  if (h === 'start') return 'mc';
  return (['timing', 'roster', 'ranking', 'data', 'mc'] as const).find((r) => r === h) ?? 'timing';
}

/**
 * 路由以 hash 區分，免 server 設定：
 *   #/timing 等 = 終點（計時／管理，可編輯，可選 PIN）
 *   #/mc 或 #/start = 起點檢錄／看板（唯讀）——把這個網址加入起點平板的書籤即可
 */
export default function App() {
  const [route, setRoute] = useState<Route>(readRoute);
  const [unlocked, setUnlocked] = useState(isUnlocked);
  const role = route === 'mc' ? 'mc' : 'judge';
  const { status, syncNow } = useSync(role);

  useEffect(() => {
    const on = () => setRoute(readRoute());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = (r: Route) => {
    window.location.hash = `/${r}`;
  };

  const needPin = role === 'judge' && !unlocked;

  const showTabs = role === 'judge' && !needPin;
  const hdr = useHeaderInfo();
  const mcTitle = route === 'mc' ? '起點檢錄／看板' : TABS.find((t) => t.id === route)?.label ?? '';

  return (
    <div className="flex h-[100dvh] flex-col bg-slate-100 text-slate-900">
      <header
        className={`z-40 shrink-0 border-b-2 border-t-[6px] pt-[env(safe-area-inset-top)] ${
          role === 'mc' ? 'border-b-blue-200 border-t-blue-600 bg-blue-50' : 'border-b-emerald-200 border-t-emerald-600 bg-emerald-50'
        }`}
      >
        <div className="flex h-12 items-center gap-2 px-2">
          <SyncBadge status={status} onSync={syncNow} />
          {route === 'timing' && hdr && !needPin ? (
            <button
              type="button"
              onClick={hdr.onPress}
              className="flex min-w-0 flex-1 items-center gap-1 rounded-xl px-2 py-0.5 text-left active:bg-slate-100"
            >
              <span key={hdr.flash ?? 0} className={`min-w-0 flex-1 rounded-lg leading-tight ${hdr.flash ? 'animate-flash' : ''}`}>
                <span className="block truncate text-sm font-black">{hdr.title}</span>
                {hdr.sub && <span className="block truncate text-[11px] font-bold text-slate-500">{hdr.sub}</span>}
              </span>
              <ChevronDown size={18} className="shrink-0 text-slate-400" />
            </button>
          ) : (
            <div className={`min-w-0 flex-1 truncate px-2 text-sm font-black ${role === 'mc' ? 'text-blue-900' : 'text-emerald-900'}`}>{mcTitle}</div>
          )}
          <div className="flex shrink-0 rounded-full bg-white p-0.5 text-sm font-black shadow-sm ring-1 ring-slate-200">
            <button
              type="button"
              aria-pressed={role === 'judge'}
              className={`h-9 rounded-full px-3.5 ${role === 'judge' ? 'bg-emerald-600 text-white shadow' : 'text-slate-500'}`}
              onClick={() => go('timing')}
            >
              終點
            </button>
            <button
              type="button"
              aria-pressed={role === 'mc'}
              className={`h-9 rounded-full px-3.5 ${role === 'mc' ? 'bg-blue-600 text-white shadow' : 'text-slate-500'}`}
              onClick={() => go('mc')}
            >
              起點
            </button>
          </div>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {needPin ? (
          <PinGate onOk={() => setUnlocked(true)} />
        ) : route === 'mc' ? (
          <MCBoard />
        ) : route === 'roster' ? (
          <RosterPage />
        ) : route === 'ranking' ? (
          <RankingPage />
        ) : route === 'data' ? (
          <DataPage />
        ) : (
          <TimingPage />
        )}
      </main>

      {showTabs && (
        <nav className="z-40 shrink-0 border-t border-emerald-200 bg-white pb-[env(safe-area-inset-bottom)]">
          <div className="grid h-14 grid-cols-4">
            {TABS.map((t) => {
              const on = route === t.id;
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => go(t.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${on ? 'text-emerald-700' : 'text-slate-400'}`}
                >
                  <Icon size={22} strokeWidth={on ? 2.5 : 2} />
                  {t.label}
                </button>
              );
            })}
          </div>
        </nav>
      )}
      <SubstituteDialog />
      <Toaster />
    </div>
  );
}

function PinGate({ onOk }: { onOk: () => void }) {
  const [v, setV] = useState('');
  const [bad, setBad] = useState(false);
  const submit = (val: string) => {
    if (tryUnlock(val)) onOk();
    else {
      setBad(true);
      setV('');
    }
  };
  return (
    <div className="mx-auto max-w-xs space-y-4 p-6 text-center">
      <h2 className="text-xl font-black">請輸入管理 PIN</h2>
      <input
        autoFocus
        inputMode="numeric"
        maxLength={4}
        className="min-h-[64px] w-full rounded-2xl border border-slate-300 bg-white text-center font-mono text-4xl tracking-[0.5em]"
        value={v}
        onChange={(e) => {
          const n = e.target.value.replace(/\D/g, '').slice(0, 4);
          setV(n);
          setBad(false);
          if (n.length === 4) submit(n);
        }}
      />
      {bad && <p className="font-bold text-rose-600">PIN 不正確</p>}
      <Btn size="lg" className="w-full" onClick={() => (window.location.hash = '/mc')}>
        改看司儀台（唯讀）
      </Btn>
    </div>
  );
}
