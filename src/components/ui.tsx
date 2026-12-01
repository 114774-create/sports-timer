import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import type { EventRow, GenderType, RaceFormat } from '../lib/types';
import { FORMAT_LABEL, GENDER_LABEL } from '../lib/logic';
import { useToast } from './toastStore';

export const GENDER_STYLE: Record<GenderType, string> = {
  male: 'bg-blue-100 text-blue-700',
  female: 'bg-rose-100 text-rose-700',
  mixed: 'bg-violet-100 text-violet-700',
};

export function GenderBadge({ g, big }: { g: GenderType; big?: boolean }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full font-bold ${big ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs'} ${GENDER_STYLE[g]}`}
    >
      {GENDER_LABEL[g]}
    </span>
  );
}

export function FormatBadge({ f }: { f: RaceFormat }) {
  return (
    <span className="inline-block whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">
      {FORMAT_LABEL[f]}
    </span>
  );
}

export function EventTitle({ ev }: { ev: EventRow }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="font-black text-slate-900">{ev.name}</span>
      <GenderBadge g={ev.gender_type} />
      <FormatBadge f={ev.race_format} />
    </span>
  );
}

type BtnProps = {
  children: ReactNode;
  onClick?: () => void;
  tone?: 'default' | 'primary' | 'danger' | 'green' | 'orange' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  className?: string;
  type?: 'button' | 'submit';
};

const TONES: Record<NonNullable<BtnProps['tone']>, string> = {
  default: 'bg-white text-slate-800 border border-slate-200 shadow-sm',
  primary: 'bg-blue-600 text-white border border-blue-600 shadow-sm',
  danger: 'bg-rose-600 text-white border border-rose-600 shadow-sm',
  green: 'bg-emerald-600 text-white border border-emerald-600 shadow-sm',
  orange: 'bg-orange-500 text-white border border-orange-500 shadow-sm',
  ghost: 'bg-transparent text-slate-700 border border-transparent',
};
const SIZES = {
  sm: 'min-h-[40px] px-3 text-sm',
  md: 'min-h-[48px] px-4 text-base',
  lg: 'min-h-[56px] px-5 text-lg',
};

export function Btn({ children, onClick, tone = 'default', size = 'md', disabled, className = '', type = 'button' }: BtnProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex select-none items-center justify-center gap-2 rounded-xl font-bold active:scale-[0.98] active:brightness-95 disabled:opacity-40 ${TONES[tone]} ${SIZES[size]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-[40px] shrink-0 select-none whitespace-nowrap rounded-full border px-4 text-sm font-bold ${
        active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700'
      }`}
    >
      {children}
    </button>
  );
}

export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center"
      onClick={onClose}
    >
      <div
        className={`max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl sm:pb-4 ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-black text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 active:bg-slate-200"
            aria-label="關閉"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Toaster() {
  const m = useToast();
  if (!m) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4">
      <div className="rounded-full bg-slate-900/95 px-5 py-3 text-sm font-bold text-white shadow-lg">{m}</div>
    </div>
  );
}

export const vibrate = (p: number | number[] = 40) => {
  try {
    navigator.vibrate?.(p);
  } catch {
    /* 不支援 */
  }
};

export function Medal({ rank }: { rank: number }) {
  const style =
    rank === 1
      ? 'bg-amber-100 text-amber-800 border-amber-300'
      : rank === 2
        ? 'bg-slate-100 text-slate-700 border-slate-300'
        : rank === 3
          ? 'bg-orange-100 text-orange-800 border-orange-300'
          : 'bg-white text-slate-700 border-slate-200';
  const icon = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '';
  return (
    <span className={`inline-flex min-w-[3.2rem] items-center justify-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-base font-black ${style}`}>
      {icon}
      {rank}
    </span>
  );
}
