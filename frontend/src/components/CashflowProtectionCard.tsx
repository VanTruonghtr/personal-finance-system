import { useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck, ArrowRightLeft, CalendarClock, SlidersHorizontal, Bot, Check } from 'lucide-react';
import { CategoryIconBadge } from './CategoryIcon';

interface CashflowProtectionCardProps {
  plan: any;
  currentMonthlyBudget?: number;
  onApplyCategoryLimit?: (categoryId: number, suggestedLimit: number, categoryName: string) => Promise<boolean | void> | boolean | void;
  onApplyMonthlyBudget?: (suggestedBudget: number) => Promise<boolean | void> | boolean | void;
  onAskAiDetailed?: () => void;
}

const formatVND = (n: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(n || 0);

const formatMonthVN = (ym?: string) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
  const [y, m] = ym.split('-');
  return `${m}/${y}`;
};

export default function CashflowProtectionCard({
  plan,
  currentMonthlyBudget = 0,
  onApplyCategoryLimit,
  onApplyMonthlyBudget,
  onAskAiDetailed,
}: CashflowProtectionCardProps) {
  const [horizon, setHorizon] = useState<'current' | 'future'>('current');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [appliedKeys, setAppliedKeys] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setAppliedKeys({});
  }, [plan?.month]);

  if (!plan) return null;

  const riskLevel = plan.riskLevel || 'SAFE';
  const riskMeta: Record<string, { label: string; badge: string; isAlert: boolean }> = {
    EXCEEDED: { label: 'Đã vượt hạn mức', badge: 'bg-rose-50 text-[#B9382C] border border-rose-200', isAlert: true },
    AT_RISK: { label: 'Nguy cơ vượt hạn mức', badge: 'bg-amber-50 text-[#C4922B] border border-amber-200', isAlert: true },
    SAFE: { label: 'An toàn', badge: 'bg-emerald-50 text-[#1F5F5B] border border-emerald-200', isAlert: false },
    NO_BUDGET: { label: 'Chưa đặt hạn mức', badge: 'bg-[#f0efea] text-[#575753] border border-black/[0.08]', isAlert: false },
  };
  const rm = riskMeta[riskLevel] || riskMeta.SAFE;

  const priorityMeta: Record<string, { label: string; cls: string }> = {
    URGENT: { label: 'Khẩn cấp', cls: 'bg-rose-50 text-[#B9382C]' },
    HIGH: { label: 'Ưu tiên', cls: 'bg-amber-50 text-[#C4922B]' },
    MEDIUM: { label: 'Gợi ý', cls: 'bg-[#f0efea] text-[#575753]' },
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
    } catch {
      // handled by parent toast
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
    } catch {
      // handled by parent toast
    } finally {
      setBusyKey(null);
    }
  };

  const currentActions = plan.currentMonthActions || [];
  const futureActions = plan.futureActions || [];
  const suggestedBudgets = plan.nextMonthSuggestedBudgets || [];
  const canApplyMonthly =
    Boolean(onApplyMonthlyBudget) &&
    Number(plan.nextMonthRecommendedBudget || 0) > 0 &&
    Math.round(Number(plan.nextMonthRecommendedBudget)) !== Math.round(Number(currentMonthlyBudget || 0));
  const monthlyApplied = Boolean(appliedKeys['monthly-cap']);

  const overrunDisplay =
    plan.overrunAmount > 0 ? plan.overrunAmount : plan.projectedOverrun > 0 ? plan.projectedOverrun : 0;

  return (
    <div className="bg-white p-4 sm:p-5 rounded-2xl border border-black/[0.08] shadow-2xs space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold text-sm sm:text-base text-[#141413] flex items-center gap-2">
            {rm.isAlert ? (
              <ShieldAlert className="w-4 h-4 text-[#B9382C] shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-[#1F5F5B] shrink-0" />
            )}
            <span>Kế hoạch bảo vệ dòng tiền</span>
          </h3>
          <p className="text-xs text-[#575753] mt-1 leading-relaxed">{plan.summary}</p>
        </div>
        <span className={'px-2.5 py-1 rounded-md text-[11px] font-semibold shrink-0 ' + rm.badge}>
          {rm.label}
        </span>
      </div>

      <div className="grid grid-cols-2 p-1 rounded-xl bg-[#f0efea]">
        <button
          type="button"
          onClick={() => setHorizon('current')}
          className={
            'min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413] ' +
            (horizon === 'current' ? 'bg-white text-[#141413] shadow-2xs' : 'text-[#575753] hover:text-[#141413]')
          }
        >
          Tháng này (Ứng phó)
        </button>
        <button
          type="button"
          onClick={() => setHorizon('future')}
          className={
            'min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413] ' +
            (horizon === 'future' ? 'bg-white text-[#141413] shadow-2xs' : 'text-[#575753] hover:text-[#141413]')
          }
        >
          Tháng sau (Phòng ngừa)
        </button>
      </div>

      {horizon === 'current' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
              <div className="text-[11px] font-medium text-[#575753]">
                {plan.overrunAmount > 0 ? 'Đã vượt hạn mức' : 'Dự phóng vượt'}
              </div>
              <div className={'text-sm sm:text-base font-bold mt-1 tabular-nums truncate ' + (overrunDisplay > 0 ? 'text-[#B9382C]' : 'text-[#1F5F5B]')}>
                {overrunDisplay > 0 ? formatVND(overrunDisplay) : '0 ₫'}
              </div>
              <div className="text-[11px] text-[#8a8a84] mt-0.5">
                Tháng {formatMonthVN(plan.month)}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
              <div className="text-[11px] font-medium text-[#575753]">Định kỳ cần khóa lại</div>
              <div className="text-sm sm:text-base font-bold text-[#141413] mt-1 tabular-nums truncate">
                {formatVND(plan.upcomingRecurringInMonth || 0)}
              </div>
              <div className="text-[11px] text-[#8a8a84] mt-0.5">
                Còn {plan.daysRemaining ?? 0} ngày trong tháng
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
              <div className="text-[11px] font-medium text-[#575753]">Chi an toàn mới / ngày</div>
              <div className="text-sm sm:text-base font-bold text-[#141413] mt-1 tabular-nums truncate">
                {plan.effectiveBudget > 0 ? formatVND(plan.protectedSafeDaily || 0) : '—'}
              </div>
              {plan.dailyCutNeeded > 0 ? (
                <div className="text-[11px] font-medium text-[#B9382C] mt-0.5 tabular-nums">
                  Cần giảm {formatVND(plan.dailyCutNeeded)}/ngày
                </div>
              ) : (
                <div className="text-[11px] text-[#1F5F5B] mt-0.5">Đang giữ nhịp an toàn</div>
              )}
            </div>
          </div>

          <div className="space-y-2">
            {currentActions.map((act: any, idx: number) => {
              const pm = priorityMeta[act.priority] || priorityMeta.MEDIUM;
              const isRealloc = act.code === 'REALLOCATE_BUDGET';
              const isLock = act.code === 'LOCK_UPCOMING_RECURRING';
              return (
                <div key={act.code || idx} className="p-3.5 rounded-xl bg-[#f7f7f5] border border-black/[0.06] space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {isRealloc ? (
                        <ArrowRightLeft className="w-4 h-4 text-[#1F5F5B] shrink-0" />
                      ) : isLock ? (
                        <CalendarClock className="w-4 h-4 text-[#C4922B] shrink-0" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 text-[#141413] shrink-0" />
                      )}
                      <span className="font-semibold text-xs sm:text-sm text-[#141413]">{act.title}</span>
                    </div>
                    <span className={'px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ' + pm.cls}>
                      {pm.label}
                    </span>
                  </div>
                  <p className="text-xs text-[#575753] leading-relaxed">{act.detail}</p>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
              <div className="text-[11px] font-medium text-[#575753]">Ngân sách đề xuất tháng sau</div>
              <div className="text-sm sm:text-base font-bold text-[#141413] mt-1 tabular-nums truncate">
                {formatVND(plan.nextMonthRecommendedBudget || 0)}
              </div>
              {canApplyMonthly && (
                <button
                  type="button"
                  disabled={busyKey !== null || monthlyApplied}
                  onClick={handleApplyMonthly}
                  className="mt-2 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#141413] hover:bg-[#2a2a28] text-white text-[11px] font-semibold cursor-pointer transition disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413]"
                >
                  {monthlyApplied ? <Check className="w-3 h-3" /> : <SlidersHorizontal className="w-3 h-3" />}
                  {monthlyApplied ? 'Đã áp dụng' : busyKey === 'monthly-cap' ? 'Đang lưu...' : 'Áp dụng ngân sách tháng'}
                </button>
              )}
            </div>

            <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
              <div className="text-[11px] font-medium text-[#575753]">Định kỳ cố định đầu tháng</div>
              <div className="text-sm sm:text-base font-bold text-[#141413] mt-1 tabular-nums truncate">
                {formatVND(plan.nextMonthFixedRecurring || 0)}
              </div>
              <div className="text-[11px] text-[#8a8a84] mt-0.5">Khóa trước khi chi sinh hoạt</div>
            </div>

            <div className="p-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
              <div className="text-[11px] font-medium text-[#575753]">Quỹ đệm dự phòng (10%)</div>
              <div className="text-sm sm:text-base font-bold text-[#1F5F5B] mt-1 tabular-nums truncate">
                {formatVND(plan.emergencyBufferAmount || 0)}
              </div>
              <div className="text-[11px] text-[#8a8a84] mt-0.5">Đỡ khoản phát sinh bất ngờ</div>
            </div>
          </div>

          <div className="space-y-2">
            {futureActions.map((act: any, idx: number) => (
              <div key={act.code || idx} className="p-3.5 rounded-xl bg-[#f7f7f5] border border-black/[0.06] space-y-1">
                <div className="font-semibold text-xs sm:text-sm text-[#141413]">{act.title}</div>
                <p className="text-xs text-[#575753] leading-relaxed">{act.detail}</p>
              </div>
            ))}
          </div>

          {suggestedBudgets.length > 0 && (
            <div className="pt-2 border-t border-black/[0.06] space-y-2">
              <div className="text-xs font-semibold text-[#575753]">Đề xuất điều chỉnh hạn mức theo danh mục</div>
              <div className="space-y-2">
                {suggestedBudgets.map((s: any) => {
                  const key = `cat-${s.categoryId}`;
                  const isApplied = Boolean(appliedKeys[key]);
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
                          <span className="font-semibold text-xs sm:text-sm text-[#141413]">{s.categoryName}</span>
                          <span className="text-xs text-[#575753] tabular-nums">
                            {formatVND(s.currentLimit)} → <strong className="text-[#141413]">{formatVND(s.suggestedLimit)}</strong>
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
                            'min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413] ' +
                            (isApplied
                              ? 'bg-emerald-50 text-[#1F5F5B] border border-emerald-200'
                              : 'bg-[#141413] hover:bg-[#2a2a28] text-white')
                          }
                        >
                          {isApplied && <Check className="w-3.5 h-3.5" />}
                          {isApplied ? 'Đã áp dụng' : isBusy ? 'Đang lưu...' : 'Áp dụng'}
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

      {onAskAiDetailed && (
        <div className="pt-2 border-t border-black/[0.06] flex justify-end">
          <button
            type="button"
            onClick={onAskAiDetailed}
            className="min-h-[40px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#141413] hover:bg-[#2a2a28] text-white text-xs font-semibold cursor-pointer transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413]"
          >
            <Bot className="w-4 h-4" />
            Hỏi AI lập kế hoạch chi tiết
          </button>
        </div>
      )}
    </div>
  );
}
