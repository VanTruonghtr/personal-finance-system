import { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Users,
  ArrowUpRight,
  ArrowDownLeft,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Pencil,
  Trash2,
  X,
  HandCoins,
} from 'lucide-react';
import axiosClient from '../api/axiosClient';
import type { Wallet } from '../types/finance';
import { LedgerDatePicker, LedgerSelect, toIsoDate } from './LedgerSelect';
import { ConfirmModal, type ConfirmState } from './FeedbackUI';
import { resolveCategoryColor } from '../utils/ledgerColors';

export interface DebtItem {
  id: number;
  type: 'LEND' | 'BORROW';
  counterparty: string;
  title: string;
  totalAmount: number;
  paidAmount: number;
  dueDate?: string | null;
  status: 'OPEN' | 'SETTLED';
  note?: string | null;
  createdAt?: string;
}

interface DebtTrackerViewProps {
  wallets: Wallet[];
  categories: any[];
  onDataChanged: () => Promise<void> | void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const formatVND = (amount: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount || 0);

const formatInputMoney = (val: string | number) => {
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

const parseInputMoney = (val: string) => {
  const digits = String(val).replace(/\D/g, '');
  return digits ? Number(digits) : 0;
};

const formatDateVN = (iso?: string | null) => {
  if (!iso) return '';
  const s = String(iso).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
};

export default function DebtTrackerView({
  wallets,
  categories,
  onDataChanged,
  onNotify,
}: DebtTrackerViewProps) {
  const [debts, setDebts] = useState<DebtItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'OPEN' | 'LEND' | 'BORROW' | 'SETTLED' | 'ALL'>('OPEN');

  const activeWallets = useMemo(() => wallets.filter((w) => w.status === 'ACTIVE'), [wallets]);
  const expenseCategories = useMemo(() => categories.filter((c) => c.type === 'EXPENSE'), [categories]);

  // Single Debt Create/Edit Modal
  const [showDebtModal, setShowDebtModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [debtType, setDebtType] = useState<'LEND' | 'BORROW'>('LEND');
  const [counterparty, setCounterparty] = useState('');
  const [title, setTitle] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [note, setNote] = useState('');
  const [syncWalletId, setSyncWalletId] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);

  // Group Split-Bill Modal
  const [showSplitModal, setShowSplitModal] = useState(false);
  const [splitTitle, setSplitTitle] = useState('');
  const [splitTotal, setSplitTotal] = useState('');
  const [splitPeopleText, setSplitPeopleText] = useState('');
  const [splitIncludeSelf, setSplitIncludeSelf] = useState(true);
  const [splitDueDate, setSplitDueDate] = useState('');
  const [splitPayWalletId, setSplitPayWalletId] = useState<number>(0);
  const [splitCategoryId, setSplitCategoryId] = useState<number>(0);

  // Settlement Modal
  const [settlingDebt, setSettlingDebt] = useState<DebtItem | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleWalletId, setSettleWalletId] = useState<number>(0);

  const [confirmState, setConfirmState] = useState<ConfirmState>(null);

  const fetchDebts = async () => {
    try {
      const res = await axiosClient.get('/debts');
      setDebts(Array.isArray(res.data) ? res.data : []);
    } catch {
      setDebts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDebts();
  }, []);

  useEffect(() => {
    const anyOpen = showDebtModal || showSplitModal || Boolean(settlingDebt);
    if (!anyOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || submitting) return;
      if (settlingDebt) setSettlingDebt(null);
      else if (showSplitModal) setShowSplitModal(false);
      else if (showDebtModal) setShowDebtModal(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showDebtModal, showSplitModal, settlingDebt, submitting]);

  const todayIso = toIsoDate();
  const soonDate = new Date();
  soonDate.setDate(soonDate.getDate() + 3);
  const soonIso = toIsoDate(soonDate);

  const summary = useMemo(() => {
    let receivable = 0;
    let payable = 0;
    let openLendCount = 0;
    let openBorrowCount = 0;
    let dueSoonOrOverdue = 0;

    for (const d of debts) {
      if (d.status === 'SETTLED') continue;
      const rem = Math.max(0, Number(d.totalAmount || 0) - Number(d.paidAmount || 0));
      if (d.type === 'LEND') {
        receivable += rem;
        openLendCount += 1;
      } else {
        payable += rem;
        openBorrowCount += 1;
      }
      if (d.dueDate && String(d.dueDate).slice(0, 10) <= soonIso) {
        dueSoonOrOverdue += 1;
      }
    }
    return {
      receivable,
      payable,
      net: receivable - payable,
      openLendCount,
      openBorrowCount,
      dueSoonOrOverdue,
    };
  }, [debts, soonIso]);

  const filteredDebts = useMemo(() => {
    return debts.filter((d) => {
      if (filter === 'OPEN') return d.status !== 'SETTLED';
      if (filter === 'SETTLED') return d.status === 'SETTLED';
      if (filter === 'LEND') return d.type === 'LEND' && d.status !== 'SETTLED';
      if (filter === 'BORROW') return d.type === 'BORROW' && d.status !== 'SETTLED';
      return true;
    });
  }, [debts, filter]);

  const openCreateDebt = (presetType: 'LEND' | 'BORROW' = 'LEND') => {
    setEditingId(null);
    setDebtType(presetType);
    setCounterparty('');
    setTitle('');
    setTotalAmount('');
    setDueDate('');
    setNote('');
    setSyncWalletId(0);
    setShowDebtModal(true);
  };

  const openEditDebt = (d: DebtItem) => {
    setEditingId(d.id);
    setDebtType(d.type);
    setCounterparty(d.counterparty);
    setTitle(d.title);
    setTotalAmount(formatInputMoney(Math.round(d.totalAmount)));
    setDueDate(d.dueDate ? String(d.dueDate).slice(0, 10) : '');
    setNote(d.note || '');
    setSyncWalletId(0);
    setShowDebtModal(true);
  };

  const handleSaveDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const amt = parseInputMoney(totalAmount);
    if (!counterparty.trim() || amt <= 0) {
      onNotify?.('Vui lòng nhập tên người liên quan và số tiền lớn hơn 0', 'info');
      return;
    }
    setSubmitting(true);
    try {
      const payload: any = {
        type: debtType,
        counterparty: counterparty.trim(),
        title: title.trim(),
        totalAmount: amt,
        dueDate: dueDate || '',
        note: note.trim(),
      };
      if (!editingId && syncWalletId > 0) {
        payload.syncWalletId = syncWalletId;
      }
      if (editingId) {
        await axiosClient.put(`/debts/${editingId}`, payload);
      } else {
        await axiosClient.post('/debts', payload);
      }
      setShowDebtModal(false);
      await Promise.all([fetchDebts(), onDataChanged()]);
      onNotify?.(editingId ? 'Đã cập nhật khoản ghi nợ' : 'Đã thêm vào sổ nợ', 'success');
    } catch (err: any) {
      onNotify?.(err?.response?.data?.message || 'Không thể lưu khoản nợ', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const splitParticipants = useMemo(() => {
    return splitPeopleText
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [splitPeopleText]);

  const splitPreview = useMemo(() => {
    const total = parseInputMoney(splitTotal);
    const divisor = splitParticipants.length + (splitIncludeSelf ? 1 : 0);
    const share = divisor > 0 && total > 0 ? Math.round(total / divisor) : 0;
    return { total, divisor, share };
  }, [splitTotal, splitParticipants, splitIncludeSelf]);

  const openSplitBill = () => {
    setSplitTitle('');
    setSplitTotal('');
    setSplitPeopleText('');
    setSplitIncludeSelf(true);
    setSplitDueDate('');
    setSplitPayWalletId(0);
    setSplitCategoryId(expenseCategories[0]?.id || 0);
    setShowSplitModal(true);
  };

  const handleCreateSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!splitTitle.trim() || splitPreview.total <= 0 || splitParticipants.length === 0) {
      onNotify?.('Vui lòng nhập nội dung bill, tổng tiền và tên ít nhất 1 người bạn', 'info');
      return;
    }
    setSubmitting(true);
    try {
      const res = await axiosClient.post('/debts/split', {
        title: splitTitle.trim(),
        totalBillAmount: splitPreview.total,
        participants: splitParticipants,
        includeSelf: splitIncludeSelf,
        dueDate: splitDueDate || null,
        payFromWalletId: splitPayWalletId > 0 ? splitPayWalletId : null,
        categoryId: splitPayWalletId > 0 && splitCategoryId > 0 ? splitCategoryId : null,
      });
      setShowSplitModal(false);
      await Promise.all([fetchDebts(), onDataChanged()]);
      onNotify?.(
        `Đã chia bill cho ${res.data?.createdCount || splitParticipants.length} người (${formatVND(res.data?.sharePerPerson || splitPreview.share)}/người)`,
        'success'
      );
    } catch (err: any) {
      onNotify?.(err?.response?.data?.message || 'Không thể chia hóa đơn nhóm', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openSettleModal = (d: DebtItem) => {
    const rem = Math.max(0, Math.round(d.totalAmount - d.paidAmount));
    setSettlingDebt(d);
    setSettleAmount(formatInputMoney(rem));
    setSettleWalletId(activeWallets[0]?.id || 0);
  };

  const handleConfirmSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlingDebt || submitting) return;
    const amt = parseInputMoney(settleAmount);
    if (amt <= 0) {
      onNotify?.('Số tiền thanh toán phải lớn hơn 0', 'info');
      return;
    }
    const exactRemaining = Math.max(0, settlingDebt.totalAmount - settlingDebt.paidAmount);
    const sendAmount = Math.abs(amt - Math.round(exactRemaining)) < 1 && amt >= exactRemaining - 0.01 ? null : amt;
    setSubmitting(true);
    try {
      await axiosClient.post(`/debts/${settlingDebt.id}/settle`, {
        amount: sendAmount,
        walletId: settleWalletId > 0 ? settleWalletId : null,
      });
      const target = settlingDebt;
      setSettlingDebt(null);
      await Promise.all([fetchDebts(), onDataChanged()]);
      onNotify?.(
        `Đã ghi nhận ${target.type === 'LEND' ? 'thu nợ' : 'trả nợ'} ${formatVND(amt)} (${target.counterparty})`,
        'success'
      );
    } catch (err: any) {
      onNotify?.(err?.response?.data?.message || 'Không thể ghi nhận thanh toán', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = (d: DebtItem) => {
    setConfirmState({
      title: 'Xóa khoản ghi nợ?',
      message: `Xóa "${d.title}" (${d.counterparty}) khỏi sổ nợ? Các giao dịch ví đã ghi trước đó sẽ được giữ nguyên.`,
      confirmLabel: 'Xóa khoản nợ',
      danger: true,
      onConfirm: async () => {
        try {
          await axiosClient.delete(`/debts/${d.id}`);
          await fetchDebts();
          onNotify?.('Đã xóa khoản ghi nợ', 'success');
        } catch (err: any) {
          onNotify?.(err?.response?.data?.message || 'Xóa thất bại', 'error');
        }
      },
    });
  };

  return (
    <div className="space-y-5 apple-tab-enter">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 apple-stagger">
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-black/[0.08] shadow-2xs">
          <div className="flex items-center justify-between text-xs text-[#575753]">
            <span>Phải thu (Cho vay)</span>
            <ArrowDownLeft className="w-4 h-4 text-[#1F5F5B] shrink-0" />
          </div>
          <div className="text-base sm:text-2xl font-bold text-[#1F5F5B] mt-2 tabular-nums truncate">
            +{formatVND(summary.receivable)}
          </div>
          <div className="text-[11px] text-[#8a8a84] mt-1 tabular-nums">
            {summary.openLendCount} khoản đang chờ thu
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-black/[0.08] shadow-2xs">
          <div className="flex items-center justify-between text-xs text-[#575753]">
            <span>Phải trả (Đi vay)</span>
            <ArrowUpRight className="w-4 h-4 text-[#B9382C] shrink-0" />
          </div>
          <div className="text-base sm:text-2xl font-bold text-[#B9382C] mt-2 tabular-nums truncate">
            -{formatVND(summary.payable)}
          </div>
          <div className="text-[11px] text-[#8a8a84] mt-1 tabular-nums">
            {summary.openBorrowCount} khoản cần thanh toán
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-black/[0.08] shadow-2xs">
          <div className="flex items-center justify-between text-xs text-[#575753]">
            <span>Cân đối nợ ròng</span>
            <HandCoins className="w-4 h-4 text-[#141413] shrink-0" />
          </div>
          <div
            className={
              'text-base sm:text-2xl font-bold mt-2 tabular-nums truncate ' +
              (summary.net >= 0 ? 'text-[#141413]' : 'text-[#B9382C]')
            }
          >
            {summary.net > 0 ? '+' : ''}
            {formatVND(summary.net)}
          </div>
          <div className="text-[11px] text-[#8a8a84] mt-1">
            Chênh lệch phải thu và phải trả
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-black/[0.08] shadow-2xs">
          <div className="flex items-center justify-between text-xs text-[#575753]">
            <span>Nhắc hạn 3 ngày tới</span>
            <Clock className="w-4 h-4 text-[#C4922B] shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-bold text-[#141413] mt-2 tabular-nums">
            {summary.dueSoonOrOverdue} khoản
          </div>
          <div className="text-[11px] text-[#8a8a84] mt-1">
            Quá hạn hoặc sắp tới hạn trả
          </div>
        </div>
      </div>

      {/* Filter & Actions Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'OPEN', label: 'Đang mở' },
              { id: 'LEND', label: 'Cho vay' },
              { id: 'BORROW', label: 'Đi vay' },
              { id: 'SETTLED', label: 'Đã tất toán' },
              { id: 'ALL', label: 'Tất cả' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={
                'min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer shrink-0 border ' +
                (filter === tab.id
                  ? 'bg-[#141413] text-white border-[#141413]'
                  : 'bg-white text-[#575753] border-black/[0.08] hover:text-[#141413]')
              }
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openSplitBill}
            className="min-h-[42px] flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-white hover:bg-[#f0efea] border border-black/[0.09] text-xs sm:text-sm font-semibold text-[#141413] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Users className="w-4 h-4 text-[#1F5F5B]" />
            <span>Chia bill nhóm</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateDebt('LEND')}
            className="min-h-[42px] flex-1 sm:flex-none px-4 py-2 rounded-xl bg-[#141413] hover:bg-[#2a2a28] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Ghi khoản nợ</span>
          </button>
        </div>
      </div>

      {/* Debt List */}
      {loading ? (
        <div className="bg-white p-8 rounded-2xl border border-black/[0.08] text-center text-xs text-[#8a8a84]">
          Đang tải sổ vay & chia tiền...
        </div>
      ) : filteredDebts.length === 0 ? (
        <div className="bg-white p-8 sm:p-12 rounded-2xl border border-dashed border-black/[0.12] text-center space-y-3">
          <HandCoins className="w-10 h-10 text-[#1F5F5B] mx-auto" strokeWidth={1.6} />
          <div className="text-sm font-semibold text-[#141413]">
            Chưa có khoản vay, cho vay hoặc chia tiền nào trong mục này
          </div>
          <p className="text-xs text-[#575753] max-w-md mx-auto">
            Theo dõi tiền ứng trước cho bạn bè, chia hóa đơn ăn uống nhóm hoặc khoản vay cá nhân và tự động đồng bộ số dư ví khi tất toán.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={openSplitBill}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#f0efea] hover:bg-[#e5e4de] text-xs font-semibold text-[#141413] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Users className="w-4 h-4" /> Chia hóa đơn nhóm
            </button>
            <button
              type="button"
              onClick={() => openCreateDebt('LEND')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#141413] hover:bg-[#2a2a28] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Ghi khoản nợ mới
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredDebts.map((d) => {
            const isLend = d.type === 'LEND';
            const isSettled = d.status === 'SETTLED';
            const remaining = Math.max(0, d.totalAmount - d.paidAmount);
            const pct = d.totalAmount > 0 ? Math.min(100, Math.round((d.paidAmount / d.totalAmount) * 100)) : 0;
            const dueIso = d.dueDate ? String(d.dueDate).slice(0, 10) : '';
            const isOverdue = !isSettled && Boolean(dueIso && dueIso < todayIso);
            const isDueSoon = !isSettled && !isOverdue && Boolean(dueIso && dueIso <= soonIso);

            return (
              <div
                key={d.id}
                className={
                  'bg-white p-5 rounded-2xl border shadow-2xs flex flex-col justify-between space-y-4 ' +
                  (isOverdue ? 'border-rose-300' : isDueSoon ? 'border-amber-300' : 'border-black/[0.08]')
                }
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={
                          'w-10 h-10 rounded-[13px] flex items-center justify-center text-sm font-bold shrink-0 ' +
                          (isSettled
                            ? 'bg-[#f0efea] text-[#575753]'
                            : isLend
                            ? 'bg-[#DCF3E8] text-[#141413]'
                            : 'bg-[#FCE7E9] text-[#141413]')
                        }
                      >
                        {d.counterparty.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#141413] truncate">{d.counterparty}</div>
                        <div className="text-xs text-[#575753] truncate">{d.title}</div>
                      </div>
                    </div>

                    <span
                      className={
                        'px-2.5 py-1 rounded-md text-[11px] font-semibold shrink-0 ' +
                        (isSettled
                          ? 'bg-[#f0efea] text-[#575753]'
                          : isLend
                          ? 'bg-emerald-50 text-[#1F5F5B]'
                          : 'bg-rose-50 text-[#B9382C]')
                      }
                    >
                      {isSettled ? 'Đã tất toán' : isLend ? 'Cho vay' : 'Đi vay'}
                    </span>
                  </div>

                  <div>
                    <div className="text-xs text-[#575753]">
                      {isSettled ? 'Tổng đã hoàn tất' : isLend ? 'Số tiền còn phải thu' : 'Số tiền còn phải trả'}
                    </div>
                    <div
                      className={
                        'text-xl font-bold tabular-nums mt-0.5 ' +
                        (isSettled ? 'text-[#575753]' : isLend ? 'text-[#1F5F5B]' : 'text-[#B9382C]')
                      }
                    >
                      {formatVND(isSettled ? d.totalAmount : remaining)}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-[#575753] tabular-nums">
                      <span>
                        Đã thanh toán: <strong className="text-[#141413]">{formatVND(d.paidAmount)}</strong> ({pct}%)
                      </span>
                      <span>Gốc: {formatVND(d.totalAmount)}</span>
                    </div>
                    <div className="w-full h-1.5 bg-black/[0.07] rounded-full overflow-hidden">
                      <div
                        className={'h-full rounded-full transition-[width] duration-500 ' + (isLend ? 'bg-[#1F5F5B]' : 'bg-[#C85A32]')}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {(dueIso || d.note) && (
                    <div className="space-y-1 pt-0.5 text-xs">
                      {dueIso && (
                        <div
                          className={
                            'inline-flex items-center gap-1 font-medium tabular-nums ' +
                            (isOverdue
                              ? 'text-[#B9382C]'
                              : isDueSoon
                              ? 'text-[#C4922B]'
                              : 'text-[#575753]')
                          }
                        >
                          {isOverdue ? <AlertTriangle className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                          <span>
                            Hạn: {formatDateVN(dueIso)}
                            {isOverdue ? ' (Quá hạn)' : isDueSoon ? ' (Sắp đến hạn)' : ''}
                          </span>
                        </div>
                      )}
                      {d.note && <p className="text-[11px] text-[#8a8a84] line-clamp-2">{d.note}</p>}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-black/[0.06] flex items-center justify-between gap-2">
                  {!isSettled ? (
                    <button
                      type="button"
                      onClick={() => openSettleModal(d)}
                      className="min-h-[38px] flex-1 px-3 py-1.5 rounded-xl bg-[#141413] hover:bg-[#2a2a28] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {isLend ? 'Ghi nhận thu nợ' : 'Ghi nhận trả nợ'}
                    </button>
                  ) : (
                    <span className="text-xs font-medium text-[#1F5F5B] inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Hoàn tất 100%
                    </span>
                  )}

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditDebt(d)}
                      aria-label={`Chỉnh sửa khoản nợ ${d.counterparty}`}
                      className="p-2 text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] rounded-lg cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(d)}
                      aria-label={`Xóa khoản nợ ${d.counterparty}`}
                      className="p-2 text-[#8a8a84] hover:text-[#B9382C] hover:bg-[#B9382C]/10 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Ghi / Sửa khoản nợ đơn lẻ */}
      {showDebtModal && (
        <div
          onClick={() => !submitting && setShowDebtModal(false)}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/45 flex items-center justify-center p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#141413]">
                {editingId ? 'Chỉnh sửa khoản ghi nợ' : 'Ghi khoản Vay / Cho vay'}
              </h3>
              <button
                type="button"
                disabled={submitting}
                onClick={() => !submitting && setShowDebtModal(false)}
                aria-label="Đóng cửa sổ ghi nợ"
                className="p-2 text-[#8a8a84] hover:text-[#141413] rounded-lg cursor-pointer disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDebt} className="space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 bg-[#f0efea] rounded-xl">
                {(['LEND', 'BORROW'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setDebtType(t)}
                    className={
                      'min-h-[38px] py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ' +
                      (debtType === t ? 'bg-white text-[#141413] shadow-2xs' : 'text-[#575753]')
                    }
                  >
                    {t === 'LEND' ? 'Cho vay (Phải thu)' : 'Đi vay (Phải trả)'}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#575753] mb-1">
                  {debtType === 'LEND' ? 'Tên người vay tiền' : 'Tên người cho mình vay'}
                </label>
                <input
                  type="text"
                  required
                  value={counterparty}
                  onChange={(e) => setCounterparty(e.target.value)}
                  placeholder="VD: Minh Anh, Quốc Bảo..."
                  className="w-full min-h-[42px] px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm text-[#141413]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#575753] mb-1">Nội dung</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: Ứng tiền vé xe Đà Lạt..."
                  className="w-full min-h-[42px] px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm text-[#141413]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#575753] mb-1">Số tiền (VNĐ)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(formatInputMoney(e.target.value))}
                  placeholder="500.000"
                  className="w-full min-h-[42px] px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm font-bold text-[#141413] tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#575753] mb-1">Hạn trả dự kiến (Tùy chọn)</label>
                <LedgerDatePicker value={dueDate} onChange={setDueDate} allowClear />
              </div>

              {!editingId && activeWallets.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-[#575753] mb-1">
                    {debtType === 'LEND' ? 'Trích tiền cho vay từ ví (Tùy chọn)' : 'Nhận tiền vay vào ví (Tùy chọn)'}
                  </label>
                  <LedgerSelect
                    value={String(syncWalletId)}
                    onChange={(v) => setSyncWalletId(Number(v))}
                    title="Đồng bộ ví"
                    options={[
                      { value: '0', label: 'Chỉ ghi sổ nợ (không trừ/cộng ví lúc này)' },
                      ...activeWallets.map((w) => ({
                        value: String(w.id),
                        label: `${w.name} (${formatVND(w.balance)})`,
                      })),
                    ]}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#575753] mb-1">Ghi chú thêm</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Số tài khoản hoặc ghi chú nhắc..."
                  className="w-full min-h-[42px] px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm text-[#141413]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => !submitting && setShowDebtModal(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl text-sm text-[#575753] hover:bg-[#f0efea] cursor-pointer disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#141413] hover:bg-[#2a2a28] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                >
                  {submitting ? 'Đang lưu...' : editingId ? 'Cập nhật' : 'Lưu vào sổ nợ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Chia hóa đơn nhóm */}
      {showSplitModal && (
        <div
          onClick={() => !submitting && setShowSplitModal(false)}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/45 flex items-center justify-center p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#141413]">Chia hóa đơn nhóm</h3>
                <p className="text-xs text-[#575753]">Tự chia đều tổng bill và tạo khoản phải thu cho từng người</p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => !submitting && setShowSplitModal(false)}
                aria-label="Đóng cửa sổ chia hóa đơn"
                className="p-2 text-[#8a8a84] hover:text-[#141413] rounded-lg cursor-pointer disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSplit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#575753] mb-1">Nội dung bữa ăn / chuyến đi</label>
                <input
                  type="text"
                  required
                  value={splitTitle}
                  onChange={(e) => setSplitTitle(e.target.value)}
                  placeholder="VD: Lẩu Haidilao liên hoan nhóm..."
                  className="w-full min-h-[42px] px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm text-[#141413]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#575753] mb-1">Tổng hóa đơn (VNĐ)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={splitTotal}
                  onChange={(e) => setSplitTotal(formatInputMoney(e.target.value))}
                  placeholder="1.200.000"
                  className="w-full min-h-[42px] px-3.5 py-2 border border-black/[0.09] rounded-xl text-base font-bold text-[#141413] tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#575753] mb-1">
                  Danh sách bạn bè cùng chia (ngăn cách bằng dấu phẩy)
                </label>
                <input
                  type="text"
                  required
                  value={splitPeopleText}
                  onChange={(e) => setSplitPeopleText(e.target.value)}
                  placeholder="VD: Minh Anh, Quốc Bảo, Thảo Vy"
                  className="w-full min-h-[42px] px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm text-[#141413]"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs text-[#141413] font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={splitIncludeSelf}
                  onChange={(e) => setSplitIncludeSelf(e.target.checked)}
                  className="w-4 h-4 accent-[#141413] rounded"
                />
                <span>Tính cả phần của mình vào tổng người chia</span>
              </label>

              {splitPreview.share > 0 && (
                <div className="p-3.5 rounded-xl bg-[#f7f7f5] border border-black/[0.07] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <span className="text-[#575753]">
                    Chia đều cho <strong className="text-[#141413]">{splitPreview.divisor} người</strong>:
                  </span>
                  <span className="text-sm font-bold text-[#1F5F5B]">
                    {formatVND(splitPreview.share)} / người
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#575753] mb-1">
                  Đã trả tổng bill từ ví của bạn? (Tùy chọn)
                </label>
                <LedgerSelect
                  value={String(splitPayWalletId)}
                  onChange={(v) => setSplitPayWalletId(Number(v))}
                  title="Chọn ví đã trả bill"
                  options={[
                    { value: '0', label: 'Không trừ ví lúc này (chỉ tạo sổ thu nợ)' },
                    ...activeWallets.map((w) => ({
                      value: String(w.id),
                      label: `${w.name} (${formatVND(w.balance)})`,
                    })),
                  ]}
                />
              </div>

              {splitPayWalletId > 0 && (
                <div>
                  <label className="block text-xs font-medium text-[#575753] mb-1">Danh mục chi tiêu của bill</label>
                  <LedgerSelect
                    value={String(splitCategoryId)}
                    onChange={(v) => setSplitCategoryId(Number(v))}
                    title="Chọn danh mục"
                    options={expenseCategories.map((c) => ({
                      value: String(c.id),
                      label: c.name,
                      dotColor: resolveCategoryColor(c.name, c.color, c.type),
                    }))}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#575753] mb-1">Hạn nhắc thu tiền (Tùy chọn)</label>
                <LedgerDatePicker value={splitDueDate} onChange={setSplitDueDate} allowClear />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => !submitting && setShowSplitModal(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl text-sm text-[#575753] hover:bg-[#f0efea] cursor-pointer disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#141413] hover:bg-[#2a2a28] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                >
                  {submitting ? 'Đang tạo...' : 'Xác nhận chia bill'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tất toán / Trả một phần */}
      {settlingDebt && (
        <div
          onClick={() => !submitting && setSettlingDebt(null)}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/45 flex items-center justify-center p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div>
              <h3 className="text-lg font-bold text-[#141413]">
                {settlingDebt.type === 'LEND' ? 'Ghi nhận thu nợ' : 'Ghi nhận trả nợ'}
              </h3>
              <p className="text-xs text-[#575753] mt-0.5">
                {settlingDebt.counterparty} • {settlingDebt.title} (Còn lại:{' '}
                <strong className="text-[#141413] tabular-nums">
                  {formatVND(Math.max(0, settlingDebt.totalAmount - settlingDebt.paidAmount))}
                </strong>
                )
              </p>
            </div>

            <form onSubmit={handleConfirmSettle} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#575753] mb-1">
                  Số tiền thanh toán đợt này (VNĐ)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(formatInputMoney(e.target.value))}
                  className="w-full min-h-[42px] px-3.5 py-2 border border-black/[0.09] rounded-xl text-base font-bold text-[#141413] tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#575753] mb-1">
                  {settlingDebt.type === 'LEND'
                    ? 'Cộng tiền thu nợ vào ví nào?'
                    : 'Trích tiền trả nợ từ ví nào?'}
                </label>
                <LedgerSelect
                  value={String(settleWalletId)}
                  onChange={(v) => setSettleWalletId(Number(v))}
                  title="Chọn ví đồng bộ"
                  options={[
                    { value: '0', label: 'Không cập nhật ví (chỉ đánh dấu trên sổ nợ)' },
                    ...activeWallets.map((w) => ({
                      value: String(w.id),
                      label: `${w.name} (${formatVND(w.balance)})`,
                    })),
                  ]}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => !submitting && setSettlingDebt(null)}
                  className="min-h-[42px] px-4 py-2 rounded-xl text-sm text-[#575753] hover:bg-[#f0efea] cursor-pointer disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#141413] hover:bg-[#2a2a28] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                >
                  {submitting ? 'Đang lưu...' : 'Xác nhận thanh toán'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  );
}
