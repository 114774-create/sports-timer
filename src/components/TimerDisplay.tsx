import { useEffect, useRef, useState } from 'react';
import { elapsedMs } from '../store/timer';
import { fmtTime, floorCs } from '../lib/logic';

/** 計時器顯示（00:00.00）。running 時以 requestAnimationFrame 更新，只在百分秒變化時重繪。 */
export function TimerDisplay({
  running,
  frozenMs,
  className = '',
}: {
  running: boolean;
  frozenMs: number | null;
  className?: string;
}) {
  const [ms, setMs] = useState(0);
  const last = useRef(-1);

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    const tick = () => {
      const v = floorCs(elapsedMs());
      if (v !== last.current) {
        last.current = v;
        setMs(v);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);

  const shown = running ? ms : frozenMs;
  return (
    <div className={`whitespace-nowrap font-mono font-black tabular-nums leading-none tracking-tight ${className}`}>
      {shown == null ? '00:00.00' : fmtTime(shown)}
    </div>
  );
}
