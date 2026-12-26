import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, Check, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  dotColor?: string;
}

interface LedgerSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  title?: string;
  placeholder?: string;
  icon?: React.ReactNode;
  compact?: boolean;
  subtle?: boolean;
  align?: 'left' | 'right';
  className?: string;
}

export function toIsoDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function LedgerSelect({
  value,
  onChange,
  options,
  title = 'Chọn tùy chọn',
  placeholder = 'Chọn...',
  icon,
  compact = false,
  subtle = false,
  align = 'left',
  className = '',
}: LedgerSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const mobileSheetRef = useRef<HTMLDivElement | null>(null);
  const desktopPopoverRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 180,
  });

  const selected = options.find((o) => o.value === value);

  const updatePos = useCallback(() => {
    if (!rootRef.current) return;
    const rect = rootRef.current.getBoundingClientRect();
    const width = Math.min(260, Math.max(180, rect.width));
    const left =
      align === 'right'
        ? Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width))
        : Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
    const estHeight = Math.min(260, options.length * 36 + 16);
    const spaceBelow = window.innerHeight - rect.bottom;
    if (spaceBelow < estHeight && rect.top > spaceBelow) {
      setPos({ bottom: window.innerHeight - rect.top + 6, left, width });
    } else {
      setPos({ top: rect.bottom + 6, left, width });
    }
  }, [align, options.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePos();
  }, [open, updatePos]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        rootRef.current?.contains(target) ||
        mobileSheetRef.current?.contains(target) ||
        desktopPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onLock = () => setOpen(false);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('finmind:lock', onLock);
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('finmind:lock', onLock);
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('scroll', updatePos, true);
      window.removeEventListener('resize', updatePos);
    };
  }, [open, updatePos]);

  return (
    <div ref={rootRef} className={'relative ' + className}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={
          'w-full inline-flex items-center justify-between gap-1.5 rounded-lg border transition cursor-pointer select-none text-left focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#141413] ' +
          (subtle
            ? 'bg-[#f0efea] hover:bg-[#e5e4de] border-black/[0.06] text-[#141413] '
            : 'bg-white hover:bg-[#fafaf8] border-black/[0.09] text-[#141413] ') +
          (compact ? 'min-h-[36px] px-2.5 py-1.5 text-xs font-semibold' : 'min-h-[42px] px-3 py-2 text-xs sm:text-sm font-medium')
        }
      >
        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
          {icon && <span className="shrink-0 text-[#575753]">{icon}</span>}
          {selected?.dotColor && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: selected.dotColor }}
            />
          )}
          <span className="truncate">{selected?.label || placeholder}</span>
        </span>
        <ChevronDown
          className={
            'w-3.5 h-3.5 text-[#575753] shrink-0 transition-transform duration-150 ' +
            (open ? 'rotate-180' : '')
          }
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            {/* Mobile Bottom Sheet Picker */}
            <div
              onClick={() => setOpen(false)}
              className="sm:hidden fixed inset-0 bg-black/40 z-[70] flex items-end"
            >
              <div
                ref={mobileSheetRef}
                onClick={(e) => e.stopPropagation()}
                className="sheet-slide-up w-full bg-white rounded-t-2xl border-t border-black/[0.09] p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl max-h-[75dvh] flex flex-col"
              >
                <div className="w-10 h-1 rounded-full bg-black/15 mx-auto mb-3 shrink-0" />
                <div className="flex items-center justify-between pb-3 border-b border-black/[0.06] shrink-0">
                  <span className="text-sm font-bold text-[#141413]">{title}</span>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="p-1.5 rounded-lg text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] cursor-pointer"
                    aria-label="Đóng"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div role="listbox" className="overflow-y-auto pt-2 space-y-1">
                  {options.map((opt) => {
                    const active = opt.value === value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          onChange(opt.value);
                          setOpen(false);
                        }}
                        className={
                          'w-full flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl text-sm text-left transition cursor-pointer ' +
                          (active
                            ? 'bg-[#f0efea] text-[#141413] font-semibold'
                            : 'text-[#575753] hover:bg-[#f7f7f5]')
                        }
                      >
                        <span className="inline-flex items-center gap-2.5 min-w-0 truncate">
                          {opt.dotColor && (
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: opt.dotColor }}
                            />
                          )}
                          <span className="truncate">{opt.label}</span>
                        </span>
                        {active && <Check className="w-4 h-4 text-[#1F5F5B] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Desktop Fixed Portal Popover (never clipped by modal scroll containers) */}
            <div
              ref={desktopPopoverRef}
              role="listbox"
              style={{
                position: 'fixed',
                top: pos.top,
                bottom: pos.bottom,
                left: pos.left,
                width: pos.width,
              }}
              className="hidden sm:block bg-white rounded-xl border border-black/[0.09] shadow-xl p-1.5 max-h-64 overflow-y-auto z-[70] apple-popover-enter"
            >
              {options.map((opt) => {
                const active = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={
                      'w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left transition cursor-pointer ' +
                      (active
                        ? 'bg-[#f0efea] text-[#141413] font-semibold'
                        : 'text-[#575753] hover:bg-[#f7f7f5] hover:text-[#141413]')
                    }
                  >
                    <span className="inline-flex items-center gap-2 min-w-0 truncate">
                      {opt.dotColor && (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: opt.dotColor }}
                        />
                      )}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {active && <Check className="w-3.5 h-3.5 text-[#1F5F5B] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </>,
          document.body
        )}
    </div>
  );
}

