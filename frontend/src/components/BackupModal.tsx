import { useEffect, useRef, useState } from 'react';
import { Download, Upload, DatabaseBackup, X, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import axiosClient from '../api/axiosClient';
import { toIsoDate } from './LedgerSelect';

interface BackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRestored: () => Promise<void> | void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export default function BackupModal({
  isOpen,
  onClose,
  onRestored,
  onNotify,
}: BackupModalProps) {
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [parsedBackup, setParsedBackup] = useState<any | null>(null);
  const [fileName, setFileName] = useState('');
  const [mode, setMode] = useState<'MERGE' | 'REPLACE'>('MERGE');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setParsedBackup(null);
      setFileName('');
      setMode('MERGE');
      setConfirmReplace(false);
      setError('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !exporting && !restoring) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, exporting, restoring, onClose]);

  if (!isOpen) return null;

  const handleExport = async () => {
    setExporting(true);
    setError('');
    try {
      const res = await axiosClient.get('/backup/export');
      const jsonStr = JSON.stringify(res.data, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `HTR_FinMind_Backup_${toIsoDate()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      onNotify?.('Đã tải xuống tệp sao lưu JSON đầy đủ', 'success');
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không thể xuất tệp sao lưu lúc này');
    } finally {
      setExporting(false);
    }
  };

  const handleSelectFile = async (file: File) => {
    setError('');
    setConfirmReplace(false);
    try {
      const text = await file.text();
      const obj = JSON.parse(text);
      if (!obj || typeof obj !== 'object' || !obj.schemaVersion) {
        setError('Tệp JSON không đúng định dạng sao lưu của HTR FinMind.');
        setParsedBackup(null);
        return;
      }
      setFileName(file.name);
      setParsedBackup(obj);
    } catch {
      setError('Không thể đọc tệp JSON. Vui lòng chọn đúng tệp sao lưu hợp lệ.');
      setParsedBackup(null);
    }
  };

  const handleRestore = async () => {
    if (!parsedBackup) return;
    if (mode === 'REPLACE' && !confirmReplace) {
      setError('Vui lòng tích xác nhận thay thế dữ liệu trước khi khôi phục toàn bộ.');
      return;
    }
    setRestoring(true);
    setError('');
    try {
      const res = await axiosClient.post('/backup/restore', {
        mode,
        backup: parsedBackup,
      });
      await onRestored();
      const d = res.data || {};
      onNotify?.(
        `Khôi phục thành công (+${d.addedWallets || 0} ví, +${d.addedTransactions || 0} giao dịch, +${d.addedGoals || 0} mục tiêu, +${d.addedDebts || 0} khoản nợ)`,
        'success'
      );
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Khôi phục dữ liệu thất bại');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div
      onClick={() => !exporting && !restoring && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label="Sao lưu và khôi phục dữ liệu JSON"
      className="fixed inset-0 bg-black/45 flex items-center justify-center p-4 z-50"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-black/[0.09] max-w-lg w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-[#141413] flex items-center gap-2">
              <DatabaseBackup className="w-5 h-5 text-[#1F5F5B]" />
              <span>Sao lưu & Khôi phục dữ liệu</span>
            </h3>
            <p className="text-xs text-[#575753] mt-0.5">
              Lưu trữ trọn bộ Ví, Danh mục, Giao dịch, Mục tiêu, Định kỳ và Sổ nợ ra tệp JSON cá nhân
            </p>
          </div>
          <button
            type="button"
            disabled={exporting || restoring}
            onClick={() => !exporting && !restoring && onClose()}
            aria-label="Đóng cửa sổ sao lưu"
            className="p-2 text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] rounded-lg cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-[#B9382C]">
            {error}
          </div>
        )}

        {/* Section 1: Export */}
        <div className="p-4 rounded-xl bg-[#f7f7f5] border border-black/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[#141413]">Tải bản sao lưu đầy đủ (.json)</div>
            <p className="text-xs text-[#575753] mt-0.5">
              Xuất tức thời toàn bộ dữ liệu hiện tại về máy tính hoặc điện thoại
            </p>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#141413] hover:bg-[#2a2a28] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            <span>{exporting ? 'Đang xuất...' : 'Xuất JSON'}</span>
          </button>
        </div>

        {/* Section 2: Restore */}
        <div className="p-4 rounded-xl bg-[#f7f7f5] border border-black/[0.06] space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-[#141413]">Khôi phục từ tệp sao lưu</div>
              <p className="text-xs text-[#575753] mt-0.5">
                Chọn tệp <code className="font-mono text-[11px]">.json</code> đã xuất trước đó từ HTR FinMind
              </p>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleSelectFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#ecebe5] border border-black/[0.09] text-xs font-semibold text-[#141413] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" /> Chọn tệp
            </button>
          </div>

          {parsedBackup && (
            <div className="p-3.5 rounded-xl bg-white border border-black/[0.08] space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#1F5F5B] inline-flex items-center gap-1 truncate">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  {fileName}
                </span>
                <span className="text-[#8a8a84] tabular-nums shrink-0">
                  {parsedBackup.exportedAt ? String(parsedBackup.exportedAt).slice(0, 16).replace('T', ' ') : ''}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs bg-[#f7f7f5] p-2.5 rounded-lg tabular-nums">
                <div>
                  <div className="text-[#8a8a84] text-[11px]">Ví tiền</div>
                  <div className="font-bold text-[#141413]">{parsedBackup.wallets?.length || 0}</div>
                </div>
                <div>
                  <div className="text-[#8a8a84] text-[11px]">Giao dịch</div>
                  <div className="font-bold text-[#141413]">{parsedBackup.transactions?.length || 0}</div>
                </div>
                <div>
                  <div className="text-[#8a8a84] text-[11px]">Mục tiêu & Nợ</div>
                  <div className="font-bold text-[#141413]">
                    {(parsedBackup.savingsGoals?.length || 0) + (parsedBackup.debtRecords?.length || 0)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 p-1 bg-[#f0efea] rounded-xl text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMode('MERGE');
                    setConfirmReplace(false);
                  }}
                  className={
                    'min-h-[36px] py-1.5 px-2 rounded-lg font-semibold cursor-pointer transition-colors ' +
                    (mode === 'MERGE' ? 'bg-white text-[#141413] shadow-2xs' : 'text-[#575753]')
                  }
                >
                  Gộp an toàn (Khuyên dùng)
                </button>
                <button
                  type="button"
                  onClick={() => setMode('REPLACE')}
                  className={
                    'min-h-[36px] py-1.5 px-2 rounded-lg font-semibold cursor-pointer transition-colors ' +
                    (mode === 'REPLACE' ? 'bg-white text-[#B9382C] shadow-2xs' : 'text-[#575753]')
                  }
                >
                  Thay thế toàn bộ
                </button>
              </div>

              {mode === 'REPLACE' && (
                <label className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs text-[#B9382C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmReplace}
                    onChange={(e) => setConfirmReplace(e.target.checked)}
                    className="mt-0.5 accent-[#B9382C]"
                  />
                  <span>
                    <AlertTriangle className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                    Tôi hiểu chế độ này sẽ xóa dữ liệu hiện tại của tài khoản để khôi phục nguyên trạng từ tệp sao lưu.
                  </span>
                </label>
              )}

              <button
                type="button"
                disabled={restoring}
                onClick={handleRestore}
                className="w-full min-h-[42px] py-2 rounded-xl bg-[#1F5F5B] hover:bg-[#174946] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold cursor-pointer transition-colors"
              >
                {restoring ? 'Đang khôi phục dữ liệu...' : 'Bắt đầu khôi phục'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
