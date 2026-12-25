import { Flame, ShieldCheck, ShieldAlert, TrendingUp, AlertTriangle, Clock, SlidersHorizontal } from 'lucide-react';
import { resolveCategoryColor } from '../utils/ledgerColors';

interface AnalyticsWidgetsProps {
  analytics: any;
  loading?: boolean;
  transactions?: any[];
  onOpenBudgetSettings: () => void;
  onOpenCategories?: () => void;
  onOpenAiProtection?: () => void;
}

const formatVND = (n: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(n || 0);

const formatMonthVN = (ym?: string) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
  const [y, m] = ym.split('-');
  return `${m}/${y}`;
};

export default function AnalyticsWidgets({ analytics, loading, transactions = [], onOpenBudgetSettings, onOpenCategories, onOpenAiProtection }: AnalyticsWidgetsProps) {
  if (loading && !analytics) {
    return (
      <div className="bg-white p-6 rounded-2xl border border-black/[0.08] text-xs text-[#575753]">
        Đang tính toán tốc độ tiêu dùng & biến động kỳ...
      </div>
    );
  }
  if (!analytics) return null;

  const status = analytics.overallBurnStatus || 'NO_BUDGET';
  const statusStyles: Record<string, { badge: string; bar: string; label: string }> = {
    SAFE: { badge: 'bg-emerald-50 text-[#1F5F5B]', bar: 'bg-[#1F5F5B]', label: 'Trong tầm kiểm soát' },
    WARNING: { badge: 'bg-amber-50 text-[#C4922B]', bar: 'bg-[#C4922B]', label: 'Sắp chạm hạn mức' },
    DANGER: { badge: 'bg-rose-50 text-[#B9382C]', bar: 'bg-[#B9382C]', label: 'Chi tiêu quá nhanh' },
    EXCEEDED: { badge: 'bg-rose-100 text-[#991b1b]', bar: 'bg-[#B9382C]', label: 'Đã vượt ngân sách' },
    NO_BUDGET: { badge: 'bg-[#f0efea] text-[#575753]', bar: 'bg-[#8a8a84]', label: 'Chưa đặt ngân sách' },
  };
  const st = statusStyles[status] || statusStyles.NO_BUDGET;
  const needsProtection =
    status === 'EXCEEDED' ||
    status === 'DANGER' ||
    (analytics.categoryBurnRates || []).some((b: any) => b.status === 'EXCEEDED' || b.status === 'DANGER');

  const anomalies = (analytics.categoryAnomalies || []).filter((a: any) => a.currentSpent > 0);
  const spikes = anomalies.filter((a: any) => a.spike);

  const nowDate = new Date();
  const currentMonthYm =
    analytics.month && /^\d{4}-\d{2}$/.test(analytics.month)
      ? analytics.month
      : `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}`;
  const [curYearNum, curMonthNum] = currentMonthYm.split('-').map(Number);

  const currentMonthExpense = Number(analytics.totalExpense || 0);
  const previousMonthExpense = Number(analytics.previousMonthExpense || 0);
  const monthDelta = currentMonthExpense - previousMonthExpense;
  const monthDeltaPct =
    previousMonthExpense > 0
      ? Math.round((monthDelta / previousMonthExpense) * 100)
      : currentMonthExpense > 0
      ? 100
      : 0;

  const curQ = Math.floor((curMonthNum - 1) / 3) + 1;
  const curQYear = curYearNum;
  const prevQ = curQ === 1 ? 4 : curQ - 1;
  const prevQYear = curQ === 1 ? curYearNum - 1 : curYearNum;

  const sumQuarterExpense = (year: number, quarter: number) => {
    const startM = (quarter - 1) * 3 + 1;
    const endM = quarter * 3;
    return (transactions || [])
      .filter((t: any) => {
        if (t?.type !== 'EXPENSE' || !t?.transactionDate) return false;
        const dStr = String(t.transactionDate);
        const y = Number(dStr.slice(0, 4));
        const m = Number(dStr.slice(5, 7));
        return y === year && m >= startM && m <= endM;
      })
      .reduce((sum: number, t: any) => sum + Number(t.amount || 0), 0);
  };

  const curQuarterExpense = sumQuarterExpense(curQYear, curQ);
  const prevQuarterExpense = sumQuarterExpense(prevQYear, prevQ);
  const quarterDelta = curQuarterExpense - prevQuarterExpense;
  const quarterDeltaPct =
    prevQuarterExpense > 0
      ? Math.round((quarterDelta / prevQuarterExpense) * 100)
      : curQuarterExpense > 0
      ? 100
      : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 apple-stagger">
      <div className="bg-white p-5 rounded-2xl border border-black/[0.08] shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-[#141413]" />
              <h3 className="font-semibold text-[#141413] text-base">Theo dõi ngân sách tháng</h3>
            </div>
            <p className="text-xs text-[#575753] mt-0.5">
              Tháng {formatMonthVN(analytics.month)} • Đã qua {analytics.daysElapsed}/{analytics.daysInMonth} ngày ({analytics.timeElapsedPct}%)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className={'px-2.5 py-1 rounded-md text-[11px] font-semibold ' + st.badge}>
              {st.label}
            </span>
            <button
              type="button"
              onClick={onOpenBudgetSettings}
              className="p-1.5 rounded-lg bg-[#f0efea] hover:bg-[#e5e4de] text-[#141413] cursor-pointer"
              title="Đặt ngân sách tổng tháng"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="p-3.5 rounded-lg bg-[#f7f7f5] border border-black/[0.06]">
            <div className="text-xs font-medium text-[#575753]">Nên chi tối đa / ngày</div>
            <div className="text-xl sm:text-2xl font-bold text-[#141413] mt-1 tabular-nums">
              {analytics.overallBudgetLimit > 0 ? formatVND(analytics.safeToSpendPerDay) : '—'}
            </div>
            <div className="text-[11px] text-[#575753] mt-1 flex items-center gap-1">
              <Clock className="w-3 h-3" /> Còn {analytics.daysRemaining} ngày trong tháng
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#f7f7f5] border border-black/[0.06]">
            <div className="text-xs font-medium text-[#575753]">Nhịp độ chi tiêu</div>
            <div className="text-xl sm:text-2xl font-bold text-[#141413] mt-1 tabular-nums">
              {analytics.overallBudgetLimit > 0 ? `${analytics.overallBurnRateRatio}x` : '—'}
            </div>
            <div className="text-[11px] text-[#575753] mt-1">
              Đã dùng <strong>{analytics.overallSpentPct}%</strong> / {analytics.timeElapsedPct}% thời gian
            </div>
          </div>
        </div>

        {analytics.overallBudgetLimit > 0 && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-[#575753]">
              <span>Đã chi: <strong className="text-[#141413] tabular-nums">{formatVND(analytics.totalExpense)}</strong></span>
              <span>Ngân sách: <strong className="text-[#141413] tabular-nums">{formatVND(analytics.overallBudgetLimit)}</strong></span>
            </div>
            <div className="relative w-full h-3 bg-black/[0.08] rounded-full overflow-hidden">
              <div
                className={'h-full rounded-full transition-all duration-700 ' + st.bar}
                style={{ width: `${Math.min(analytics.overallSpentPct, 100)}%` }}
              />
              <div
                title={`Mốc thời gian đã trôi qua: ${analytics.timeElapsedPct}%`}
                style={{ left: `${Math.min(analytics.timeElapsedPct, 99)}%` }}
                className="absolute top-0 bottom-0 w-0.5 bg-[#141413]"
              />
            </div>
            <div className="text-[11px] text-[#575753] leading-relaxed">
              {analytics.overallBurnMessage}
            </div>
          </div>
        )}

        {(analytics.categoryBurnRates || []).length > 0 && (
          <div className="pt-3 border-t border-black/[0.06] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#575753]">Tiến độ theo từng danh mục</div>
              {onOpenCategories && (
                <button
                  type="button"
                  onClick={onOpenCategories}
                  className="text-xs font-semibold text-[#1F5F5B] hover:underline cursor-pointer"
                >
                  Điều chỉnh →
                </button>
              )}
            </div>
            <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
              {analytics.categoryBurnRates.map((b: any) => (
                <div key={b.categoryId} className="flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-lg bg-[#f7f7f5]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: resolveCategoryColor(b.categoryName, b.color, 'EXPENSE') }} />
                    <span className="font-semibold text-[#141413] truncate">{b.categoryName}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-[#575753] hidden sm:inline">{b.message}</span>
                    <span className={
                      'px-2 py-0.5 rounded-md text-[10px] font-bold ' +
                      (b.status === 'EXCEEDED' || b.status === 'DANGER'
                        ? 'bg-rose-50 text-[#B9382C]'
                        : b.status === 'WARNING'
                        ? 'bg-amber-50 text-[#C4922B]'
                        : 'bg-emerald-50 text-[#1F5F5B]')
                    }>
                      {b.spentPct}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {needsProtection && onOpenAiProtection && (
          <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 text-xs text-[#141413]">
              <ShieldAlert className="w-4 h-4 text-[#B9382C] shrink-0" />
              <span className="font-medium">Cảnh báo vượt hạn mức — Xem đề xuất bảo vệ dòng tiền tháng này & tháng sau</span>
            </div>
            <button
              type="button"
              onClick={onOpenAiProtection}
              className="text-xs font-semibold text-[#B9382C] hover:underline shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B9382C]"
            >
              Xem đề xuất AI →
            </button>
          </div>
        )}
      </div>

      <div className="bg-white p-5 rounded-2xl border border-black/[0.08] shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#141413]" />
              <h3 className="font-semibold text-[#141413] text-base">Biến động chi tiêu giữa các kỳ</h3>
            </div>
            <p className="text-xs text-[#575753] mt-0.5">
              So sánh chi tiêu tháng {formatMonthVN(currentMonthYm)} với tháng trước & quý trước
            </p>
          </div>
          <span className={'px-2.5 py-1 rounded-md text-[11px] font-semibold tabular-nums ' + (monthDelta > 0 ? 'bg-rose-50 text-[#B9382C]' : 'bg-emerald-50 text-[#1F5F5B]')}>
            {monthDelta > 0 ? '+' : ''}{monthDeltaPct}% vs tháng trước
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-3.5 rounded-lg bg-[#f7f7f5] border border-black/[0.06]">
            <div className="text-[#575753]">Tháng này ({formatMonthVN(currentMonthYm)})</div>
            <div className="text-base font-bold text-[#141413] mt-1 tabular-nums">{formatVND(currentMonthExpense)}</div>
            <div className="text-[11px] text-[#8a8a84] mt-1">Chi tiêu kỳ hiện tại</div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#f7f7f5] border border-black/[0.06]">
            <div className="text-[#575753]">So với tháng trước ({formatMonthVN(analytics.previousMonth)})</div>
            <div className="text-base font-bold text-[#141413] mt-1 tabular-nums">{formatVND(previousMonthExpense)}</div>
            <div className={'text-[11px] font-semibold mt-1 tabular-nums ' + (monthDelta > 0 ? 'text-[#B9382C]' : 'text-[#1F5F5B]')}>
              {monthDelta > 0 ? '+' : ''}{formatVND(monthDelta)} ({monthDelta > 0 ? '+' : ''}{monthDeltaPct}%)
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#f7f7f5] border border-black/[0.06]">
            <div className="text-[#575753]">Quý {curQ}/{curQYear} vs Quý {prevQ}/{prevQYear}</div>
            <div className="text-sm font-bold text-[#141413] mt-1 tabular-nums">{formatVND(curQuarterExpense)}</div>
            <div className="text-[11px] text-[#8a8a84] mt-0.5 tabular-nums">Quý trước: {formatVND(prevQuarterExpense)}</div>
            <div className={'text-[11px] font-semibold mt-0.5 tabular-nums ' + (quarterDelta > 0 ? 'text-[#B9382C]' : 'text-[#1F5F5B]')}>
              {quarterDelta > 0 ? '+' : ''}{formatVND(quarterDelta)} ({quarterDelta > 0 ? '+' : ''}{quarterDeltaPct}%)
            </div>
          </div>
        </div>

        {spikes.length === 0 ? (
          <div className="p-4 rounded-lg bg-emerald-50/60 border border-emerald-200/70 flex items-center gap-2.5 text-xs text-[#1F5F5B] font-medium">
            <ShieldCheck className="w-5 h-5 shrink-0" />
            <span>Không phát hiện danh mục nào tăng đột biến so với kỳ trước và trung bình 3 tháng gần nhất.</span>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
            {spikes.slice(0, 4).map((item: any) => (
              <div key={item.categoryId} className="p-3.5 rounded-lg bg-rose-50/50 border border-rose-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-[#B9382C] shrink-0" />
                    <span className="font-bold text-xs text-[#141413] truncate">{item.categoryName}</span>
                  </div>
                  <span className="text-xs font-bold text-[#B9382C] shrink-0 tabular-nums">
                    +{formatVND(item.deltaVsPrev)} ({item.deltaVsPrevPct >= 0 ? '+' : ''}{item.deltaVsPrevPct}%)
                  </span>
                </div>
                <div className="text-[11px] text-[#575753]">
                  Kỳ này: <strong>{formatVND(item.currentSpent)}</strong> • Kỳ trước: {formatVND(item.previousSpent)} • TB 3T: {formatVND(item.avg3MonthsSpent)}
                </div>
                {(item.topTransactions || []).length > 0 && (
                  <div className="pt-1.5 border-t border-rose-200/70 space-y-1">
                    <div className="text-[11px] font-medium text-[#575753]">Nguyên nhân từ giao dịch lớn nhất:</div>
                    {item.topTransactions.map((tx: any) => (
                      <div key={tx.id} className="flex items-center justify-between text-[11px] text-[#575753]">
                        <span className="truncate pr-2">• {tx.description} ({tx.date})</span>
                        <span className="font-semibold text-[#141413] shrink-0 tabular-nums">{formatVND(tx.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
