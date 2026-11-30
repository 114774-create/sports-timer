import { useEffect, useState } from 'react';
import { useSync } from './hooks/useSync';
import { SyncBadge } from './components/SyncBadge';
import { Btn, Toaster } from './components/ui';
import { isUnlocked, tryUnlock } from './lib/pin';
import TimingPage from './pages/TimingPage';
import RosterPage from './pages/RosterPage';
import RankingPage from './pages/RankingPage';
import DataPage from './pages/DataPage';
import MCBoard from './pages/MCBoard';

type Route = 'timing' | 'roster' | 'ranking' | 'data' | 'mc';
const TABS: { id: Route; label: string }[] = [
  { id: 'timing', label: '⏱ 計時' },
  { id: 'roster', label: '📝 名單' },
  { id: 'ranking', label: '🏆 排名' },
  { id: 'data', label: '💾 資料' },
];

function readRoute(): Route {
  const h = window.location.hash.replace(/^#\/?/, '');
  return (['timing', 'roster', 'ranking', 'data', 'mc'] as const).find((r) => r === h) ?? 'timing';
}

/**
 * 路由以 hash 區分，免 server 設定：
 *   #/timing 等 = 裁判／管理（可編輯，可選 PIN）
 *   #/mc        = 司儀台（唯讀）——把這個網址加入司儀平板的書籤即可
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

  return (
    <div className="min-h-screen bg-white text-black">
      <header className="sticky top-0 z-40 border-b-4 border-black bg-white pt-[env(safe-area-inset-top)]">
        <div className="flex items-center gap-2 px-3 py-2">
          <div className="min-w-0 flex-1">
            <SyncBadge status={status} onSync={syncNow} />
          </div>
          <div className="flex shrink-0 overflow-hidden rounded-xl border-2 border-black text-sm font-black">
            <button
              type="button"
              className={`min-h-[44px] px-3 ${role === 'judge' ? 'bg-black text-white' : 'bg-white'}`}
              onClick={() => go('timing')}
            >
              裁判
            </button>
            <button
              type="button"
              className={`min-h-[44px] px-3 ${role === 'mc' ? 'bg-black text-white' : 'bg-white'}`}
              onClick={() => go('mc')}
            >
              司儀台
            </button>
          </div>
        </div>
        {role === 'judge' && !needPin && (
          <nav className="grid grid-cols-4 border-t-2 border-black">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => go(t.id)}
                className={`min-h-[52px] text-base font-black ${route === t.id ? 'bg-black text-white' : 'bg-white'}`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        )}
      </header>

      <main>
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
      <h2 className="text-2xl font-black">請輸入管理 PIN</h2>
      <input
        autoFocus
        inputMode="numeric"
        maxLength={4}
        className="min-h-[64px] w-full rounded-xl border-4 border-black text-center font-mono text-4xl tracking-[0.5em]"
        value={v}
        onChange={(e) => {
          const n = e.target.value.replace(/\D/g, '').slice(0, 4);
          setV(n);
          setBad(false);
          if (n.length === 4) submit(n);
        }}
      />
      {bad && <p className="font-bold text-red-700">PIN 不正確</p>}
      <Btn size="lg" className="w-full" onClick={() => (window.location.hash = '/mc')}>
        改看司儀台（唯讀）
      </Btn>
    </div>
  );
}
