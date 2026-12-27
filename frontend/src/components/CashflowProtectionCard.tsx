import { useEffect, useMemo, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  ArrowRightLeft,
  CalendarClock,
  SlidersHorizontal,
  Bot,
  Check,
  X,
  Activity,
  CheckCircle2,
  Trash2,
  TrendingDown,
  Target,
  BarChart3,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { CategoryIconBadge } from './CategoryIcon';

export type ProtectionTabKey = 'proposals' | 'active' | 'report';

interface CashflowProtectionCardProps {
  plan: any;
  effectivenessReport?: any;
  currentMonthlyBudget?: number;
  requestedTab?: ProtectionTabKey;
  requestedTabSeq?: number;
  onCommitAction?: (action: any) => Promise<boolean | void> | boolean | void;
  onApplyAllSmartBudgets?: (
    items: { categoryId: number; suggestedLimit: number }[],
    recommendedMonthlyBudget?: number
  ) => Promise<boolean | void> | boolean | void;
  onCompleteCommitment?: (commitmentId: number) => Promise<boolean | void> | boolean | void;
  onDeleteCommitment?: (commitmentId: number, title: string) => Promise<boolean | void> | boolean | void;
  onApplyCategoryLimit?: (
    categoryId: number,
    suggestedLimit: number,
    categoryName: string
  ) => Promise<boolean | void> | boolean | void;
  onApplyMonthlyBudget?: (suggestedBudget: number) => Promise<boolean | void> | boolean | void;
  onAskAiDetailed?: (customPrompt?: string) => void;
}

const formatVND = (n: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(Math.round(n || 0));

const formatCompactVND = (n: number) => {
  const abs = Math.abs(n || 0);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    const tr = abs / 1_000_000;
    return `${sign}${tr >= 10 ? Math.round(tr) : tr.toFixed(1).replace('.0', '')}tr`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)}k`;
  }
  return `${Math.round(n || 0)}`;
};

const formatMonthVN = (ym?: string) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
  const [y, m] = ym.split('-');
  return `${m}/${y}`;
};

const formatDateShortVN = (iso?: string) => {
  if (!iso || iso.length < 10) return iso || '';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
};

export default function CashflowProtectionCard({
  plan,
  effectivenessReport,
  currentMonthlyBudget = 0,
  requestedTab,
  requestedTabSeq = 0,
  onCommitAction,
  onApplyAllSmartBudgets,
  onCompleteCommitment,
  onDeleteCommitment,
  onApplyCategoryLimit,
  onApplyMonthlyBudget,
  onAskAiDetailed,
}: CashflowProtectionCardProps) {
  const [viewTab, setViewTab] = useState<ProtectionTabKey>('proposals');
  const [horizon, setHorizon] = useState<'current' | 'future'>('current');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [appliedKeys, setAppliedKeys] = useState<Record<string, boolean>>({});
  const [selectedChartCommitmentId, setSelectedChartCommitmentId] = useState<number | null>(null);

  useEffect(() => {
    setAppliedKeys({});
  }, [plan?.month]);

  useEffect(() => {
    if (requestedTab) {
      setViewTab(requestedTab);
    }
  }, [requestedTab, requestedTabSeq]);

  const activeCommitments: any[] = effectivenessReport?.activeCommitments || [];
  const allEvaluations: any[] = effectivenessReport?.allEvaluations || [];

  const chartCandidates = useMemo(
    () => allEvaluations.filter((e: any) => Array.isArray(e.trajectory) && e.trajectory.length > 0),
    [allEvaluations]
  );

  useEffect(() => {
    if (chartCandidates.length === 0) {
      setSelectedChartCommitmentId(null);
      return;
    }
    if (
      selectedChartCommitmentId &&
      chartCandidates.some((c: any) => c.id === selectedChartCommitmentId)
    ) {
      return;
    }
    const preferredId = effectivenessReport?.featuredCommitmentId ?? chartCandidates[0].id;
    setSelectedChartCommitmentId(preferredId);
  }, [chartCandidates, effectivenessReport?.featuredCommitmentId, selectedChartCommitmentId]);

  if (!plan) return null;

  const riskLevel = plan.riskLevel || 'SAFE';
  const riskMeta: Record<string, { label: string; badge: string; isAlert: boolean }> = {
    EXCEEDED: {
      label: 'Đã vượt hạn mức',
      badge: 'bg-rose-50 text-[#B9382C] border border-rose-200',
      isAlert: true,
    },
    AT_RISK: {
      label: 'Nguy cơ vượt hạn mức',
      badge: 'bg-amber-50 text-[#C4922B] border border-amber-200',
      isAlert: true,
    },
    SAFE: {
      label: 'Trong ngưỡng an toàn',
      badge: 'bg-emerald-50 text-[#1F5F5B] border border-emerald-200',
      isAlert: false,
    },
    NO_BUDGET: {
      label: 'Chưa đặt hạn mức',
      badge: 'bg-[#f0efea] text-[#575753] border border-black/[0.08]',
      isAlert: false,
    },
  };
  const rm = riskMeta[riskLevel] || riskMeta.SAFE;

  const priorityMeta: Record<string, { label: string; cls: string }> = {
    URGENT: { label: 'Cần xử lý ngay', cls: 'bg-rose-50 text-[#B9382C] border border-rose-200/70' },
    HIGH: { label: 'Ưu tiên cao', cls: 'bg-amber-50 text-[#C4922B] border border-amber-200/70' },
    MEDIUM: { label: 'Khuyến nghị', cls: 'bg-[#f0efea] text-[#575753] border border-black/[0.06]' },
  };

  const verdictMeta: Record<string, { cls: string }> = {
    HIGHLY_EFFECTIVE: { cls: 'bg-emerald-50 text-[#1F5F5B] border border-emerald-200' },
    PARTIALLY_EFFECTIVE: { cls: 'bg-amber-50 text-[#C4922B] border border-amber-200' },
    NEEDS_ADJUSTMENT: { cls: 'bg-rose-50 text-[#B9382C] border border-rose-200' },
    EARLY_TRACKING: { cls: 'bg-[#f0efea] text-[#575753] border border-black/[0.08]' },
  };

  const findMatchingActiveCommitment = (act: any) => {
    const targetMonth = act.horizon === 'FUTURE' ? undefined : plan.month;
    return activeCommitments.find((c: any) => {
      if (c.actionCode !== act.code) return false;
      if (targetMonth && c.targetMonth !== targetMonth) return false;
      if (act.targetCategoryId && c.targetCategoryId) {
        return Number(c.targetCategoryId) === Number(act.targetCategoryId);
      }
      if (act.categoryName && c.targetCategoryName) {
        return String(c.targetCategoryName).toLowerCase() === String(act.categoryName).toLowerCase();
      }
      return true;
    });
  };

  const handleCommit = async (act: any, idx: number) => {
    if (!onCommitAction || busyKey !== null) return;
    const key = `commit-${act.code}-${act.targetCategoryId || idx}`;
    setBusyKey(key);
    try {
      const ok = await onCommitAction(act);
      if (ok !== false) {
        setAppliedKeys((prev) => ({ ...prev, [key]: true }));
        setViewTab('active');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleApplyCat = async (item: any) => {
    if (!onApplyCategoryLimit || !item.categoryId || busyKey !== null) return;
    const key = `cat-${item.categoryId}`;
    setBusyKey(key);
    try {
      const ok = await onApplyCategoryLimit(item.categoryId, item.suggestedLimit, item.categoryName);
      if (ok !== false) {
        setAppliedKeys((prev) => ({ ...prev, [key]: true }));
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleApplyAllSmart = async () => {
    const suggested = (plan.nextMonthSuggestedBudgets || []).filter(
      (s: any) => s.categoryId && Number(s.suggestedLimit) > 0
    );
    if (!onApplyAllSmartBudgets || suggested.length === 0 || busyKey !== null) return;
    setBusyKey('batch-smart');
    try {
      const payload = suggested.map((s: any) => ({
        categoryId: Number(s.categoryId),
        suggestedLimit: Number(s.suggestedLimit),
      }));
      const ok = await onApplyAllSmartBudgets(
        payload,
        Number(plan.nextMonthRecommendedBudget || 0) > 0
          ? Number(plan.nextMonthRecommendedBudget)
          : undefined
      );
      if (ok !== false) {
        setAppliedKeys((prev) => ({ ...prev, 'batch-smart': true }));
        setViewTab('active');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleApplyMonthly = async () => {
    if (!onApplyMonthlyBudget || !(plan.nextMonthRecommendedBudget > 0) || busyKey !== null) return;
    const key = 'monthly-cap';
    setBusyKey(key);
    try {
      const ok = await onApplyMonthlyBudget(plan.nextMonthRecommendedBudget);
      if (ok !== false) {
        setAppliedKeys((prev) => ({ ...prev, [key]: true }));
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleComplete = async (id: number) => {
    if (!onCompleteCommitment || busyKey !== null) return;
    const key = `done-${id}`;
    setBusyKey(key);
    try {
      const ok = await onCompleteCommitment(id);
      if (ok !== false) {
        setSelectedChartCommitmentId(id);
        setViewTab('report');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (id: number, title: string) => {
    if (!onDeleteCommitment || busyKey !== null) return;
    const key = `del-${id}`;
    setBusyKey(key);
    try {
      await onDeleteCommitment(id, title);
    } finally {
      setBusyKey(null);
    }
  };

  const diagnostics = plan.diagnostics || null;
  const categoryVariances: any[] = diagnostics?.categoryVariances || [];
  const currentActions: any[] = plan.currentMonthActions || [];
  const futureActions: any[] = plan.futureActions || [];
  const suggestedBudgets: any[] = plan.nextMonthSuggestedBudgets || [];

  const canApplyMonthly =
    Boolean(onApplyMonthlyBudget) &&
    Number(plan.nextMonthRecommendedBudget || 0) > 0 &&
    Math.round(Number(plan.nextMonthRecommendedBudget)) !== Math.round(Number(currentMonthlyBudget || 0));
  const monthlyApplied = Boolean(appliedKeys['monthly-cap']);

  const overrunDisplay =
    plan.overrunAmount > 0
      ? plan.overrunAmount
      : plan.projectedOverrun > 0
      ? plan.projectedOverrun
      : 0;

  const selectedChartEval =
    chartCandidates.find((c: any) => c.id === selectedChartCommitmentId) ||
    chartCandidates[0] ||
    null;

  return (
    <div className="bg-white p-4 sm:p-5 rounded-2xl border border-black/[0.08] shadow-2xs space-y-4 min-w-0">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-sm sm:text-base text-[#141413] flex items-center gap-2">
            {rm.isAlert ? (
              <ShieldAlert className="w-4 h-4 text-[#B9382C] shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-[#1F5F5B] shrink-0" />
            )}
            <span>Bảo vệ dòng tiền & Đo lường hiệu quả AI</span>
          </h3>
          <p className="text-xs text-[#575753] mt-1 leading-relaxed">{plan.summary}</p>
        </div>
        <span className={'px-2.5 py-1 rounded-md text-[11px] font-semibold shrink-0 ' + rm.badge}>
          {rm.label}
        </span>
      </div>

      {/* Closed-loop 3-Tab Switcher */}
      <div
        role="tablist"
        aria-label="Chế độ bảo vệ dòng tiền khép kín"
        className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#f0efea]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={viewTab === 'proposals'}
          onClick={() => setViewTab('proposals')}
          className={
            'min-h-[42px] px-2 sm:px-3 py-2 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413] flex items-center justify-center gap-1.5 ' +
            (viewTab === 'proposals'
              ? 'bg-white text-[#141413] shadow-2xs'
              : 'text-[#575753] hover:text-[#141413]')
          }
        >
          <span>Đề xuất định lượng</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={viewTab === 'active'}
          onClick={() => setViewTab('active')}
          className={
            'min-h-[42px] px-2 sm:px-3 py-2 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413] flex items-center justify-center gap-1.5 ' +
            (viewTab === 'active'
              ? 'bg-white text-[#141413] shadow-2xs'
              : 'text-[#575753] hover:text-[#141413]')
          }
        >
          <span>Đang thực hiện</span>
          {activeCommitments.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-[#1F5F5B]/12 text-[#1F5F5B] text-[10px] font-semibold tabular-nums">
              {activeCommitments.length}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={viewTab === 'report'}
          onClick={() => setViewTab('report')}
          className={
            'min-h-[42px] px-2 sm:px-3 py-2 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413] flex items-center justify-center gap-1.5 ' +
            (viewTab === 'report'
              ? 'bg-white text-[#141413] shadow-2xs'
              : 'text-[#575753] hover:text-[#141413]')
          }
        >
          <span>Báo cáo hiệu quả</span>
          {(effectivenessReport?.avgEffectivenessScore || 0) > 0 && (
            <span className="hidden sm:inline-block px-1.5 py-0.5 rounded-md bg-[#f0efea] text-[#141413] text-[10px] font-semibold tabular-nums">
              {effectivenessReport.avgEffectivenessScore}/100
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: QUANTITATIVE PROPOSALS */}
      {viewTab === 'proposals' && (
        <div className="space-y-4">
          {/* Horizon Switch */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
            <button
              type="button"
              onClick={() => setHorizon('current')}
              className={
                'min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413] ' +
                (horizon === 'current'
                  ? 'bg-[#141413] text-white font-semibold'
                  : 'text-[#575753] hover:text-[#141413]')
              }
            >
              Tháng này (Ứng phó)
            </button>
            <button
              type="button"
              onClick={() => setHorizon('future')}
              className={
                'min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413] ' +
                (horizon === 'future'
                  ? 'bg-[#141413] text-white font-semibold'
                  : 'text-[#575753] hover:text-[#141413]')
              }
            >
              Tháng sau (Phòng ngừa)
            </button>
          </div>

          {horizon === 'current' ? (
            <div className="space-y-4">
              {/* Top 3 Quantitative Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
                  <div className="text-[11px] font-medium text-[#575753]">
                    {plan.overrunAmount > 0 ? 'Đã vượt hạn mức' : 'Dự phóng vượt cuối kỳ'}
                  </div>
                  <div
                    className={
                      'text-sm sm:text-base font-semibold mt-1 tabular-nums truncate ' +
                      (overrunDisplay > 0 ? 'text-[#B9382C]' : 'text-[#1F5F5B]')
                    }
                  >
                    {overrunDisplay > 0 ? formatVND(overrunDisplay) : '0 ₫'}
                  </div>
                  <div className="text-[11px] text-[#8a8a84] mt-0.5 tabular-nums">
                    Dự phóng tháng {formatMonthVN(plan.month)}: {formatVND(plan.projectedMonthExpense || 0)}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
                  <div className="text-[11px] font-medium text-[#575753]">Nhịp chi biến đổi / ngày</div>
                  <div className="text-sm sm:text-base font-semibold text-[#141413] mt-1 tabular-nums truncate">
                    {formatVND(diagnostics?.variableDailyRate ?? plan.currentDailyRunRate ?? 0)}
                  </div>
                  <div className="text-[11px] text-[#8a8a84] mt-0.5 tabular-nums">
                    Đã tách {formatVND(diagnostics?.fixedMonthSpent || 0)} chi cố định
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
                  <div className="text-[11px] font-medium text-[#575753]">Trần an toàn còn lại / ngày</div>
                  <div className="text-sm sm:text-base font-semibold text-[#141413] mt-1 tabular-nums truncate">
                    {plan.effectiveBudget > 0 ? formatVND(plan.protectedSafeDaily || 0) : '—'}
                  </div>
                  {plan.dailyCutNeeded > 0 ? (
                    <div className="text-[11px] font-medium text-[#B9382C] mt-0.5 tabular-nums">
                      Cần hãm {formatVND(plan.dailyCutNeeded)}/ngày ({plan.daysRemaining ?? 0} ngày)
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#1F5F5B] mt-0.5">Đang giữ nhịp an toàn</div>
                  )}
                </div>
              </div>

              {/* Root-Cause Statistical Diagnostics */}
              {diagnostics && (
                <div className="p-3.5 rounded-xl bg-[#f7f7f5] border border-black/[0.06] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[#141413] flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-[#1F5F5B]" />
                      <span>Chẩn đoán nguyên nhân gốc từ lịch sử giao dịch</span>
                    </div>
                    <span className="text-[11px] text-[#8a8a84] tabular-nums">
                      Đối chiếu chuẩn TB 3–6 tháng
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div className="p-2.5 rounded-lg bg-white border border-black/[0.06]">
                      <div className="text-[11px] text-[#575753]">Nhịp chi Cuối tuần vs Ngày thường</div>
                      <div className="font-semibold text-[#141413] mt-0.5 tabular-nums">
                        {diagnostics.weekendMultiplier}× ({formatCompactVND(diagnostics.weekendAvgSpend)} vs{' '}
                        {formatCompactVND(diagnostics.weekdayAvgSpend)})
                      </div>
                      <div className="text-[11px] text-[#8a8a84] mt-0.5">
                        {diagnostics.weekendMultiplier >= 1.35
                          ? 'Tăng mạnh vào Thứ 7 – CN'
                          : 'Phân bổ tuần ổn định'}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-white border border-black/[0.06]">
                      <div className="text-[11px] text-[#575753]">Giao dịch đột biến (&gt; μ + 1.5σ)</div>
                      <div className="font-semibold text-[#141413] mt-0.5 tabular-nums">
                        {diagnostics.outlierTxCount} khoản • {formatVND(diagnostics.outlierTxTotal)}
                      </div>
                      <div className="text-[11px] text-[#8a8a84] mt-0.5 truncate" title={diagnostics.topOutlierLabel || ''}>
                        {diagnostics.topOutlierLabel || 'Không có khoản chi bất thường'}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-white border border-black/[0.06]">
                      <div className="text-[11px] text-[#575753]">Chi lẻ lặp lại (≤ 100.000 ₫)</div>
                      <div className="font-semibold text-[#141413] mt-0.5 tabular-nums">
                        {diagnostics.smallRepeatTxCount} lần • {formatVND(diagnostics.smallRepeatTxTotal)}
                      </div>
                      <div className="text-[11px] text-[#8a8a84] mt-0.5">
                        Tần suất chi vặt tích lũy trong kỳ
                      </div>
                    </div>
                  </div>

                  {categoryVariances.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] font-medium text-[#575753]">
                        Phân rã biến thiên & Độ co giãn danh mục (CV = σ/μ, Sàn sinh hoạt P25)
                      </div>
                      <div className="space-y-1.5">
                        {categoryVariances.map((v: any, idx: number) => (
                          <div
                            key={v.categoryId || idx}
                            className="px-2.5 py-2 rounded-lg bg-white border border-black/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <CategoryIconBadge
                                name={v.categoryName}
                                icon={v.icon}
                                color={v.color}
                                type="EXPENSE"
                                size="xs"
                              />
                              <span className="font-medium text-[#141413] truncate">{v.categoryName}</span>
                              <span className="px-1.5 py-0.5 rounded bg-[#f0efea] text-[#575753] text-[10px] font-medium shrink-0">
                                {v.classification === 'FIXED' ? 'Cố định' : 'Linh hoạt'} • CV {Number(v.cvElasticity || 0).toFixed(2)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0 tabular-nums text-[11px]">
                              <span className="text-[#141413] font-semibold">{formatVND(v.currentSpent)}</span>
                              {v.avg3MonthSpent > 0 && (
                                <span
                                  className={
                                    v.deltaPct > 10
                                      ? 'text-[#B9382C] font-medium'
                                      : v.deltaPct < -5
                                      ? 'text-[#1F5F5B] font-medium'
                                      : 'text-[#8a8a84]'
                                  }
                                >
                                  {v.deltaPct > 0 ? '+' : ''}
                                  {v.deltaPct}% vs TB 3T
                                </span>
                              )}
                              <span className="hidden sm:inline text-[#8a8a84]">
                                Sàn P25: {formatCompactVND(v.p25Floor)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Quantitative Executable Action Cards */}
              <div className="space-y-2.5">
                {currentActions.map((act: any, idx: number) => {
                  const pm = priorityMeta[act.priority] || priorityMeta.MEDIUM;
                  const isRealloc = act.code === 'REALLOCATE_BUDGET';
                  const isLock = act.code === 'LOCK_UPCOMING_RECURRING';
                  const activeMatch = findMatchingActiveCommitment(act);
                  const key = `commit-${act.code}-${act.targetCategoryId || idx}`;
                  const isBusy = busyKey === key;

                  return (
                    <div
                      key={`${act.code}-${act.targetCategoryId || idx}`}
                      className="p-3.5 rounded-xl bg-white border border-black/[0.08] space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0 flex-1">
                          {isRealloc ? (
                            <ArrowRightLeft className="w-4 h-4 text-[#1F5F5B] shrink-0 mt-0.5" />
                          ) : isLock ? (
                            <CalendarClock className="w-4 h-4 text-[#C4922B] shrink-0 mt-0.5" />
                          ) : (
                            <Target className="w-4 h-4 text-[#141413] shrink-0 mt-0.5" />
                          )}
                          <span className="font-semibold text-xs sm:text-sm text-[#141413] leading-snug">
                            {act.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {typeof act.feasibilityScore === 'number' && act.feasibilityScore > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-[#f7f7f5] border border-black/[0.06] text-[#141413] text-[10px] font-medium tabular-nums">
                              Khả thi {act.feasibilityScore}%
                            </span>
                          )}
                          <span className={'px-2 py-0.5 rounded-md text-[10px] font-semibold ' + pm.cls}>
                            {pm.label}
                          </span>
                        </div>
                      </div>

                      <p className="text-xs text-[#575753] leading-relaxed">{act.detail}</p>

                      {act.formulaNote && (
                        <div className="px-2.5 py-1.5 rounded-lg bg-[#f7f7f5] text-[11px] text-[#575753] tabular-nums">
                          <span className="font-medium text-[#141413]">Cơ sở tính:</span> {act.formulaNote}
                        </div>
                      )}

                      <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] text-[#575753] tabular-nums">
                          {typeof act.projectedExpenseAfter === 'number' && act.projectedExpenseAfter > 0 ? (
                            <span>
                              Dự phóng sau áp dụng:{' '}
                              <span className="line-through text-[#8a8a84]">
                                {formatVND(plan.projectedMonthExpense)}
                              </span>{' '}
                              → <strong className="text-[#1F5F5B]">{formatVND(act.projectedExpenseAfter)}</strong>
                            </span>
                          ) : act.impactAmount > 0 ? (
                            <span>
                               Quy mô bảo vệ dự kiến:{' '}
                              <strong className="text-[#1F5F5B]">+{formatVND(act.impactAmount)}</strong>
                            </span>
                          ) : null}
                        </div>

                        {activeMatch ? (
                          <button
                            type="button"
                            onClick={() => setViewTab('active')}
                            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-50 text-[#1F5F5B] border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413]"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Đang theo dõi • Xem tiến độ</span>
                          </button>
                        ) : (
                          act.executable !== false &&
                          onCommitAction && (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => handleCommit(act, idx)}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#141413] hover:bg-[#2a2a28] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413]"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{isBusy ? 'Đang kích hoạt...' : 'Cam kết & Áp dụng'}</span>
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* FUTURE / NEXT MONTH PREVENTION */
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
                  <div className="text-[11px] font-medium text-[#575753]">Ngân sách đề xuất tháng sau</div>
                  <div className="text-sm sm:text-base font-semibold text-[#141413] mt-1 tabular-nums truncate">
                    {formatVND(plan.nextMonthRecommendedBudget || 0)}
                  </div>
                  {canApplyMonthly ? (
                    <button
                      type="button"
                      disabled={busyKey !== null || monthlyApplied}
                      onClick={handleApplyMonthly}
                      className="mt-2 min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#141413] hover:bg-[#2a2a28] text-white text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413]"
                    >
                      {monthlyApplied ? <Check className="w-3 h-3" /> : <SlidersHorizontal className="w-3 h-3" />}
                      <span>
                        {monthlyApplied
                          ? 'Đã cập nhật'
                          : busyKey === 'monthly-cap'
                          ? 'Đang lưu...'
                          : 'Áp dụng ngân sách tổng'}
                      </span>
                    </button>
                  ) : (
                    <div className="text-[11px] text-[#8a8a84] mt-0.5 tabular-nums">
                      Thu nhập TB: {formatVND(plan.avgMonthlyIncome || 0)}
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
                  <div className="text-[11px] font-medium text-[#575753]">Chi định kỳ cố định đầu kỳ</div>
                  <div className="text-sm sm:text-base font-semibold text-[#141413] mt-1 tabular-nums truncate">
                    {formatVND(plan.nextMonthFixedRecurring || 0)}
                  </div>
                  <div className="text-[11px] text-[#8a8a84] mt-0.5">Tách riêng trước khi chia hạn mức</div>
                </div>

                <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
                  <div className="text-[11px] font-medium text-[#575753]">Quỹ đệm dự phòng (10%)</div>
                  <div className="text-sm sm:text-base font-semibold text-[#1F5F5B] mt-1 tabular-nums truncate">
                    {formatVND(plan.emergencyBufferAmount || 0)}
                  </div>
                  <div className="text-[11px] text-[#8a8a84] mt-0.5">Hấp thụ giao dịch đột biến</div>
                </div>
              </div>

              <div className="space-y-2">
                {futureActions.map((act: any, idx: number) => {
                  const key = `commit-${act.code}-${idx}`;
                  const isBusy = busyKey === key;
                  return (
                    <div
                      key={act.code || idx}
                      className="p-3.5 rounded-xl bg-[#f7f7f5] border border-black/[0.06] space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold text-xs sm:text-sm text-[#141413]">{act.title}</div>
                        {typeof act.feasibilityScore === 'number' && (
                          <span className="px-2 py-0.5 rounded-md bg-white border border-black/[0.06] text-[10px] font-medium text-[#575753] tabular-nums">
                            Khả thi {act.feasibilityScore}%
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#575753] leading-relaxed">{act.detail}</p>
                      {act.executable && onCommitAction && (
                        <div className="pt-0.5 flex justify-end">
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => handleCommit(act, idx)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#141413] hover:bg-[#2a2a28] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413]"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'Đang lưu...' : 'Cam kết cho kỳ tới'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {suggestedBudgets.length > 0 && (
                <div className="pt-3 border-t border-black/[0.06] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-[#141413]">
                        Phân bổ hạn mức danh mục theo độ co giãn (CV) & Sàn P25
                      </div>
                      <div className="text-[11px] text-[#575753]">
                        Tự động tổng hợp từ dữ liệu chi thực tế 3–6 tháng gần nhất
                      </div>
                    </div>
                    {onApplyAllSmartBudgets && (
                      <button
                        type="button"
                        disabled={busyKey !== null || Boolean(appliedKeys['batch-smart'])}
                        onClick={handleApplyAllSmart}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#1F5F5B] hover:bg-[#174946] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413]"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>
                          {appliedKeys['batch-smart']
                            ? 'Đã áp dụng trọn bộ'
                            : busyKey === 'batch-smart'
                            ? 'Đang áp dụng...'
                            : `Áp dụng & Theo dõi (${suggestedBudgets.length} mục)`}
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {suggestedBudgets.map((s: any) => {
                      const key = `cat-${s.categoryId}`;
                      const isApplied = Boolean(appliedKeys[key]) || Boolean(appliedKeys['batch-smart']);
                      const isBusy = busyKey === key;
                      const changed = Math.round(Number(s.suggestedLimit)) !== Math.round(Number(s.currentLimit));
                      return (
                        <div
                          key={s.categoryId}
                          className="p-3 rounded-xl bg-white border border-black/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <CategoryIconBadge
                                name={s.categoryName}
                                icon={s.icon}
                                color={s.color}
                                type="EXPENSE"
                                size="xs"
                              />
                              <span className="font-semibold text-xs sm:text-sm text-[#141413]">
                                {s.categoryName}
                              </span>
                              <span className="text-xs text-[#575753] tabular-nums">
                                {s.currentLimit > 0 ? formatVND(s.currentLimit) : 'Chưa đặt'} →{' '}
                                <strong className="text-[#141413]">{formatVND(s.suggestedLimit)}</strong>
                              </span>
                            </div>
                            <p className="text-[11px] text-[#575753] leading-relaxed">{s.reason}</p>
                          </div>

                          {onApplyCategoryLimit && changed && (
                            <button
                              type="button"
                              disabled={busyKey !== null || isApplied}
                              onClick={() => handleApplyCat(s)}
                              className={
                                'min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413] ' +
                                (isApplied
                                  ? 'bg-emerald-50 text-[#1F5F5B] border border-emerald-200'
                                  : 'bg-[#141413] hover:bg-[#2a2a28] text-white')
                              }
                            >
                              {isApplied && <Check className="w-3.5 h-3.5" />}
                              <span>{isApplied ? 'Đã áp dụng' : isBusy ? 'Đang lưu...' : 'Áp dụng'}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ACTIVE COMMITMENTS */}
      {viewTab === 'active' && (
        <div className="space-y-3.5">
          {activeCommitments.length === 0 ? (
            <div className="p-6 rounded-xl bg-[#f7f7f5] border border-dashed border-black/[0.12] text-center space-y-2.5">
              <div className="text-sm font-semibold text-[#141413]">
                Chưa có cam kết nào đang chạy trong kỳ này
              </div>
              <p className="text-xs text-[#575753] max-w-md mx-auto leading-relaxed">
                Hãy chọn một phương án ở tab Đề xuất định lượng và bấm Cam kết & Áp dụng để hệ thống tự động đối chiếu giao dịch phát sinh hàng ngày.
              </p>
              <button
                type="button"
                onClick={() => setViewTab('proposals')}
                className="min-h-[38px] px-4 py-2 rounded-lg bg-[#141413] hover:bg-[#2a2a28] text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                Xem các đề xuất định lượng
              </button>
            </div>
          ) : (
            activeCommitments.map((c: any) => {
              const vm = verdictMeta[c.verdictCode] || verdictMeta.EARLY_TRACKING;
              const strip: any[] = c.dailyStrip || [];
              return (
                <div
                  key={c.id}
                  className="p-4 rounded-xl bg-[#f7f7f5] border border-black/[0.08] space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-white border border-black/[0.08] text-[11px] font-semibold text-[#141413] tabular-nums">
                          Kỳ {formatMonthVN(c.targetMonth)}
                        </span>
                        <span className="text-[11px] text-[#575753] tabular-nums">
                          {formatDateShortVN(c.startDate)} → {formatDateShortVN(c.endDate)} ({c.daysTracked}/{c.totalWindowDays} ngày)
                        </span>
                      </div>
                      <h4 className="font-semibold text-sm text-[#141413] mt-1.5">{c.title}</h4>
                    </div>
                    <span className={'px-2.5 py-1 rounded-md text-[11px] font-semibold shrink-0 tabular-nums ' + vm.cls}>
                      {c.verdictCode === 'EARLY_TRACKING'
                        ? c.verdictLabel
                        : `${c.verdictLabel} • ${c.effectivenessScore}/100`}
                    </span>
                  </div>

                  {/* Live Pre vs Post Metrics */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="p-3 rounded-lg bg-white border border-black/[0.06]">
                      <div className="text-[11px] text-[#575753]">Nhịp chi Trước → Sau (/ngày)</div>
                      <div className="text-xs sm:text-sm font-semibold text-[#141413] mt-1 tabular-nums">
                        {formatCompactVND(c.baselineDailyRate)} → {formatCompactVND(c.actualPostDailyRate)}
                      </div>
                      <div
                        className={
                          'text-[11px] font-medium mt-0.5 tabular-nums ' +
                          (c.burnRateDeltaPct <= 0 ? 'text-[#1F5F5B]' : 'text-[#B9382C]')
                        }
                      >
                        {c.burnRateDeltaPct > 0 ? '+' : ''}
                        {c.burnRateDeltaPct}% so với trước cam kết
                      </div>
                    </div>

                    <div className="p-3 rounded-lg bg-white border border-black/[0.06]">
                      <div className="text-[11px] text-[#575753]">Đã bảo vệ thực tế (vs quỹ đạo cũ)</div>
                      <div
                        className={
                          'text-xs sm:text-sm font-semibold mt-1 tabular-nums ' +
                          (c.actualSavedAmount >= 0 ? 'text-[#1F5F5B]' : 'text-[#B9382C]')
                        }
                      >
                        {c.actualSavedAmount >= 0 ? '+' : ''}
                        {formatVND(c.actualSavedAmount)}
                      </div>
                      <div className="text-[11px] text-[#8a8a84] mt-0.5 tabular-nums">
                        Thực chi {formatCompactVND(c.actualPostSpent)} / Quỹ đạo cũ {formatCompactVND(c.counterfactualSpend)}
                      </div>
                    </div>

                    <div className="p-3 rounded-lg bg-white border border-black/[0.06]">
                      <div className="text-[11px] text-[#575753]">Số ngày giữ dưới trần</div>
                      <div className="text-xs sm:text-sm font-semibold text-[#141413] mt-1 tabular-nums">
                        {c.compliantDays}/{c.daysTracked} ngày ({c.complianceRatePct}%)
                      </div>
                      <div className="text-[11px] text-[#8a8a84] mt-0.5 tabular-nums">
                        Trần cam kết: {formatVND(c.targetDailyCap)}/ngày
                      </div>
                    </div>
                  </div>

                  {/* Daily Compliance Strip */}
                  {strip.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-medium text-[#575753]">
                        Nhật ký tuân thủ theo ngày (xanh = dưới trần, đỏ = vượt trần)
                      </div>
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                        {strip.map((d: any) => (
                          <div
                            key={d.date}
                            title={`Ngày ${d.label}: Đã chi ${formatVND(d.spent)} / Trần ${formatVND(d.cap)}`}
                            className={
                              'px-2 py-1.5 rounded-lg border text-center shrink-0 min-w-[54px] tabular-nums ' +
                              (d.compliant
                                ? 'bg-white border-emerald-200 text-[#1F5F5B]'
                                : 'bg-rose-50/70 border-rose-200 text-[#B9382C]')
                            }
                          >
                            <div className="text-[10px] font-medium text-[#575753]">{d.label}</div>
                            <div className="flex items-center justify-center gap-0.5 mt-0.5 text-[11px] font-semibold">
                              {d.compliant ? (
                                <Check className="w-3 h-3 shrink-0" />
                              ) : (
                                <X className="w-3 h-3 shrink-0" />
                              )}
                              <span>{formatCompactVND(d.spent)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <p className="text-xs text-[#575753] leading-relaxed bg-white p-2.5 rounded-lg border border-black/[0.06]">
                    {c.postMortemSummary}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChartCommitmentId(c.id);
                        setViewTab('report');
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-black/[0.10] hover:bg-[#f0efea] text-[#141413] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      <span>Xem biểu đồ quỹ đạo</span>
                    </button>

                    <div className="flex items-center gap-2">
                      {onCompleteCommitment && (
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => handleComplete(c.id)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#141413] hover:bg-[#2a2a28] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {busyKey === `done-${c.id}` ? 'Đang chốt...' : 'Chốt báo cáo kết quả'}
                          </span>
                        </button>
                      )}
                      {onDeleteCommitment && (
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => handleDelete(c.id, c.title)}
                          aria-label="Hủy theo dõi cam kết"
                          title="Hủy theo dõi cam kết này"
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white border border-black/[0.08] hover:bg-rose-50 hover:text-[#B9382C] text-[#575753] text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-60"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hủy</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: EFFECTIVENESS REPORT & BEFORE/AFTER TRAJECTORY CHART */}
      {viewTab === 'report' && (
        <div className="space-y-4">
          {/* Overall AI Effectiveness Summary */}
          <div className="p-3.5 rounded-xl bg-[#f7f7f5] border border-black/[0.06] flex items-start gap-2.5">
            <TrendingDown className="w-4 h-4 text-[#1F5F5B] shrink-0 mt-0.5" />
            <p className="text-xs text-[#141413] leading-relaxed">
              {effectivenessReport?.adaptiveConclusion ||
                'Chưa có dữ liệu hậu kiểm. Hãy cam kết áp dụng một đề xuất định lượng để đo lường hiệu quả Trước – Sau trên dữ liệu thực tế.'}
            </p>
          </div>

          {/* 4 Aggregate KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
              <div className="text-[11px] text-[#575753]">Tổng tiền bảo vệ thực tế</div>
              <div className="text-sm sm:text-base font-semibold text-[#1F5F5B] mt-1 tabular-nums truncate">
                +{formatVND(effectivenessReport?.totalActualSaved || 0)}
              </div>
              <div className="text-[10px] text-[#8a8a84] mt-0.5">So với quỹ đạo trước áp dụng</div>
            </div>

            <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
              <div className="text-[11px] text-[#575753]">Giảm nhịp chi / ngày</div>
              <div className="text-sm sm:text-base font-semibold text-[#141413] mt-1 tabular-nums">
                -{effectivenessReport?.avgBurnReductionPct || 0}%
              </div>
              <div className="text-[10px] text-[#8a8a84] mt-0.5">Trung bình sau can thiệp</div>
            </div>

            <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
              <div className="text-[11px] text-[#575753]">Tỷ lệ ngày tuân thủ</div>
              <div className="text-sm sm:text-base font-semibold text-[#141413] mt-1 tabular-nums">
                {effectivenessReport?.avgComplianceRatePct || 0}%
              </div>
              <div className="text-[10px] text-[#8a8a84] mt-0.5 tabular-nums">
                {effectivenessReport?.effectiveCount || 0}/{effectivenessReport?.totalCommitments || 0} kế hoạch đạt tốt
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
              <div className="text-[11px] text-[#575753]">Điểm hiệu quả TB</div>
              <div className="text-sm sm:text-base font-semibold text-[#141413] mt-1 tabular-nums">
                {effectivenessReport?.avgEffectivenessScore || 0}/100
              </div>
              <div className="text-[10px] text-[#8a8a84] mt-0.5">50% mục tiêu • 30% kỷ luật • 20% tốc độ</div>
            </div>
          </div>

          {/* Crafted Visual Moment: Before vs After Cumulative Trajectory Chart */}
          {selectedChartEval && (
            <div className="p-3.5 sm:p-4 rounded-xl bg-white border border-black/[0.08] space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="text-xs sm:text-sm font-semibold text-[#141413]">
                    Biểu đồ đối chứng quỹ đạo chi tiêu Trước vs. Sau áp dụng AI
                  </h4>
                  <p className="text-[11px] text-[#575753] mt-0.5">
                    Khoảng cách giữa đường nét đứt (quỹ đạo cũ) và đường xanh đậm (thực chi) là dòng tiền đã bảo vệ được
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-[#1F5F5B] border border-emerald-200 text-[11px] font-semibold tabular-nums">
                  {selectedChartEval.actualSavedAmount >= 0 ? '+' : ''}
                  {formatVND(selectedChartEval.actualSavedAmount)}
                </span>
              </div>

              {/* Commitment Switcher Pills */}
              {chartCandidates.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {chartCandidates.map((cand: any) => {
                    const active = cand.id === selectedChartEval.id;
                    return (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => setSelectedChartCommitmentId(cand.id)}
                        className={
                          'min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 cursor-pointer transition-colors border tabular-nums ' +
                          (active
                            ? 'bg-[#141413] text-white border-[#141413]'
                            : 'bg-[#f7f7f5] text-[#575753] border-black/[0.06] hover:text-[#141413]')
                        }
                      >
                        Kỳ {formatMonthVN(cand.targetMonth)} • {cand.effectivenessScore}/100
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Accessible Legend */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#575753]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 border-t-2 border-dashed border-[#8a8a84]" />
                  <span>Quỹ đạo cũ (chưa áp dụng)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 border-t-2 border-dotted border-[#C4922B]" />
                  <span>Trần cam kết mục tiêu</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-0.5 bg-[#1F5F5B]" />
                  <span className="font-medium text-[#141413]">Thực chi lũy kế sau áp dụng</span>
                </span>
              </div>

              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={selectedChartEval.trajectory}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,20,19,0.07)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#8a8a84' }}
                      axisLine={{ stroke: 'rgba(20,20,19,0.10)' }}
                      tickLine={false}
                    />
                    <YAxis
                      width={46}
                      tickFormatter={(v) => formatCompactVND(Number(v))}
                      tick={{ fontSize: 11, fill: '#8a8a84' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const row = payload[0]?.payload;
                        if (!row) return null;
                        const diff = (row.baselineCumulative || 0) - (row.actualCumulative || 0);
                        return (
                          <div className="bg-[#141413] text-white px-3 py-2.5 rounded-xl shadow-lg text-xs space-y-1 tabular-nums">
                            <div className="font-semibold text-white/90">Ngày {label}</div>
                            <div className="text-white/75">
                              Quỹ đạo cũ: <strong>{formatVND(row.baselineCumulative)}</strong>
                            </div>
                            <div className="text-[#F3C969]">
                              Trần cam kết: <strong>{formatVND(row.targetCapCumulative)}</strong>
                            </div>
                            <div className="text-[#7DD3C8]">
                              Thực chi lũy kế: <strong>{formatVND(row.actualCumulative)}</strong>
                            </div>
                            <div className="pt-1 border-t border-white/15 font-semibold">
                              {diff >= 0
                                ? `Đã giữ lại: +${formatVND(diff)}`
                                : `Vượt quỹ đạo cũ: -${formatVND(Math.abs(diff))}`}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="baselineCumulative"
                      stroke="#8a8a84"
                      strokeWidth={2}
                      strokeDasharray="6 4"
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="targetCapCumulative"
                      stroke="#C4922B"
                      strokeWidth={1.75}
                      strokeDasharray="3 3"
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="actualCumulative"
                      stroke="#1F5F5B"
                      strokeWidth={2.5}
                      fill="#1F5F5B"
                      fillOpacity={0.1}
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Evaluation History Cards */}
          {allEvaluations.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[#141413]">
                Chi tiết báo cáo hậu kiểm từng đợt áp dụng ({allEvaluations.length})
              </div>
              {allEvaluations.map((e: any) => {
                const vm = verdictMeta[e.verdictCode] || verdictMeta.EARLY_TRACKING;
                return (
                  <div
                    key={e.id}
                    onClick={() => {
                      if (Array.isArray(e.trajectory) && e.trajectory.length > 0) {
                        setSelectedChartCommitmentId(e.id);
                      }
                    }}
                    className={
                      'p-3.5 rounded-xl border space-y-2.5 transition-colors cursor-pointer ' +
                      (selectedChartEval?.id === e.id
                        ? 'bg-[#f7f7f5] border-[#141413]/25'
                        : 'bg-white border-black/[0.08] hover:bg-[#fafaf8]')
                    }
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-[#f0efea] text-[#141413] text-[10px] font-semibold tabular-nums">
                            Kỳ {formatMonthVN(e.targetMonth)}
                          </span>
                          <span className="text-[10px] font-medium text-[#575753]">
                            {e.status === 'ACTIVE' ? 'Đang theo dõi' : 'Đã hoàn tất'}
                          </span>
                        </div>
                        <div className="font-semibold text-xs sm:text-sm text-[#141413] mt-1">
                          {e.title}
                        </div>
                      </div>
                      <span className={'px-2.5 py-0.5 rounded-md text-[11px] font-semibold shrink-0 tabular-nums ' + vm.cls}>
                        {e.verdictLabel} • {e.effectivenessScore}/100
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums">
                      <div>
                        <div className="text-[#8a8a84]">Nhịp chi trước → sau</div>
                        <div className="font-semibold text-[#141413] mt-0.5">
                          {formatCompactVND(e.baselineDailyRate)} → {formatCompactVND(e.actualPostDailyRate)} (
                          <span className={e.burnRateDeltaPct <= 0 ? 'text-[#1F5F5B]' : 'text-[#B9382C]'}>
                            {e.burnRateDeltaPct > 0 ? '+' : ''}
                            {e.burnRateDeltaPct}%
                          </span>
                          )
                        </div>
                      </div>
                      <div>
                        <div className="text-[#8a8a84]">Thực chi / Quỹ đạo cũ</div>
                        <div className="font-semibold text-[#141413] mt-0.5">
                          {formatCompactVND(e.actualPostSpent)} / {formatCompactVND(e.counterfactualSpend)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#8a8a84]">Dòng tiền giữ lại</div>
                        <div
                          className={
                            'font-semibold mt-0.5 ' +
                            (e.actualSavedAmount >= 0 ? 'text-[#1F5F5B]' : 'text-[#B9382C]')
                          }
                        >
                          {e.actualSavedAmount >= 0 ? '+' : ''}
                          {formatVND(e.actualSavedAmount)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#8a8a84]">Kỷ luật tuân thủ</div>
                        <div className="font-semibold text-[#141413] mt-0.5">
                          {e.compliantDays}/{e.daysTracked} ngày ({e.complianceRatePct}%)
                        </div>
                      </div>
                    </div>

                    <div className="text-xs text-[#575753] leading-relaxed pt-1 border-t border-black/[0.06]">
                      <strong className="text-[#141413]">Đánh giá hậu kiểm AI:</strong> {e.postMortemSummary}
                      {typeof e.adaptiveNextDailyCap === 'number' && e.adaptiveNextDailyCap > 0 && (
                        <span className="block mt-1 text-[11px] font-medium text-[#1F5F5B] tabular-nums">
                          Gợi ý tinh chỉnh trần kỳ kế tiếp: {formatVND(e.adaptiveNextDailyCap)}/ngày
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Footer AI Consultation */}
      {onAskAiDetailed && (
        <div className="pt-2 border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[#8a8a84]">
            Số liệu báo cáo được đối chiếu tự động từ giao dịch thực tế phát sinh
          </span>
          <button
            type="button"
            onClick={() =>
              onAskAiDetailed(
                viewTab === 'report'
                  ? 'Hãy phân tích chi tiết báo cáo hiệu quả các cam kết bảo vệ dòng tiền tôi đã áp dụng và gợi ý bước tinh chỉnh tiếp theo'
                  : 'Tôi đang có nguy cơ hoặc đã vượt hạn mức, hãy phân tích định lượng kế hoạch bảo vệ dòng tiền tháng này và tháng sau giúp tôi'
              )
            }
            className="min-h-[40px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#141413] hover:bg-[#2a2a28] text-white text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413]"
          >
            <Bot className="w-4 h-4" />
            <span>
              {viewTab === 'report'
                ? 'Hỏi AI phân tích sâu báo cáo hiệu quả'
                : 'Hỏi AI tư vấn kế hoạch chi tiết'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