interface LedgerDatePickerProps {
  value: string;
  onChange: (val: string) => void;
  allowClear?: boolean;
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function formatDisplayDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'Chọn ngày';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function LedgerDatePicker({ value, onChange, allowClear = false }: LedgerDatePickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const mobileSheetRef = useRef<HTMLDivElement | null>(null);
  const desktopPopoverRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number }>({
    top: 0,
    left: 0,
  });

  const todayIso = toIsoDate(new Date());
  const yesterdayIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toIsoDate(d);
  }, [todayIso]);

  const initialDate = useMemo(() => {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [y, m] = value.split('-').map(Number);
      return { year: y, month: m - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [value]);

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);

  useEffect(() => {
    setViewYear(initialDate.year);
    setViewMonth(initialDate.month);
  }, [initialDate.year, initialDate.month, open]);

  const updatePos = useCallback(() => {
    if (!rootRef.current) return;
    const rect = rootRef.current.getBoundingClientRect();
    const width = 288;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
    const estHeight = 315;
    const spaceBelow = window.innerHeight - rect.bottom;
    if (spaceBelow < estHeight && rect.top > spaceBelow) {
      setPos({ bottom: window.innerHeight - rect.top + 6, left });
    } else {
      setPos({ top: rect.bottom + 6, left });
    }
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePos();
  }, [open, updatePos]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        rootRef.current?.contains(target) ||
        mobileSheetRef.current?.contains(target) ||
        desktopPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onLock = () => setOpen(false);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('finmind:lock', onLock);
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('finmind:lock', onLock);
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('scroll', updatePos, true);
      window.removeEventListener('resize', updatePos);
    };
  }, [open, updatePos]);

  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (string | null)[] = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(`${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    }
    return cells;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const renderCalendarContent = () => (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          className="p-1.5 rounded-lg text-[#575753] hover:text-[#141413] hover:bg-[#f0efea] cursor-pointer"
          aria-label="Tháng trước"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-sm font-bold text-[#141413] tabular-nums">
          Tháng {String(viewMonth + 1).padStart(2, '0')}/{viewYear}
        </span>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          className="p-1.5 rounded-lg text-[#575753] hover:text-[#141413] hover:bg-[#f0efea] cursor-pointer"
          aria-label="Tháng sau"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((wd) => (
          <div key={wd} className="text-[11px] font-semibold text-[#8a8a84] py-1">
            {wd}
          </div>
        ))}
        {calendarDays.map((iso, idx) => {
          if (!iso) return <div key={`empty-${idx}`} />;
          const dayNum = Number(iso.slice(8, 10));
          const isSelected = iso === value;
          const isToday = iso === todayIso;
          return (
            <button
              key={iso}
              type="button"
              onClick={() => {
                onChange(iso);
                setOpen(false);
              }}
              className={
                'h-9 rounded-lg text-xs font-medium tabular-nums transition cursor-pointer flex items-center justify-center ' +
                (isSelected
                  ? 'bg-[#141413] text-white font-bold'
                  : isToday
                  ? 'bg-[#f0efea] text-[#1F5F5B] font-bold ring-1 ring-[#1F5F5B]/40'
                  : 'text-[#141413] hover:bg-[#f0efea]')
              }
            >
              {dayNum}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/[0.06]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => { onChange(todayIso); setOpen(false); }}
            className="px-2.5 py-1.5 rounded-lg bg-[#f0efea] hover:bg-[#e5e4de] text-xs font-semibold text-[#141413] cursor-pointer"
          >
            Hôm nay
          </button>
          <button
            type="button"
            onClick={() => { onChange(yesterdayIso); setOpen(false); }}
            className="px-2.5 py-1.5 rounded-lg bg-[#f7f7f5] hover:bg-[#f0efea] text-xs font-medium text-[#575753] cursor-pointer"
          >
            Hôm qua
          </button>
        </div>
        {allowClear && value && (
          <button
            type="button"
            onClick={() => { onChange(''); setOpen(false); }}
            className="text-xs font-medium text-[#B9382C] hover:underline cursor-pointer"
          >
            Xóa ngày
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div ref={rootRef} className="relative space-y-2 min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex-1 min-h-[42px] min-w-[148px] whitespace-nowrap flex items-center justify-between gap-2 px-3.5 py-2 bg-white hover:bg-[#fafaf8] border border-black/[0.09] rounded-lg text-sm font-medium text-[#141413] tabular-nums cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#141413]"
        >
          <span className="inline-flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#575753] shrink-0" />
            <span>{formatDisplayDate(value)}</span>
          </span>
          <ChevronDown className={'w-4 h-4 text-[#575753] shrink-0 transition-transform ' + (open ? 'rotate-180' : '')} />
        </button>

        {!allowClear && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onChange(todayIso)}
              className={'min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ' + (value === todayIso ? 'bg-[#141413] text-white border-[#141413]' : 'bg-[#f7f7f5] text-[#575753] border-black/[0.08]')}
            >
              Hôm nay
            </button>
            <button
              type="button"
              onClick={() => onChange(yesterdayIso)}
              className={'min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ' + (value === yesterdayIso ? 'bg-[#141413] text-white border-[#141413]' : 'bg-[#f7f7f5] text-[#575753] border-black/[0.08]')}
            >
              Hôm qua
            </button>
          </div>
        )}
      </div>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              onClick={() => setOpen(false)}
              className="sm:hidden fixed inset-0 bg-black/40 z-[75] flex items-end"
            >
              <div
                ref={mobileSheetRef}
                onClick={(e) => e.stopPropagation()}
                className="sheet-slide-up w-full bg-white rounded-t-2xl border-t border-black/[0.09] p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"
              >
                <div className="w-10 h-1 rounded-full bg-black/15 mx-auto mb-3" />
                {renderCalendarContent()}
              </div>
            </div>

            <div
              ref={desktopPopoverRef}
              style={{
                position: 'fixed',
                top: pos.top,
                bottom: pos.bottom,
                left: pos.left,
                width: 288,
              }}
              className="hidden sm:block bg-white rounded-xl border border-black/[0.09] shadow-xl p-3.5 z-[75] apple-popover-enter"
            >
              {renderCalendarContent()}
            </div>
          </>,
          document.body
        )}
    </div>
  );
}
