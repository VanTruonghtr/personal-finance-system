import React, { useEffect, useRef, useState } from 'react';
import axiosClient from '../api/axiosClient';
import { Zap, Check, Wallet as WalletIcon, Tag, ArrowRight, Calendar, ScanLine } from 'lucide-react';
import type { Wallet } from '../types/finance';
import { LedgerSelect } from './LedgerSelect';
import { resolveCategoryColor } from '../utils/ledgerColors';
import VoiceInputButton from './VoiceInputButton';

interface QuickParseBarProps {
  wallets: Wallet[];
  categories: any[];
  hasTransactions?: boolean;
  onCreated: () => Promise<void> | void;
  onOpenReceiptScanner?: () => void;
}

interface ParsedPreview {
  valid: boolean;
  error?: string;
  type?: string;
  amount?: number;
  description?: string;
  walletId?: number;
  walletName?: string;
  categoryId?: number;
  categoryName?: string;
  categoryColor?: string;
  matchedRule?: string;
  transactionDate?: string;
  dateLabel?: string;
}

const formatVND = (n: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(n || 0);

const SAMPLE_PROMPTS = [
  'Ăn trưa 45k ví Momo',
  'Đổ xăng 80k tiền mặt',
  'Lương tháng này 15tr VCB',
  'Cafe Highlands 55k',
];

export default function QuickParseBar({ wallets, categories, hasTransactions = true, onCreated, onOpenReceiptScanner }: QuickParseBarProps) {
  const [text, setText] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState<ParsedPreview | null>(null);
  const [overrideWalletId, setOverrideWalletId] = useState<number | ''>('');
  const [overrideCategoryId, setOverrideCategoryId] = useState<number | ''>('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping) return;
      if ((e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) || (e.altKey && e.key.toLowerCase() === 'n')) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const trimmed = text.trim();
    if (!trimmed) {
      setPreview(null);
      setOverrideWalletId('');
      setOverrideCategoryId('');
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await axiosClient.post('/transactions/quick-parse/preview', { text: trimmed });
        if (!cancelled) {
          setPreview(res.data);
        }
      } catch {
        if (!cancelled) {
          setPreview(null);
        }
      }
    }, 240);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [text]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const payload: any = { text: text.trim() };
      if (overrideWalletId) payload.walletId = Number(overrideWalletId);
      if (overrideCategoryId) payload.categoryId = Number(overrideCategoryId);
      const res = await axiosClient.post('/transactions/quick-parse', payload);
      const parsed = res.data?.parsed;
      setFeedback({
        ok: true,
        msg: `Đã ghi ${parsed?.type === 'INCOME' ? 'thu' : 'chi'} ${formatVND(parsed?.amount || 0)} (${parsed?.categoryName || 'Chưa phân loại'})`,
      });
      setText('');
      setPreview(null);
      setOverrideWalletId('');
      setOverrideCategoryId('');
      await onCreated();
      window.setTimeout(() => setFeedback(null), 3500);
    } catch (err: any) {
      setFeedback({
        ok: false,
        msg: err?.response?.data?.message || 'Không thể phân tích cú pháp giao dịch',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-black/[0.09] shadow-2xs p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-[#141413]">Nhập nhanh chi tiêu</span>
          <span className="hidden sm:inline text-xs text-[#8a8a84]">• Gõ số tiền, mô tả và tên ví</span>
        </div>
        {(isFocused || !hasTransactions) && (
          <div className="hidden md:flex items-center gap-1.5 flex-wrap">
            {SAMPLE_PROMPTS.map((sample) => (
              <button
                key={sample}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setText(sample);
                }}
                className="px-2.5 py-1 rounded-md bg-[#f0efea] hover:bg-[#e5e4de] text-[11px] font-medium text-[#575753] cursor-pointer"
              >
                {sample}
              </button>
            ))}
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Zap className="w-4 h-4 text-[#575753] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={text}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            onChange={(e) => setText(e.target.value)}
            placeholder='VD: "Ăn trưa 45k ví Momo", "Hôm qua đổ xăng 80k"...'
            className="w-full pl-10 pr-10 py-2 bg-[#f7f7f5] focus:bg-white border border-black/[0.09] rounded-lg text-sm text-[#141413] placeholder:text-[#8a8a84]"
          />
          {!text && !isFocused && (
            <kbd className="hidden sm:inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[#8a8a84] bg-white border border-black/[0.1] rounded absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
              /
            </kbd>
          )}
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0">
          <VoiceInputButton
            onTranscript={(spoken) => setText(spoken)}
            onError={(msg) => setFeedback({ ok: false, msg })}
          />
          {onOpenReceiptScanner && (
            <button
              type="button"
              onClick={onOpenReceiptScanner}
              title="Quét ảnh hóa đơn hoặc biên lai chuyển khoản"
              className="min-h-[42px] px-2.5 sm:px-3 py-2 rounded-lg bg-white hover:bg-[#f0efea] border border-black/[0.09] text-[#141413] text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              <ScanLine className="w-4 h-4 text-[#1F5F5B]" />
              <span className="whitespace-nowrap">Quét bill</span>
            </button>
          )}
          <button
            type="submit"
            disabled={submitting || !text.trim() || (preview !== null && !preview.valid)}
            className="min-h-[42px] flex-1 sm:flex-none px-3.5 sm:px-4 py-2 rounded-lg bg-[#141413] hover:bg-[#2a2a28] disabled:opacity-40 text-white text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            {submitting ? 'Đang lưu...' : 'Ghi nhanh'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </form>

      {preview && (
        <div className="mt-3 pt-3 border-t border-black/[0.06] flex flex-wrap items-center gap-2 text-xs">
          {!preview.valid ? (
            <span className="text-[#B9382C] font-medium">{preview.error}</span>
          ) : (
            <>
              <span className={'px-2.5 py-1 rounded-md font-semibold ' + (preview.type === 'INCOME' ? 'bg-emerald-50 text-[#1F5F5B]' : 'bg-rose-50 text-[#B9382C]')}>
                {preview.type === 'INCOME' ? 'Thu nhập' : 'Chi tiêu'}
              </span>
              <span className="px-2.5 py-1 rounded-md bg-[#141413] text-white font-bold tabular-nums">
                {preview.type === 'INCOME' ? '+' : '-'}{formatVND(preview.amount || 0)}
              </span>
              <span className="px-2.5 py-1 rounded-md bg-[#f0efea] text-[#141413] font-medium max-w-[220px] truncate">
                {preview.description}
              </span>
              {preview.dateLabel && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#f0efea] text-[#575753] font-medium">
                  <Calendar className="w-3 h-3" />
                  {preview.dateLabel}
                </span>
              )}

              <LedgerSelect
                value={String(overrideWalletId || preview.walletId || '')}
                onChange={(v) => setOverrideWalletId(Number(v))}
                title="Chọn ví ghi nhận"
                compact
                className="max-w-full min-w-0"
                icon={<WalletIcon className="w-3 h-3 text-[#575753]" />}
                options={wallets
                  .filter((w) => w.status !== 'INACTIVE' || w.id === preview.walletId)
                  .map((w) => ({
                    value: String(w.id),
                    label: w.name,
                  }))}
              />

              <LedgerSelect
                value={String(overrideCategoryId || preview.categoryId || '')}
                onChange={(v) => setOverrideCategoryId(v ? Number(v) : '')}
                title="Chọn danh mục"
                compact
                className="max-w-full min-w-0"
                icon={<Tag className="w-3 h-3 text-[#575753]" />}
                options={[
                  { value: '', label: 'Chưa phân loại' },
                  ...categories
                    .filter((c) => !preview.type || c.type === preview.type)
                    .map((c) => ({
                      value: String(c.id),
                      label: c.name,
                      dotColor: resolveCategoryColor(c.name, c.color, c.type),
                    })),
                ]}
              />

              {preview.matchedRule && (
                <span className="text-[11px] text-[#1F5F5B] font-medium">
                  ({preview.matchedRule})
                </span>
              )}
            </>
          )}
        </div>
      )}

      {feedback && (
        <div className={'mt-2.5 px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 ' + (feedback.ok ? 'bg-emerald-50 text-[#1F5F5B]' : 'bg-rose-50 text-[#B9382C]')}>
          {feedback.ok && <Check className="w-3.5 h-3.5 shrink-0" />}
          <span>{feedback.msg}</span>
        </div>
      )}
    </div>
  );
}
