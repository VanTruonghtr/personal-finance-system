import React, { useEffect, useState, useMemo, useRef } from 'react';
import axiosClient from './api/axiosClient';
import AuthPage from './pages/AuthPage';
import ChangePasswordModal from './components/ChangePasswordModal';
import QuickParseBar from './components/QuickParseBar';
import CsvImportModal from './components/CsvImportModal';
import KeywordRulesPanel from './components/KeywordRulesPanel';
import AnalyticsWidgets from './components/AnalyticsWidgets';
import CashflowProtectionCard, { type ProtectionTabKey } from './components/CashflowProtectionCard';
import ProfileModal from './components/ProfileModal';
import AdminPanel from './components/AdminPanel';
import CalendarLedgerView from './components/CalendarLedgerView';
import DebtTrackerView from './components/DebtTrackerView';
import ReceiptScannerModal from './components/ReceiptScannerModal';
import BackupModal from './components/BackupModal';
import {
  PinLockOverlay,
  SecuritySettingsModal,
  hasPinConfigured,
  getAutoHideBalance,
} from './components/PinLockOverlay';
import { CategoryIconBadge, CategoryIconPicker, resolveCategoryIconKey } from './components/CategoryIcon';
import type { Wallet, TransactionItem, UserProfile } from './types/finance';
import { CASHFLOW_COLORS, LEDGER_CATEGORY_PALETTE, resolveCategoryColor } from './utils/ledgerColors';
import { ToastBanner, ConfirmModal, type ToastState, type ConfirmState } from './components/FeedbackUI';
import { LedgerSelect, LedgerDatePicker, toIsoDate } from './components/LedgerSelect';
import {
  LayoutDashboard, Wallet as WalletIcon, ArrowLeftRight, LogOut,
  Plus, TrendingUp, TrendingDown, Trash2, Search, CreditCard, Banknote, Smartphone,
  Pencil, Download, Calendar, CalendarDays, ArrowUpDown, Tags, AlertTriangle, Target, PiggyBank, Repeat, Play, Eye, EyeOff, Send, Bot, CheckCircle2, ShieldAlert,
  Bell, Menu, X, PanelLeftClose, PanelLeftOpen, KeyRound, Upload, Shield, User as UserIcon, SlidersHorizontal,
  HandCoins, ScanLine, DatabaseBackup, Lock, ShieldCheck
} from 'lucide-react';
import {
  Tooltip, ResponsiveContainer, PieChart, Pie, Cell
} from 'recharts';

const formatMonthVN = (ym?: string) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
  const [y, m] = ym.split('-');
  return `${m}/${y}`;
};

const addMonthsClamped = (base: Date, addMonths: number): string => {
  const y = base.getFullYear();
  const m = base.getMonth() + addMonths;
  const targetFirst = new Date(y, m, 1);
  const maxDay = new Date(targetFirst.getFullYear(), targetFirst.getMonth() + 1, 0).getDate();
  const clamped = new Date(targetFirst.getFullYear(), targetFirst.getMonth(), Math.min(base.getDate(), maxDay));
  return toIsoDate(clamped);
};

const formatDateOnlyVN = (isoDate?: string) => {
  if (!isoDate) return '-';
  const s = String(isoDate).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-');
    return `${d}/${m}/${y}`;
  }
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? s.slice(0, 10) : parsed.toLocaleDateString('vi-VN');
};

