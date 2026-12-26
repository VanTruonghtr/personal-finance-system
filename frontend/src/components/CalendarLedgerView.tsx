import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Pencil, Trash2, CalendarCheck2 } from 'lucide-react';
import type { TransactionItem } from '../types/finance';
import { CategoryIconBadge } from './CategoryIcon';
import { toIsoDate } from './LedgerSelect';

interface CalendarLedgerViewProps {
  transactions: TransactionItem[];
  categories?: any[];
  selectedMonth: string; // 'YYYY-MM' | 'ALL'
  onChangeMonth: (ym: string) => void;
  onAddTxForDate: (isoDate: string) => void;
  onEditTx: (tx: TransactionItem) => void;
  onDeleteTx: (id: number) => void;
}

const WEEKDAYS_VN = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const JS_DAY_LABELS_VN = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const formatVND = (amount: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount || 0);

function formatCompactVnd(amount: number): string {
  const abs = Math.abs(Math.round(amount || 0));
  if (abs === 0) return '0đ';
  if (abs >= 1_000_000_000) {
    const v = abs / 1_000_000_000;
    const str = v >= 10 ? Math.round(v).toString() : Number(v.toFixed(1)).toString().replace('.', ',');
    return `${str}tỷ`;
  }
  if (abs >= 1_000_000) {
    const v = abs / 1_000_000;
    const str =
      v >= 100
        ? Math.round(v).toString()
        : Number(v.toFixed(1))
            .toString()
            .replace('.', ',');
    return `${str}tr`;
  }
  if (abs >= 1_000) {
    const v = abs / 1_000;
    const str =
      v >= 10 || Number.isInteger(v)
        ? Math.round(v).toString()
        : Number(v.toFixed(1)).toString().replace('.', ',');
    return `${str}k`;
  }
  return `${abs}đ`;
}

function stepYearMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function extractTimeHHmm(raw?: string): string {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return '';
  if (/^\d{4}-\d{2}-\d{2}T00:00(:00(\.0+)?)?$/.test(trimmed)) return '';
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return '';
  if (d.getHours() === 0 && d.getMinutes() === 0) return '';
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

interface DayBucket {
  day: number;
  isoDate: string;
  expense: number;
  income: number;
  transfer: number;
  txs: TransactionItem[];
}

export default function CalendarLedgerView({
  transactions,
  categories = [],
  selectedMonth,
  onChangeMonth,
  onAddTxForDate,
  onEditTx,
  onDeleteTx,
}: CalendarLedgerViewProps) {
  const todayIso = toIsoDate();
  const todayYm = todayIso.slice(0, 7);
  const todayDayNum = Number(todayIso.slice(8, 10));

  const [localYm, setLocalYm] = useState<string>(() =>
    /^\d{4}-\d{2}$/.test(selectedMonth) ? selectedMonth : todayYm
  );

  useEffect(() => {
    if (/^\d{4}-\d{2}$/.test(selectedMonth)) {
      setLocalYm(selectedMonth);
    }
  }, [selectedMonth]);

  const activeYm = /^\d{4}-\d{2}$/.test(selectedMonth) ? selectedMonth : localYm;
  const [yearNum, monthNum] = activeYm.split('-').map(Number);
  const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
  const firstWeekdayMon0 = (new Date(yearNum, monthNum - 1, 1).getDay() + 6) % 7;

  const catIconMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of categories) {
      if (c?.id && c?.icon) map.set(Number(c.id), String(c.icon));
    }
    return map;
  }, [categories]);

  const monthModel = useMemo(() => {
    const buckets: Record<number, DayBucket> = {};
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${activeYm}-${String(d).padStart(2, '0')}`;
      buckets[d] = { day: d, isoDate: iso, expense: 0, income: 0, transfer: 0, txs: [] };
    }

    let totalExpense = 0;
    let totalIncome = 0;
    let totalTransfer = 0;

    for (const tx of transactions) {
      if (!tx.transactionDate) continue;
      const dateStr = String(tx.transactionDate).slice(0, 10);
      if (!dateStr.startsWith(activeYm)) continue;
      const dayNum = Number(dateStr.slice(8, 10));
      const bucket = buckets[dayNum];
      if (!bucket) continue;

      const amt = Number(tx.amount || 0);
      if (tx.type === 'EXPENSE') {
        bucket.expense += amt;
        totalExpense += amt;
      } else if (tx.type === 'INCOME') {
        bucket.income += amt;
        totalIncome += amt;
      } else if (tx.type === 'TRANSFER') {
        bucket.transfer += amt;
        totalTransfer += amt;
      }
      bucket.txs.push(tx);
    }

    let peakDay: { day: number; amount: number } | null = null;
    let latestActiveDay = 0;

    for (let d = 1; d <= daysInMonth; d += 1) {
      const b = buckets[d];
      b.txs.sort((a, c) => String(c.transactionDate || '').localeCompare(String(a.transactionDate || '')));
      if (b.expense > 0 && (!peakDay || b.expense > peakDay.amount)) {
        peakDay = { day: d, amount: b.expense };
      }
      if (b.txs.length > 0) {
        latestActiveDay = d;
      }
    }

    const elapsedDays =
      activeYm < todayYm ? daysInMonth : activeYm === todayYm ? Math.min(todayDayNum, daysInMonth) : 0;

    let noSpendDays = 0;
    for (let d = 1; d <= elapsedDays; d += 1) {
      if (buckets[d].expense === 0) noSpendDays += 1;
    }

    return {
      buckets,
      totalExpense,
      totalIncome,
      totalTransfer,
      peakDay,
      latestActiveDay,
      elapsedDays,
      noSpendDays,
    };
  }, [transactions, activeYm, daysInMonth, todayYm, todayDayNum]);

  const [selectedDay, setSelectedDay] = useState<number>(() => {
    if (activeYm === todayYm) return todayDayNum;
    return 1;
  });
  const initializedMonthRef = useRef<string>('');

  useEffect(() => {
    if (initializedMonthRef.current === activeYm) return;
    if (activeYm === todayYm) {
      setSelectedDay(todayDayNum);
      initializedMonthRef.current = activeYm;
    } else if (monthModel.latestActiveDay > 0) {
      setSelectedDay(monthModel.latestActiveDay);
      initializedMonthRef.current = activeYm;
    } else {
      setSelectedDay(1);
      if (transactions.length > 0) {
        initializedMonthRef.current = activeYm;
      }
    }
  }, [activeYm, todayYm, todayDayNum, monthModel.latestActiveDay, transactions.length]);

  const safeSelectedDay = Math.min(Math.max(1, selectedDay), daysInMonth);
  const selectedBucket = monthModel.buckets[safeSelectedDay];
  const selectedDateObj = new Date(yearNum, monthNum - 1, safeSelectedDay);
  const selectedWeekdayLabel = JS_DAY_LABELS_VN[selectedDateObj.getDay()];
  const selectedDayShort = `${String(safeSelectedDay).padStart(2, '0')}/${String(monthNum).padStart(2, '0')}`;
  const isSelectedFuture = activeYm > todayYm || (activeYm === todayYm && safeSelectedDay > todayDayNum);

  const handleStepMonth = (delta: number) => {
    const nextYm = stepYearMonth(activeYm, delta);
    setLocalYm(nextYm);
    if (selectedMonth !== 'ALL') {
      onChangeMonth(nextYm);
    }
  };

  const handleJumpToday = () => {
    setLocalYm(todayYm);
    setSelectedDay(todayDayNum);
    if (selectedMonth !== 'ALL') {
      onChangeMonth(todayYm);
    }
  };

  const isViewingToday = activeYm === todayYm && safeSelectedDay === todayDayNum;
  const maxDayExpense = monthModel.peakDay?.amount || 0;

  return (
    <div className="space-y-4 sm:space-y-5 apple-tab-enter">
      {/* Month Navigator Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[#141413] tracking-tight">Lịch dòng tiền theo ngày</h2>
          <p className="text-xs text-[#575753] mt-0.5">
            Theo dõi mức chi tiêu mỗi ngày, ngày không chi và ghi nhanh theo đúng ngày chọn
          </p>
        </div>

        <div className="flex items-center gap-2 ml-auto sm:ml-0">
          {!isViewingToday && (
            <button
              type="button"
              onClick={handleJumpToday}
              className="px-3 py-2 rounded-full bg-white hover:bg-[#f0efea] border border-black/[0.08] text-xs font-semibold text-[#141413] transition-colors cursor-pointer min-h-[38px]"
            >
              Hôm nay
            </button>
          )}
          <div className="inline-flex items-center bg-white border border-black/[0.08] rounded-full px-1 py-1 shadow-2xs">
            <button
              type="button"
              onClick={() => handleStepMonth(-1)}
              aria-label="Tháng trước"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#575753] hover:text-[#141413] hover:bg-[#f0efea] transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-xs sm:text-sm font-semibold text-[#141413] tabular-nums select-none whitespace-nowrap">
              Tháng {String(monthNum).padStart(2, '0')}/{yearNum}
            </span>
            <button
              type="button"
              onClick={() => handleStepMonth(1)}
              aria-label="Tháng sau"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#575753] hover:text-[#141413] hover:bg-[#f0efea] transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Responsive Layout: Stacked on Mobile (like reference), Asymmetric 7/5 on Desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        <div className="lg:col-span-7 space-y-4">
          {/* 3-Metric Summary Card */}
          <div className="bg-white rounded-2xl border border-black/[0.08] shadow-2xs grid grid-cols-3 divide-x divide-black/[0.06] py-3.5 sm:py-4">
            <div className="px-2 sm:px-4 text-center" title={`Tổng chi: ${formatVND(monthModel.totalExpense)}`}>
              <div className="text-[11px] sm:text-xs font-medium text-[#575753]">Tổng chi</div>
              <div className="text-sm sm:text-xl font-bold text-[#B9382C] mt-1 tabular-nums truncate">
                {formatCompactVnd(monthModel.totalExpense)}
              </div>
            </div>
            <div className="px-2 sm:px-4 text-center" title={`Tổng thu: ${formatVND(monthModel.totalIncome)}`}>
              <div className="text-[11px] sm:text-xs font-medium text-[#575753]">Tổng thu</div>
              <div className="text-sm sm:text-xl font-bold text-[#1F5F5B] mt-1 tabular-nums truncate">
                {formatCompactVnd(monthModel.totalIncome)}
              </div>
            </div>
            <div className="px-2 sm:px-4 text-center">
              <div className="text-[11px] sm:text-xs font-medium text-[#575753]">Không chi</div>
              <div className="text-sm sm:text-xl font-bold text-[#141413] mt-1 tabular-nums truncate">
                {monthModel.elapsedDays > 0 ? `${monthModel.noSpendDays}/${monthModel.elapsedDays} ngày` : '—'}
              </div>
            </div>
          </div>

          {/* Calendar Heatmap Card */}
          <div className="bg-white rounded-2xl border border-black/[0.08] shadow-2xs p-2.5 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              {monthModel.peakDay ? (
                <button
                  type="button"
                  onClick={() => setSelectedDay(monthModel.peakDay!.day)}
                  className="text-xs sm:text-[13px] text-[#575753] hover:text-[#141413] transition-colors cursor-pointer text-left"
                >
                  Cao nhất:{' '}
                  <strong className="font-semibold text-[#141413] tabular-nums">
                    ngày {monthModel.peakDay.day} ({formatCompactVnd(monthModel.peakDay.amount)})
                  </strong>
                </button>
              ) : (
                <span className="text-xs sm:text-[13px] text-[#8a8a84]">Chưa phát sinh chi tiêu trong tháng</span>
              )}

              <div className="flex items-center gap-3 text-[11px] sm:text-xs font-medium text-[#575753]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#B9382C]" aria-hidden="true" />
                  Chi
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#1F5F5B]" aria-hidden="true" />
                  Thu
                </span>
              </div>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5 mb-2 text-center">
              {WEEKDAYS_VN.map((wd) => (
                <div key={wd} className="text-[11px] sm:text-xs font-medium text-[#8a8a84] py-1 select-none">
                  {wd}
                </div>
              ))}
            </div>

            {/* Day Grid */}
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {Array.from({ length: firstWeekdayMon0 }).map((_, idx) => (
                <div key={`blank-${idx}`} aria-hidden="true" />
              ))}

              {Array.from({ length: daysInMonth }, (_, idx) => idx + 1).map((day) => {
                const b = monthModel.buckets[day];
                const isSelected = day === safeSelectedDay;
                const isToday = activeYm === todayYm && day === todayDayNum;
                const isFuture = activeYm > todayYm || (activeYm === todayYm && day > todayDayNum);
                const hasExpense = b.expense > 0;
                const hasIncome = b.income > 0;
                const hasOnlyOtherActivity = !hasExpense && !hasIncome && b.txs.length > 0;

                // Subtle 3-tier warm rose heat shading for spending intensity
                let bgColor = 'transparent';
                if (isSelected) {
                  bgColor = '#141413';
                } else if (hasExpense && maxDayExpense > 0) {
                  const ratio = b.expense / maxDayExpense;
                  if (ratio >= 0.7) bgColor = '#F7C9C6';
                  else if (ratio >= 0.3) bgColor = '#FBE2E0';
                  else bgColor = '#FDF2F1';
                } else if (hasIncome) {
                  bgColor = '#EDF6F3';
                }

                const ariaParts = [`Ngày ${day}/${monthNum}/${yearNum}`];
                if (hasExpense) ariaParts.push(`Chi ${formatVND(b.expense)}`);
                if (hasIncome) ariaParts.push(`Thu ${formatVND(b.income)}`);
                if (!hasExpense && !hasIncome && b.txs.length === 0) ariaParts.push('Không có giao dịch');

                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    aria-pressed={isSelected}
                    aria-label={ariaParts.join(', ')}
                    style={{ backgroundColor: bgColor }}
                    className={
                      'min-h-[58px] sm:min-h-[68px] px-0.5 py-1.5 rounded-xl flex flex-col items-center justify-start transition-colors cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#141413] ' +
                      (isToday && !isSelected
                        ? 'ring-[1.5px] ring-[#141413] '
                        : isToday && isSelected
                        ? 'ring-2 ring-offset-1 ring-[#141413] '
                        : !isSelected && !hasExpense && !hasIncome
                        ? 'hover:bg-[#f7f7f5] '
                        : '')
                    }
                  >
                    <span
                      className={
                        'text-xs sm:text-[13px] font-semibold leading-tight tabular-nums ' +
                        (isSelected
                          ? 'text-white'
                          : isFuture
                          ? 'text-[#a3a29c]'
                          : 'text-[#141413]')
                      }
                    >
                      {day}
                    </span>

                    <div className="mt-1 flex flex-col items-center justify-center gap-0.5 w-full overflow-hidden">
                      {hasExpense && (
                        <span
                          className={
                            'text-[10px] sm:text-[11px] font-semibold leading-none tabular-nums truncate max-w-full ' +
                            (isSelected ? 'text-[#FCA5A5]' : 'text-[#B9382C]')
                          }
                        >
                          {formatCompactVnd(b.expense)}
                        </span>
                      )}
                      {hasIncome && (
                        <span
                          className={
                            'text-[10px] sm:text-[11px] font-semibold leading-none tabular-nums truncate max-w-full ' +
                            (isSelected ? 'text-[#86EFAC]' : 'text-[#1F5F5B]')
                          }
                        >
                          +{formatCompactVnd(b.income)}
                        </span>
                      )}
                      {hasOnlyOtherActivity && (
                        <span
                          className={
                            'w-1.5 h-1.5 rounded-full mt-1 ' +
                            (isSelected ? 'bg-white/70' : 'bg-[#8a8a84]')
                          }
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Selected Day Detail Ledger */}
        <div className="lg:col-span-5 space-y-3 lg:sticky lg:top-6">
          <div className="flex items-center justify-between gap-3 px-0.5">
            <div className="min-w-0">
              <div className="text-base sm:text-lg font-bold text-[#141413] tracking-tight tabular-nums">
                {selectedWeekdayLabel}, {selectedDayShort}
              </div>
              <div className="text-xs sm:text-[13px] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                {selectedBucket.expense > 0 || selectedBucket.income > 0 || selectedBucket.transfer > 0 ? (
                  <>
                    {selectedBucket.expense > 0 && (
                      <span className="font-semibold text-[#B9382C]">
                        Chi {formatVND(selectedBucket.expense)}
                      </span>
                    )}
                    {selectedBucket.expense > 0 && selectedBucket.income > 0 && (
                      <span className="text-[#8a8a84]">·</span>
                    )}
                    {selectedBucket.income > 0 && (
                      <span className="font-semibold text-[#1F5F5B]">
                        Thu +{formatVND(selectedBucket.income)}
                      </span>
                    )}
                    {selectedBucket.transfer > 0 && (
                      <>
                        {(selectedBucket.expense > 0 || selectedBucket.income > 0) && (
                          <span className="text-[#8a8a84]">·</span>
                        )}
                        <span className="font-semibold text-[#2B4C7E]">
                          Chuyển {formatVND(selectedBucket.transfer)}
                        </span>
                      </>
                    )}
                  </>
                ) : (
                  <span className="text-[#8a8a84]">
                    {isSelectedFuture ? 'Ngày sắp tới' : 'Không phát sinh chi tiêu'}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onAddTxForDate(selectedBucket.isoDate)}
              className="min-h-[38px] px-3.5 py-2 rounded-full bg-[#e9e8e2] hover:bg-[#141413] text-[#141413] hover:text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413]"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2.2} />
              Ghi
            </button>
          </div>

          {selectedBucket.txs.length === 0 ? (
            <div className="bg-white rounded-2xl border border-black/[0.08] p-6 text-center space-y-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#EDF6F3] text-[#1F5F5B] flex items-center justify-center mx-auto">
                <CalendarCheck2 className="w-5 h-5" strokeWidth={1.75} />
              </div>
              <div className="text-sm font-semibold text-[#141413]">
                {isSelectedFuture ? 'Chưa có kế hoạch chi cho ngày này' : 'Ngày không chi tiêu'}
              </div>
              <p className="text-xs text-[#575753]">
                {isSelectedFuture
                  ? `Bạn có thể ghi trước giao dịch dự kiến cho ngày ${selectedDayShort}.`
                  : `Không có giao dịch nào được ghi nhận trong ngày ${selectedDayShort}.`}
              </p>
              <button
                type="button"
                onClick={() => onAddTxForDate(selectedBucket.isoDate)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#f7f7f5] hover:bg-[#f0efea] border border-black/[0.08] text-xs font-semibold text-[#141413] transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Ghi giao dịch cho {selectedDayShort}
              </button>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-black/[0.08] shadow-2xs divide-y divide-black/[0.06] overflow-hidden">
              {selectedBucket.txs.map((t) => {
                const timeStr = extractTimeHHmm(t.transactionDate);
                const resolvedIcon =
                  t.categoryIcon || (t.categoryId ? catIconMap.get(Number(t.categoryId)) : undefined);
                const metaParts = [
                  timeStr,
                  selectedDayShort,
                  t.type === 'TRANSFER' ? 'Chuyển ví nội bộ' : t.categoryName,
                  t.walletName ? (t.targetWalletName ? `${t.walletName} → ${t.targetWalletName}` : t.walletName) : '',
                ].filter(Boolean);

                return (
                  <div
                    key={t.id}
                    className="p-3.5 sm:p-4 flex items-center gap-3 hover:bg-[#fafaf8] transition-colors group"
                  >
                    <CategoryIconBadge
                      name={t.categoryName}
                      icon={resolvedIcon}
                      color={t.categoryColor}
                      type={t.type}
                      size="md"
                    />
                    <div
                      onClick={() => onEditTx(t)}
                      className="min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-sm font-semibold text-[#141413] truncate">
                          {t.description || t.categoryName || 'Giao dịch'}
                        </div>
                        <div
                          className={
                            'text-sm font-bold tabular-nums shrink-0 ' +
                            (t.type === 'INCOME'
                              ? 'text-[#1F5F5B]'
                              : t.type === 'TRANSFER'
                              ? 'text-[#2B4C7E]'
                              : 'text-[#141413]')
                          }
                        >
                          {t.type === 'INCOME' ? '+' : t.type === 'EXPENSE' ? '-' : ''}
                          {formatVND(t.amount)}
                        </div>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-[#575753]">
                        <span className="truncate tabular-nums">
                          {metaParts.join(' · ')}
                        </span>
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-0.5 shrink-0 -mr-1.5 sm:opacity-75 sm:group-hover:opacity-100 transition-opacity"
                        >
                          <button
                            type="button"
                            onClick={() => onEditTx(t)}
                            title="Chỉnh sửa giao dịch"
                            aria-label={`Chỉnh sửa ${t.description || t.categoryName || 'giao dịch'}`}
                            className="p-1.5 text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] rounded-lg cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteTx(t.id)}
                            title="Xóa giao dịch"
                            aria-label={`Xóa ${t.description || t.categoryName || 'giao dịch'}`}
                            className="p-1.5 text-[#8a8a84] hover:text-[#B9382C] hover:bg-[#B9382C]/10 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
