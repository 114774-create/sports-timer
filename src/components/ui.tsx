import type { ReactNode } from 'react';
import type { EventRow, GenderType, RaceFormat } from '../lib/types';
import { FORMAT_LABEL, GENDER_LABEL } from '../lib/logic';
import { useToast } from './toastStore';

export const GENDER_STYLE: Record<GenderType, string> = {
  male: 'bg-blue-600 text-white',
  female: 'bg-rose-500 text-white',
  mixed: 'bg-purple-600 text-white',
};

export function GenderBadge({ g, big }: { g: GenderType; big?: boolean }) {
  return (
    <span
      className={`inline-block rounded-md font-bold ${big ? 'px-3 py-1 text-base' : 'px-2 py-0.5 text-xs'} ${GENDER_STYLE[g]}`}
    >
      {GENDER_LABEL[g]}
    </span>
  );
}

export function FormatBadge({ f }: { f: RaceFormat }) {
  return (
    <span className="inline-block rounded-md border-2 border-black px-2 py-0.5 text-xs font-bold">
      {FORMAT_LABEL[f]}
    </span>
  );
}

export function EventTitle({ ev }: { ev: EventRow }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="font-black">{ev.name}</span>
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
  default: 'bg-white text-black border-black',
  primary: 'bg-blue-700 text-white border-blue-900',
  danger: 'bg-red-600 text-white border-red-900',
  green: 'bg-green-600 text-white border-green-900',
  orange: 'bg-orange-500 text-black border-orange-800',
  ghost: 'bg-transparent text-black border-transparent',
};
const SIZES = {
  sm: 'min-h-[40px] px-3 text-sm',
  md: 'min-h-[48px] px-4 text-base',
  lg: 'min-h-[64px] px-5 text-xl',
};

export function Btn({ children, onClick, tone = 'default', size = 'md', disabled, className = '', type = 'button' }: BtnProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`select-none rounded-xl border-2 font-bold active:translate-y-px active:brightness-90 disabled:opacity-35 ${TONES[tone]} ${SIZES[size]} ${className}`}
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
      className={`min-h-[44px] shrink-0 select-none rounded-full border-2 border-black px-4 text-base font-bold ${
        active ? 'bg-black text-white' : 'bg-white text-black'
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center"
      onClick={onClose}
    >
      <div
        className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border-4 border-black bg-white p-4 sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-xl font-black">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-lg border-2 border-black text-xl font-black"
            aria-label="關閉"
          >
            ✕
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
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center px-4">
      <div className="rounded-full bg-black px-5 py-3 text-base font-bold text-white shadow-lg">{m}</div>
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
      ? 'bg-yellow-400 border-yellow-700'
      : rank === 2
        ? 'bg-gray-300 border-gray-600'
        : rank === 3
          ? 'bg-orange-300 border-orange-700'
          : 'bg-white border-black';
  const icon = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '';
  return (
    <span className={`inline-flex min-w-[3.2rem] items-center justify-center gap-1 rounded-full border-2 px-2 py-0.5 text-lg font-black ${style}`}>
      {icon}
      {rank}
    </span>
  );
}
