import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Upload, X, Loader2, ScanLine, CheckCircle2, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import axiosClient from '../api/axiosClient';
import type { Wallet } from '../types/finance';
import { LedgerDatePicker, LedgerSelect, toIsoDate } from './LedgerSelect';
import { CategoryIconBadge } from './CategoryIcon';
import { resolveCategoryColor } from '../utils/ledgerColors';

interface ReceiptScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  wallets: Wallet[];
  categories: any[];
  onSaved: (savedDate?: string) => Promise<void> | void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const formatInputMoney = (val: string | number) => {
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

const parseInputMoney = (val: string) => {
  const digits = String(val).replace(/\D/g, '');
  return digits ? Number(digits) : 0;
};

const formatVND = (n: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(n || 0);

const getCurrentLocalHHmm = () => {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
};

const padHHmm = (h: string, m: string) => `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;

const normalizeNoAccent = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

function extractTimeFromOcr(text: string): string {
  if (!text) return '';
  const dateThenTime = /(?:\d{1,2}[/\-.]\d{1,2}[/\-.]20\d{2}|20\d{2}[/\-.]\d{1,2}[/\-.]\d{1,2})[\s,\-T]+([01]?\d|2[0-3])\s*:\s*([0-5]\d)(?:\s*:\s*[0-5]\d)?/;
  const m1 = text.match(dateThenTime);
  if (m1) return padHHmm(m1[1], m1[2]);

  const timeThenDate = /(?<!\d)([01]?\d|2[0-3])\s*:\s*([0-5]\d)(?:\s*:\s*[0-5]\d)?[\s,\-]+(?:\d{1,2}[/\-.]\d{1,2}[/\-.]20\d{2}|20\d{2}[/\-.]\d{1,2}[/\-.]\d{1,2})/;
  const m2 = text.match(timeThenDate);
  if (m2) return padHHmm(m2[1], m2[2]);

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const timePattern = /(?<![\d:])([01]?\d|2[0-3])\s*:\s*([0-5]\d)(?:\s*:\s*[0-5]\d)?(?![\d:])/;
  for (const line of lines) {
    const nl = normalizeNoAccent(line);
    if (nl.includes('gio') || nl.includes('thoi gian') || nl.includes('ngay') || nl.includes('luc ') || nl.includes('time') || nl.includes('date')) {
      const m = line.match(timePattern);
      if (m) return padHHmm(m[1], m[2]);
    }
  }
  for (const line of lines) {
    const nl = normalizeNoAccent(line);
    if (nl.includes('hotline') || nl.includes('sdt') || nl.includes('tel:') || nl.includes('dt:') || nl.includes('mst')) continue;
    const m = line.match(timePattern);
    if (m) return padHHmm(m[1], m[2]);
  }
  return '';
}

async function preprocessImageForOcr(file: File): Promise<{ blob: Blob; previewUrl: string }> {
  const previewUrl = URL.createObjectURL(file);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const targetMax = 1600;
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      const longest = Math.max(w, h);
      if (longest > 0 && (longest > 1800 || longest < targetMax)) {
        const scale = targetMax / longest;
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ blob: file, previewUrl });
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.filter = 'grayscale(1) contrast(1.45)';
      ctx.drawImage(img, 0, 0, w, h);
      ctx.filter = 'none';
      // Mild auto-stretch (autocontrast) improves small faded thermal paper fonts
      try {
        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;
        let minL = 255;
        let maxL = 0;
        for (let i = 0; i < data.length; i += 16) {
          const v = data[i];
          if (v < minL) minL = v;
          if (v > maxL) maxL = v;
        }
        const range = maxL - minL;
        if (range > 40 && range < 235) {
          const scaleL = 255 / range;
          for (let i = 0; i < data.length; i += 4) {
            const stretched = Math.min(255, Math.max(0, Math.round((data[i] - minL) * scaleL)));
            data[i] = stretched;
            data[i + 1] = stretched;
            data[i + 2] = stretched;
          }
          ctx.putImageData(imgData, 0, 0);
        }
      } catch {
        // Fallback silently if canvas readback fails
      }
      canvas.toBlob(
        (b) => resolve({ blob: b || file, previewUrl }),
        'image/jpeg',
        0.92
      );
    };
    img.onerror = () => resolve({ blob: file, previewUrl });
    img.src = previewUrl;
  });
}

export default function ReceiptScannerModal({
  isOpen,
  onClose,
  wallets,
  categories,
  onSaved,
  onNotify,
}: ReceiptScannerModalProps) {
  const activeWallets = useMemo(() => wallets.filter((w) => w.status === 'ACTIVE'), [wallets]);

  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [scanning, setScanning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [rawOcrText, setRawOcrText] = useState('');
  const [showRawText, setShowRawText] = useState(false);
  const [engineBadge, setEngineBadge] = useState('');
  const [error, setError] = useState('');

  const [txType, setTxType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [txDate, setTxDate] = useState<string>(() => toIsoDate());
  const [txTime, setTxTime] = useState<string>('');
  const [walletId, setWalletId] = useState<number>(activeWallets[0]?.id || 0);
  const [categoryId, setCategoryId] = useState<number>(0);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);
  const isOpenRef = useRef(isOpen);
  const scanRunIdRef = useRef(0);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const applyParsedResult = useCallback(
    (parsed: any, fallbackText: string, updateBadge = false) => {
      const nextType: 'EXPENSE' | 'INCOME' = parsed?.type === 'INCOME' ? 'INCOME' : 'EXPENSE';
      setTxType(nextType);
      if (parsed?.amount && parsed.amount > 0) {
        setAmount(formatInputMoney(Math.round(parsed.amount)));
      }
      if (parsed?.description) {
        setDescription(parsed.description);
      }
      if (parsed?.transactionDate && /^\d{4}-\d{2}-\d{2}$/.test(parsed.transactionDate)) {
        setTxDate(parsed.transactionDate);
      }
      if (parsed?.transactionTime && /^\d{2}:\d{2}$/.test(parsed.transactionTime)) {
        setTxTime(parsed.transactionTime);
      } else {
        setTxTime(extractTimeFromOcr(fallbackText));
      }
      if (parsed?.walletId && activeWallets.some((w) => w.id === parsed.walletId)) {
        setWalletId(parsed.walletId);
      } else if (activeWallets[0]) {
        setWalletId(activeWallets[0].id);
      }
      if (parsed?.categoryId && categories.some((c) => c.id === parsed.categoryId && c.type === nextType)) {
        setCategoryId(parsed.categoryId);
      } else {
        const fallbackCat = categories.find((c) => c.type === nextType);
        setCategoryId(fallbackCat ? fallbackCat.id : 0);
      }
      if (updateBadge) {
        setEngineBadge(parsed?.sourceEngine === 'AI+OCR' ? 'AI + OCR Tiếng Việt' : 'OCR Tiếng Việt');
      }
      if (!parsed?.valid && parsed?.error) {
        setError(parsed.error);
      }
    },
    [activeWallets, categories]
  );

  const resetState = useCallback(() => {
    scanRunIdRef.current += 1;
    setPreviewUrl('');
    setScanning(false);
    setOcrProgress(0);
    setStatusText('');
    setRawOcrText('');
    setShowRawText(false);
    setEngineBadge('');
    setError('');
    setTxType('EXPENSE');
    setAmount('');
    setDescription('');
    setTxDate(toIsoDate());
    setTxTime('');
    setWalletId(activeWallets[0]?.id || 0);
    const firstExp = categories.find((c) => c.type === 'EXPENSE');
    setCategoryId(firstExp ? firstExp.id : 0);
  }, [activeWallets, categories]);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      resetState();
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, resetState]);

  const handleProcessFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/')) {
        setError('Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WEBP).');
        return;
      }
      const runId = ++scanRunIdRef.current;
      setError('');
      setScanning(true);
      setOcrProgress(8);
      setStatusText('Đang tối ưu độ nét ảnh hóa đơn...');

      try {
        const { blob, previewUrl: url } = await preprocessImageForOcr(file);
        if (!isOpenRef.current || scanRunIdRef.current !== runId) {
          URL.revokeObjectURL(url);
          return;
        }
        setPreviewUrl(url);

        setStatusText('Đang khởi tạo bộ đọc chữ tiếng Việt...');
        const Tesseract = await import('tesseract.js');
        const result = await Tesseract.recognize(blob, 'vie+eng', {
          logger: (m: any) => {
            if (!isOpenRef.current || scanRunIdRef.current !== runId) return;
            if (m.status === 'recognizing text' && typeof m.progress === 'number') {
              const pct = Math.min(88, Math.max(15, Math.round(15 + m.progress * 73)));
              setOcrProgress(pct);
              setStatusText(`Đang đọc chữ trên hóa đơn (${pct}%)...`);
            }
          },
        });

        if (!isOpenRef.current || scanRunIdRef.current !== runId) return;
        const extractedText = (result?.data?.text || '').trim();
        setRawOcrText(extractedText);

        if (!extractedText) {
          setError('Không phát hiện chữ rõ ràng trên ảnh. Bạn có thể chụp lại gần hơn hoặc điền tay bên dưới.');
          setScanning(false);
          return;
        }

        setOcrProgress(94);
        setStatusText('AI đang bóc tách số tiền, danh mục và ví...');

        const parseRes = await axiosClient.post('/transactions/receipt-parse', {
          ocrText: extractedText,
        });
        if (!isOpenRef.current || scanRunIdRef.current !== runId) return;

        applyParsedResult(parseRes.data, extractedText, true);
        setOcrProgress(100);
      } catch (err: any) {
        if (!isOpenRef.current || scanRunIdRef.current !== runId) return;
        setError(err?.response?.data?.message || 'Không thể phân tích ảnh hóa đơn, vui lòng kiểm tra và nhập bổ sung.');
      } finally {
        if (isOpenRef.current && scanRunIdRef.current === runId) {
          setScanning(false);
          setStatusText('');
        }
      }
    },
    [applyParsedResult]
  );

  // Support Ctrl+V paste screenshot directly inside modal
  useEffect(() => {
    if (!isOpen) return;
    const onPaste = (e: ClipboardEvent) => {
      if (scanning) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i += 1) {
        if (items[i].type.startsWith('image/')) {
          const f = items[i].getAsFile();
          if (f) {
            e.preventDefault();
            handleProcessFile(f);
            break;
          }
        }
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !scanning && !saving) onClose();
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, scanning, saving, onClose, handleProcessFile]);

  if (!isOpen) return null;

  const filteredCategories = categories.filter((c) => c.type === txType);
  const selectedCatObj = categories.find((c) => c.id === categoryId);

  const handleReparseManualOcr = async () => {
    if (!rawOcrText.trim() || scanning) return;
    const runId = ++scanRunIdRef.current;
    setScanning(true);
    setError('');
    try {
      const parseRes = await axiosClient.post('/transactions/receipt-parse', {
        ocrText: rawOcrText,
      });
      if (!isOpenRef.current || scanRunIdRef.current !== runId) return;
      applyParsedResult(parseRes.data, rawOcrText, true);
    } catch {
      if (isOpenRef.current && scanRunIdRef.current === runId) {
        setError('Không thể phân tích lại văn bản.');
      }
    } finally {
      if (isOpenRef.current && scanRunIdRef.current === runId) {
        setScanning(false);
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (scanning || saving) return;
    const amt = parseInputMoney(amount);
    if (amt <= 0) {
      setError('Vui lòng nhập số tiền lớn hơn 0.');
      return;
    }
    if (!walletId) {
      setError('Bạn cần có ít nhất 1 ví đang hoạt động.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const effectiveTime = /^\d{2}:\d{2}$/.test(txTime) ? txTime : getCurrentLocalHHmm();
      const fullTransactionDate = `${txDate}T${effectiveTime}:00`;
      await axiosClient.post('/transactions', {
        walletId: Number(walletId),
        targetWalletId: null,
        categoryId: categoryId ? Number(categoryId) : null,
        type: txType,
        amount: amt,
        description: description.trim() || 'Hóa đơn quét ảnh',
        transactionDate: fullTransactionDate,
      });
      await onSaved(txDate);
      onNotify?.(`Đã lưu hóa đơn ${formatVND(amt)} thành công`, 'success');
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không thể lưu giao dịch từ hóa đơn');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={() => {
        if (!scanning && !saving) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Quét hóa đơn và biên lai chuyển khoản"
      className="fixed inset-0 bg-black/45 flex items-center justify-center p-3 sm:p-4 z-50"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-black/[0.09] max-w-2xl w-full max-h-[92dvh] overflow-y-auto p-4 sm:p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-[#141413] flex items-center gap-2">
              <ScanLine className="w-5 h-5 text-[#1F5F5B] shrink-0" />
              <span>Quét ảnh hóa đơn & bill chuyển khoản</span>
            </h3>
            <p className="text-xs text-[#575753] mt-0.5">
              Chụp hóa đơn giấy, tải ảnh biên lai VCB/MoMo/ZaloPay hoặc bấm <kbd className="px-1.5 py-0.5 rounded bg-[#f0efea] border border-black/[0.08] font-mono text-[10px]">Ctrl+V</kbd> để dán ảnh
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={scanning || saving}
            aria-label="Đóng cửa sổ quét hóa đơn"
            className="p-2 text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleProcessFile(f);
            e.target.value = '';
          }}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleProcessFile(f);
            e.target.value = '';
          }}
        />

        {!previewUrl ? (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (scanning) return;
              const f = e.dataTransfer.files?.[0];
              if (f) handleProcessFile(f);
            }}
            className="border-2 border-dashed border-black/[0.12] rounded-2xl bg-[#f7f7f5] p-6 sm:p-8 text-center space-y-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-white border border-black/[0.07] text-[#141413] flex items-center justify-center mx-auto shadow-2xs">
              <ScanLine className="w-6 h-6" strokeWidth={1.75} />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[#141413]">
                Tải lên hoặc chụp ảnh hóa đơn / màn hình chuyển khoản
              </div>
              <p className="text-xs text-[#575753]">
                Hỗ trợ hóa đơn siêu thị, quán ăn, cafe và biên lai chuyển khoản ngân hàng Việt Nam
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="sm:hidden min-h-[44px] px-4 py-2.5 rounded-xl bg-[#141413] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Camera className="w-4 h-4" /> Chụp ảnh hóa đơn
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white sm:bg-[#141413] text-[#141413] sm:text-white border border-black/[0.1] sm:border-transparent hover:opacity-95 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" /> Chọn ảnh từ thiết bị
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            {/* Left: Image preview */}
            <div className="md:col-span-5 space-y-2">
              <div className="relative rounded-xl border border-black/[0.08] bg-[#f7f7f5] overflow-hidden max-h-64 flex items-center justify-center">
                <img
                  src={previewUrl}
                  alt="Ảnh hóa đơn đã chọn"
                  className="max-h-64 w-auto object-contain"
                />
                {scanning && (
                  <div className="absolute inset-0 bg-black/55 backdrop-blur-[1px] flex flex-col items-center justify-center p-4 text-white text-center">
                    <Loader2 className="w-6 h-6 animate-spin mb-2" />
                    <div className="text-xs font-semibold">{statusText || 'Đang xử lý ảnh...'}</div>
                    <div className="w-40 h-1.5 bg-white/25 rounded-full overflow-hidden mt-2">
                      <div
                        className="h-full bg-white rounded-full transition-[width] duration-300"
                        style={{ width: `${ocrProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#f0efea] hover:bg-[#e5e4de] text-xs font-semibold text-[#141413] cursor-pointer disabled:opacity-50"
                >
                  Đổi ảnh khác
                </button>
                {engineBadge && !scanning && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-[#1F5F5B] text-[11px] font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {engineBadge}
                  </span>
                )}
              </div>

              {rawOcrText && (
                <div className="rounded-xl border border-black/[0.07] bg-[#f7f7f5] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowRawText((v) => !v)}
                    className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-semibold text-[#575753] hover:text-[#141413] cursor-pointer"
                  >
                    <span>Văn bản đọc từ ảnh</span>
                    {showRawText ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                  {showRawText && (
                    <div className="p-2.5 pt-0 space-y-2">
                      <textarea
                        rows={4}
                        value={rawOcrText}
                        onChange={(e) => setRawOcrText(e.target.value)}
                        className="w-full p-2 rounded-lg bg-white border border-black/[0.08] text-[11px] text-[#141413] font-mono"
                      />
                      <button
                        type="button"
                        onClick={handleReparseManualOcr}
                        className="px-2.5 py-1 rounded-md bg-white border border-black/[0.09] text-[11px] font-semibold text-[#141413] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" /> Phân tích lại văn bản
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right: Extracted transaction fields */}
            <form onSubmit={handleSave} className="md:col-span-7 space-y-3.5">
              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-[#B9382C]">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 p-1 bg-[#f0efea] rounded-xl">
                {(['EXPENSE', 'INCOME'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setTxType(t);
                      const first = categories.find((c) => c.type === t);
                      setCategoryId(first ? first.id : 0);
                    }}
                    className={
                      'min-h-[38px] py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ' +
                      (txType === t ? 'bg-white text-[#141413] shadow-2xs' : 'text-[#575753]')
                    }
                  >
                    {t === 'EXPENSE' ? 'Khoản Chi tiêu' : 'Khoản Thu nhập'}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#575753] mb-1">Số tiền trích xuất (VNĐ)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={amount}
                  onChange={(e) => setAmount(formatInputMoney(e.target.value))}
                  placeholder="74.000"
                  className="w-full min-h-[42px] px-3.5 py-2 border border-black/[0.09] rounded-xl text-base font-bold text-[#141413] tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#575753] mb-1">Mô tả / Cửa hàng</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="VD: Hóa đơn Highlands Coffee..."
                  className="w-full min-h-[42px] px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm text-[#141413]"
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#575753] mb-1">Ví thanh toán</label>
                  <LedgerSelect
                    value={String(walletId)}
                    onChange={(v) => setWalletId(Number(v))}
                    title="Chọn ví"
                    options={activeWallets.map((w) => ({
                      value: String(w.id),
                      label: `${w.name} (${formatVND(w.balance)})`,
                    }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#575753] mb-1">Ngày hóa đơn</label>
                  <LedgerDatePicker value={txDate} onChange={setTxDate} />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-[#575753]">Giờ trên hóa đơn (tùy chọn)</label>
                  {txTime && (
                    <button
                      type="button"
                      onClick={() => setTxTime('')}
                      className="text-[11px] font-medium text-[#8a8a84] hover:text-[#141413] cursor-pointer"
                    >
                      Xóa giờ
                    </button>
                  )}
                </div>
                <input
                  type="time"
                  value={txTime}
                  onChange={(e) => setTxTime(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 border border-black/[0.09] rounded-xl text-sm font-medium text-[#141413] tabular-nums bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#575753] mb-1">Danh mục gợi ý</label>
                <div className="flex items-center gap-2.5">
                  <CategoryIconBadge
                    name={selectedCatObj?.name}
                    icon={selectedCatObj?.icon}
                    color={selectedCatObj?.color}
                    type={txType}
                    size="md"
                  />
                  <div className="flex-1 min-w-0">
                    <LedgerSelect
                      value={String(categoryId)}
                      onChange={(v) => setCategoryId(Number(v))}
                      title="Chọn danh mục"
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
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/[0.06]">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={saving}
                  className="min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-[#575753] hover:bg-[#f0efea] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={scanning || saving}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#141413] hover:bg-[#2a2a28] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  {saving ? 'Đang lưu...' : 'Xác nhận & Lưu giao dịch'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