const formatTxDate = (raw?: string) => {
  if (!raw) return '-';
  const trimmed = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-');
    return `${d}/${m}/${y}`;
  }
  if (/^\d{4}-\d{2}-\d{2}T00:00(:00(\.0+)?)?$/.test(trimmed)) {
    const [y, m, d] = trimmed.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return trimmed.slice(0, 10);
  const datePart = d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  if (d.getHours() === 0 && d.getMinutes() === 0) return datePart;
  const timePart = d.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart} ${timePart}`;
};

type TabType =
  | 'dashboard'
  | 'calendar'
  | 'wallets'
  | 'transactions'
  | 'categories'
  | 'goals'
  | 'debts'
  | 'recurring'
  | 'ai'
  | 'admin';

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

const PRESET_COLORS = [...LEDGER_CATEGORY_PALETTE];

function CustomDateSelect({ value, onChange, allowClear = false }: { value: string; onChange: (val: string) => void; allowClear?: boolean }) {
  return <LedgerDatePicker value={value} onChange={onChange} allowClear={allowClear} />;
}

function renderFormattedMessage(text: string) {
  if (!text) return null;
  const lines = String(text ?? '').split('\n');
  return lines.map((line, lineIdx) => {
    const cleanLine = line.replace(/^\s*[\*\-]\s+/, '• ');
    const parts = cleanLine.split(/(\*\*[^*]+\*\*)/g);
    return (
      <div key={lineIdx} className={line.trim() === '' ? 'h-1.5' : ''}>
        {parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return <strong key={pIdx} className="font-bold text-[#141413]">{part.slice(2, -2)}</strong>;
          }
          return <span key={pIdx}>{part}</span>;
        })}
      </div>
    );
  });
}

function getTabFromPathname(pathname: string): TabType {
  const p = (pathname || '').toLowerCase();
  if (p.includes('/calendar')) return 'calendar';
  if (p.includes('/wallet')) return 'wallets';
  if (p.includes('/transaction')) return 'transactions';
  if (p.includes('/categor') || p.includes('/budget')) return 'categories';
  if (p.includes('/goal')) return 'goals';
  if (p.includes('/debt')) return 'debts';
  if (p.includes('/recurring')) return 'recurring';
  if (p.includes('/ai')) return 'ai';
  if (p.includes('/admin')) return 'admin';
  return 'dashboard';
}

function tabToPath(tab: TabType): string {
  if (tab === 'dashboard') return '/dashboard';
  if (tab === 'ai') return '/ai-advisor';
  return `/${tab}`;
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(() => {
    const saved = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    if (!saved || !token || token === 'undefined' || token === 'null') {
      localStorage.removeItem('user');
      localStorage.removeItem('token');
      return null;
    }
    try {
      return JSON.parse(saved);
    } catch {
      return null;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [activeTab, setActiveTabState] = useState<TabType>(() => getTabFromPathname(window.location.pathname));

  const setActiveTab = (tab: TabType) => {
    setActiveTabState(tab);
    setMobileMenuOpen(false);
    const nextPath = tabToPath(tab);
    if (window.location.pathname !== nextPath) {
      window.history.pushState({ tab }, '', nextPath);
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      setActiveTabState(getTabFromPathname(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [goals, setGoals] = useState<any[]>([]);
  const [recurrings, setRecurrings] = useState<any[]>([]);

  const [showNotifDropdown, setShowNotifDropdown] = useState(false);

  const dueRecurrings = useMemo(() => {
    const limit = new Date();
    limit.setDate(limit.getDate() + 3);
    const limitIso = toIsoDate(limit);

    return (recurrings || []).filter((r: any) => {
      if (r.active === false) return false;
      if (r.status && r.status !== 'ACTIVE') return false;
      const rawDate = r.nextDueDate || r.nextExecutionDate || r.nextDate || r.startDate;
      if (!rawDate) return false;
      const iso = String(rawDate).slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(iso) && iso <= limitIso;
    });
  }, [recurrings]);

  const [selectedMonth, setSelectedMonth] = useState<string>(() => toIsoDate().slice(0, 7));
  const [cashflowRange, setCashflowRange] = useState<'6M' | '12M' | 'CUSTOM'>('6M');
  const [cashflowFrom, setCashflowFrom] = useState<string>('');
  const [cashflowTo, setCashflowTo] = useState<string>('');

  const cashflowMonthOptions = useMemo(() => {
    const set = new Set<string>();
    const now = new Date();
    for (let i = 0; i < 24; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      set.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    (transactions || []).forEach((t: any) => {
      if (t.transactionDate && String(t.transactionDate).length >= 7) {
        const ym = String(t.transactionDate).slice(0, 7);
        if (/^\d{4}-\d{2}$/.test(ym)) set.add(ym);
      }
    });
    return Array.from(set).sort();
  }, [transactions]);

  const cashflowData = useMemo(() => {
    const months: { key: string; label: string; fullLabel: string; income: number; expense: number; net: number }[] = [];
    const now = new Date();
    const curYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    let subtitle = '6 tháng gần nhất';

    const pushMonth = (yyyy: number, monthIdx0: number) => {
      const mm = String(monthIdx0 + 1).padStart(2, '0');
      months.push({
        key: `${yyyy}-${mm}`,
        label: `${mm}/${String(yyyy).slice(-2)}`,
        fullLabel: `${mm}/${yyyy}`,
        income: 0,
        expense: 0,
        net: 0,
      });
    };

    if (cashflowRange === '6M' || cashflowRange === '12M') {
      const count = cashflowRange === '12M' ? 12 : 6;
      subtitle = cashflowRange === '12M' ? '12 tháng gần nhất' : '6 tháng gần nhất';
      for (let i = count - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        pushMonth(d.getFullYear(), d.getMonth());
      }
    } else {
      const defaultFromIdx = Math.max(0, cashflowMonthOptions.length - 6);
      const rawFrom = cashflowFrom || cashflowMonthOptions[defaultFromIdx] || curYm;
      const rawTo = cashflowTo || cashflowMonthOptions[cashflowMonthOptions.length - 1] || curYm;
      const startYm = rawFrom <= rawTo ? rawFrom : rawTo;
      const endYm = rawFrom <= rawTo ? rawTo : rawFrom;
      subtitle = `Từ ${formatMonthVN(startYm)} đến ${formatMonthVN(endYm)}`;

      const [sy, sm] = startYm.split('-').map(Number);
      const [ey, em] = endYm.split('-').map(Number);
      let cur = new Date(sy, sm - 1, 1);
      const end = new Date(ey, em - 1, 1);
      let guard = 0;
      while (cur <= end && guard < 24) {
        pushMonth(cur.getFullYear(), cur.getMonth());
        cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
        guard++;
      }
      if (months.length > 0) {
        subtitle = `Từ ${months[0].fullLabel} đến ${months[months.length - 1].fullLabel}`;
      }
    }

    (transactions || []).forEach((t: any) => {
      if (!t.transactionDate) return;
      const ym = String(t.transactionDate).slice(0, 7);
      const found = months.find((m) => m.key === ym);
      if (found) {
        const amt = Number(t.amount || 0);
        if (t.type === 'INCOME') found.income += amt;
        else if (t.type === 'EXPENSE') found.expense += amt;
      }
    });

    months.forEach((m) => {
      m.net = m.income - m.expense;
    });

    const maxVal = Math.max(1, ...months.map((m) => Math.max(m.income, m.expense)));
    const effectiveFrom = months[0]?.key || curYm;
    const effectiveTo = months[months.length - 1]?.key || curYm;
    return { months, maxVal, subtitle, effectiveFrom, effectiveTo };
  }, [transactions, cashflowRange, cashflowFrom, cashflowTo, cashflowMonthOptions]);
  const [catChartMode, setCatChartMode] = useState<'MONTH' | 'QUARTER' | 'YEAR'>('MONTH');
  const [catChartPeriod, setCatChartPeriod] = useState<string>('');
  const [autoHidePref, setAutoHidePref] = useState<boolean>(() => Boolean(user?.id && getAutoHideBalance(user.id)));
  const [hideBalance, setHideBalance] = useState<boolean>(() => Boolean(user?.id && getAutoHideBalance(user.id)));
  const [isPinLocked, setIsPinLocked] = useState<boolean>(() => Boolean(user?.id && hasPinConfigured(user.id)));
  const hiddenAtRef = useRef<number | null>(null);
  const [aiReport, setAiReport] = useState<any>(null);
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiQuestion, setAiQuestion] = useState<string>('');
  const [aiThinking, setAiThinking] = useState<boolean>(false);
  const [aiEngineInfo, setAiEngineInfo] = useState<{ provider?: string; model?: string; warning?: string }>({});
  const [miniChatOpen, setMiniChatOpen] = useState<boolean>(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const miniChatEndRef = useRef<HTMLDivElement | null>(null);
  const [aiMessages, setAiMessages] = useState<{ role: 'ai' | 'user'; text: string }[]>([
    { role: 'ai', text: 'Xin chào! Mình là Trợ lý AI Phân tích Tài chính của HTR FinMind. Mình đã đọc dữ liệu thu chi, ví tiền và hạn mức của bạn. Bạn muốn hỏi gì về tình hình tài chính hiện tại?' }
  ]);

  useEffect(() => {
    const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    chatEndRef.current?.scrollIntoView({ behavior });
    miniChatEndRef.current?.scrollIntoView({ behavior });
  }, [aiMessages, aiThinking, miniChatOpen]);

  useEffect(() => {
    if (isPinLocked) {
      setShowNotifDropdown(false);
      setMobileMenuOpen(false);
    }
  }, [isPinLocked]);

  useEffect(() => {
    setShowNotifDropdown(false);
  }, [activeTab]);

  // State Modal Ví
  const [showWalletModal, setShowWalletModal] = useState(false);
  const [editingWalletId, setEditingWalletId] = useState<number | null>(null);
  const [walletName, setWalletName] = useState('');
  const [walletType, setWalletType] = useState<'CASH' | 'BANK' | 'EWALLET'>('BANK');
  const [walletBalance, setWalletBalance] = useState('');
  const [walletStatus, setWalletStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  const [showChangePassModal, setShowChangePassModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [catSubTab, setCatSubTab] = useState<'list' | 'rules'>('list');
  const [analyticsOverview, setAnalyticsOverview] = useState<any>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  // State Modal Giao dịch
  const [showTxModal, setShowTxModal] = useState(false);
  const [editingTxId, setEditingTxId] = useState<number | null>(null);
  const [txType, setTxType] = useState<'EXPENSE' | 'INCOME' | 'TRANSFER'>('EXPENSE');
  const [txWalletId, setTxWalletId] = useState<number>(0);
  const [txTargetWalletId, setTxTargetWalletId] = useState<number>(0);
  const [txCategoryId, setTxCategoryId] = useState<number>(0);
  const [txAmount, setTxAmount] = useState('');
  const [txDescription, setTxDescription] = useState('');
  const [txDate, setTxDate] = useState<string>(() => toIsoDate());

  // State Modal Danh mục & Hạn mức
  const [showCatModal, setShowCatModal] = useState(false);
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [catColor, setCatColor] = useState<string>(LEDGER_CATEGORY_PALETTE[0]);
  const [catIcon, setCatIcon] = useState<string>('tag');
  const [catBudgetLimit, setCatBudgetLimit] = useState('');

  // State Modal Mục tiêu tiết kiệm
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<number | null>(null);
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalCurrent, setGoalCurrent] = useState('');
  const [goalDeadline, setGoalDeadline] = useState('');
  const [goalColor, setGoalColor] = useState<string>('#1F6E66');

  // State Modal Nạp / Rút mục tiêu tiết kiệm
  const [contribGoal, setContribGoal] = useState<any | null>(null);
  const [contribAction, setContribAction] = useState<'DEPOSIT' | 'WITHDRAW'>('DEPOSIT');
  const [contribWalletId, setContribWalletId] = useState<number>(0);
  const [contribAmount, setContribAmount] = useState('');

  // State Modal Giao dịch Định kỳ
  const [showRecModal, setShowRecModal] = useState(false);
  const [editingRecId, setEditingRecId] = useState<number | null>(null);
  const [recTitle, setRecTitle] = useState('');
  const [recType, setRecType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [recAmount, setRecAmount] = useState('');
  const [recFrequency, setRecFrequency] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'>('MONTHLY');
  const [recNextDueDate, setRecNextDueDate] = useState('');
  const [recWalletId, setRecWalletId] = useState<number>(0);
  const [recCategoryId, setRecCategoryId] = useState<number>(0);

  const [filterType, setFilterType] = useState('');
  const [filterCategoryId, setFilterCategoryId] = useState<number>(0);
  const [filterWalletId, setFilterWalletId] = useState<number>(0);
  const [filterKeyword, setFilterKeyword] = useState('');
  const [sortBy, setSortBy] = useState<'DATE_DESC' | 'DATE_ASC' | 'AMOUNT_DESC' | 'AMOUNT_ASC' | 'CAT_ASC' | 'CAT_DESC'>('DATE_DESC');
  const [txPage, setTxPage] = useState<number>(1);
  const TX_PAGE_SIZE = 20;
  const [catTypeFilter, setCatTypeFilter] = useState<'ALL' | 'EXPENSE' | 'INCOME'>('ALL');
  const [showMobileTxFilters, setShowMobileTxFilters] = useState<boolean>(false);
  const [aiMobileView, setAiMobileView] = useState<'chat' | 'report'>('chat');
  const [aiProtectionTab, setAiProtectionTab] = useState<ProtectionTabKey>('proposals');
  const [aiProtectionTabSeq, setAiProtectionTabSeq] = useState<number>(0);

  const openAiProtectionTab = (tab: ProtectionTabKey = 'proposals') => {
    setAiProtectionTab(tab);
    setAiProtectionTabSeq((s) => s + 1);
    setAiMobileView('report');
    setActiveTab('ai');
  };
  const [tabAnimClass, setTabAnimClass] = useState<'apple-tab-enter' | 'tab-slide-left' | 'tab-slide-right'>('apple-tab-enter');
  const [sheetDragY, setSheetDragY] = useState<number>(0);
  const sheetDragYRef = useRef<number>(0);
  const sheetTouchStartYRef = useRef<number | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; ignored: boolean } | null>(null);
  const [toast, setToast] = useState<ToastState>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'error') => {
    setToast({ message, type });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  };

  const requestConfirm = (opts: NonNullable<ConfirmState>) => {
    setConfirmState(opts);
  };

  const fetchAllData = async () => {
    try {
      const wRes = await axiosClient.get('/wallets');
      const walletList = Array.isArray(wRes.data) ? wRes.data : (wRes.data?.content || []);
      setWallets(walletList);
      const activeList = walletList.filter((w: any) => w.status === 'ACTIVE');
      if (activeList.length > 0 && !activeList.some((w: any) => w.id === txWalletId)) {
        setTxWalletId(activeList[0].id);
      }
    } catch (err) { console.error(err); }

    try {
      const cRes = await axiosClient.get('/categories');
      setCategories(Array.isArray(cRes.data) ? cRes.data : (cRes.data?.content || []));
    } catch (err) { console.error(err); }

    try {
      const gRes = await axiosClient.get('/goals');
      setGoals(Array.isArray(gRes.data) ? gRes.data : []);
    } catch (err) { console.error(err); }

    try {
      const rRes = await axiosClient.get('/recurring');
      setRecurrings(Array.isArray(rRes.data) ? rRes.data : []);
    } catch (err) { console.error(err); }

    try {
      const tRes = await axiosClient.get('/transactions');
      const rawTx = Array.isArray(tRes.data) ? tRes.data : (tRes.data?.content || []);
      const mappedTx = rawTx.map((t: any) => {
        const resolvedCategoryName = t.categoryName ?? t.category?.name ?? (t.type === 'INCOME' ? 'Thu nhập' : t.type === 'TRANSFER' ? 'Chuyển ví' : 'Chưa phân loại');
        return {
          ...t,
          walletId: t.walletId ?? t.wallet?.id,
          walletName: t.walletName ?? t.wallet?.name ?? 'Ví mặc định',
          targetWalletId: t.targetWalletId ?? t.targetWallet?.id,
          targetWalletName: t.targetWalletName ?? t.targetWallet?.name,
          categoryId: t.categoryId ?? t.category?.id,
          categoryName: resolvedCategoryName,
          categoryColor: resolveCategoryColor(resolvedCategoryName, t.categoryColor ?? t.category?.color, t.type),
          categoryIcon: t.categoryIcon ?? t.category?.icon,
        };
      });
      setTransactions(mappedTx);
    } catch (err) { console.error(err); }
  };

  const fetchAiAnalysis = async (monthVal = selectedMonth) => {
    setAiLoading(true);
    try {
      const res = await axiosClient.get('/ai/analyze', { params: { month: monthVal } });
      setAiReport(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplySuggestedCategoryLimit = async (categoryId: number, suggestedLimit: number, categoryName: string): Promise<boolean> => {
    try {
      await axiosClient.put('/categories/' + categoryId, { budgetLimit: suggestedLimit });
      await Promise.all([fetchAllData(), fetchAiAnalysis(selectedMonth), fetchAnalytics(selectedMonth)]);
      showToast(`Đã cập nhật hạn mức "${categoryName}" thành ${formatVND(suggestedLimit)}`, 'success');
      return true;
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể cập nhật hạn mức danh mục');
      return false;
    }
  };

  const handleApplySuggestedMonthlyBudget = async (suggestedBudget: number): Promise<boolean> => {
    if (!user) return false;
    try {
      const res = await axiosClient.put('/auth/profile', {
        fullName: user.fullName || '',
        monthlyBudgetLimit: suggestedBudget,
      });
      const nextUser = {
        ...user,
        fullName: res.data?.fullName ?? user.fullName,
        role: res.data?.role ?? user.role,
        monthlyBudgetLimit: res.data?.monthlyBudgetLimit ?? suggestedBudget,
      };
      setUser(nextUser);
      localStorage.setItem('user', JSON.stringify(nextUser));
      await Promise.all([fetchAllData(), fetchAiAnalysis(selectedMonth), fetchAnalytics(selectedMonth)]);
      showToast(`Đã cập nhật ngân sách tổng tháng thành ${formatVND(suggestedBudget)}`, 'success');
      return true;
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể cập nhật ngân sách tháng');
      return false;
    }
  };

  const handleCommitProtectionAction = async (action: any): Promise<boolean> => {
    try {
      const res = await axiosClient.post('/protection/commit', {
        targetMonth: aiReport?.cashflowProtection?.month || selectedMonth,
        horizon: action.horizon || 'CURRENT_MONTH',
        actionCode: action.code,
        title: action.title,
        detail: action.detail,
        metricFormula: action.formulaNote,
        feasibilityScore: action.feasibilityScore,
        targetCategoryId: action.targetCategoryId,
        categoryName: action.categoryName,
        sourceCategoryId: action.sourceCategoryId,
        sourceCategoryName: action.sourceCategoryName,
        suggestedDailyCap: action.suggestedDailyCap,
        suggestedCategoryLimit: action.suggestedCategoryLimit,
        reallocationAmount: action.reallocationAmount,
        expectedSavingAmount: action.impactAmount,
      });
      if (
        action.code === 'NEXT_MONTH_BUDGET' &&
        Number(action.suggestedCategoryLimit) > 0 &&
        user
      ) {
        const nextUser = { ...user, monthlyBudgetLimit: Number(action.suggestedCategoryLimit) };
        setUser(nextUser);
        localStorage.setItem('user', JSON.stringify(nextUser));
      }
      if (res.data?.effectivenessReport) {
        setAiReport((prev: any) =>
          prev ? { ...prev, effectivenessReport: res.data.effectivenessReport } : prev
        );
      }
      await refreshAll(selectedMonth);
      showToast('Đã kích hoạt cam kết & bắt đầu đo lường hiệu quả thực tế', 'success');
      return true;
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể kích hoạt cam kết bảo vệ dòng tiền');
      return false;
    }
  };

  const handleApplyAllSmartBudgets = async (
    items: { categoryId: number; suggestedLimit: number }[],
    recommendedMonthlyBudget?: number
  ): Promise<boolean> => {
    try {
      const res = await axiosClient.post('/protection/apply-smart-budgets', {
        targetMonth: aiReport?.cashflowProtection?.month || selectedMonth,
        forNextMonth: true,
        monthlyBudgetLimit: recommendedMonthlyBudget,
        items,
      });
      if (recommendedMonthlyBudget && recommendedMonthlyBudget > 0 && user) {
        const nextUser = { ...user, monthlyBudgetLimit: recommendedMonthlyBudget };
        setUser(nextUser);
        localStorage.setItem('user', JSON.stringify(nextUser));
      }
      if (res.data?.effectivenessReport) {
        setAiReport((prev: any) =>
          prev ? { ...prev, effectivenessReport: res.data.effectivenessReport } : prev
        );
      }
      await refreshAll(selectedMonth);
      showToast(
        `Đã áp dụng & theo dõi hạn mức định lượng cho ${res.data?.updatedCount ?? items.length} danh mục`,
        'success'
      );
      return true;
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể áp dụng bộ hạn mức định lượng');
      return false;
    }
  };

  const handleCompleteCommitment = async (commitmentId: number): Promise<boolean> => {
    try {
      const res = await axiosClient.post(`/protection/commitments/${commitmentId}/complete`);
      setAiReport((prev: any) => (prev ? { ...prev, effectivenessReport: res.data } : prev));
      showToast('Đã chốt báo cáo hậu kiểm hiệu quả cam kết', 'success');
      return true;
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể chốt báo cáo cam kết');
      return false;
    }
  };

  const handleDeleteCommitment = (commitmentId: number, title: string) => {
    requestConfirm({
      title: 'Hủy theo dõi cam kết',
      message: `Bạn có muốn dừng theo dõi và xóa cam kết "${title}" không?`,
      confirmLabel: 'Hủy cam kết',
      danger: true,
      onConfirm: async () => {
        try {
          const res = await axiosClient.delete(`/protection/commitments/${commitmentId}`);
          setAiReport((prev: any) => (prev ? { ...prev, effectivenessReport: res.data } : prev));
          showToast('Đã hủy theo dõi cam kết', 'info');
        } catch (err: any) {
          showToast(err?.response?.data?.message || 'Không thể hủy cam kết');
        }
      },
    });
  };

  const fetchAnalytics = async (monthVal = selectedMonth) => {
    setAnalyticsLoading(true);
    try {
      const params = monthVal && monthVal !== 'ALL' ? { month: monthVal } : {};
      const res = await axiosClient.get('/analytics/overview', { params });
      setAnalyticsOverview(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setAnalyticsLoading(false);
    }
  };

  const refreshAll = async (monthVal = selectedMonth) => {
    await Promise.all([fetchAllData(), fetchAnalytics(monthVal), fetchAiAnalysis(monthVal)]);
  };

  const handleQuickExecuteRecurring = async (item: any) => {
    try {
      await axiosClient.post(`/recurring/${item.id}/execute`);
      await refreshAll();
      showToast(`Đã ghi nhận "${item.title || 'Khoản định kỳ'}"`, 'success');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể ghi nhận khoản định kỳ');
    }
  };

  useEffect(() => {
    if (user) {
      fetchAllData();
      fetchAiAnalysis(selectedMonth);
      fetchAnalytics(selectedMonth);
    }
  }, [user, selectedMonth]);

  const handleAskAi = async (customQ?: string) => {
    const q = (customQ ?? aiQuestion).trim();
    if (!q) return;
    setAiMessages((prev) => [...prev, { role: 'user', text: q }]);
    if (!customQ) setAiQuestion('');
    setAiThinking(true);
    try {
      const res = await axiosClient.post('/ai/ask', { question: q, month: selectedMonth, history: aiMessages.slice(-8) });
      setAiMessages((prev) => [...prev, { role: 'ai', text: res.data.answer }]);
      setAiEngineInfo({ provider: res.data.provider, model: res.data.model, warning: res.data.warning });
    } catch {
      setAiMessages((prev) => [...prev, { role: 'ai', text: 'Xin lỗi, không thể kết nối tới máy chủ phân tích lúc này.' }]);
    } finally {
      setAiThinking(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'ai') {
      fetchAiAnalysis(selectedMonth);
    }
  }, [activeTab, selectedMonth]);

  const INITIAL_AI_GREETING = 'Xin chào! Mình là Trợ lý AI Phân tích Tài chính của HTR FinMind. Mình đã đọc dữ liệu thu chi, ví tiền và hạn mức của bạn. Bạn muốn hỏi gì về tình hình tài chính hiện tại?';

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
    setWallets([]);
    setCategories([]);
    setGoals([]);
    setRecurrings([]);
    setTransactions([]);
    setAiReport(null);
    setAnalyticsOverview(null);
    setAiMessages([{ role: 'ai', text: INITIAL_AI_GREETING }]);
    setAiQuestion('');
    setSelectedMonth(toIsoDate().slice(0, 7));
    setFilterType('');
    setFilterWalletId(0);
    setFilterCategoryId(0);
    setFilterKeyword('');
    setTxPage(1);
    setIsPinLocked(false);
    setShowReceiptModal(false);
    setShowSecurityModal(false);
    setShowBackupModal(false);
    setActiveTab('dashboard');
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '/dashboard');
    }
  };

  useEffect(() => {
    if (!user?.id) return;
    const autoMask = getAutoHideBalance(user.id);
    setAutoHidePref(autoMask);
    if (autoMask) setHideBalance(true);
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    const onVis = () => {
      if (!hasPinConfigured(user.id)) return;
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible' && hiddenAtRef.current) {
        if (Date.now() - hiddenAtRef.current >= 180_000) {
          setIsPinLocked(true);
          if (getAutoHideBalance(user.id)) setHideBalance(true);
        }
        hiddenAtRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [user?.id]);

  useEffect(() => {
    const onUnauthorized = () => handleLogout();
    window.addEventListener('auth:unauthorized', onUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', onUnauthorized);
  }, []);

  useEffect(() => {
    if (user && activeTab === 'admin' && user.role?.toUpperCase() !== 'ADMIN') {
      setActiveTab('dashboard');
    }
  }, [user, activeTab]);

  useEffect(() => {
    setTxPage(1);
  }, [selectedMonth, filterType, filterWalletId, filterCategoryId, filterKeyword]);

  useEffect(() => {
    const anyModalOpen =
      showWalletModal ||
      showTxModal ||
      showCatModal ||
      showGoalModal ||
      Boolean(contribGoal) ||
      showRecModal ||
      showReceiptModal ||
      showSecurityModal ||
      showBackupModal;
    if (!anyModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showBackupModal) setShowBackupModal(false);
      else if (showSecurityModal) setShowSecurityModal(false);
      else if (showReceiptModal) setShowReceiptModal(false);
      else if (contribGoal) setContribGoal(null);
      else if (showRecModal) setShowRecModal(false);
      else if (showGoalModal) setShowGoalModal(false);
      else if (showCatModal) setShowCatModal(false);
      else if (showTxModal) setShowTxModal(false);
      else if (showWalletModal) setShowWalletModal(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showWalletModal, showTxModal, showCatModal, showGoalModal, contribGoal, showRecModal, showReceiptModal, showSecurityModal, showBackupModal]);

  const activeWallets = useMemo(() => wallets.filter((w) => w.status === 'ACTIVE'), [wallets]);

  // --- CRUD VÍ ---
  const openCreateWallet = () => {
    setEditingWalletId(null);
    setWalletName('');
    setWalletType('BANK');
    setWalletBalance('');
    setWalletStatus('ACTIVE');
    setShowWalletModal(true);
  };

  const openEditWallet = (w: Wallet) => {
    setEditingWalletId(w.id);
    setWalletName(w.name);
    setWalletType(w.type || 'BANK');
    setWalletBalance(formatInputMoney(Math.round(w.balance)));
    setWalletStatus(w.status || 'ACTIVE');
    setShowWalletModal(true);
  };

  const handleSaveWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!walletName.trim()) {
      showToast('Vui lòng nhập tên ví', 'info');
      return;
    }
    try {
      const payload = {
        name: walletName.trim(),
        type: walletType,
        balance: parseInputMoney(walletBalance),
        status: walletStatus,
      };
      if (editingWalletId) await axiosClient.put('/wallets/' + editingWalletId, payload);
      else await axiosClient.post('/wallets', payload);
      setShowWalletModal(false);
      await refreshAll();
      showToast(editingWalletId ? 'Đã cập nhật thông tin ví' : 'Đã tạo ví mới', 'success');
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Không thể lưu thông tin ví');
    }
  };

  const handleDeleteWallet = (id: number, name: string) => {
    requestConfirm({
      title: 'Xóa ví tiền',
      message: `Bạn có chắc chắn muốn xóa ví "${name}"?`,
      confirmLabel: 'Xóa ví',
      danger: true,
      onConfirm: async () => {
        try {
          await axiosClient.delete('/wallets/' + id);
          if (filterWalletId === id) setFilterWalletId(0);
          await refreshAll();
          showToast(`Đã xóa ví "${name}"`, 'success');
        } catch (err: any) {
          showToast(err?.response?.data?.message || 'Không thể xóa ví này (có thể ví đang chứa giao dịch liên kết).');
        }
      },
    });
  };

  // --- CRUD GIAO DỊCH ---
  const openCreateTx = (presetDate?: string) => {
    setShowNotifDropdown(false);
    if (activeWallets.length === 0) {
      showToast('Bạn cần có ít nhất 1 ví đang sử dụng trước khi ghi giao dịch', 'info');
      openCreateWallet();
      return;
    }
    setEditingTxId(null);
    setTxType('EXPENSE');
    setTxWalletId(activeWallets[0].id);
    setTxTargetWalletId(activeWallets.length > 1 ? activeWallets[1].id : 0);
    const firstCat = categories.find((c) => c.type === 'EXPENSE');
    setTxCategoryId(firstCat ? firstCat.id : 0);
    setTxAmount('');
    setTxDescription('');
    setTxDate(typeof presetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(presetDate) ? presetDate : toIsoDate());
    setShowTxModal(true);
  };

  const openTransferFromWallet = (sourceWalletId: number) => {
    const sourceW = wallets.find((w) => w.id === sourceWalletId);
    if (sourceW && sourceW.status !== 'ACTIVE') {
      showToast('Ví này đang ngừng sử dụng, không thể chuyển tiền đi', 'info');
      return;
    }
    if (activeWallets.length < 2) {
      showToast('Bạn cần có ít nhất 2 ví đang sử dụng để chuyển tiền nội bộ', 'info');
      return;
    }
    setEditingTxId(null);
    setTxType('TRANSFER');
    setTxWalletId(sourceWalletId);
    const otherWallet = activeWallets.find((w) => w.id !== sourceWalletId);
    setTxTargetWalletId(otherWallet ? otherWallet.id : 0);
    setTxCategoryId(0);
    setTxAmount('');
    setTxDescription('');
    setTxDate(toIsoDate());
    setShowTxModal(true);
  };

  const openEditTx = (t: any) => {
    setEditingTxId(t.id);
    setTxType(t.type || 'EXPENSE');
    setTxWalletId(t.walletId || (activeWallets[0]?.id ?? wallets[0]?.id ?? 0));
    setTxTargetWalletId(t.targetWalletId || 0);
    setTxCategoryId(t.categoryId || 0);
    setTxAmount(formatInputMoney(Math.round(t.amount)));
    setTxDescription(t.description || '');
    setTxDate(t.transactionDate ? String(t.transactionDate).slice(0, 10) : toIsoDate());
    setShowTxModal(true);
  };

  const handleSaveTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseInputMoney(txAmount);
    if (amt <= 0) {
      showToast('Số tiền giao dịch phải lớn hơn 0', 'info');
      return;
    }
    if (txType === 'TRANSFER' && (!txTargetWalletId || txTargetWalletId === txWalletId)) {
      showToast('Vui lòng chọn ví nhận khác với ví nguồn', 'info');
      return;
    }
    try {
      const payload = {
        walletId: Number(txWalletId),
        targetWalletId: txType === 'TRANSFER' ? Number(txTargetWalletId) : null,
        categoryId: txType !== 'TRANSFER' && txCategoryId ? Number(txCategoryId) : null,
        type: txType,
        amount: amt,
        description: txDescription.trim(),
        transactionDate:
          !editingTxId && txDate && /^\d{4}-\d{2}-\d{2}$/.test(txDate)
            ? `${txDate}T${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}:00`
            : txDate || undefined,
      };
      if (editingTxId) await axiosClient.put('/transactions/' + editingTxId, payload);
      else await axiosClient.post('/transactions', payload);
      setShowTxModal(false);
      await refreshAll();
      showToast(editingTxId ? 'Đã cập nhật giao dịch' : 'Đã lưu giao dịch mới', 'success');
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Không thể lưu giao dịch');
    }
  };

  const handleDeleteTx = (id: number) => {
    requestConfirm({
      title: 'Xóa giao dịch',
      message: 'Xóa giao dịch này và hoàn tác số dư ví?',
      confirmLabel: 'Xóa giao dịch',
      danger: true,
      onConfirm: async () => {
        try {
          await axiosClient.delete('/transactions/' + id);
          await refreshAll();
          showToast('Đã xóa giao dịch và hoàn tác số dư', 'success');
        } catch (err: any) {
          showToast(err?.response?.data?.message || 'Xóa thất bại');
        }
      },
    });
  };

  // --- CRUD DANH MỤC ---
  const openCreateCat = () => {
    setEditingCatId(null);
    setCatName('');
    setCatType('EXPENSE');
    setCatColor(LEDGER_CATEGORY_PALETTE[0]);
    setCatIcon('tag');
    setCatBudgetLimit('');
    setShowCatModal(true);
  };

  const openEditCat = (c: any) => {
    setEditingCatId(c.id);
    setCatName(c.name);
    setCatType(c.type || 'EXPENSE');
    setCatColor(resolveCategoryColor(c.name, c.color, c.type));
    setCatIcon(resolveCategoryIconKey(c.name, c.icon, c.type));
    setCatBudgetLimit(c.budgetLimit ? formatInputMoney(Math.round(c.budgetLimit)) : '');
    setShowCatModal(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) {
      showToast('Vui lòng nhập tên danh mục', 'info');
      return;
    }
    try {
      const payload = {
        name: catName.trim(),
        type: catType,
        color: catColor,
        icon: resolveCategoryIconKey(catName.trim(), catIcon, catType),
        budgetLimit: catType === 'EXPENSE' ? parseInputMoney(catBudgetLimit) : 0,
      };
      if (editingCatId) await axiosClient.put('/categories/' + editingCatId, payload);
      else await axiosClient.post('/categories', payload);
      setShowCatModal(false);
      await refreshAll();
      showToast(editingCatId ? 'Đã cập nhật danh mục' : 'Đã thêm danh mục mới', 'success');
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Không thể lưu danh mục');
    }
  };

  const handleDeleteCat = (id: number, name: string) => {
    requestConfirm({
      title: 'Xóa danh mục',
      message: `Bạn có chắc chắn muốn xóa danh mục "${name}"?`,
      confirmLabel: 'Xóa danh mục',
      danger: true,
      onConfirm: async () => {
        try {
          await axiosClient.delete('/categories/' + id);
          if (filterCategoryId === id) setFilterCategoryId(0);
          await refreshAll();
          showToast(`Đã xóa danh mục "${name}"`, 'success');
        } catch (err: any) {
          showToast(err?.response?.data?.message || 'Không thể xóa danh mục đang có giao dịch sử dụng');
        }
      },
    });
  };

  // --- CRUD MỤC TIÊU TIẾT KIỆM ---
  const openCreateGoal = () => {
    setEditingGoalId(null);
    setGoalName('');
    setGoalTarget('');
    setGoalCurrent('');
    setGoalDeadline('');
    setGoalColor(LEDGER_CATEGORY_PALETTE[0]);
    setShowGoalModal(true);
  };

  const openEditGoal = (g: any) => {
    setEditingGoalId(g.id);
    setGoalName(g.name);
    setGoalTarget(formatInputMoney(Math.round(g.targetAmount)));
    setGoalCurrent(formatInputMoney(Math.round(g.currentAmount)));
    setGoalDeadline(g.deadline || '');
    setGoalColor(g.color || LEDGER_CATEGORY_PALETTE[0]);
    setShowGoalModal(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const tgt = parseInputMoney(goalTarget);
    if (tgt <= 0) {
      showToast('Số tiền mục tiêu phải lớn hơn 0', 'info');
      return;
    }
    try {
      const payload = {
        name: goalName.trim(),
        targetAmount: tgt,
        currentAmount: parseInputMoney(goalCurrent),
        deadline: goalDeadline,
        color: goalColor,
      };
      if (editingGoalId) await axiosClient.put('/goals/' + editingGoalId, payload);
      else await axiosClient.post('/goals', payload);
      setShowGoalModal(false);
      await refreshAll();
      showToast(editingGoalId ? 'Đã cập nhật mục tiêu tiết kiệm' : 'Đã tạo mục tiêu tiết kiệm', 'success');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể lưu mục tiêu tiết kiệm');
    }
  };

  const handleDeleteGoal = (id: number, name: string) => {
    requestConfirm({
      title: 'Xóa mục tiêu tiết kiệm',
      message: `Bạn có chắc chắn muốn xóa mục tiêu "${name}"?`,
      confirmLabel: 'Xóa mục tiêu',
      danger: true,
      onConfirm: async () => {
        try {
          await axiosClient.delete('/goals/' + id);
          await refreshAll();
          showToast(`Đã xóa mục tiêu "${name}"`, 'success');
        } catch (err: any) {
          showToast(err?.response?.data?.message || 'Xóa thất bại');
        }
      },
    });
  };

  const openContributeModal = (goal: any, action: 'DEPOSIT' | 'WITHDRAW') => {
    if (activeWallets.length === 0) {
      showToast('Bạn cần có ít nhất 1 ví đang sử dụng để thực hiện giao dịch này', 'info');
      return;
    }
    setContribGoal(goal);
    setContribAction(action);
    setContribWalletId(activeWallets[0].id);
    setContribAmount('');
  };

  const handleContributeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contribGoal) return;
    const amt = parseInputMoney(contribAmount);
    if (amt <= 0) {
      showToast('Số tiền phải lớn hơn 0', 'info');
      return;
    }
    try {
      await axiosClient.post(`/goals/${contribGoal.id}/contribute`, {
        walletId: Number(contribWalletId),
        amount: amt,
        action: contribAction,
      });
      setContribGoal(null);
      await refreshAll();
      showToast(contribAction === 'DEPOSIT' ? 'Đã trích nạp vào mục tiêu' : 'Đã rút tiền từ mục tiêu về ví', 'success');
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Giao dịch thất bại');
    }
  };

  // --- CRUD GIAO DỊCH ĐỊNH KỲ ---
  const openCreateRec = () => {
    if (activeWallets.length === 0) {
      showToast('Bạn cần có ít nhất 1 ví đang sử dụng trước', 'info');
      return;
    }
    setEditingRecId(null);
    setRecTitle('');
    setRecType('EXPENSE');
    setRecAmount('');
    setRecFrequency('MONTHLY');
    setRecNextDueDate(toIsoDate());
    setRecWalletId(activeWallets[0].id);
    const firstCat = categories.find((c) => c.type === 'EXPENSE');
    setRecCategoryId(firstCat ? firstCat.id : 0);
    setShowRecModal(true);
  };

  const openEditRec = (r: any) => {
    setEditingRecId(r.id);
    setRecTitle(r.title);
    setRecType(r.type || 'EXPENSE');
    setRecAmount(formatInputMoney(Math.round(r.amount)));
    setRecFrequency(r.frequency || 'MONTHLY');
    setRecNextDueDate(r.nextDueDate || toIsoDate());
    setRecWalletId(r.wallet?.id || (activeWallets[0]?.id ?? wallets[0]?.id ?? 0));
    setRecCategoryId(r.category?.id || 0);
    setShowRecModal(true);
  };

  const handleSaveRec = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseInputMoney(recAmount);
    if (amt <= 0) {
      showToast('Số tiền định kỳ phải lớn hơn 0', 'info');
      return;
    }
    try {
      const payload = {
        title: recTitle.trim(),
        type: recType,
        amount: amt,
        frequency: recFrequency,
        nextDueDate: recNextDueDate,
        walletId: Number(recWalletId),
        categoryId: recCategoryId ? Number(recCategoryId) : null,
      };
      if (editingRecId) await axiosClient.put('/recurring/' + editingRecId, payload);
      else await axiosClient.post('/recurring', payload);
      setShowRecModal(false);
      await refreshAll();
      showToast(editingRecId ? 'Đã cập nhật khoản định kỳ' : 'Đã tạo khoản định kỳ', 'success');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể lưu khoản định kỳ');
    }
  };

  const handleExecuteRec = (r: any) => {
    requestConfirm({
      title: 'Ghi nhận khoản định kỳ',
      message: `Ghi nhận khoản "${r.title}" (${formatVND(r.amount)}) vào ví ${r.wallet?.name || ''} ngay bây giờ?`,
      confirmLabel: 'Ghi nhận ngay',
      danger: false,
      onConfirm: async () => {
        try {
          await axiosClient.post(`/recurring/${r.id}/execute`);
          await refreshAll();
          showToast(`Đã ghi nhận "${r.title}"`, 'success');
        } catch (err: any) {
          showToast(err.response?.data?.message || 'Thực thi thất bại');
        }
      },
    });
  };

  const handleDeleteRec = (id: number, title: string) => {
    requestConfirm({
      title: 'Xóa lịch định kỳ',
      message: `Bạn có chắc chắn muốn xóa lịch định kỳ "${title}"?`,
      confirmLabel: 'Xóa lịch',
      danger: true,
      onConfirm: async () => {
        try {
          await axiosClient.delete('/recurring/' + id);
          await refreshAll();
          showToast(`Đã xóa lịch định kỳ "${title}"`, 'success');
        } catch (err: any) {
          showToast(err?.response?.data?.message || 'Xóa thất bại');
        }
      },
    });
  };

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    const currentYm = toIsoDate().slice(0, 7);
    set.add(currentYm);
    if (selectedMonth && /^\d{4}-\d{2}$/.test(selectedMonth)) {
      set.add(selectedMonth);
    }
    transactions.forEach((t) => {
      if (t.transactionDate) set.add(t.transactionDate.slice(0, 7));
    });
    return Array.from(set).sort().reverse();
  }, [transactions, selectedMonth]);

  const availableChartPeriods = useMemo(() => {
    const now = new Date();
    const curY = String(now.getFullYear());
    const curM = `${curY}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const curQ = `${curY}-Q${Math.floor(now.getMonth() / 3) + 1}`;

    const mSet = new Set<string>(availableMonths.length ? availableMonths : [curM]);
    const qSet = new Set<string>();
    const ySet = new Set<string>();

    transactions.forEach((t) => {
      if (!t.transactionDate || t.transactionDate.length < 7) return;
      const y = t.transactionDate.slice(0, 4);
      const m = Number(t.transactionDate.slice(5, 7));
      if (m >= 1 && m <= 12) {
        qSet.add(`${y}-Q${Math.floor((m - 1) / 3) + 1}`);
      }
      ySet.add(y);
    });
    if (qSet.size === 0) qSet.add(curQ);
    if (ySet.size === 0) ySet.add(curY);

    return {
      months: Array.from(mSet).sort().reverse(),
      quarters: Array.from(qSet).sort().reverse(),
      years: Array.from(ySet).sort().reverse(),
    };
  }, [transactions, availableMonths]);

  const activeCatPeriod = useMemo(() => {
    const list =
      catChartMode === 'MONTH'
        ? availableChartPeriods.months
        : catChartMode === 'QUARTER'
        ? availableChartPeriods.quarters
        : availableChartPeriods.years;
    if (catChartPeriod && list.includes(catChartPeriod)) return catChartPeriod;
    if (catChartMode === 'MONTH' && selectedMonth !== 'ALL' && list.includes(selectedMonth)) {
      return selectedMonth;
    }
    return list[0] || '';
  }, [catChartMode, catChartPeriod, availableChartPeriods, selectedMonth]);

  const categoryChartPieData = useMemo(() => {
    const map: Record<string, { name: string; value: number; rawColor?: string; icon?: string }> = {};
    transactions
      .filter((t) => t.type === 'EXPENSE' && t.transactionDate)
      .forEach((t) => {
        const d = t.transactionDate;
        let matches = false;
        if (catChartMode === 'MONTH') {
          matches = d.startsWith(activeCatPeriod);
        } else if (catChartMode === 'QUARTER') {
          const [yStr, qPart] = activeCatPeriod.split('-Q');
          const m = Number(d.slice(5, 7));
          const q = Math.floor((m - 1) / 3) + 1;
          matches = d.startsWith(yStr + '-') && String(q) === qPart;
        } else {
          matches = d.startsWith(activeCatPeriod + '-');
        }
        if (!matches) return;
        const key = t.categoryName || 'Khác';
        if (!map[key]) map[key] = { name: key, value: 0, rawColor: t.categoryColor, icon: t.categoryIcon };
        map[key].value += t.amount || 0;
      });
    return Object.values(map)
      .sort((a, b) => b.value - a.value)
      .map((item) => ({ ...item, ledgerColor: resolveCategoryColor(item.name, item.rawColor, 'EXPENSE') }));
  }, [transactions, catChartMode, activeCatPeriod]);

  const monthFilteredTx = useMemo(() => {
    if (selectedMonth === 'ALL') return transactions;
    return transactions.filter((t) => t.transactionDate && t.transactionDate.startsWith(selectedMonth));
  }, [transactions, selectedMonth]);

  useEffect(() => {
    setTxPage(1);
  }, [selectedMonth, filterType, filterCategoryId, filterWalletId, filterKeyword, sortBy]);

  const filteredTransactions = useMemo(() => {
    const filtered = monthFilteredTx.filter((t) => {
      if (filterType && t.type !== filterType) return false;
      if (filterCategoryId && t.categoryId !== filterCategoryId) return false;
      if (filterWalletId && t.walletId !== filterWalletId && t.targetWalletId !== filterWalletId) return false;
      if (filterKeyword) {
        const kw = filterKeyword.toLowerCase();
        const hay = `${t.description || ''} ${t.categoryName || ''} ${t.walletName || ''} ${t.targetWalletName || ''}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'DATE_ASC': {
          const dayDiff = String(a.transactionDate || '').slice(0, 10).localeCompare(String(b.transactionDate || '').slice(0, 10));
          return dayDiff !== 0 ? dayDiff : (a.id || 0) - (b.id || 0);
        }
        case 'DATE_DESC': {
          const dayDiff = String(b.transactionDate || '').slice(0, 10).localeCompare(String(a.transactionDate || '').slice(0, 10));
          return dayDiff !== 0 ? dayDiff : (b.id || 0) - (a.id || 0);
        }
        case 'AMOUNT_ASC': return (a.amount || 0) - (b.amount || 0);
        case 'AMOUNT_DESC': return (b.amount || 0) - (a.amount || 0);
        case 'CAT_ASC': return (a.categoryName || '').localeCompare(b.categoryName || '', 'vi');
        case 'CAT_DESC': return (b.categoryName || '').localeCompare(a.categoryName || '', 'vi');
        default: return 0;
      }
    });
  }, [monthFilteredTx, filterType, filterCategoryId, filterWalletId, filterKeyword, sortBy]);

  const txTotalPages = Math.max(1, Math.ceil(filteredTransactions.length / TX_PAGE_SIZE));
  const safeTxPage = Math.min(txPage, txTotalPages);
  const paginatedTransactions = useMemo(() => {
    const start = (safeTxPage - 1) * TX_PAGE_SIZE;
    return filteredTransactions.slice(start, start + TX_PAGE_SIZE);
  }, [filteredTransactions, safeTxPage]);

  const filteredSummary = useMemo(() => {
    let income = 0;
    let expense = 0;
    filteredTransactions.forEach((t) => {
      const amt = Number(t.amount || 0);
      if (t.type === 'INCOME') {
        income += amt;
      } else if (t.type === 'EXPENSE') {
        expense += amt;
      } else if (t.type === 'TRANSFER' && filterWalletId > 0) {
        if (t.targetWalletId === filterWalletId) income += amt;
        else if (t.walletId === filterWalletId) expense += amt;
      }
    });
    return {
      count: filteredTransactions.length,
      income,
      expense,
      net: income - expense,
    };
  }, [filteredTransactions, filterWalletId]);

  const handleDrilldownCategory = (catName: string) => {
    const matched = categories.find((c) => c.type === 'EXPENSE' && c.name === catName) || categories.find((c) => c.name === catName);
    if (!matched) {
      setFilterCategoryId(0);
      setFilterWalletId(0);
      setFilterType('EXPENSE');
      setFilterKeyword('');
      if (catChartMode === 'MONTH' && activeCatPeriod) setSelectedMonth(activeCatPeriod);
      setTxPage(1);
      setActiveTab('transactions');
      return;
    }
    setFilterCategoryId(matched.id);
    setFilterWalletId(0);
    setFilterType('EXPENSE');
    setFilterKeyword('');
    setTxPage(1);
    if (catChartMode === 'MONTH' && activeCatPeriod) {
      setSelectedMonth(activeCatPeriod);
    } else {
      setSelectedMonth('ALL');
    }
    setActiveTab('transactions');
    showToast(`Đang lọc danh mục "${matched.name}"`, 'info');
  };

  const recentTransactions = useMemo(() => {
    return [...monthFilteredTx]
      .sort((a, b) => {
        const dayDiff = String(b.transactionDate || '').slice(0, 10).localeCompare(String(a.transactionDate || '').slice(0, 10));
        return dayDiff !== 0 ? dayDiff : (b.id || 0) - (a.id || 0);
      })
      .slice(0, 5);
  }, [monthFilteredTx]);

  const handleExportCsv = () => {
    const escapeCsvCell = (raw: unknown) => {
      let s = String(raw ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const headers = ['ID', 'Thời gian', 'Loại', 'Danh mục', 'Ví nguồn', 'Ví nhận', 'Mô tả', 'Số tiền (VND)'];
    const rows = filteredTransactions.map((t) => [
      t.id,
      escapeCsvCell(formatTxDate(t.transactionDate)),
      escapeCsvCell(t.type === 'INCOME' ? 'Thu nhập' : t.type === 'EXPENSE' ? 'Chi tiêu' : 'Chuyển ví'),
      escapeCsvCell(t.categoryName || ''),
      escapeCsvCell(t.walletName || ''),
      escapeCsvCell(t.targetWalletName || ''),
      escapeCsvCell(t.description || ''),
      t.amount,
    ]);
    const csvContent = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Bao_cao_tai_chinh_${selectedMonth}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const stats = useMemo(() => {
    const totalBalance = wallets.filter((w) => w.status === 'ACTIVE').reduce((sum, w) => sum + w.balance, 0);
    const totalSaved = goals.reduce((sum, g) => sum + (g.currentAmount || 0), 0);
    const totalIncome = monthFilteredTx.filter((t) => t.type === 'INCOME').reduce((sum, t) => sum + t.amount, 0);
    const totalExpense = monthFilteredTx.filter((t) => t.type === 'EXPENSE').reduce((sum, t) => sum + t.amount, 0);

    const expenseByCatMap: Record<string, { name: string; value: number; color: string }> = {};
    const spentByCatId: Record<number, number> = {};
    const receivedByCatId: Record<number, number> = {};
    const incomeCountByCatId: Record<number, number> = {};
    const walletFlowById: Record<number, { income: number; expense: number; transferIn: number; transferOut: number }> = {};

    const ensureWalletFlow = (wid: number) => {
      if (!walletFlowById[wid]) walletFlowById[wid] = { income: 0, expense: 0, transferIn: 0, transferOut: 0 };
      return walletFlowById[wid];
    };

    monthFilteredTx.forEach((t) => {
      const amt = Number(t.amount || 0);
      if (t.walletId) {
        const wf = ensureWalletFlow(t.walletId);
        if (t.type === 'INCOME') wf.income += amt;
        else if (t.type === 'EXPENSE') wf.expense += amt;
        else if (t.type === 'TRANSFER') wf.transferOut += amt;
      }
      if (t.type === 'TRANSFER' && t.targetWalletId) {
        ensureWalletFlow(t.targetWalletId).transferIn += amt;
      }
    });

    monthFilteredTx
      .filter((t) => t.type === 'INCOME')
      .forEach((t) => {
        if (t.categoryId) {
          receivedByCatId[t.categoryId] = (receivedByCatId[t.categoryId] || 0) + (t.amount || 0);
          incomeCountByCatId[t.categoryId] = (incomeCountByCatId[t.categoryId] || 0) + 1;
        }
      });

    monthFilteredTx
      .filter((t) => t.type === 'EXPENSE')
      .forEach((t) => {
        if (t.categoryId) spentByCatId[t.categoryId] = (spentByCatId[t.categoryId] || 0) + t.amount;
        if (t.categoryName) {
          const key = t.categoryName;
          if (!expenseByCatMap[key]) expenseByCatMap[key] = { name: key, value: 0, color: t.categoryColor || '#1F5F5B' };
          expenseByCatMap[key].value += t.amount;
        }
      });

    const now = new Date();
    const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const budgetTargetYm = selectedMonth === 'ALL' ? currentYm : selectedMonth;
    const budgetSpentByCatId: Record<number, number> = {};

    transactions
      .filter((t) => t.type === 'EXPENSE' && t.transactionDate && t.transactionDate.startsWith(budgetTargetYm))
      .forEach((t) => {
        if (t.categoryId) {
          budgetSpentByCatId[t.categoryId] = (budgetSpentByCatId[t.categoryId] || 0) + t.amount;
        }
      });

    const budgetProgress = categories
      .filter((c) => c.type === 'EXPENSE' && c.budgetLimit > 0)
      .map((c) => {
        const spent = budgetSpentByCatId[c.id] || 0;
        const percent = Math.round((spent / c.budgetLimit) * 100);
        return { ...c, spent, percent };
      })
      .sort((a, b) => b.percent - a.percent);

    return {
      totalBalance,
      totalSaved,
      totalIncome,
      totalExpense,
      spentByCatId,
      receivedByCatId,
      incomeCountByCatId,
      walletFlowById,
      budgetSpentByCatId,
      budgetTargetYm,
      budgetProgress,
      expensePieData: Object.values(expenseByCatMap),
    };
  }, [wallets, goals, monthFilteredTx, transactions, selectedMonth, categories]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [activeTab]);

  if (!user) {
    return (
      <AuthPage
        onLoginSuccess={(u) => {
          setUser(u);
          if (u?.id) {
            setIsPinLocked(hasPinConfigured(u.id));
            const autoMask = getAutoHideBalance(u.id);
            setAutoHidePref(autoMask);
            if (autoMask) setHideBalance(true);
          }
          if (typeof window !== 'undefined' && window.location.pathname.toLowerCase().includes('/login')) {
            window.history.replaceState(null, '', '/dashboard');
          }
        }}
      />
    );
  }

  const filteredCategories = categories.filter((c) => c.type === txType);
  const recFilteredCategories = categories.filter((c) => c.type === recType);

  return (
    <div className="min-h-[100dvh] flex bg-transparent text-[#141413] relative overflow-x-clip">
      <aside
        className={
          'hidden lg:flex lg:sticky top-0 left-0 z-30 h-screen apple-glass-strong border-r border-black/[0.06] flex-col justify-between transition-[width,padding] duration-300 shrink-0 ' +
          (sidebarCollapsed ? 'lg:w-20 p-4 lg:px-2.5' : 'w-64 p-5')
        }
      >
        <div className="overflow-y-auto overflow-x-hidden">
          <div className={'flex items-center justify-between mb-7 ' + (sidebarCollapsed ? 'lg:justify-center px-1' : 'px-1')}>
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[#141413] text-white flex items-center justify-center font-bold shrink-0">
                F
              </div>
              <div className={sidebarCollapsed ? 'lg:hidden' : ''}>
                <div className="font-bold text-[#141413] truncate">HTR FinMind</div>
                <div className="text-[11px] text-[#8a8a84] truncate">Quản lý tài chính</div>
              </div>
            </div>

            {/* Nút đóng trên Mobile */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 text-[#575753] hover:bg-[#f0efea] rounded-lg cursor-pointer"
              title="Đóng menu"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Nút thu gọn / mở rộng trên Desktop */}
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                className="hidden lg:flex p-1.5 text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] rounded-lg transition cursor-pointer"
                title="Thu nhỏ thanh bên"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )}
          </div>

          {sidebarCollapsed && (
            <div className="hidden lg:flex justify-center mb-4">
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                className="p-2 text-[#8a8a84] hover:text-[#1F5F5B] hover:bg-emerald-50 rounded-xl transition cursor-pointer"
                title="Mở rộng thanh bên"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          )}

          <nav className="space-y-1.5">
            <button
              onClick={() => setActiveTab('dashboard')}
              title="Tổng quan & Thống kê"
              className={'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ' + (sidebarCollapsed ? 'lg:justify-center lg:px-0 ' : '') + (activeTab === 'dashboard' ? 'bg-[#141413] text-white font-semibold shadow-sm' : 'text-[#575753] hover:text-[#141413] hover:bg-[#f0efea]')}>
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span className={sidebarCollapsed ? 'lg:hidden truncate' : 'truncate'}>Tổng quan & Thống kê</span>
            </button>

            <button
              onClick={() => setActiveTab('wallets')}
              title={`Quản lý Ví tiền (${wallets.length})`}
              className={'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ' + (sidebarCollapsed ? 'lg:justify-center lg:px-0 ' : '') + (activeTab === 'wallets' ? 'bg-[#141413] text-white font-semibold shadow-sm' : 'text-[#575753] hover:text-[#141413] hover:bg-[#f0efea]')}>
              <WalletIcon className="w-4 h-4 shrink-0" />
              <span className={sidebarCollapsed ? 'lg:hidden truncate' : 'truncate'}>Quản lý Ví tiền ({wallets.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('transactions')}
              title={`Sổ Giao dịch (${monthFilteredTx.length})`}
              className={'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ' + (sidebarCollapsed ? 'lg:justify-center lg:px-0 ' : '') + (activeTab === 'transactions' ? 'bg-[#141413] text-white font-semibold shadow-sm' : 'text-[#575753] hover:text-[#141413] hover:bg-[#f0efea]')}>
              <ArrowLeftRight className="w-4 h-4 shrink-0" />
              <span className={sidebarCollapsed ? 'lg:hidden truncate' : 'truncate'}>Sổ Giao dịch ({monthFilteredTx.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('calendar')}
              title="Lịch thu chi"
              className={'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ' + (sidebarCollapsed ? 'lg:justify-center lg:px-0 ' : '') + (activeTab === 'calendar' ? 'bg-[#141413] text-white font-semibold shadow-sm' : 'text-[#575753] hover:text-[#141413] hover:bg-[#f0efea]')}>
              <CalendarDays className="w-4 h-4 shrink-0" />
              <span className={sidebarCollapsed ? 'lg:hidden truncate' : 'truncate'}>Lịch thu chi</span>
            </button>

            <button
              onClick={() => setActiveTab('categories')}
              title={`Danh mục & Ngân sách (${categories.length})`}
              className={'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ' + (sidebarCollapsed ? 'lg:justify-center lg:px-0 ' : '') + (activeTab === 'categories' ? 'bg-[#141413] text-white font-semibold shadow-sm' : 'text-[#575753] hover:text-[#141413] hover:bg-[#f0efea]')}>
              <Tags className="w-4 h-4 shrink-0" />
              <span className={sidebarCollapsed ? 'lg:hidden truncate' : 'truncate'}>Danh mục & Ngân sách ({categories.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('goals')}
              title={`Mục tiêu Tiết kiệm (${goals.length})`}
              className={'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ' + (sidebarCollapsed ? 'lg:justify-center lg:px-0 ' : '') + (activeTab === 'goals' ? 'bg-[#141413] text-white font-semibold shadow-sm' : 'text-[#575753] hover:text-[#141413] hover:bg-[#f0efea]')}>
              <Target className="w-4 h-4 shrink-0" />
              <span className={sidebarCollapsed ? 'lg:hidden truncate' : 'truncate'}>Mục tiêu Tiết kiệm ({goals.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('debts')}
              title="Sổ nợ & Chia tiền nhóm"
              className={'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ' + (sidebarCollapsed ? 'lg:justify-center lg:px-0 ' : '') + (activeTab === 'debts' ? 'bg-[#141413] text-white font-semibold shadow-sm' : 'text-[#575753] hover:text-[#141413] hover:bg-[#f0efea]')}>
              <HandCoins className="w-4 h-4 shrink-0" />
              <span className={sidebarCollapsed ? 'lg:hidden truncate' : 'truncate'}>Sổ nợ & Chia tiền</span>
            </button>

            <button
              onClick={() => setActiveTab('recurring')}
              title={`Giao dịch Định kỳ (${recurrings.length})`}
              className={'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ' + (sidebarCollapsed ? 'lg:justify-center lg:px-0 ' : '') + (activeTab === 'recurring' ? 'bg-[#141413] text-white font-semibold shadow-sm' : 'text-[#575753] hover:text-[#141413] hover:bg-[#f0efea]')}>
              <Repeat className="w-4 h-4 shrink-0" />
              <span className={sidebarCollapsed ? 'lg:hidden truncate' : 'truncate'}>Giao dịch Định kỳ ({recurrings.length})</span>
            </button>

            <button
              onClick={() => { setActiveTab('ai'); fetchAiAnalysis(selectedMonth); }}
              title="AI Phân tích Tài chính"
              className={'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ' + (sidebarCollapsed ? 'lg:justify-center lg:px-0 ' : '') + (activeTab === 'ai' ? 'bg-[#141413] text-white font-semibold shadow-sm' : 'text-[#575753] hover:text-[#141413] hover:bg-[#f0efea]')}>
              <Bot className="w-4 h-4 shrink-0" />
              <span className={sidebarCollapsed ? 'lg:hidden truncate' : 'truncate'}>AI Phân tích Tài chính</span>
            </button>
            {user.role?.toUpperCase() === 'ADMIN' && (
              <button
                onClick={() => setActiveTab('admin')}
                title="Quản trị hệ thống"
                className={'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ' + (sidebarCollapsed ? 'lg:justify-center lg:px-0 ' : '') + (activeTab === 'admin' ? 'bg-[#141413] text-white font-semibold shadow-sm' : 'text-[#575753] hover:text-[#141413] hover:bg-[#f0efea]')}>
                <Shield className="w-4 h-4 shrink-0" />
                <span className={sidebarCollapsed ? 'lg:hidden truncate' : 'truncate'}>Quản trị hệ thống</span>
              </button>
            )}
          </nav>
        </div>

        <div className="pt-4 border-t border-black/[0.06]">
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            title="Hồ sơ & Ngân sách tổng"
            className={'w-full text-left px-2.5 py-2 mb-2 rounded-xl hover:bg-black/[0.04] transition cursor-pointer flex items-center gap-2.5 ' + (sidebarCollapsed ? 'lg:justify-center lg:px-0' : '')}>
            <div className="w-8 h-8 rounded-full bg-[#141413] text-white flex items-center justify-center text-xs font-bold shrink-0">
              <UserIcon className="w-4 h-4" />
            </div>
            <div className={'min-w-0 ' + (sidebarCollapsed ? 'lg:hidden' : '')}>
              <div className="text-sm font-semibold text-[#141413] truncate">{user.fullName}</div>
              <div className="text-xs text-[#575753] truncate">{user.email}</div>
            </div>
          </button>

          <button
            onClick={() => setShowSecurityModal(true)}
            title="Khóa PIN & Quyền riêng tư"
            className={'w-full flex items-center gap-2 px-3.5 py-2 mb-1 rounded-xl text-sm text-[#575753] hover:bg-[#f0efea] transition cursor-pointer ' + (sidebarCollapsed ? 'lg:justify-center lg:px-0' : '')}>
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span className={sidebarCollapsed ? 'lg:hidden' : ''}>Khóa PIN & Riêng tư</span>
          </button>

          <button
            onClick={() => setShowBackupModal(true)}
            title="Sao lưu & Khôi phục dữ liệu JSON"
            className={'w-full flex items-center gap-2 px-3.5 py-2 mb-1 rounded-xl text-sm text-[#575753] hover:bg-[#f0efea] transition cursor-pointer ' + (sidebarCollapsed ? 'lg:justify-center lg:px-0' : '')}>
            <DatabaseBackup className="w-4 h-4 shrink-0" />
            <span className={sidebarCollapsed ? 'lg:hidden' : ''}>Sao lưu dữ liệu</span>
          </button>

          <button
            onClick={() => setShowChangePassModal(true)}
            title="Đổi mật khẩu"
            className={'w-full flex items-center gap-2 px-3.5 py-2 mb-1 rounded-xl text-sm text-[#575753] hover:bg-[#f0efea] transition cursor-pointer ' + (sidebarCollapsed ? 'lg:justify-center lg:px-0' : '')}>
            <KeyRound className="w-4 h-4 shrink-0" />
            <span className={sidebarCollapsed ? 'lg:hidden' : ''}>Đổi mật khẩu</span>
          </button>

          <button
            onClick={handleLogout}
            title="Đăng xuất"
            className={'w-full flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm text-[#B9382C] hover:bg-rose-50 transition cursor-pointer ' + (sidebarCollapsed ? 'lg:justify-center lg:px-0' : '')}>
            <LogOut className="w-4 h-4 shrink-0" />
            <span className={sidebarCollapsed ? 'lg:hidden' : ''}>Đăng xuất</span>
          </button>
        </div>
      </aside>

            <main
              onTouchStart={(e) => {
                if (window.innerWidth >= 1024 || mobileMenuOpen || showNotifDropdown || e.touches.length !== 1) {
                  swipeStartRef.current = null;
                  return;
                }
                const t = e.touches[0];
                let node = e.target as HTMLElement | null;
                let ignored = Boolean(
                  node?.closest('.overflow-x-auto, .overflow-x-scroll, .recharts-wrapper, svg, input, select, textarea, button, a, [role="dialog"], [role="listbox"]')
                );
                while (!ignored && node && node !== e.currentTarget) {
                  if (node.scrollWidth > node.clientWidth + 2) {
                    const ox = window.getComputedStyle(node).overflowX;
                    if (ox === 'auto' || ox === 'scroll') {
                      ignored = true;
                      break;
                    }
                  }
                  node = node.parentElement;
                }
                swipeStartRef.current = { x: t.clientX, y: t.clientY, ignored };
              }}
              onTouchMove={(e) => {
                if (e.touches.length > 1) {
                  swipeStartRef.current = null;
                }
              }}
              onTouchEnd={(e) => {
                const start = swipeStartRef.current;
                swipeStartRef.current = null;
                if (!start || start.ignored || window.innerWidth >= 1024 || mobileMenuOpen || showNotifDropdown) return;
                const t = e.changedTouches[0];
                const dx = t.clientX - start.x;
                const dy = t.clientY - start.y;
                if (Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
                const mainTabs: TabType[] = ['dashboard', 'transactions', 'wallets'];
                const idx = mainTabs.indexOf(activeTab);
                if (idx === -1) return;
                if (dx < 0 && idx < mainTabs.length - 1) {
                  setTabAnimClass('tab-slide-left');
                  setActiveTab(mainTabs[idx + 1]);
                } else if (dx > 0 && idx > 0) {
                  setTabAnimClass('tab-slide-right');
                  setActiveTab(mainTabs[idx - 1]);
                }
              }}
              className="flex-1 min-w-0 p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 lg:pb-8 max-w-[1380px] mx-auto w-full"
            >
        {/* Thanh trên cố định cho điện thoại / PWA */}
        <div className="lg:hidden sticky top-0 z-30 -mx-4 -mt-4 sm:-mx-6 sm:-mt-6 mb-4 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 apple-glass border-b border-black/[0.06] flex items-center justify-between gap-3">
          <h1 className="text-base font-bold tracking-tight text-[#141413] truncate">
            {activeTab === 'dashboard' && 'Tổng quan'}
            {activeTab === 'calendar' && 'Lịch thu chi'}
            {activeTab === 'wallets' && 'Danh sách ví'}
            {activeTab === 'transactions' && 'Giao dịch'}
            {activeTab === 'categories' && 'Danh mục & Hạn mức'}
            {activeTab === 'goals' && 'Mục tiêu tiết kiệm'}
            {activeTab === 'debts' && 'Sổ nợ & Chia tiền'}
            {activeTab === 'recurring' && 'Khoản định kỳ'}
            {activeTab === 'ai' && 'Trợ lý AI'}
            {activeTab === 'admin' && 'Quản trị hệ thống'}
          </h1>
          <div className="flex items-center gap-2 shrink-0">
            {(activeTab === 'dashboard' || activeTab === 'transactions' || activeTab === 'categories' || activeTab === 'ai') && (
              <LedgerSelect
                value={selectedMonth}
                onChange={setSelectedMonth}
                title="Chọn kỳ xem dữ liệu"
                compact
                subtle
                align="right"
                icon={<Calendar className="w-3.5 h-3.5" />}
                options={[
                  { value: 'ALL', label: 'Tất cả' },
                  ...availableMonths.map((m) => ({
                    value: m,
                    label: `${m.split('-')[1]}/${m.split('-')[0]}`,
                  })),
                ]}
              />
            )}
            <button
              type="button"
              onClick={() => setShowNotifDropdown((v) => !v)}
              title="Nhắc nhở giao dịch định kỳ sắp đến hạn"
              aria-label="Thông báo lịch định kỳ"
              className="relative min-w-[38px] min-h-[38px] flex items-center justify-center p-2 bg-white hover:bg-[#f0efea] border border-black/[0.09] rounded-lg text-[#141413] transition cursor-pointer shrink-0"
            >
              <Bell className="w-4 h-4" />
              {dueRecurrings.length > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#B9382C] text-white text-[10px] font-bold flex items-center justify-center shadow-xs">
                  {dueRecurrings.length}
                </span>
              )}
            </button>
            {hasPinConfigured(user.id) && (
              <button
                type="button"
                onClick={() => setIsPinLocked(true)}
                title="Khóa màn hình ngay"
                aria-label="Khóa màn hình bằng mã PIN"
                className="min-w-[38px] min-h-[38px] flex items-center justify-center p-2 bg-white hover:bg-[#f0efea] border border-black/[0.09] rounded-lg text-[#141413] transition cursor-pointer shrink-0"
              >
                <Lock className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
        {showNotifDropdown && (
          <>
            <div
              onClick={() => setShowNotifDropdown(false)}
              className="fixed inset-0 z-[45]"
            />
            <div className="fixed left-3 right-3 top-[calc(4rem+env(safe-area-inset-top))] lg:left-auto lg:right-8 lg:top-20 lg:w-80 bg-white apple-popover-enter rounded-2xl shadow-2xl border border-black/[0.09] z-[48] overflow-hidden">
              <div className="px-4 py-3 bg-[#f7f7f5] border-b border-black/[0.06] flex items-center justify-between">
                <span className="text-xs font-semibold text-[#141413]">Nhắc lịch định kỳ ({dueRecurrings.length})</span>
                <button type="button" onClick={() => setShowNotifDropdown(false)} className="text-xs text-[#575753] hover:text-[#141413] cursor-pointer">Đóng</button>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-black/[0.06]">
                {dueRecurrings.length === 0 ? (
                  <div className="p-4 text-center text-xs text-[#8a8a84]">Không có khoản định kỳ nào đến hạn trong 3 ngày tới.</div>
                ) : (
                  dueRecurrings.map((item: any) => (
                    <div key={item.id} className="p-3.5 hover:bg-[#f7f7f5] transition flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#141413] truncate">{item.title || item.description || item.name || 'Khoản định kỳ'}</div>
                        <div className="text-xs text-[#575753] mt-0.5 tabular-nums">
                          Hạn: <span className="font-medium text-[#C4922B]">{formatDateOnlyVN(item.nextDueDate || item.nextExecutionDate || item.nextDate || item.startDate)}</span> ·{' '}
                          <span className={item.type === 'INCOME' ? 'text-[#1F5F5B] font-semibold' : 'text-[#C25432] font-semibold'}>
                            {formatVND(item.amount || 0)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleQuickExecuteRecurring(item)}
                        className="shrink-0 px-2.5 py-1.5 bg-[#141413] hover:bg-[#2a2a28] text-white text-xs font-semibold rounded-lg transition cursor-pointer">
                        Ghi nhận
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}

        <header className={((activeTab === 'dashboard' || activeTab === 'calendar' || activeTab === 'transactions' || activeTab === 'debts' || activeTab === 'ai' || activeTab === 'admin') ? 'hidden lg:flex ' : 'flex ') + 'flex-wrap items-center justify-between gap-3 sm:gap-4 mb-4 lg:mb-8'}>
          <div className="hidden lg:flex items-center gap-3 min-w-0">
            <div className="min-w-0">
            <h1 className="text-xl sm:text-[26px] font-bold tracking-[-0.025em] text-[#141413] leading-tight sm:truncate">
              {activeTab === 'dashboard' && 'Tổng quan tài chính'}
              {activeTab === 'calendar' && 'Lịch thu chi theo ngày'}
              {activeTab === 'wallets' && 'Danh sách Ví & Tài khoản'}
              {activeTab === 'transactions' && 'Lịch sử Giao dịch'}
              {activeTab === 'categories' && 'Danh mục & Hạn mức Ngân sách'}
              {activeTab === 'goals' && 'Mục tiêu Tiết kiệm & Tích lũy'}
              {activeTab === 'debts' && 'Sổ Vay / Cho vay & Chia tiền nhóm'}
              {activeTab === 'recurring' && 'Khoản Thu / Chi Định kỳ'}
              {activeTab === 'ai' && 'Trợ lý AI Phân tích Tài chính'}
              {activeTab === 'admin' && 'Quản trị hệ thống'}
            </h1>
            <p className="hidden sm:block text-xs sm:text-sm text-[#575753] truncate">Theo dõi dòng tiền và phân tích chi tiêu theo thời gian thực</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
            <div className="hidden lg:flex items-center gap-2">
            {activeTab !== 'dashboard' && (
            <div
              onClick={() => setActiveTab('wallets')}
              title="Nhấp để xem chi tiết Quản lý Ví tiền"
              className="flex items-center gap-2.5 bg-white hover:bg-[#fafaf8] border border-black/[0.09] px-3.5 py-2 rounded-lg transition cursor-pointer select-none min-w-0">
                <div className="w-7 h-7 rounded-md bg-[#f0efea] text-[#141413] flex items-center justify-center shrink-0">
                <WalletIcon className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] font-medium text-[#575753] leading-none mb-0.5 truncate">Tổng số dư</div>
                <div className="text-sm font-bold text-[#141413] leading-none truncate tabular-nums">
                  {hideBalance ? '•••••••• ₫' : formatVND(stats.totalBalance)}
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setHideBalance(!hideBalance);
                }}
                className="ml-1 p-1 text-[#575753] hover:text-[#141413] hover:bg-black/[0.05] rounded-lg transition cursor-pointer shrink-0"
                title={hideBalance ? 'Hiện số dư' : 'Ẩn số dư'}>
                {hideBalance ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            )}

            <div className="relative flex items-center gap-2">
              {hasPinConfigured(user.id) && (
                <button
                  type="button"
                  onClick={() => setIsPinLocked(true)}
                  title="Khóa màn hình ngay"
                  className="p-2.5 bg-white hover:bg-[#f0efea] border border-black/[0.09] rounded-lg text-[#575753] hover:text-[#141413] transition cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowNotifDropdown(!showNotifDropdown)}
                title="Nhắc nhở giao dịch định kỳ sắp đến hạn"
                className="relative p-2.5 bg-white hover:bg-[#f0efea] border border-black/[0.09] rounded-lg text-[#575753] hover:text-[#141413] transition cursor-pointer">
                <Bell className="w-4 h-4" />
                {dueRecurrings.length > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#B9382C] text-white text-[10px] font-bold flex items-center justify-center shadow-xs">
                    {dueRecurrings.length}
                  </span>
                )}
              </button>
            </div>
            </div>

            {(activeTab === 'dashboard' || activeTab === 'transactions' || activeTab === 'categories' || activeTab === 'ai') && (
              <div className="hidden lg:block min-w-[168px]">
                <LedgerSelect
                  value={selectedMonth}
                  onChange={setSelectedMonth}
                  title="Chọn kỳ xem dữ liệu"
                  align="right"
                  icon={<Calendar className="w-4 h-4" />}
                  options={[
                    { value: 'ALL', label: 'Tất cả thời gian' },
                    ...availableMonths.map((m) => ({
                      value: m,
                      label: `Tháng ${m.split('-')[1]}/${m.split('-')[0]}`,
                    })),
                  ]}
                />
              </div>
            )}

            {activeTab === 'categories' ? (
              <button onClick={openCreateCat} className="px-4 py-2.5 bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg text-sm font-medium flex items-center justify-center gap-2 cursor-pointer w-full sm:w-auto whitespace-nowrap">
                <Plus className="w-4 h-4" /> Thêm Danh mục
              </button>
            ) : activeTab === 'goals' ? (
              <button onClick={openCreateGoal} className="px-4 py-2.5 bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg text-sm font-medium flex items-center justify-center gap-2 cursor-pointer w-full sm:w-auto whitespace-nowrap">
                <Plus className="w-4 h-4" /> Tạo Mục tiêu mới
              </button>
            ) : activeTab === 'recurring' ? (
              <button onClick={openCreateRec} className="px-4 py-2.5 bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg text-sm font-medium flex items-center justify-center gap-2 cursor-pointer w-full sm:w-auto whitespace-nowrap">
                <Plus className="w-4 h-4" /> Thêm Khoản Định kỳ
              </button>
            ) : activeTab === 'wallets' ? (
              <>
                <button onClick={openCreateWallet} className="px-4 py-2.5 bg-[#141413] lg:bg-white lg:border lg:border-black/[0.1] lg:hover:bg-[#f0efea] text-white lg:text-[#141413] rounded-lg text-sm font-medium flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer w-full lg:w-auto whitespace-nowrap">
                  <Plus className="w-4 h-4" /> Thêm Ví
                </button>
                <button onClick={() => openCreateTx()} className="hidden lg:flex px-4 py-2.5 bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg text-sm font-medium items-center justify-center gap-1.5 sm:gap-2 cursor-pointer whitespace-nowrap">
                  <Plus className="w-4 h-4" /> Ghi Giao dịch
                </button>
              </>
            ) : (activeTab === 'dashboard' || activeTab === 'calendar' || activeTab === 'transactions') ? (
              <>
                <button onClick={openCreateWallet} className="hidden lg:flex px-4 py-2.5 bg-white border border-black/[0.1] hover:bg-[#f0efea] text-[#141413] rounded-lg text-sm font-medium items-center justify-center gap-1.5 sm:gap-2 cursor-pointer whitespace-nowrap">
                  <Plus className="w-4 h-4" /> Thêm Ví
                </button>
                <button onClick={() => openCreateTx()} className="hidden lg:flex px-4 py-2.5 bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg text-sm font-medium items-center justify-center gap-1.5 sm:gap-2 cursor-pointer whitespace-nowrap">
                  <Plus className="w-4 h-4" /> Ghi Giao dịch
                </button>
              </>
            ) : null}
          </div>
        </header>

        {activeTab === 'calendar' && (
          <CalendarLedgerView
            transactions={transactions}
            categories={categories}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
            onAddTxForDate={(isoDate) => openCreateTx(isoDate)}
            onEditTx={openEditTx}
            onDeleteTx={handleDeleteTx}
          />
        )}

        {activeTab === 'dashboard' && (
          <div key="tab-dashboard" className={'space-y-5 ' + tabAnimClass}>
            {/* Tier 1: KPI Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5 apple-stagger">
              <div className="col-span-2 lg:col-span-2 apple-titanium-card p-5 sm:p-6 text-white flex flex-col justify-between min-h-[152px]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#1F5F5B]" />
                    <span className="text-xs font-medium text-white/70">Tổng tài sản khả dụng</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHideBalance(!hideBalance)}
                    className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white/80 hover:text-white transition cursor-pointer"
                    title={hideBalance ? 'Hiện số dư' : 'Ẩn số dư'}>
                    {hideBalance ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <div className="my-3">
                  <div className="text-3xl sm:text-[34px] font-bold tracking-[-0.03em] text-white leading-tight tabular-nums">
                    {hideBalance ? '•••••••• ₫' : formatVND(stats.totalBalance)}
                  </div>
                  <div className="text-xs text-white/60 mt-1">Từ {activeWallets.length} ví đang hoạt động</div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/10 text-xs">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/10 text-white/90 font-medium">
                    <PiggyBank className="w-3.5 h-3.5 text-white/75" />
                    Tiết kiệm: <strong>{hideBalance ? '••••' : formatVND(stats.totalSaved)}</strong> ({goals.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('wallets')}
                    className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-white/80 hover:text-white underline-offset-4 hover:underline transition cursor-pointer"
                  >
                    Xem các ví →
                  </button>
                </div>
              </div>

              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-black/[0.08] shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between gap-1.5 mb-2.5">
                  <span className="text-xs font-medium text-[#575753] truncate">Tổng Thu nhập</span>
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#f0efea] text-[#1F5F5B] flex items-center justify-center shrink-0">
                    <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </div>
                </div>
                <div>
                  <div className="text-base sm:text-2xl font-bold tracking-tight text-[#1F5F5B] tabular-nums truncate">+{formatVND(stats.totalIncome)}</div>
                  <div className="text-[11px] sm:text-xs text-[#8a8a84] mt-1 truncate">{selectedMonth === 'ALL' ? 'Tất cả thời gian' : `Tháng ${formatMonthVN(selectedMonth)}`}</div>
                </div>
              </div>

              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-black/[0.08] shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between gap-1.5 mb-2.5">
                  <span className="text-xs font-medium text-[#575753] truncate">Tổng Chi tiêu</span>
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#f0efea] text-[#C25432] flex items-center justify-center shrink-0">
                    <TrendingDown className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </div>
                </div>
                <div>
                  <div className="text-base sm:text-2xl font-bold tracking-tight text-[#C25432] tabular-nums truncate">-{formatVND(stats.totalExpense)}</div>
                  <div className="text-[11px] sm:text-xs text-[#8a8a84] mt-1 truncate">{selectedMonth === 'ALL' ? 'Tất cả thời gian' : `Tháng ${formatMonthVN(selectedMonth)}`}</div>
                </div>
              </div>
            </div>

            {/* Due Recurring Reminder Strip (only shown when due) */}
            {dueRecurrings.length > 0 && (
              <div className="bg-amber-50/70 border border-amber-200/90 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Repeat className="w-4 h-4 text-[#C4922B] shrink-0" />
                  <div className="text-xs text-[#141413] min-w-0">
                    <span className="font-semibold">Có {dueRecurrings.length} khoản định kỳ đến hạn: </span>
                    <span className="text-[#575753]">
                      {dueRecurrings.slice(0, 2).map((r: any) => `${r.title} (${formatVND(r.amount)})`).join(', ')}
                      {dueRecurrings.length > 2 ? ` và ${dueRecurrings.length - 2} khoản khác` : ''}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleQuickExecuteRecurring(dueRecurrings[0])}
                    className="px-3 py-1.5 rounded-lg bg-[#141413] hover:bg-[#2a2a28] text-white text-xs font-semibold cursor-pointer"
                  >
                    Ghi nhận ngay
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('recurring')}
                    className="text-xs font-semibold text-[#9A6B16] hover:underline cursor-pointer"
                  >
                    Xem lịch →
                  </button>
                </div>
              </div>
            )}

            {/* Tier 2: Compact Quick-Parse Bar */}
            <QuickParseBar
              wallets={wallets}
              categories={categories}
              hasTransactions={transactions.length > 0}
              onCreated={() => refreshAll()}
              onOpenReceiptScanner={() => setShowReceiptModal(true)}
            />

            {/* Tier 3: Primary Visuals — Asymmetric 12-Col Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 bg-white rounded-2xl border border-black/[0.08] p-4 sm:p-5 shadow-2xs flex flex-col justify-between min-w-0">
                <div className="space-y-3 mb-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-[#141413]">Tổng quan thu chi</h3>
                      <p className="text-xs text-[#575753] mt-0.5">{cashflowData.subtitle} • So sánh thu nhập, chi tiêu và tích lũy ròng</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="inline-flex p-0.5 rounded-lg bg-[#f0efea]">
                        {([
                          { id: '6M', label: '6 tháng' },
                          { id: '12M', label: '12 tháng' },
                          { id: 'CUSTOM', label: 'Tùy chọn' },
                        ] as const).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setCashflowRange(opt.id)}
                            className={'px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ' + (cashflowRange === opt.id ? 'bg-white text-[#141413] shadow-2xs' : 'text-[#575753] hover:text-[#141413]')}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-3 text-xs font-medium">
                        <span className="flex items-center gap-1.5 text-[#575753]">
                          <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: CASHFLOW_COLORS.income }}></span> Thu nhập
                        </span>
                        <span className="flex items-center gap-1.5 text-[#575753]">
                          <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: CASHFLOW_COLORS.expense }}></span> Chi tiêu
                        </span>
                      </div>
                    </div>
                  </div>

                  {cashflowRange === 'CUSTOM' && (
                    <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg bg-[#f7f7f5] border border-black/[0.06] text-xs">
                      <span className="text-[#575753] font-medium">Khoảng thời gian:</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[#8a8a84]">Từ</span>
                        <LedgerSelect
                          value={cashflowFrom || cashflowData.effectiveFrom}
                          onChange={(val) => {
                            setCashflowFrom(val);
                            const curTo = cashflowTo || cashflowData.effectiveTo;
                            if (curTo && val > curTo) setCashflowTo(val);
                          }}
                          title="Từ tháng"
                          compact
                          options={cashflowMonthOptions.map((ym) => ({ value: ym, label: formatMonthVN(ym) }))}
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[#8a8a84]">Đến</span>
                        <LedgerSelect
                          value={cashflowTo || cashflowData.effectiveTo}
                          onChange={(val) => {
                            setCashflowTo(val);
                            const curFrom = cashflowFrom || cashflowData.effectiveFrom;
                            if (curFrom && val < curFrom) setCashflowFrom(val);
                          }}
                          title="Đến tháng"
                          compact
                          options={cashflowMonthOptions.map((ym) => ({ value: ym, label: formatMonthVN(ym) }))}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {(() => {
                  const focusBar = cashflowData.months.find((m) => m.key === selectedMonth) || cashflowData.months[cashflowData.months.length - 1];
                  if (!focusBar) return null;
                  return (
                    <div className="mb-2 px-3 py-2 rounded-lg bg-[#f7f7f5] border border-black/[0.05] flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs tabular-nums">
                      <span className="font-semibold text-[#141413]">Tháng {focusBar.fullLabel}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-[#1F5F5B] font-semibold">Thu: +{formatVND(focusBar.income)}</span>
                        <span className="text-[#C25432] font-semibold">Chi: -{formatVND(focusBar.expense)}</span>
                      </div>
                    </div>
                  );
                })()}

                <div className="overflow-x-auto pb-1">
                  <div style={{ minWidth: cashflowData.months.length > 6 ? `${cashflowData.months.length * 52}px` : undefined }}>
                    <div
                      style={{ gridTemplateColumns: `repeat(${Math.max(1, cashflowData.months.length)}, minmax(0, 1fr))` }}
                      className="grid gap-1.5 sm:gap-2.5 items-end h-56 pt-14 pb-2 px-0 sm:px-2 border-b border-black/[0.08]"
                    >
                      {cashflowData.months.map((m) => {
                        const incPct = Math.round((m.income / cashflowData.maxVal) * 100);
                        const expPct = Math.round((m.expense / cashflowData.maxVal) * 100);
                        const isSelectedBar = selectedMonth === m.key;
                        return (
                          <div
                            key={m.key}
                            onClick={() => {
                              setSelectedMonth(m.key);
                              setCatChartMode('MONTH');
                              setCatChartPeriod(m.key);
                              showToast(`Đang xem dữ liệu tháng ${m.fullLabel}`, 'info');
                            }}
                            title={`Bấm để xem chi tiết tháng ${m.fullLabel}`}
                            className={'group relative flex flex-col items-center h-full justify-end rounded-lg px-0.5 cursor-pointer transition-colors ' + (isSelectedBar ? 'bg-[#f0efea]/90' : 'hover:bg-[#f7f7f5]')}
                          >
                            <div className="opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity absolute -top-14 z-20 bg-[#141413] text-white text-[11px] rounded-lg px-2.5 py-1.5 shadow-lg whitespace-nowrap">
                              <div className="font-semibold text-white/80 mb-0.5">{m.fullLabel}</div>
                              <div className="text-[#7DD3C8]">Thu: {formatVND(m.income)}</div>
                              <div className="text-[#F4A57C]">Chi: {formatVND(m.expense)}</div>
                            </div>

                            <div key={`${cashflowRange}-${m.key}`} className="w-full flex items-end justify-center gap-1 h-40">
                              <div
                                style={{ height: `${Math.max(incPct, m.income > 0 ? 6 : 2)}%` }}
                                className={(cashflowData.months.length > 9 ? 'w-2.5 sm:w-3.5 ' : 'w-3.5 sm:w-5 ') + 'bar-grow-y bg-[#1F5F5B] hover:bg-[#174946] rounded-t-sm transition-colors duration-150'}
                              />
                              <div
                                style={{ height: `${Math.max(expPct, m.expense > 0 ? 6 : 2)}%` }}
                                className={(cashflowData.months.length > 9 ? 'w-2.5 sm:w-3.5 ' : 'w-3.5 sm:w-5 ') + 'bar-grow-y bg-[#D97742] hover:bg-[#C26533] rounded-t-sm transition-colors duration-150'}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div
                      style={{ gridTemplateColumns: `repeat(${Math.max(1, cashflowData.months.length)}, minmax(0, 1fr))` }}
                      className="grid gap-1.5 sm:gap-2.5 pt-2.5 px-0 sm:px-2 text-center"
                    >
                      {cashflowData.months.map((m) => (
                        <div key={m.key}>
                          <div className="text-[11px] sm:text-xs font-semibold text-[#141413]">{m.label}</div>
                          <div className={`text-[10px] font-medium mt-0.5 truncate tabular-nums ${m.net >= 0 ? 'text-[#1F5F5B]' : 'text-[#C25432]'}`}>
                            {m.net >= 0 ? '+' : ''}{Math.round(m.net / 1000).toLocaleString('vi-VN')}k
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 bg-white p-4 sm:p-5 rounded-2xl border border-black/[0.08] shadow-sm min-w-0 flex flex-col justify-between">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="font-semibold text-[#141413]">Cơ cấu chi tiêu theo danh mục</h3>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <div className="inline-flex p-0.5 rounded-lg bg-[#f0efea]">
                      {(['MONTH', 'QUARTER', 'YEAR'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => { setCatChartMode(m); setCatChartPeriod(''); }}
                          className={'px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ' + (catChartMode === m ? 'bg-white text-[#141413] shadow-2xs' : 'text-[#575753] hover:text-[#141413]')}
                        >
                          {m === 'MONTH' ? 'Tháng' : m === 'QUARTER' ? 'Quý' : 'Năm'}
                        </button>
                      ))}
                    </div>
                    <LedgerSelect
                      value={activeCatPeriod}
                      onChange={setCatChartPeriod}
                      title={catChartMode === 'MONTH' ? 'Chọn tháng' : catChartMode === 'QUARTER' ? 'Chọn quý' : 'Chọn năm'}
                      compact
                      align="right"
                      options={
                        catChartMode === 'MONTH'
                          ? availableChartPeriods.months.map((m) => ({ value: m, label: formatMonthVN(m) }))
                          : catChartMode === 'QUARTER'
                          ? availableChartPeriods.quarters.map((q) => {
                              const [y, qNum] = q.split('-Q');
                              return { value: q, label: `Quý ${qNum}/${y}` };
                            })
                          : availableChartPeriods.years.map((y) => ({ value: y, label: `Năm ${y}` }))
                      }
                    />
                  </div>
                </div>
                {categoryChartPieData.length === 0 ? (
                  <div className="h-64 flex items-center justify-center text-sm text-[#8a8a84]">Chưa có dữ liệu chi tiêu trong kỳ này</div>
                ) : (
                  <>
                    <div className="h-56">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={categoryChartPieData}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius="48%"
                            outerRadius="84%"
                            paddingAngle={2}
                            onClick={(entry: any) => entry?.name && handleDrilldownCategory(entry.name)}
                            className="cursor-pointer"
                          >
                            {categoryChartPieData.map((entry, idx) => <Cell key={idx} fill={entry.ledgerColor} stroke="#ffffff" strokeWidth={2} className="cursor-pointer" />)}
                          </Pie>
                          <Tooltip formatter={(val: any) => formatVND(Number(val))} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-3 pt-3 border-t border-black/[0.06] max-h-40 overflow-y-auto">
                      {categoryChartPieData.map((entry, idx) => {
                        const total = categoryChartPieData.reduce((s, item) => s + (item.value || 0), 0) || 1;
                        const pct = ((entry.value / total) * 100).toFixed(1);
                        return (
                          <div
                            key={idx}
                            onClick={() => handleDrilldownCategory(entry.name)}
                            title={`Xem giao dịch mục ${entry.name}`}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#f7f7f5] hover:bg-[#f0efea] text-xs cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <CategoryIconBadge
                                name={entry.name}
                                icon={entry.icon}
                                color={entry.ledgerColor}
                                type="EXPENSE"
                                size="xs"
                              />
                              <span className="font-medium text-[#141413] truncate">{entry.name}</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0 tabular-nums">
                              <span className="font-semibold text-[#141413]">{formatVND(entry.value)}</span>
                              <span className="text-[11px] text-[#8a8a84]">({pct}%)</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Tier 4: Proactive Budget & Period Anomalies */}
            <AnalyticsWidgets
              analytics={analyticsOverview}
              loading={analyticsLoading}
              transactions={transactions}
              effectivenessReport={aiReport?.effectivenessReport}
              onOpenBudgetSettings={() => setShowProfileModal(true)}
              onOpenCategories={() => setActiveTab('categories')}
              onOpenAiProtection={(tab) => openAiProtectionTab(tab || 'proposals')}
            />

            {/* Tier 5: Recent Transactions */}
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-black/[0.08] shadow-sm min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
                <div>
                  <h3 className="font-semibold text-[#141413]">Giao dịch gần đây</h3>
                  <p className="text-xs text-[#575753] mt-0.5">
                    {selectedMonth === 'ALL' ? '5 giao dịch mới nhất' : `Mới nhất trong tháng ${formatMonthVN(selectedMonth)}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('transactions')}
                  className="text-xs text-[#1F5F5B] font-semibold hover:underline cursor-pointer"
                >
                  Xem tất cả →
                </button>
              </div>
              {recentTransactions.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#8a8a84] bg-[#f7f7f5] rounded-xl">
                  Chưa có giao dịch nào trong kỳ này
                </div>
              ) : (
                <div className="divide-y divide-black/[0.06]">
                  {recentTransactions.map((t) => (
                    <div
                      key={t.id}
                      onClick={() => openEditTx(t)}
                      className="py-3 flex items-center justify-between gap-3 hover:bg-[#fafaf8] -mx-2 px-2 rounded-xl transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <CategoryIconBadge
                          name={t.categoryName}
                          icon={t.categoryIcon}
                          color={t.categoryColor}
                          type={t.type}
                          size="md"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#141413] truncate">
                            {t.description || t.categoryName || 'Giao dịch'}
                          </div>
                          <div className="text-xs text-[#575753] truncate mt-0.5 tabular-nums">
                            {formatTxDate(t.transactionDate)} · {t.type === 'TRANSFER' ? 'Chuyển ví nội bộ' : t.categoryName} · {t.walletName}{t.targetWalletName ? ` → ${t.targetWalletName}` : ''}
                          </div>
                        </div>
                      </div>
                      <div
                        className={
                          'text-sm font-bold tabular-nums shrink-0 ' +
                          (t.type === 'INCOME' ? 'text-[#1F5F5B]' : t.type === 'EXPENSE' ? 'text-[#141413]' : 'text-[#2B4C7E]')
                        }
                      >
                        {t.type === 'INCOME' ? '+' : t.type === 'EXPENSE' ? '-' : ''}{formatVND(t.amount)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>


          </div>
        )}

        {activeTab === 'wallets' && (
          <div key="tab-wallets" className={'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6 apple-stagger ' + tabAnimClass}>
            {wallets.length === 0 ? (
              <div className="col-span-full bg-white p-8 sm:p-12 rounded-2xl border border-dashed border-black/[0.12] text-center">
                <p className="text-[#575753] mb-4">Bạn chưa có ví nào. Hãy tạo ví đầu tiên!</p>
                <button onClick={openCreateWallet} className="px-4 py-2 bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg text-sm font-medium cursor-pointer">+ Tạo Ví ngay</button>
              </div>
            ) : (
              wallets.map((w) => {
                return (
                <div key={w.id} className="apple-wallet-card bg-white p-5 text-[#141413] flex flex-col justify-between min-h-[184px]">
                  <div>
                    <div className="flex items-center justify-between mb-5">
                      <span className="px-2.5 py-1 rounded-md text-xs font-medium bg-[#f0efea] text-[#575753]">
                        {w.type === 'CASH' ? 'Tiền mặt' : w.type === 'BANK' ? 'Ngân hàng' : 'Ví điện tử'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button onClick={() => openTransferFromWallet(w.id)} className="p-1.5 text-[#575753] hover:text-[#141413] hover:bg-[#f0efea] rounded-lg transition cursor-pointer" title="Chuyển tiền từ ví này">
                          <ArrowLeftRight className="w-4 h-4" />
                        </button>
                        <button onClick={() => openEditWallet(w)} className="p-1.5 text-[#575753] hover:text-[#141413] hover:bg-[#f0efea] rounded-lg transition cursor-pointer" title="Chỉnh sửa ví">
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleDeleteWallet(w.id, w.name)} className="p-1.5 text-[#575753] hover:text-[#B9382C] hover:bg-rose-50 rounded-lg transition cursor-pointer" title="Xóa ví">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-[#f0efea] text-[#141413] flex items-center justify-center shrink-0">
                        {w.type === 'CASH' && <Banknote className="w-4 h-4" />}
                        {w.type === 'BANK' && <CreditCard className="w-4 h-4" />}
                        {w.type === 'EWALLET' && <Smartphone className="w-4 h-4" />}
                      </div>
                      <h3 className="text-base font-semibold text-[#141413] truncate">{w.name}</h3>
                    </div>
                    <div className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#141413] mt-3 tabular-nums">
                      {hideBalance ? '•••••••• ₫' : formatVND(w.balance)}
                    </div>
                    {(() => {
                      const flow = stats.walletFlowById[w.id] || { income: 0, expense: 0, transferIn: 0, transferOut: 0 };
                      const netTransfer = flow.transferIn - flow.transferOut;
                      return (
                        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums">
                          <span className="text-[#1F5F5B] font-medium">
                            Thu: {hideBalance ? '•••' : `+${formatVND(flow.income)}`}
                          </span>
                          <span className="text-[#C25432] font-medium">
                            Chi: {hideBalance ? '•••' : `-${formatVND(flow.expense)}`}
                          </span>
                          {(flow.transferIn > 0 || flow.transferOut > 0) && (
                            <span className="text-[#2B4C7E] font-medium">
                              Chuyển ròng: {hideBalance ? '•••' : `${netTransfer >= 0 ? '+' : ''}${formatVND(netTransfer)}`}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                  <div className="mt-4 pt-3 border-t border-black/[0.06] text-[11px] text-[#8a8a84] flex items-center justify-between gap-2">
                    <span className={w.status === 'ACTIVE' ? 'text-[#1F5F5B] font-medium' : ''}>{w.status === 'ACTIVE' ? '● Đang sử dụng' : '○ Ngừng sử dụng'}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setFilterWalletId(w.id);
                        setFilterCategoryId(0);
                        setFilterType('');
                        setFilterKeyword('');
                        setActiveTab('transactions');
                      }}
                      className="text-xs font-semibold text-[#141413] hover:text-[#1F5F5B] cursor-pointer"
                    >
                      Xem giao dịch →
                    </button>
                  </div>
                </div>
                );
              })
            )}
          </div>
        )}

        {activeTab === 'transactions' && (
          <div key="tab-transactions" className={'space-y-4 ' + tabAnimClass}>
            <div className="hidden lg:block">
              <QuickParseBar
                wallets={wallets}
                categories={categories}
                hasTransactions={transactions.length > 0}
                onCreated={() => refreshAll()}
                onOpenReceiptScanner={() => setShowReceiptModal(true)}
              />
            </div>
          <div className="bg-white rounded-2xl border border-black/[0.08] shadow-sm overflow-hidden">
            {(() => {
              const activeFilterCount = (filterType ? 1 : 0) + (filterWalletId > 0 ? 1 : 0) + (filterCategoryId > 0 ? 1 : 0);
              return (
                <div className="p-3.5 sm:p-4 border-b border-black/[0.06] space-y-2.5 md:space-y-0 md:flex md:flex-wrap md:items-center md:justify-between md:gap-3">
                  <div className="flex items-center gap-2 w-full md:w-auto md:flex-1 md:max-w-xs">
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-4 h-4 text-[#8a8a84] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input type="text" placeholder="Tìm ghi chú, danh mục..." value={filterKeyword} onChange={(e) => setFilterKeyword(e.target.value)} className="w-full pl-9 pr-3 py-2 bg-[#f7f7f5] focus:bg-white border border-black/[0.09] rounded-xl text-sm transition focus:outline-none" />
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('calendar')}
                      title="Xem dạng Lịch thu chi"
                      aria-label="Mở lịch thu chi"
                      className="md:hidden px-2.5 py-2 rounded-xl border border-black/[0.09] bg-white text-[#141413] text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <CalendarDays className="w-3.5 h-3.5" />
                      <span>Lịch</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowMobileTxFilters((v) => !v)}
                      className={'md:hidden px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ' + (showMobileTxFilters || activeFilterCount > 0 ? 'bg-[#141413] text-white border-[#141413]' : 'bg-white text-[#141413] border-black/[0.09]')}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Lọc</span>
                      {activeFilterCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[10px] leading-none">{activeFilterCount}</span>
                      )}
                    </button>
                  </div>

                  {/* Quick type filter pills on Mobile (matches clean reference pill bar) */}
                  <div className="flex md:hidden items-center gap-2 overflow-x-auto pb-0.5">
                    {[
                      { value: '', label: 'Tất cả' },
                      { value: 'EXPENSE', label: 'Chi tiêu' },
                      { value: 'INCOME', label: 'Thu nhập' },
                      { value: 'TRANSFER', label: 'Chuyển ví' },
                    ].map((pill) => (
                      <button
                        key={pill.value || 'ALL'}
                        type="button"
                        onClick={() => setFilterType(pill.value)}
                        className={
                          'px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer shrink-0 border ' +
                          (filterType === pill.value
                            ? 'bg-[#e7e6e0] text-[#141413] border-black/[0.08]'
                            : 'bg-white text-[#575753] border-black/[0.07] hover:text-[#141413]')
                        }
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>

                  <div className={(showMobileTxFilters ? 'grid grid-cols-2 md:flex ' : 'hidden md:flex ') + 'flex-wrap items-center gap-2 sm:gap-2.5 flex-1 min-w-0 w-full md:w-auto'}>
                    <LedgerSelect
                      value={filterType}
                      onChange={setFilterType}
                      title="Lọc theo loại giao dịch"
                      className="min-w-0 md:min-w-[132px]"
                      options={[
                        { value: '', label: 'Tất cả loại' },
                        { value: 'INCOME', label: 'Thu nhập', dotColor: '#1F5F5B' },
                        { value: 'EXPENSE', label: 'Chi tiêu', dotColor: '#D97742' },
                        { value: 'TRANSFER', label: 'Chuyển ví', dotColor: '#2B4C7E' },
                      ]}
                    />
                    <LedgerSelect
                      value={String(filterWalletId)}
                      onChange={(v) => setFilterWalletId(Number(v))}
                      title="Lọc theo ví"
                      className="min-w-0 md:min-w-[136px]"
                      options={[
                        { value: '0', label: 'Tất cả ví' },
                        ...wallets.map((w) => ({ value: String(w.id), label: w.name })),
                      ]}
                    />
                    <LedgerSelect
                      value={String(filterCategoryId)}
                      onChange={(v) => setFilterCategoryId(Number(v))}
                      title="Lọc theo danh mục"
                      className="min-w-0 md:min-w-[152px]"
                      options={[
                        { value: '0', label: 'Tất cả danh mục' },
                        ...categories.map((c) => ({
                          value: String(c.id),
                          label: c.name,
                          dotColor: resolveCategoryColor(c.name, c.color, c.type),
                        })),
                      ]}
                    />
                    <LedgerSelect
                      value={sortBy}
                      onChange={(v) => setSortBy(v as any)}
                      title="Sắp xếp giao dịch"
                      align="right"
                      icon={<ArrowUpDown className="w-3.5 h-3.5" />}
                      className="min-w-0 md:min-w-[175px]"
                      options={[
                        { value: 'DATE_DESC', label: 'Mới nhất trước' },
                        { value: 'DATE_ASC', label: 'Cũ nhất trước' },
                        { value: 'AMOUNT_DESC', label: 'Số tiền: Cao → Thấp' },
                        { value: 'AMOUNT_ASC', label: 'Số tiền: Thấp → Cao' },
                        { value: 'CAT_ASC', label: 'Danh mục: A → Z' },
                        { value: 'CAT_DESC', label: 'Danh mục: Z → A' },
                      ]}
                    />
                    {(filterType || filterWalletId > 0 || filterCategoryId > 0 || filterKeyword) && (
                      <button
                        type="button"
                        onClick={() => { setFilterType(''); setFilterWalletId(0); setFilterCategoryId(0); setFilterKeyword(''); }}
                        className="px-3 py-2 rounded-lg text-xs font-semibold text-[#575753] hover:text-[#141413] hover:bg-[#f0efea] cursor-pointer"
                      >
                        Xóa lọc
                      </button>
                    )}
                    <div className="col-span-2 flex items-center gap-2 w-full sm:w-auto md:ml-auto flex-wrap">
                      <button
                        type="button"
                        onClick={() => setShowReceiptModal(true)}
                        className="px-3.5 py-2 bg-white hover:bg-[#f0efea] border border-black/[0.09] text-[#141413] rounded-lg text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer flex-1 sm:flex-none whitespace-nowrap"
                      >
                        <ScanLine className="w-4 h-4 text-[#1F5F5B]" /> Quét bill
                      </button>
                      <button onClick={() => setShowImportModal(true)} className="px-3.5 py-2 bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer flex-1 sm:flex-none whitespace-nowrap">
                        <Upload className="w-4 h-4" /> Import CSV
                      </button>
                      <button onClick={handleExportCsv} className="px-3.5 py-2 bg-[#f0efea] hover:bg-[#e5e4de] text-[#141413] rounded-lg text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer flex-1 sm:flex-none whitespace-nowrap">
                        <Download className="w-4 h-4" /> Xuất CSV
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            {filteredSummary.count > 0 && (
              <div className="px-4 py-2.5 bg-[#f7f7f5] border-b border-black/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <span className="font-semibold text-[#141413]">
                  Tổng hợp bộ lọc: {filteredSummary.count} giao dịch
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[#1F5F5B] font-semibold">Thu: +{formatVND(filteredSummary.income)}</span>
                  <span className="text-[#C25432] font-semibold">Chi: -{formatVND(filteredSummary.expense)}</span>
                  <span className={'font-bold ' + (filteredSummary.net >= 0 ? 'text-[#1F5F5B]' : 'text-[#C25432]')}>
                    Ròng: {filteredSummary.net >= 0 ? '+' : ''}{formatVND(filteredSummary.net)}
                  </span>
                </div>
              </div>
            )}

            <div className="md:hidden divide-y divide-black/[0.06]">
              {paginatedTransactions.length === 0 ? (
                <div className="py-8 text-center text-sm text-[#8a8a84]">Chưa có giao dịch nào</div>
              ) : (
                paginatedTransactions.map((t) => {
                  const isInflow = t.type === 'INCOME' || (t.type === 'TRANSFER' && filterWalletId > 0 && t.targetWalletId === filterWalletId);
                  const isOutflow = t.type === 'EXPENSE' || (t.type === 'TRANSFER' && filterWalletId > 0 && t.walletId === filterWalletId);
                  return (
                    <div key={t.id} className="p-3.5 sm:p-4 flex items-center gap-3">
                      <CategoryIconBadge
                        name={t.categoryName}
                        icon={t.categoryIcon}
                        color={t.categoryColor}
                        type={t.type}
                        size="md"
                      />
                      <div className="min-w-0 flex-1" onClick={() => openEditTx(t)}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-sm font-semibold text-[#141413] truncate">
                            {t.description || (t.type === 'TRANSFER' ? 'Chuyển ví nội bộ' : t.categoryName) || 'Giao dịch'}
                          </div>
                          <div className={'shrink-0 text-sm font-bold tabular-nums ' + (isInflow ? 'text-[#1F5F5B]' : isOutflow ? 'text-[#141413]' : 'text-[#2B4C7E]')}>
                            {isInflow ? '+' : isOutflow ? '-' : ''}{formatVND(t.amount)}
                          </div>
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-[#575753]">
                          <span className="truncate tabular-nums">
                            {formatTxDate(t.transactionDate)} · {t.type === 'TRANSFER' ? 'Chuyển ví nội bộ' : t.categoryName} · {t.walletName}{t.targetWalletName ? ` → ${t.targetWalletName}` : ''}
                          </span>
                          <div className="flex items-center gap-0.5 shrink-0 -mr-1.5" onClick={(e) => e.stopPropagation()}>
                            <button onClick={() => openEditTx(t)} className="p-1.5 text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] rounded-lg cursor-pointer" title="Chỉnh sửa giao dịch" aria-label="Chỉnh sửa giao dịch"><Pencil className="w-3.5 h-3.5" /></button>
                            <button onClick={() => handleDeleteTx(t.id)} className="p-1.5 text-[#8a8a84] hover:text-[#B9382C] hover:bg-[#B9382C]/10 rounded-lg cursor-pointer" title="Xóa giao dịch" aria-label="Xóa giao dịch"><Trash2 className="w-3.5 h-3.5" /></button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#f7f7f5] text-[#575753] text-xs font-medium border-b border-black/[0.06] select-none">
                    <th onClick={() => setSortBy(sortBy === 'DATE_DESC' ? 'DATE_ASC' : 'DATE_DESC')} className="py-3 px-4 cursor-pointer hover:text-[#141413] transition">
                      <span className="inline-flex items-center gap-1">Thời gian <ArrowUpDown className="w-3 h-3" /></span>
                    </th>
                    <th onClick={() => setSortBy(sortBy === 'CAT_ASC' ? 'CAT_DESC' : 'CAT_ASC')} className="py-3 px-4 cursor-pointer hover:text-[#141413] transition">
                      <span className="inline-flex items-center gap-1">Danh mục / Loại <ArrowUpDown className="w-3 h-3" /></span>
                    </th>
                    <th className="py-3 px-4">Ví</th>
                    <th className="py-3 px-4">Mô tả</th>
                    <th onClick={() => setSortBy(sortBy === 'AMOUNT_DESC' ? 'AMOUNT_ASC' : 'AMOUNT_DESC')} className="py-3 px-4 text-right cursor-pointer hover:text-[#141413] transition">
                      <span className="inline-flex items-center justify-end gap-1">Số tiền <ArrowUpDown className="w-3 h-3" /></span>
                    </th>
                    <th className="py-3 px-4 text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06] text-sm">
                  {paginatedTransactions.length === 0 ? (
                    <tr><td colSpan={6} className="py-8 text-center text-[#8a8a84]">Chưa có giao dịch nào</td></tr>
                  ) : (
                    paginatedTransactions.map((t) => (
                      <tr key={t.id} className="hover:bg-[#f7f7f5] transition-colors">
                        <td className="py-3.5 px-4 text-[#575753] tabular-nums">{formatTxDate(t.transactionDate)}</td>
                        <td className="py-3 px-4 font-medium">
                          <div className="inline-flex items-center gap-2.5">
                            <CategoryIconBadge
                              name={t.categoryName}
                              icon={t.categoryIcon}
                              color={t.categoryColor}
                              type={t.type}
                              size="sm"
                            />
                            <span className={t.type === 'TRANSFER' ? 'text-xs font-semibold text-[#2B4C7E]' : 'text-xs font-semibold text-[#141413]'}>
                              {t.type === 'TRANSFER' ? 'Chuyển ví nội bộ' : t.categoryName}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-[#141413]">{t.walletName}{t.targetWalletName ? ` → ${t.targetWalletName}` : ''}</td>
                        <td className="py-3.5 px-4 text-[#575753]">{t.description || '-'}</td>
                        <td className={'py-3.5 px-4 text-right font-semibold tabular-nums ' + (t.type === 'INCOME' || (t.type === 'TRANSFER' && filterWalletId > 0 && t.targetWalletId === filterWalletId) ? 'text-[#1F5F5B]' : t.type === 'EXPENSE' || (t.type === 'TRANSFER' && filterWalletId > 0 && t.walletId === filterWalletId) ? 'text-[#C25432]' : 'text-[#2B4C7E]')}>
                          {t.type === 'INCOME' || (t.type === 'TRANSFER' && filterWalletId > 0 && t.targetWalletId === filterWalletId) ? '+' : t.type === 'EXPENSE' || (t.type === 'TRANSFER' && filterWalletId > 0 && t.walletId === filterWalletId) ? '-' : ''}{formatVND(t.amount)}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button onClick={() => openEditTx(t)} className="p-1.5 text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] rounded-lg cursor-pointer" title="Chỉnh sửa giao dịch"><Pencil className="w-4 h-4" /></button>
                            <button onClick={() => handleDeleteTx(t.id)} className="p-1.5 text-[#8a8a84] hover:text-[#B9382C] hover:bg-[#B9382C]/10 rounded-lg cursor-pointer" title="Xóa giao dịch"><Trash2 className="w-4 h-4" /></button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {filteredTransactions.length > 0 && (
              <div className="px-4 py-3 border-t border-black/[0.06] bg-[#f7f7f5]/70 flex flex-wrap items-center justify-between gap-2 text-xs text-[#575753]">
                <span className="tabular-nums">
                  Hiển thị {(safeTxPage - 1) * TX_PAGE_SIZE + 1}–{Math.min(safeTxPage * TX_PAGE_SIZE, filteredTransactions.length)} trong tổng {filteredTransactions.length} giao dịch
                </span>
                {txTotalPages > 1 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeTxPage <= 1}
                      onClick={() => setTxPage(Math.max(1, safeTxPage - 1))}
                      className="px-2.5 py-1 rounded-lg bg-white border border-black/[0.09] text-[#141413] font-medium disabled:opacity-40 hover:bg-[#f0efea] cursor-pointer"
                    >
                      Trước
                    </button>
                    <span className="px-2 font-semibold text-[#141413] tabular-nums">
                      Trang {safeTxPage} / {txTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeTxPage >= txTotalPages}
                      onClick={() => setTxPage(Math.min(txTotalPages, safeTxPage + 1))}
                      className="px-2.5 py-1 rounded-lg bg-white border border-black/[0.09] text-[#141413] font-medium disabled:opacity-40 hover:bg-[#f0efea] cursor-pointer"
                    >
                      Sau
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
          </div>
        )}

        {activeTab === 'categories' && (
          <div key="tab-categories" className="space-y-5 apple-tab-enter">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex p-1 rounded-lg bg-[#f0efea]">
                <button
                  type="button"
                  onClick={() => setCatSubTab('list')}
                  className={'px-2.5 sm:px-4 py-1.5 rounded-md text-xs font-semibold truncate transition cursor-pointer ' + (catSubTab === 'list' ? 'bg-white text-[#141413] shadow-xs' : 'text-[#575753] hover:text-[#141413]')}>
                  Danh mục & Hạn mức ({categories.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCatSubTab('rules')}
                  className={'px-2.5 sm:px-4 py-1.5 rounded-md text-xs font-semibold truncate transition cursor-pointer ' + (catSubTab === 'rules' ? 'bg-white text-[#141413] shadow-xs' : 'text-[#575753] hover:text-[#141413]')}>
                  Quy tắc từ khóa tự động
                </button>
              </div>
              {catSubTab === 'list' && (
                <div className="inline-flex p-1 rounded-lg bg-[#f0efea]">
                  {([
                    { id: 'ALL', label: 'Tất cả' },
                    { id: 'EXPENSE', label: 'Khoản Chi' },
                    { id: 'INCOME', label: 'Khoản Thu' },
                  ] as const).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCatTypeFilter(f.id)}
                      className={'px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ' + (catTypeFilter === f.id ? 'bg-white text-[#141413] shadow-xs' : 'text-[#575753] hover:text-[#141413]')}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {catSubTab === 'rules' ? (
              <KeywordRulesPanel categories={categories} />
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6">
            {categories
              .filter((c) => catTypeFilter === 'ALL' || c.type === catTypeFilter)
              .map((c) => {
              const limit = c.budgetLimit || 0;
              const spent = limit > 0
                ? (stats.budgetSpentByCatId[c.id] || 0)
                : (stats.spentByCatId[c.id] || 0);
              const percent = limit > 0 ? Math.round((spent / limit) * 100) : 0;
              const targetLabel = `${stats.budgetTargetYm.split('-')[1]}/${stats.budgetTargetYm.split('-')[0]}`;
              const catHex = resolveCategoryColor(c.name, c.color, c.type);
              return (
                <div key={c.id} className="bg-white p-5 rounded-2xl border border-black/[0.08] shadow-2xs flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <CategoryIconBadge
                          name={c.name}
                          icon={c.icon}
                          color={c.color}
                          type={c.type}
                          size="md"
                        />
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-[#141413] truncate">{c.name}</h3>
                          <span
                            className="inline-flex items-center gap-1 text-[11px] font-semibold"
                            style={{ color: catHex }}
                          >
                            {c.type === 'EXPENSE' ? 'Khoản Chi' : 'Khoản Thu'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button onClick={() => openEditCat(c)} className="p-1.5 text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] rounded-lg cursor-pointer" aria-label={`Chỉnh sửa ${c.name}`}><Pencil className="w-4 h-4" /></button>
                        <button onClick={() => handleDeleteCat(c.id, c.name)} className="p-1.5 text-[#8a8a84] hover:text-[#B9382C] hover:bg-[#B9382C]/10 rounded-lg cursor-pointer" aria-label={`Xóa ${c.name}`}><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </div>
                    {c.type === 'INCOME' && (() => {
                      const received = stats.receivedByCatId[c.id] || 0;
                      const incomeCount = stats.incomeCountByCatId[c.id] || 0;
                      const incomeShare = stats.totalIncome > 0 ? Math.round((received / stats.totalIncome) * 100) : 0;
                      const periodText = selectedMonth === 'ALL' ? 'Tất cả thời gian' : `tháng ${formatMonthVN(selectedMonth)}`;
                      return (
                        <div className="mt-3">
                          <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-xs text-[#575753] mb-1.5">
                            <span>Đã nhận ({periodText}):</span>
                            <strong className="text-[#1F5F5B] font-bold tabular-nums">+{formatVND(received)}</strong>
                          </div>
                          <div className="w-full h-2 bg-black/[0.07] rounded-full overflow-hidden">
                            <div className="h-full rounded-full bg-[#1F5F5B]" style={{ width: `${Math.min(incomeShare, 100)}%` }} />
                          </div>
                          <div className="mt-2 text-xs text-[#575753] tabular-nums">
                            {incomeCount} giao dịch thu{stats.totalIncome > 0 ? ` • Chiếm ${incomeShare}% tổng thu` : ''}
                          </div>
                        </div>
                      );
                    })()}
                    {c.type === 'EXPENSE' && (
                      <div className="mt-3">
                        <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-xs text-[#575753] mb-1.5">
                          <span>
                            Đã chi{limit > 0 ? ` (T${targetLabel})` : ''}: <strong className="text-[#141413]">{formatVND(spent)}</strong>
                          </span>
                          <span>Hạn mức: {limit > 0 ? formatVND(limit) : 'Chưa đặt'}</span>
                        </div>
                        {limit > 0 && (
                          <>
                            <div className="w-full h-2 bg-black/[0.07] rounded-full overflow-hidden">
                              <div className={'h-full rounded-full ' + (spent > limit ? 'bg-[#B9382C]' : percent >= 80 ? 'bg-[#C4922B]' : 'bg-[#1F5F5B]')} style={{ width: `${Math.min(percent, 100)}%` }} />
                            </div>
                            {spent > limit ? (
                              <div className="mt-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                                <AlertTriangle className="w-4 h-4 shrink-0 text-[#B9382C] mt-0.5" />
                                <div>
                                  <div className="font-bold">Vượt quá {Math.round(((spent - limit) / limit) * 100)}% hạn mức tháng {targetLabel}!</div>
                                  <div className="text-[#B9382C] mt-0.5">Chi vượt: +{formatVND(spent - limit)} (Tổng dùng {percent}%)</div>
                                </div>
                              </div>
                            ) : percent >= 80 ? (
                              <div className="mt-3 p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
                                Đã dùng {percent}% hạn mức, còn lại {formatVND(limit - spent)}
                              </div>
                            ) : (
                              <div className="mt-2 text-xs text-[#1F5F5B] font-medium">An toàn • Còn lại {formatVND(limit - spent)} ({100 - percent}%)</div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="mt-4 pt-3 border-t border-black/[0.06] flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setFilterCategoryId(c.id);
                        setFilterWalletId(0);
                        setFilterType('');
                        setFilterKeyword('');
                        setTxPage(1);
                        if (selectedMonth === 'ALL' && c.type === 'EXPENSE' && c.budgetLimit > 0) {
                          setSelectedMonth(stats.budgetTargetYm);
                        }
                        setActiveTab('transactions');
                      }}
                      className="text-xs font-semibold text-[#141413] hover:text-[#1F5F5B] cursor-pointer"
                    >
                      Xem giao dịch →
                    </button>
                  </div>
                </div>
              );
            })}
            </div>
            )}
          </div>
        )}

        {activeTab === 'goals' && (
          <div key="tab-goals" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6 apple-tab-enter">
            {goals.length === 0 ? (
              <div className="col-span-full bg-white p-8 sm:p-12 rounded-2xl border border-dashed border-black/[0.12] text-center">
                <Target className="w-10 h-10 text-[#1F5F5B] mx-auto mb-3" />
                <p className="text-[#575753] font-medium mb-1">Chưa có mục tiêu tiết kiệm nào</p>
                <p className="text-xs text-[#8a8a84] mb-4">Hãy đặt mục tiêu tích lũy (VD: Mua Laptop, Quỹ dự phòng, Du lịch...)</p>
                <button onClick={openCreateGoal} className="px-4 py-2 bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg text-sm font-medium cursor-pointer">+ Tạo Mục tiêu đầu tiên</button>
              </div>
            ) : (
              goals.map((g) => {
                const target = g.targetAmount || 1;
                const current = g.currentAmount || 0;
                const pct = Math.min(100, Math.round((current / target) * 100));
                const isDone = current >= g.targetAmount;
                return (
                  <div key={g.id} className="bg-white p-6 rounded-2xl border border-black/[0.06] shadow-sm flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span className={'px-2.5 py-1 rounded-md text-xs font-semibold ' + (isDone ? 'bg-emerald-50 text-[#1F5F5B]' : 'bg-[#f0efea] text-[#141413]')}>
                          {isDone ? 'Hoàn thành' : `Đạt ${pct}%`}
                        </span>
                        <div className="flex items-center gap-1">
                          <button onClick={() => openEditGoal(g)} aria-label={`Chỉnh sửa mục tiêu ${g.name}`} className="p-1.5 text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] rounded-lg cursor-pointer"><Pencil className="w-4 h-4" /></button>
                          <button onClick={() => handleDeleteGoal(g.id, g.name)} aria-label={`Xóa mục tiêu ${g.name}`} className="p-1.5 text-[#8a8a84] hover:text-[#B9382C] hover:bg-rose-50 rounded-lg cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </div>
                      <h3 className="text-lg font-bold text-[#141413]">{g.name}</h3>
                      {g.deadline && (
                        <div className="text-xs text-[#8a8a84] mt-0.5">Hạn hoàn thành: {formatDateOnlyVN(g.deadline)}</div>
                      )}
                      <div className="mt-4">
                        <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-xs mb-1.5">
                          <span className="font-bold text-[#1F5F5B]">{formatVND(current)}</span>
                          <span className="text-[#575753]">Mục tiêu: {formatVND(g.targetAmount)}</span>
                        </div>
                        <div className="w-full h-3 bg-[#f0efea] rounded-full overflow-hidden">
                          <div className="h-full rounded-full transition-[width] duration-500 bg-[#1F5F5B]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </div>
                    <div className="mt-5 pt-4 border-t border-black/[0.06] flex gap-2">
                      <button onClick={() => openContributeModal(g, 'DEPOSIT')} className="flex-1 py-2 px-3 bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg text-xs font-semibold cursor-pointer">+ Nạp từ Ví</button>
                      <button onClick={() => openContributeModal(g, 'WITHDRAW')} className="py-2 px-3 bg-[#f0efea] hover:bg-[#e5e4de] text-[#141413] rounded-lg text-xs font-semibold cursor-pointer">Rút về Ví</button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeTab === 'debts' && (
          <DebtTrackerView
            wallets={wallets}
            categories={categories}
            onDataChanged={() => refreshAll()}
            onNotify={showToast}
          />
        )}

        {activeTab === 'recurring' && (
          <div key="tab-recurring" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6 apple-tab-enter">
            {recurrings.length === 0 ? (
              <div className="col-span-full bg-white p-8 sm:p-12 rounded-2xl border border-dashed border-black/[0.12] text-center">
                <Repeat className="w-10 h-10 text-[#1F5F5B] mx-auto mb-3" />
                <p className="text-[#575753] font-medium mb-1">Chưa có khoản thu/chi định kỳ nào</p>
                <p className="text-xs text-[#8a8a84] mb-4">Thiết lập Tiền trọ, Internet, Netflix hoặc Lương tháng để thanh toán nhanh chỉ với 1 bấm</p>
                <button onClick={openCreateRec} className="px-4 py-2 bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg text-sm font-medium cursor-pointer">+ Thêm Khoản Định kỳ</button>
              </div>
            ) : (
              recurrings.map((r) => {
                const isDue = Boolean(r.active !== false && r.nextDueDate && String(r.nextDueDate).slice(0, 10) <= toIsoDate());
                const freqLabel = r.frequency === 'DAILY' ? 'Hàng ngày' : r.frequency === 'WEEKLY' ? 'Hàng tuần' : r.frequency === 'YEARLY' ? 'Hàng năm' : 'Hàng tháng';
                return (
                  <div key={r.id} className={'bg-white p-6 rounded-2xl border shadow-sm flex flex-col justify-between ' + (isDue ? 'border-amber-300' : 'border-black/[0.06]')}>
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CategoryIconBadge
                            name={r.category?.name || r.title}
                            icon={r.category?.icon}
                            color={r.category?.color}
                            type={r.type}
                            size="md"
                          />
                          <span className={'px-2.5 py-1 rounded-md text-xs font-semibold truncate ' + (r.type === 'INCOME' ? 'bg-emerald-50 text-[#1F5F5B]' : 'bg-rose-50 text-[#B9382C]')}>
                            {freqLabel} • {r.type === 'INCOME' ? 'Khoản Thu' : 'Khoản Chi'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button onClick={() => openEditRec(r)} aria-label={`Chỉnh sửa khoản định kỳ ${r.title}`} className="p-1.5 text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] rounded-lg cursor-pointer"><Pencil className="w-4 h-4" /></button>
                          <button onClick={() => handleDeleteRec(r.id, r.title)} aria-label={`Xóa khoản định kỳ ${r.title}`} className="p-1.5 text-[#8a8a84] hover:text-[#B9382C] hover:bg-rose-50 rounded-lg cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </div>
                      <h3 className="text-lg font-bold text-[#141413]">{r.title}</h3>
                      <div className={'text-2xl font-bold mt-1 ' + (r.type === 'INCOME' ? 'text-[#1F5F5B]' : 'text-[#B9382C]')}>
                        {r.type === 'INCOME' ? '+' : '-'}{formatVND(r.amount)}
                      </div>
                      <div className="mt-3 space-y-1 text-xs text-[#575753]">
                        <div>Ví áp dụng: <strong className="text-[#141413]">{r.wallet?.name || 'Chưa chọn'}</strong></div>
                        {r.category && <div>Danh mục: <strong className="text-[#141413]">{r.category.name}</strong></div>}
                        <div className={isDue ? 'text-amber-700 font-semibold' : ''}>
                          Kỳ hạn tiếp theo: {formatDateOnlyVN(r.nextDueDate)} {isDue ? '(Đã đến hạn)' : ''}
                        </div>
                      </div>
                    </div>
                    <div className="mt-5 pt-4 border-t border-black/[0.06]">
                      <button
                        onClick={() => handleExecuteRec(r)}
                        className="w-full py-2.5 px-4 bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer">
                        <Play className="w-3.5 h-3.5" /> Ghi nhận kỳ này & Chuyển kỳ tiếp theo
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeTab === 'ai' && (
          <div key="tab-ai" className="space-y-4 lg:space-y-6 apple-tab-enter">
            {/* Bộ chuyển 2 chế độ riêng cho Mobile / PWA */}
            <div className="lg:hidden grid grid-cols-2 p-1 rounded-xl bg-[#f0efea]">
              <button
                type="button"
                onClick={() => setAiMobileView('chat')}
                className={'py-2 rounded-lg text-xs font-semibold transition cursor-pointer ' + (aiMobileView === 'chat' ? 'bg-white text-[#141413] shadow-2xs' : 'text-[#575753]')}
              >
                Hỏi đáp AI
              </button>
              <button
                type="button"
                onClick={() => setAiMobileView('report')}
                className={'py-2 rounded-lg text-xs font-semibold transition cursor-pointer ' + (aiMobileView === 'report' ? 'bg-white text-[#141413] shadow-2xs' : 'text-[#575753]')}
              >
                Phân tích & Điểm số
              </button>
            </div>

            {/* Khối Điểm sức khỏe & KPI (hiện ở Desktop hoặc khi chọn tab "Phân tích & Điểm số" trên Mobile) */}
            <div className={aiMobileView === 'report' ? 'block space-y-4 lg:space-y-6' : 'hidden lg:block lg:space-y-6'}>
              {aiLoading && !aiReport ? (
                <div className="bg-white p-10 rounded-2xl border border-black/[0.08] text-center text-xs text-[#575753]">
                  Đang phân tích dữ liệu tài chính của bạn...
                </div>
              ) : aiReport ? (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5 apple-stagger">
                  <div className="col-span-2 lg:col-span-1 bg-[#141413] text-white p-5 sm:p-6 rounded-2xl border border-black/10 flex flex-col justify-between">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs text-white/70 font-medium">Điểm sức khỏe tài chính</span>
                      <Bot className="w-4 h-4 text-white/80" />
                    </div>
                    <div className="flex items-baseline gap-2 my-1 tabular-nums">
                      <span className="text-3xl sm:text-4xl font-bold">{aiReport.healthScore}</span>
                      <span className="text-sm text-white/60">/ 100 điểm</span>
                    </div>
                    <div className="inline-block w-fit px-2.5 py-0.5 rounded-md bg-white/15 text-xs font-semibold mt-1">
                      {aiReport.healthLabel}
                    </div>
                  </div>

                  <div className="bg-white p-4 sm:p-6 rounded-2xl border border-black/[0.08] shadow-2xs flex flex-col justify-between">
                    <div className="text-xs font-medium text-[#575753] mb-1">Tỷ lệ tiết kiệm ròng</div>
                    <div className={'text-2xl sm:text-3xl font-bold my-1 tabular-nums ' + (aiReport.savingsRate >= 20 ? 'text-[#1F5F5B]' : aiReport.savingsRate >= 0 ? 'text-[#C4922B]' : 'text-[#B9382C]')}>
                      {aiReport.savingsRate}%
                    </div>
                    <p className="text-[11px] sm:text-xs text-[#575753] leading-relaxed">
                      Khuyến nghị tối thiểu <strong>20%</strong> thu nhập cho tích lũy.
                    </p>
                  </div>

                  <div className="bg-white p-4 sm:p-6 rounded-2xl border border-black/[0.08] shadow-2xs flex flex-col justify-between">
                    <div className="text-xs font-medium text-[#575753] mb-1">Chi tiêu lớn nhất</div>
                    <div className="text-base sm:text-xl font-bold text-[#141413] my-1 truncate">{aiReport.topCategoryName}</div>
                    <p className="text-[11px] sm:text-xs text-[#575753] tabular-nums">
                      Chiếm <strong className="text-[#C25432]">{aiReport.topCategoryPct}%</strong> ({formatVND(aiReport.topCategoryAmount)})
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setAiProtectionTab('report');
                      setAiProtectionTabSeq((s) => s + 1);
                    }}
                    className="col-span-2 lg:col-span-1 text-left bg-white hover:bg-[#fafaf8] p-4 sm:p-6 rounded-2xl border border-black/[0.08] shadow-2xs flex flex-col justify-between transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413]"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-medium text-[#575753]">Hiệu quả thực thi đề xuất AI</span>
                      <ShieldCheck className="w-4 h-4 text-[#1F5F5B] shrink-0" />
                    </div>
                    <div className="text-xl sm:text-2xl font-bold text-[#1F5F5B] my-1 tabular-nums truncate">
                      +{formatVND(aiReport.effectivenessReport?.totalActualSaved || 0)}
                    </div>
                    <p className="text-[11px] sm:text-xs text-[#575753] tabular-nums">
                      {(aiReport.effectivenessReport?.totalCommitments || 0) > 0
                        ? `Điểm hậu kiểm TB ${aiReport.effectivenessReport.avgEffectivenessScore}/100 • Xem biểu đồ →`
                        : 'Bấm để mở báo cáo đối chứng Trước – Sau →'}
                    </p>
                  </button>
                </div>
              ) : (
                <div className="bg-white p-8 rounded-2xl border border-black/[0.08] text-center space-y-3">
                  <p className="text-[#575753] text-xs">Chưa tải được dữ liệu phân tích từ máy chủ.</p>
                  <button
                    type="button"
                    onClick={() => fetchAiAnalysis(selectedMonth)}
                    className="px-4 py-2 bg-[#141413] hover:bg-[#2a2a28] text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Tải lại phân tích
                  </button>
                </div>
              )}
            </div>

            {/* Khu vực Chẩn đoán (3 cột desktop) + Khung Chat (2 cột desktop / toàn màn hình mobile) */}
            <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
              {/* Chẩn đoán & Khuyến nghị + Kế hoạch bảo vệ dòng tiền */}
              {aiReport && (
                <div className={(aiMobileView === 'report' ? 'block ' : 'hidden lg:block ') + 'xl:col-span-3 space-y-4'}>
                  <div className="bg-white p-4 sm:p-5 rounded-2xl border border-black/[0.08] shadow-2xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-sm sm:text-base text-[#141413] flex items-center gap-2">
                      <Bot className="w-4 h-4 text-[#141413]" /> Chẩn đoán & Khuyến nghị
                    </h3>
                    <button
                      type="button"
                      onClick={() => fetchAiAnalysis(selectedMonth)}
                      className="text-xs text-[#1F5F5B] font-semibold hover:underline cursor-pointer"
                    >
                      Làm mới
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {(aiReport.insights || []).map((item: any, idx: number) => {
                      const isDanger = item.level === 'DANGER';
                      const isWarn = item.level === 'WARNING';
                      const isGood = item.level === 'GOOD';
                      return (
                        <div
                          key={idx}
                          className={
                            'p-3.5 rounded-xl border ' +
                            (isDanger
                              ? 'bg-rose-50/70 border-rose-200'
                              : isWarn
                              ? 'bg-amber-50/70 border-amber-200'
                              : isGood
                              ? 'bg-emerald-50/60 border-emerald-200/80'
                              : 'bg-[#f7f7f5] border-black/[0.06]')
                          }
                        >
                          <div className="flex items-start gap-2.5">
                            {isDanger || isWarn ? (
                              <ShieldAlert className={'w-4 h-4 shrink-0 mt-0.5 ' + (isDanger ? 'text-[#B9382C]' : 'text-[#C4922B]')} />
                            ) : (
                              <CheckCircle2 className={'w-4 h-4 shrink-0 mt-0.5 ' + (isGood ? 'text-[#1F5F5B]' : 'text-[#2B4C7E]')} />
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-xs sm:text-sm text-[#141413]">{item.title}</div>
                              <p className="text-xs text-[#575753] mt-1 leading-relaxed">{item.detail}</p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                  <CashflowProtectionCard
                    plan={aiReport?.cashflowProtection}
                    effectivenessReport={aiReport?.effectivenessReport}
                    currentMonthlyBudget={user?.monthlyBudgetLimit}
                    requestedTab={aiProtectionTab}
                    requestedTabSeq={aiProtectionTabSeq}
                    onCommitAction={handleCommitProtectionAction}
                    onApplyAllSmartBudgets={handleApplyAllSmartBudgets}
                    onCompleteCommitment={handleCompleteCommitment}
                    onDeleteCommitment={handleDeleteCommitment}
                    onApplyCategoryLimit={handleApplySuggestedCategoryLimit}
                    onApplyMonthlyBudget={handleApplySuggestedMonthlyBudget}
                    onAskAiDetailed={(promptText) => {
                      setAiMobileView('chat');
                      handleAskAi(
                        promptText ||
                          'Tôi đang có nguy cơ hoặc đã vượt hạn mức, hãy lập kế hoạch định lượng bảo vệ dòng tiền tháng này và tháng sau giúp tôi'
                      );
                    }}
                  />
                </div>
              )}

              {/* Khung Chat Trợ lý AI — tối ưu chiều cao toàn màn hình cho Mobile PWA */}
              <div className={(aiMobileView === 'chat' ? 'flex ' : 'hidden lg:flex ') + (aiReport ? 'xl:col-span-2 ' : 'xl:col-span-5 ') + 'bg-white rounded-2xl border border-black/[0.08] shadow-2xs flex-col h-[calc(100dvh-15.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[260px] sm:min-h-[400px] lg:h-[480px] overflow-hidden'}>
                <div className="px-4 py-3 bg-[#f7f7f5] border-b border-black/[0.06] shrink-0 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#141413] text-white flex items-center justify-center shrink-0">
                        <Bot className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-xs sm:text-sm text-[#141413] truncate">Trợ lý Tài chính</h3>
                        <span className="text-[11px] text-[#1F5F5B] font-medium flex items-center gap-1.5">
                          <span className={'w-1.5 h-1.5 rounded-full ' + (aiEngineInfo.provider === 'fallback' ? 'bg-[#C4922B]' : 'bg-[#1F5F5B]')}></span>
                          <span className="truncate">
                            {aiEngineInfo.provider === 'groq'
                              ? `Groq AI (${aiEngineInfo.model || 'Llama 3.3'})`
                              : aiEngineInfo.provider === 'fallback'
                              ? 'Phân tích nội bộ'
                              : 'Trực tuyến • Chỉ hỗ trợ tài chính'}
                          </span>
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAiMessages([{ role: 'ai', text: 'Xin chào! Bạn muốn mình phân tích khoản chi, ví tiền hay hạn mức nào?' }])}
                      className="text-xs text-[#575753] hover:text-[#141413] px-2.5 py-1 rounded-lg hover:bg-white border border-transparent hover:border-black/[0.08] transition cursor-pointer shrink-0"
                    >
                      Mới
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {['Báo cáo hiệu quả đề xuất đã áp dụng?', 'Bảo vệ dòng tiền khi vượt hạn mức?', 'Mục nào chi quá tay?', 'Gợi ý cắt giảm chi?'].map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={aiThinking}
                        onClick={() => handleAskAi(q)}
                        className="text-[11px] px-2.5 py-1 rounded-lg bg-white border border-black/[0.08] hover:bg-[#f0efea] text-[#141413] font-medium whitespace-nowrap cursor-pointer transition disabled:opacity-50 shrink-0"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#f7f7f5]/50">
                  {aiMessages.map((m: any, i: number) => (
                    <div
                      key={i}
                      className={'flex items-end gap-2 ' + (m.role === 'user' ? 'justify-end' : 'justify-start')}
                    >
                      {m.role === 'ai' && (
                        <div className="w-6 h-6 rounded-full bg-[#f0efea] text-[#141413] flex items-center justify-center shrink-0">
                          <Bot className="w-3.5 h-3.5" />
                        </div>
                      )}
                      <div
                        className={
                          'max-w-[82%] px-3.5 py-2.5 rounded-2xl text-xs sm:text-[13px] leading-relaxed whitespace-pre-line break-words shadow-2xs ' +
                          (m.role === 'user'
                            ? 'bg-[#141413] text-white rounded-br-sm'
                            : 'bg-white border border-black/[0.08] text-[#141413] rounded-bl-sm')
                        }
                      >
                        {m.role === 'ai' ? renderFormattedMessage(m.text) : m.text}
                      </div>
                    </div>
                  ))}

                  {aiThinking && (
                    <div className="flex items-end gap-2 justify-start">
                      <div className="w-6 h-6 rounded-full bg-[#f0efea] text-[#141413] flex items-center justify-center shrink-0">
                        <Bot className="w-3.5 h-3.5" />
                      </div>
                      <div className="bg-white border border-black/[0.08] text-[#141413] px-3.5 py-2.5 rounded-2xl rounded-bl-sm inline-flex items-center gap-2 text-xs shadow-2xs">
                        <span className="font-medium">Đang phân tích</span>
                        <span className="flex items-center gap-1 pt-0.5">
                          <span className="w-1.5 h-1.5 bg-[#141413] rounded-full animate-bounce [animation-delay:-0.3s]"></span>
                          <span className="w-1.5 h-1.5 bg-[#141413] rounded-full animate-bounce [animation-delay:-0.15s]"></span>
                          <span className="w-1.5 h-1.5 bg-[#141413] rounded-full animate-bounce"></span>
                        </span>
                      </div>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAskAi();
                  }}
                  className="p-2.5 bg-white border-t border-black/[0.06] flex items-center gap-2 shrink-0"
                >
                  <input
                    type="text"
                    value={aiQuestion}
                    onChange={(e) => setAiQuestion(e.target.value)}
                    disabled={aiThinking}
                    placeholder={aiThinking ? 'AI đang phân tích...' : 'Hỏi về thu chi, ngân sách...'}
                    className="flex-1 min-w-0 px-3.5 py-2.5 bg-[#f7f7f5] focus:bg-white border border-black/[0.09] rounded-xl text-sm text-[#141413] placeholder:text-[#8a8a84] focus:outline-none transition disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={aiThinking || !aiQuestion.trim()}
                    className="fab-spring p-2.5 bg-[#141413] hover:bg-[#2a2a28] disabled:bg-[#f0efea] disabled:text-[#8a8a84] text-white rounded-xl cursor-pointer transition shrink-0"
                    title="Gửi câu hỏi"
                    aria-label="Gửi câu hỏi"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}
        {activeTab === 'admin' && user.role?.toUpperCase() === 'ADMIN' && (
          <AdminPanel onCategoriesChanged={() => refreshAll()} onNotify={showToast} />
        )}
      </main>

      {/* Modal Thêm / Sửa Ví */}
      {showWalletModal && (
        <div
          onClick={() => setShowWalletModal(false)}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50"
        >
          <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-lg font-bold">{editingWalletId ? 'Chỉnh sửa thông tin Ví' : 'Thêm Ví / Tài khoản mới'}</h3>
              <button type="button" onClick={() => setShowWalletModal(false)} aria-label="Đóng" className="p-1.5 rounded-lg text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveWallet} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Tên ví</label>
                <input type="text" required value={walletName} onChange={(e) => setWalletName(e.target.value)} placeholder="VD: Vietcombank, Tiền mặt, MoMo..." className="w-full px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm" />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Loại ví</label>
                <LedgerSelect
                  value={walletType}
                  onChange={(v) => setWalletType(v as any)}
                  title="Chọn loại ví"
                  options={[
                    { value: 'BANK', label: 'Tài khoản Ngân hàng' },
                    { value: 'CASH', label: 'Tiền mặt' },
                    { value: 'EWALLET', label: 'Ví điện tử' },
                  ]}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Số dư (VNĐ)</label>
                <input type="text" inputMode="numeric" required value={walletBalance} onChange={(e) => setWalletBalance(formatInputMoney(e.target.value))} placeholder="5.000.000" className="w-full px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm font-semibold tabular-nums" />
              </div>
              {editingWalletId && (
                <div>
                  <label className="block text-sm font-medium mb-1">Trạng thái</label>
                  <LedgerSelect
                    value={walletStatus}
                    onChange={(v) => setWalletStatus(v as any)}
                    title="Trạng thái ví"
                    options={[
                      { value: 'ACTIVE', label: 'Đang sử dụng', dotColor: '#1F5F5B' },
                      { value: 'INACTIVE', label: 'Ngừng sử dụng', dotColor: '#8a8a84' },
                    ]}
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowWalletModal(false)} className="min-h-[42px] px-4 py-2 text-sm text-[#575753] hover:bg-[#f0efea] rounded-lg cursor-pointer">Hủy</button>
                <button type="submit" className="min-h-[42px] px-4 py-2 text-sm bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg font-medium cursor-pointer">{editingWalletId ? 'Cập nhật Ví' : 'Lưu Ví'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Thêm / Sửa Giao dịch */}
      {showTxModal && (
        <div
          onClick={() => setShowTxModal(false)}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50"
        >
          <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-lg font-bold">{editingTxId ? 'Chỉnh sửa Giao dịch' : 'Ghi chép Giao dịch mới'}</h3>
              <button type="button" onClick={() => setShowTxModal(false)} aria-label="Đóng" className="p-1.5 rounded-lg text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            {!editingTxId && (
              <button
                type="button"
                onClick={() => {
                  setShowTxModal(false);
                  setShowReceiptModal(true);
                }}
                title="Quét ảnh hóa đơn hoặc biên lai chuyển khoản"
                className="w-full min-h-[38px] mb-3 px-3 py-2 rounded-lg bg-[#f0efea] hover:bg-[#e5e4de] text-[#141413] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ScanLine className="w-3.5 h-3.5 text-[#1F5F5B]" />
                <span>Quét ảnh hóa đơn / biên lai</span>
              </button>
            )}
            <form onSubmit={handleSaveTransaction} className="space-y-4">
              <div className="grid grid-cols-3 gap-2 p-1 bg-[#f0efea] rounded-xl">
                {(['EXPENSE', 'INCOME', 'TRANSFER'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setTxType(t);
                      if (t === 'TRANSFER') {
                        setTxCategoryId(0);
                        if (!txTargetWalletId || txTargetWalletId === txWalletId) {
                          const other = activeWallets.find((w) => w.id !== txWalletId);
                          setTxTargetWalletId(other ? other.id : 0);
                        }
                      } else {
                        const first = categories.find((c) => c.type === t);
                        setTxCategoryId(first ? first.id : 0);
                      }
                    }}
                    className={'py-2 text-xs font-semibold rounded-lg transition cursor-pointer ' + (txType === t ? 'bg-white shadow-2xs text-[#141413]' : 'text-[#575753]')}>
                    {t === 'EXPENSE' ? 'Chi tiêu' : t === 'INCOME' ? 'Thu nhập' : 'Chuyển ví'}
                  </button>
                ))}
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Số tiền (VNĐ)</label>
                <input type="text" inputMode="numeric" required value={txAmount} onChange={(e) => setTxAmount(formatInputMoney(e.target.value))} placeholder="50.000" className="w-full px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm font-semibold tabular-nums" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">{txType === 'TRANSFER' ? 'Từ ví nguồn' : 'Ví thanh toán'}</label>
                <LedgerSelect
                  value={String(txWalletId)}
                  onChange={(v) => {
                    const nextId = Number(v);
                    setTxWalletId(nextId);
                    if (txType === 'TRANSFER' && txTargetWalletId === nextId) {
                      const other = activeWallets.find((w) => w.id !== nextId);
                      setTxTargetWalletId(other ? other.id : 0);
                    }
                  }}
                  title={txType === 'TRANSFER' ? 'Chọn ví nguồn' : 'Chọn ví thanh toán'}
                  options={wallets
                    .filter((w) => w.status === 'ACTIVE' || w.id === txWalletId)
                    .map((w) => ({ value: String(w.id), label: `${w.name} (${formatVND(w.balance)})` }))}
                />
              </div>
              {txType === 'TRANSFER' ? (
                <div>
                  <label className="block text-sm font-medium mb-1">Đến ví nhận</label>
                  <LedgerSelect
                    value={String(txTargetWalletId)}
                    onChange={(v) => setTxTargetWalletId(Number(v))}
                    title="Chọn ví nhận"
                    placeholder="Chọn ví nhận..."
                    options={[
                      { value: '0', label: 'Chọn ví nhận...' },
                      ...wallets
                        .filter((w) => w.id !== txWalletId && (w.status === 'ACTIVE' || w.id === txTargetWalletId))
                        .map((w) => ({ value: String(w.id), label: `${w.name} (${formatVND(w.balance)})` })),
                    ]}
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-medium mb-1">Danh mục</label>
                  <LedgerSelect
                    value={String(txCategoryId)}
                    onChange={(v) => setTxCategoryId(Number(v))}
                    title="Chọn danh mục"
                    placeholder="Chọn danh mục..."
                    options={[
                      { value: '0', label: 'Chưa phân loại' },
                      ...filteredCategories.map((c) => ({
                        value: String(c.id),
                        label: c.name,
                        dotColor: resolveCategoryColor(c.name, c.color, c.type),
                      })),
                    ]}
                  />
                </div>
              )}
              <div>
                <label className="block text-sm font-medium mb-1">Ngày giao dịch</label>
                <CustomDateSelect value={txDate} onChange={setTxDate} />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Mô tả ngắn</label>
                <input type="text" value={txDescription} onChange={(e) => setTxDescription(e.target.value)} placeholder="VD: Ăn trưa cơm tấm, Chuyển tiền sang MoMo..." className="w-full px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowTxModal(false)} className="min-h-[42px] px-4 py-2 text-sm text-[#575753] hover:bg-[#f0efea] rounded-lg cursor-pointer">Hủy</button>
                <button type="submit" className="min-h-[42px] px-4 py-2 text-sm bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg font-medium cursor-pointer">{editingTxId ? 'Cập nhật Giao dịch' : 'Lưu Giao dịch'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Thêm / Sửa Danh mục & Ngân sách */}
      {showCatModal && (
        <div
          onClick={() => setShowCatModal(false)}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50"
        >
          <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-lg font-bold">{editingCatId ? 'Chỉnh sửa Danh mục & Ngân sách' : 'Thêm Danh mục mới'}</h3>
              <button type="button" onClick={() => setShowCatModal(false)} aria-label="Đóng" className="p-1.5 rounded-lg text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveCategory} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Tên danh mục</label>
                <input type="text" required value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="VD: Tiền nhà, Thể thao, Freelance..." className="w-full px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Phân loại</label>
                <LedgerSelect
                  value={catType}
                  onChange={(v) => setCatType(v as any)}
                  title="Phân loại danh mục"
                  options={[
                    { value: 'EXPENSE', label: 'Khoản Chi tiêu', dotColor: '#D97742' },
                    { value: 'INCOME', label: 'Khoản Thu nhập', dotColor: '#1F5F5B' },
                  ]}
                />
              </div>
              {catType === 'EXPENSE' && (
                <div>
                  <label className="block text-sm font-medium mb-1">Hạn mức chi tiêu tháng (VNĐ)</label>
                  <input type="text" inputMode="numeric" value={catBudgetLimit} onChange={(e) => setCatBudgetLimit(formatInputMoney(e.target.value))} placeholder="3.000.000 (Để trống nếu không giới hạn)" className="w-full px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm font-semibold tabular-nums" />
                </div>
              )}
              <div>
                <label className="block text-sm font-medium mb-2">Màu hiển thị trên biểu đồ</label>
                <div className="flex flex-wrap gap-2">
                  {PRESET_COLORS.map((color) => (
                    <button key={color} type="button" onClick={() => setCatColor(color)} aria-label={`Chọn màu ${color}`} className={'w-8 h-8 rounded-full transition cursor-pointer ' + (catColor.toUpperCase() === color.toUpperCase() ? 'ring-2 ring-offset-2 ring-[#141413] scale-110' : '')} style={{ backgroundColor: color }} />
                  ))}
                </div>
              </div>
              <CategoryIconPicker
                value={catIcon}
                onChange={setCatIcon}
                color={catColor}
                name={catName}
                type={catType}
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCatModal(false)} className="min-h-[42px] px-4 py-2 text-sm text-[#575753] hover:bg-[#f0efea] rounded-xl cursor-pointer">Hủy</button>
                <button type="submit" className="min-h-[42px] px-4 py-2 text-sm bg-[#141413] hover:bg-[#2a2a28] text-white rounded-xl font-medium cursor-pointer">{editingCatId ? 'Cập nhật Danh mục' : 'Lưu Danh mục'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tạo / Sửa Mục tiêu Tiết kiệm */}
      {showGoalModal && (
        <div
          onClick={() => setShowGoalModal(false)}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50"
        >
          <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-lg font-bold">{editingGoalId ? 'Chỉnh sửa Mục tiêu Tiết kiệm' : 'Tạo Mục tiêu Tiết kiệm mới'}</h3>
              <button type="button" onClick={() => setShowGoalModal(false)} aria-label="Đóng" className="p-1.5 rounded-lg text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveGoal} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Tên mục tiêu</label>
                <input type="text" required value={goalName} onChange={(e) => setGoalName(e.target.value)} placeholder="VD: Mua Laptop mới, Quỹ khẩn cấp..." className="w-full px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Số tiền mục tiêu (VNĐ)</label>
                <input type="text" inputMode="numeric" required value={goalTarget} onChange={(e) => setGoalTarget(formatInputMoney(e.target.value))} placeholder="20.000.000" className="w-full px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm font-semibold tabular-nums" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Số tiền đã có ban đầu (VNĐ)</label>
                <input type="text" inputMode="numeric" value={goalCurrent} onChange={(e) => setGoalCurrent(formatInputMoney(e.target.value))} placeholder="0" className="w-full px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm font-semibold tabular-nums" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">Hạn hoàn thành (Tùy chọn)</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mb-2">
                  {[{ label: '+1 tháng', m: 1 }, { label: '+3 tháng', m: 3 }, { label: '+6 tháng', m: 6 }, { label: '+1 năm', m: 12 }].map((p) => {
                    const iso = addMonthsClamped(new Date(), p.m);
                    return (
                      <button key={p.m} type="button" onClick={() => setGoalDeadline(iso)} className={'py-1.5 rounded-lg text-xs font-medium border cursor-pointer ' + (goalDeadline === iso ? 'bg-[#141413] border-[#141413] text-white font-semibold' : 'bg-[#f7f7f5] border-black/[0.09] text-[#575753]')}>
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                <CustomDateSelect value={goalDeadline} onChange={setGoalDeadline} allowClear />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2">Màu sắc nhận diện</label>
                <div className="flex flex-wrap gap-2">
                  {PRESET_COLORS.map((color) => (
                    <button key={color} type="button" onClick={() => setGoalColor(color)} aria-label={`Chọn màu ${color}`} className={'w-8 h-8 rounded-full transition cursor-pointer ' + (goalColor.toUpperCase() === color.toUpperCase() ? 'ring-2 ring-offset-2 ring-[#141413] scale-110' : '')} style={{ backgroundColor: color }} />
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowGoalModal(false)} className="min-h-[42px] px-4 py-2 text-sm text-[#575753] hover:bg-[#f0efea] rounded-lg cursor-pointer">Hủy</button>
                <button type="submit" className="min-h-[42px] px-4 py-2 text-sm bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg font-medium cursor-pointer">{editingGoalId ? 'Cập nhật Mục tiêu' : 'Lưu Mục tiêu'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Nạp / Rút tiền Mục tiêu Tiết kiệm */}
      {contribGoal && (
        <div
          onClick={() => setContribGoal(null)}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50"
        >
          <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-1">
              <h3 className="text-lg font-bold">{contribAction === 'DEPOSIT' ? 'Nạp tiền vào Mục tiêu' : 'Rút tiền từ Mục tiêu về Ví'}</h3>
              <button type="button" onClick={() => setContribGoal(null)} aria-label="Đóng" className="p-1.5 rounded-lg text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-[#575753] mb-4">Mục tiêu: <strong>{contribGoal.name}</strong> (Hiện có: {formatVND(contribGoal.currentAmount)})</p>
            <form onSubmit={handleContributeSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">{contribAction === 'DEPOSIT' ? 'Trích từ ví nào?' : 'Chuyển về ví nào?'}</label>
                <LedgerSelect
                  value={String(contribWalletId)}
                  onChange={(v) => setContribWalletId(Number(v))}
                  title="Chọn ví thực hiện"
                  options={activeWallets.map((w) => ({ value: String(w.id), label: `${w.name} (${formatVND(w.balance)})` }))}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Số tiền (VNĐ)</label>
                <input type="text" inputMode="numeric" required value={contribAmount} onChange={(e) => setContribAmount(formatInputMoney(e.target.value))} placeholder="1.000.000" className="w-full px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm font-semibold tabular-nums" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setContribGoal(null)} className="min-h-[42px] px-4 py-2 text-sm text-[#575753] hover:bg-[#f0efea] rounded-lg cursor-pointer">Hủy</button>
                <button type="submit" className="min-h-[42px] px-4 py-2 text-sm bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg font-medium cursor-pointer">Xác nhận</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Thêm / Sửa Giao dịch Định kỳ */}
      {showRecModal && (
        <div
          onClick={() => setShowRecModal(false)}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50"
        >
          <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-lg font-bold">{editingRecId ? 'Chỉnh sửa Khoản Định kỳ' : 'Thêm Khoản Thu / Chi Định kỳ'}</h3>
              <button type="button" onClick={() => setShowRecModal(false)} aria-label="Đóng" className="p-1.5 rounded-lg text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveRec} className="space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 bg-[#f0efea] rounded-xl">
                {(['EXPENSE', 'INCOME'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setRecType(t);
                      const first = categories.find((c) => c.type === t);
                      setRecCategoryId(first ? first.id : 0);
                    }}
                    className={'py-2 text-xs font-semibold rounded-lg transition cursor-pointer ' + (recType === t ? 'bg-white shadow-2xs text-[#141413]' : 'text-[#575753]')}>
                    {t === 'EXPENSE' ? 'Khoản Chi cố định' : 'Khoản Thu cố định'}
                  </button>
                ))}
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Tên khoản định kỳ</label>
                <input type="text" required value={recTitle} onChange={(e) => setRecTitle(e.target.value)} placeholder="VD: Tiền thuê trọ, Cước Internet, Lương cứng..." className="w-full px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium mb-1">Số tiền (VNĐ)</label>
                  <input type="text" inputMode="numeric" required value={recAmount} onChange={(e) => setRecAmount(formatInputMoney(e.target.value))} placeholder="3.500.000" className="w-full px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm font-semibold tabular-nums" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Chu kỳ lặp lại</label>
                  <LedgerSelect
                    value={recFrequency}
                    onChange={(v) => setRecFrequency(v as any)}
                    title="Chu kỳ lặp lại"
                    options={[
                      { value: 'MONTHLY', label: 'Hàng tháng' },
                      { value: 'WEEKLY', label: 'Hàng tuần' },
                      { value: 'DAILY', label: 'Hàng ngày' },
                      { value: 'YEARLY', label: 'Hàng năm' },
                    ]}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium mb-1">Ví áp dụng</label>
                  <LedgerSelect
                    value={String(recWalletId)}
                    onChange={(v) => setRecWalletId(Number(v))}
                    title="Chọn ví áp dụng"
                    options={wallets
                      .filter((w) => w.status === 'ACTIVE' || w.id === recWalletId)
                      .map((w) => ({ value: String(w.id), label: w.name }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Danh mục</label>
                  <LedgerSelect
                    value={String(recCategoryId)}
                    onChange={(v) => setRecCategoryId(Number(v))}
                    title="Chọn danh mục"
                    options={[
                      { value: '0', label: 'Không chọn' },
                      ...recFilteredCategories.map((c) => ({
                        value: String(c.id),
                        label: c.name,
                        dotColor: resolveCategoryColor(c.name, c.color, c.type),
                      })),
                    ]}
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">Ngày đến hạn tiếp theo</label>
                <CustomDateSelect value={recNextDueDate} onChange={setRecNextDueDate} />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowRecModal(false)} className="min-h-[42px] px-4 py-2 text-sm text-[#575753] hover:bg-[#f0efea] rounded-lg cursor-pointer">Hủy</button>
                <button type="submit" className="min-h-[42px] px-4 py-2 text-sm bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg font-medium cursor-pointer">{editingRecId ? 'Cập nhật' : 'Lưu Khoản Định kỳ'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ChangePasswordModal
        isOpen={showChangePassModal}
        onClose={() => setShowChangePassModal(false)}
      />

      <CsvImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        wallets={wallets}
        categories={categories}
        onImported={() => refreshAll()}
      />

      <ProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        user={user}
        onUpdated={(nextUser) => { setUser(nextUser); refreshAll(); }}
      />

      <ReceiptScannerModal
        isOpen={showReceiptModal}
        onClose={() => setShowReceiptModal(false)}
        wallets={wallets}
        categories={categories}
        onSaved={async (savedDate) => {
          const savedYm = savedDate && /^\d{4}-\d{2}/.test(savedDate) ? savedDate.slice(0, 7) : selectedMonth;
          if (selectedMonth !== 'ALL' && savedYm !== selectedMonth) {
            setSelectedMonth(savedYm);
            await refreshAll(savedYm);
          } else {
            await refreshAll(selectedMonth);
          }
        }}
        onNotify={showToast}
      />

      <SecuritySettingsModal
        isOpen={showSecurityModal}
        onClose={() => setShowSecurityModal(false)}
        userId={user.id}
        autoHideBalance={autoHidePref}
        onChangeAutoHide={(enabled) => {
          setAutoHidePref(enabled);
          setHideBalance(enabled);
        }}
        onLockNow={() => setIsPinLocked(true)}
        onNotify={showToast}
      />

      <BackupModal
        isOpen={showBackupModal}
        onClose={() => setShowBackupModal(false)}
        onRestored={() => refreshAll()}
        onNotify={showToast}
      />

      {isPinLocked && hasPinConfigured(user.id) && (
        <PinLockOverlay
          userId={user.id}
          userName={user.fullName}
          userEmail={user.email}
          onUnlocked={() => setIsPinLocked(false)}
          onLogout={handleLogout}
        />
      )}

      {activeTab !== 'ai' && !isPinLocked && !mobileMenuOpen && !showWalletModal && !showTxModal && !showCatModal && !showGoalModal && !showRecModal && !contribGoal && !showChangePassModal && !showImportModal && !showProfileModal && !showReceiptModal && !showSecurityModal && !showBackupModal && (
      <div className="hidden lg:flex fixed bottom-6 right-6 z-40 flex-col items-end">
        {miniChatOpen && (
          <div className="mb-3 w-[calc(100vw-32px)] sm:w-[370px] h-[min(440px,calc(100dvh-110px))] bg-white apple-chat-enter rounded-xl border border-black/[0.1] shadow-xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-[#141413] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center">
                  <Bot className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="font-bold text-xs leading-tight">Trợ lý Tài chính HTR</div>
                  <div className="text-[10px] text-white/75 flex items-center gap-1">
                    <span className={'w-1.5 h-1.5 rounded-full ' + (aiEngineInfo.provider === 'fallback' ? 'bg-amber-300' : 'bg-[#1F5F5B]')}></span>
                    {aiEngineInfo.provider === 'groq'
                      ? `Groq AI • ${aiEngineInfo.model || 'Llama 3.3'}`
                      : aiEngineInfo.provider === 'fallback'
                      ? 'Nội bộ (Kiểm tra GROQ_API_KEY)'
                      : 'Groq AI • Trực tuyến'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setMiniChatOpen(false);
                    setActiveTab('ai');
                  }}
                  className="text-[10px] px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
                >
                  Mở rộng
                </button>
                <button
                  type="button"
                  onClick={() => setMiniChatOpen(false)}
                  className="w-6 h-6 rounded-lg hover:bg-white/20 flex items-center justify-center text-white text-base font-bold cursor-pointer"
                  title="Thu gọn"
                >
                  ×
                </button>
              </div>
            </div>

            <div className="px-3 py-2 bg-[#f7f7f5] border-b border-black/[0.06] flex gap-1.5 overflow-x-auto shrink-0">
              {['Báo cáo hiệu quả đề xuất đã áp dụng?', 'Bảo vệ dòng tiền khi vượt hạn mức?', 'Chi tiêu tháng này?', 'Gợi ý tiết kiệm?'].map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={aiThinking}
                  onClick={() => handleAskAi(q)}
                  className="text-[10px] px-2.5 py-1 rounded-md bg-white border border-black/[0.08] hover:bg-[#f0efea] text-[#141413] font-medium whitespace-nowrap cursor-pointer transition disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-[#f7f7f5]/60">
              {aiMessages.map((m: any, i: number) => (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start',
                    alignItems: 'flex-end',
                    gap: '6px',
                  }}
                >
                  {m.role === 'ai' && (
                    <div className="w-5 h-5 rounded-full bg-[#f0efea] text-[#141413] flex items-center justify-center shrink-0">
                      <Bot className="w-3 h-3" />
                    </div>
                  )}
                  <div
                    style={{
                      width: 'fit-content',
                      maxWidth: '80%',
                      wordBreak: 'break-word',
                    }}
                    className={
                      'px-3 py-2 rounded-2xl text-xs leading-relaxed whitespace-pre-line shadow-2xs ' +
                      (m.role === 'user'
                        ? 'bg-[#141413] text-white rounded-br-sm'
                        : 'bg-white border border-black/[0.08] text-[#141413] rounded-bl-sm')
                    }
                  >
                    {m.role === 'ai' ? renderFormattedMessage(m.text) : m.text}
                  </div>
                </div>
              ))}

              {aiThinking && (
                <div style={{ display: 'flex', justifyContent: 'flex-start', alignItems: 'flex-end', gap: '6px' }}>
                  <div className="w-5 h-5 rounded-full bg-[#f0efea] text-[#141413] flex items-center justify-center shrink-0">
                    <Bot className="w-3 h-3" />
                  </div>
                  <div
                    style={{ width: 'fit-content' }}
                    className="bg-white border border-black/[0.08] text-[#141413] px-3 py-2 rounded-2xl rounded-bl-sm inline-flex items-center gap-1.5 text-xs shadow-2xs"
                  >
                    <span className="font-medium">Đang phân tích</span>
                    <span className="flex items-center gap-1 pt-0.5">
                      <span className="w-1.5 h-1.5 bg-[#141413] rounded-full animate-bounce [animation-delay:-0.3s]"></span>
                      <span className="w-1.5 h-1.5 bg-[#141413] rounded-full animate-bounce [animation-delay:-0.15s]"></span>
                      <span className="w-1.5 h-1.5 bg-[#141413] rounded-full animate-bounce"></span>
                    </span>
                  </div>
                </div>
              )}
              <div ref={miniChatEndRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAskAi();
              }}
              className="p-2.5 bg-white border-t border-black/[0.06] flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                value={aiQuestion}
                onChange={(e) => setAiQuestion(e.target.value)}
                disabled={aiThinking}
                placeholder={aiThinking ? "AI đang phân tích..." : "Hỏi nhanh trợ lý AI..."}
                className="flex-1 min-w-0 px-3 py-1.5 bg-[#f7f7f5] border border-black/[0.09] rounded-xl text-xs focus:outline-none focus:bg-white focus:border-[#141413] transition disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={aiThinking || !aiQuestion.trim()}
                className="p-2 bg-[#141413] hover:bg-[#2a2a28] disabled:bg-[#f0efea] disabled:text-[#8a8a84] text-white rounded-lg cursor-pointer transition"
                title="Gửi"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}

        <button
          type="button"
          onClick={() => setMiniChatOpen((prev) => !prev)}
          className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#141413] hover:bg-[#2a2a28] text-white shadow-lg flex items-center justify-center cursor-pointer transition-colors relative"
          title="Mở Trợ lý Tài chính AI"
        >
          <Bot className="w-5 h-5 sm:w-6 sm:h-6" />
          <span className="absolute top-0 right-0 sm:top-0.5 sm:right-0.5 w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-full bg-[#1F5F5B] border-2 border-white"></span>
        </button>
      </div>
      )}

      {/* Ngăn kéo Bottom Sheet khi bấm "Thêm" trên Mobile / PWA Android */}
      {mobileMenuOpen && (
        <div
          onClick={() => { setSheetDragY(0); setMobileMenuOpen(false); }}
          className="lg:hidden fixed inset-0 bg-black/40 z-50 flex items-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              sheetTouchStartYRef.current = e.touches[0].clientY;
              sheetDragYRef.current = 0;
            }}
            onTouchMove={(e) => {
              if (sheetTouchStartYRef.current === null) return;
              const delta = e.touches[0].clientY - sheetTouchStartYRef.current;
              if (delta > 0) {
                const clamped = Math.min(delta, 280);
                sheetDragYRef.current = clamped;
                setSheetDragY(clamped);
              }
            }}
            onTouchEnd={() => {
              const finalDrag = sheetDragYRef.current;
              sheetDragYRef.current = 0;
              sheetTouchStartYRef.current = null;
              setSheetDragY(0);
              if (finalDrag > 65) {
                setMobileMenuOpen(false);
              }
            }}
            style={sheetDragY > 0 ? { transform: `translateY(${sheetDragY}px)`, transition: 'none', animation: 'none' } : undefined}
            className="sheet-slide-up touch-none overscroll-contain w-full bg-white rounded-t-2xl border-t border-black/[0.09] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl space-y-4 transition-transform duration-200"
          >
            <div className="w-10 h-1 rounded-full bg-black/15 mx-auto" />
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-[#141413] text-white flex items-center justify-center text-xs font-bold shrink-0">
                  {user.fullName?.charAt(0).toUpperCase() || 'U'}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#141413] truncate">{user.fullName}</div>
                  <div className="text-[11px] text-[#575753] truncate">{user.email}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] cursor-pointer"
                aria-label="Đóng menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => { setActiveTab('calendar'); setMobileMenuOpen(false); }}
                className={'flex items-center gap-2.5 p-3 rounded-xl border text-left text-xs font-semibold cursor-pointer ' + (activeTab === 'calendar' ? 'bg-[#141413] text-white border-[#141413]' : 'bg-[#f7f7f5] text-[#141413] border-black/[0.06]')}
              >
                <CalendarDays className="w-4 h-4 shrink-0" />
                <span className="truncate">Lịch thu chi</span>
              </button>
              <button
                type="button"
                onClick={() => { setActiveTab('categories'); setMobileMenuOpen(false); }}
                className={'flex items-center gap-2.5 p-3 rounded-xl border text-left text-xs font-semibold cursor-pointer ' + (activeTab === 'categories' ? 'bg-[#141413] text-white border-[#141413]' : 'bg-[#f7f7f5] text-[#141413] border-black/[0.06]')}
              >
                <Tags className="w-4 h-4 shrink-0" />
                <span className="truncate">Danh mục ({categories.length})</span>
              </button>
              <button
                type="button"
                onClick={() => { setActiveTab('goals'); setMobileMenuOpen(false); }}
                className={'flex items-center gap-2.5 p-3 rounded-xl border text-left text-xs font-semibold cursor-pointer ' + (activeTab === 'goals' ? 'bg-[#141413] text-white border-[#141413]' : 'bg-[#f7f7f5] text-[#141413] border-black/[0.06]')}
              >
                <Target className="w-4 h-4 shrink-0" />
                <span className="truncate">Mục tiêu ({goals.length})</span>
              </button>
              <button
                type="button"
                onClick={() => { setActiveTab('debts'); setMobileMenuOpen(false); }}
                className={'flex items-center gap-2.5 p-3 rounded-xl border text-left text-xs font-semibold cursor-pointer ' + (activeTab === 'debts' ? 'bg-[#141413] text-white border-[#141413]' : 'bg-[#f7f7f5] text-[#141413] border-black/[0.06]')}
              >
                <HandCoins className="w-4 h-4 shrink-0" />
                <span className="truncate">Sổ nợ & Chia tiền</span>
              </button>
              <button
                type="button"
                onClick={() => { setActiveTab('recurring'); setMobileMenuOpen(false); }}
                className={'flex items-center gap-2.5 p-3 rounded-xl border text-left text-xs font-semibold cursor-pointer ' + (activeTab === 'recurring' ? 'bg-[#141413] text-white border-[#141413]' : 'bg-[#f7f7f5] text-[#141413] border-black/[0.06]')}
              >
                <Repeat className="w-4 h-4 shrink-0" />
                <span className="truncate">Định kỳ ({recurrings.length})</span>
              </button>
              <button
                type="button"
                onClick={() => { setActiveTab('ai'); fetchAiAnalysis(selectedMonth); setMobileMenuOpen(false); }}
                className={'flex items-center gap-2.5 p-3 rounded-xl border text-left text-xs font-semibold cursor-pointer ' + (activeTab === 'ai' ? 'bg-[#141413] text-white border-[#141413]' : 'bg-[#f7f7f5] text-[#141413] border-black/[0.06]')}
              >
                <Bot className="w-4 h-4 shrink-0" />
                <span className="truncate">Trợ lý AI</span>
              </button>
              {user.role?.toUpperCase() === 'ADMIN' && (
                <button
                  type="button"
                  onClick={() => { setActiveTab('admin'); setMobileMenuOpen(false); }}
                  className={'col-span-2 flex items-center gap-2.5 p-3 rounded-xl border text-left text-xs font-semibold cursor-pointer ' + (activeTab === 'admin' ? 'bg-[#141413] text-white border-[#141413]' : 'bg-[#f7f7f5] text-[#141413] border-black/[0.06]')}
                >
                  <Shield className="w-4 h-4 shrink-0" />
                  <span>Quản trị Hệ thống</span>
                </button>
              )}
            </div>

            <div className="pt-2 border-t border-black/[0.06] grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); setShowProfileModal(true); }}
                className="min-h-[38px] px-3 py-2 rounded-lg bg-[#f0efea] text-[#141413] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <UserIcon className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Hồ sơ & Ngân sách</span>
              </button>
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); setShowSecurityModal(true); }}
                className="min-h-[38px] px-3 py-2 rounded-lg bg-[#f0efea] text-[#141413] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Khóa PIN & Ẩn số dư</span>
              </button>
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); setShowBackupModal(true); }}
                className="min-h-[38px] px-3 py-2 rounded-lg bg-[#f0efea] text-[#141413] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <DatabaseBackup className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Sao lưu JSON</span>
              </button>
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); setShowChangePassModal(true); }}
                className="min-h-[38px] px-3 py-2 rounded-lg bg-[#f0efea] text-[#141413] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Đổi mật khẩu</span>
              </button>
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); handleLogout(); }}
                className="col-span-2 min-h-[38px] px-3 py-2 rounded-lg bg-rose-50 text-[#B9382C] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" /> <span>Đăng xuất tài khoản</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Thanh điều hướng dưới cùng cho Mobile / PWA Android */}
      <nav
        aria-label="Điều hướng di động"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-black/[0.09] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16 items-center max-w-xl mx-auto px-1">
          <button
            type="button"
            onClick={() => { setTabAnimClass('apple-tab-enter'); setMobileMenuOpen(false); setActiveTab('dashboard'); }}
            className={'flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer transition-colors ' + (activeTab === 'dashboard' && !mobileMenuOpen ? 'text-[#141413] font-semibold' : 'text-[#8a8a84]')}
          >
            <span key={activeTab === 'dashboard' && !mobileMenuOpen ? 'dash-act' : 'dash'} className={activeTab === 'dashboard' && !mobileMenuOpen ? 'nav-pop' : ''}>
              <LayoutDashboard className="w-5 h-5" />
            </span>
            <span className="text-[10px] leading-tight">Tổng quan</span>
          </button>

          <button
            type="button"
            onClick={() => { setTabAnimClass('apple-tab-enter'); setMobileMenuOpen(false); setActiveTab('transactions'); }}
            className={'flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer transition-colors ' + (activeTab === 'transactions' && !mobileMenuOpen ? 'text-[#141413] font-semibold' : 'text-[#8a8a84]')}
          >
            <span key={activeTab === 'transactions' && !mobileMenuOpen ? 'tx-act' : 'tx'} className={activeTab === 'transactions' && !mobileMenuOpen ? 'nav-pop' : ''}>
              <ArrowLeftRight className="w-5 h-5" />
            </span>
            <span className="text-[10px] leading-tight">Giao dịch</span>
          </button>

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => { setMobileMenuOpen(false); openCreateTx(); }}
              aria-label="Ghi giao dịch mới"
              title="Ghi giao dịch mới"
              className="fab-spring w-12 h-12 -mt-5 rounded-full bg-[#141413] hover:bg-[#2a2a28] text-white shadow-md ring-4 ring-[#F7F7F5] flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => { setTabAnimClass('apple-tab-enter'); setMobileMenuOpen(false); setActiveTab('wallets'); }}
            className={'flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer transition-colors ' + (activeTab === 'wallets' && !mobileMenuOpen ? 'text-[#141413] font-semibold' : 'text-[#8a8a84]')}
          >
            <span key={activeTab === 'wallets' && !mobileMenuOpen ? 'wal-act' : 'wal'} className={activeTab === 'wallets' && !mobileMenuOpen ? 'nav-pop' : ''}>
              <WalletIcon className="w-5 h-5" />
            </span>
            <span className="text-[10px] leading-tight">Ví tiền</span>
          </button>

          <button
            type="button"
            onClick={() => { setShowNotifDropdown(false); setMobileMenuOpen((v) => !v); }}
            className={'flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer transition-colors ' + (mobileMenuOpen || ['calendar', 'categories', 'goals', 'debts', 'recurring', 'ai', 'admin'].includes(activeTab) ? 'text-[#141413] font-semibold' : 'text-[#8a8a84]')}
          >
            <span key={mobileMenuOpen ? 'more-act' : 'more'} className={mobileMenuOpen ? 'nav-pop' : ''}>
              <Menu className="w-5 h-5" />
            </span>
            <span className="text-[10px] leading-tight">Thêm</span>
          </button>
        </div>
      </nav>

      <ToastBanner toast={toast} onClose={() => setToast(null)} />
      <ConfirmModal state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  );
}