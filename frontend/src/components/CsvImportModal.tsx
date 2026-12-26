import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import axiosClient from '../api/axiosClient';
import { Upload, X, FileSpreadsheet, AlertTriangle, CheckCircle2, Download } from 'lucide-react';
import type { Wallet } from '../types/finance';
import { LedgerSelect } from './LedgerSelect';
import { resolveCategoryColor } from '../utils/ledgerColors';

interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  wallets: Wallet[];
  categories: any[];
  onImported: () => Promise<void> | void;
}

interface PreviewRow {
  rowIndex: number;
  date: string;
  amount: number;
  type: string;
  description: string;
  walletId: number | null;
  categoryId: number | null;
  categoryName: string | null;
  categoryColor: string | null;
  duplicate: boolean;
  duplicateReason: string | null;
  valid: boolean;
  error: string | null;
}

const formatVND = (n: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(n || 0);

function parseCsvText(raw: string): string[][] {
  const clean = raw.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/)[0] || '';
  const delimiter = (firstLine.match(/;/g)?.length || 0) > (firstLine.match(/,/g)?.length || 0) ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field.trim());
        field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && clean[i + 1] === '\n') i++;
        row.push(field.trim());
        if (row.some((cell) => cell !== '')) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== '')) rows.push(row);
  return rows;
}

function parseAmountCell(raw: string): number {
  if (!raw) return 0;
  const s = raw.replace(/\s+/g, '').replace(/[₫đVNDvnd]/g, '');
  const isNeg = s.startsWith('-');
  const unsigned = s.replace(/^[+-]/, '');
  const normalized = unsigned.replace(/[.,](?=\d{3}(?:\D|$))/g, '').replace(',', '.');
  const val = Number(normalized);
  if (Number.isNaN(val)) return 0;
  return isNeg ? -Math.abs(val) : val;
}

export default function CsvImportModal({ isOpen, onClose, wallets, categories, onImported }: CsvImportModalProps) {
  const [step, setStep] = useState<'upload' | 'preview' | 'done'>('upload');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [fileName, setFileName] = useState('');

  const activeWallets = useMemo(() => wallets.filter((w) => w.status !== 'INACTIVE'), [wallets]);
  const [walletId, setWalletId] = useState<number>(activeWallets[0]?.id || 0);
  const [dateCol, setDateCol] = useState<number>(0);
  const [descCol, setDescCol] = useState<number>(1);
  const [amountCol, setAmountCol] = useState<number>(2);
  const [typeCol, setTypeCol] = useState<number>(-1);

  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [commitResult, setCommitResult] = useState<any>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (!walletId || !activeWallets.some((w) => w.id === walletId)) {
      setWalletId(activeWallets[0]?.id || 0);
    }
  }, [isOpen, activeWallets, walletId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, loading, onClose]);

  if (!isOpen) return null;

  const resetAll = () => {
    setStep('upload');
    setHeaders([]);
    setRawRows([]);
    setFileName('');
    setPreviewRows([]);
    setError('');
    setCommitResult(null);
    setWalletId(activeWallets[0]?.id || 0);
  };

  const handleClose = () => {
    resetAll();
    onClose();
  };

  const handleDownloadSample = () => {
    const sample = [
      'Ngay,Mo ta,So tien,Loai',
      '2026-11-25,GrabBike di hoc,-45000,EXPENSE',
      '2026-11-25,Com trua van phong,-55000,EXPENSE',
      '2026-11-26,Shopee mua phu kien,-230000,EXPENSE',
      '2026-11-26,Thuong du an Freelance,2500000,INCOME',
      '2026-11-26,GrabBike di hoc,-45000,EXPENSE',
    ].join('\n');
    const blob = new Blob(['\uFEFF' + sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sao_ke_mau_HTR_FinMind.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const applyParsedTable = (parsed: string[][]) => {
    if (parsed.length < 2) {
      setError('Tệp cần có ít nhất 1 dòng tiêu đề và 1 dòng dữ liệu.');
      return;
    }
    const hdr = parsed[0].map((c) => String(c ?? '').trim());
    const body = parsed.slice(1).filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''));
    setHeaders(hdr);
    setRawRows(body);

    const findCol = (patterns: string[], fallback: number) => {
      const idx = hdr.findIndex((h) => patterns.some((p) => h.toLowerCase().includes(p)));
      return idx >= 0 ? idx : fallback;
    };
    setDateCol(findCol(['ngay', 'ngày', 'date', 'time', 'thời gian'], 0));
    setDescCol(findCol(['mo ta', 'mô tả', 'noi dung', 'nội dung', 'desc', 'memo', 'diễn giải'], Math.min(1, hdr.length - 1)));
    setAmountCol(findCol(['so tien', 'số tiền', 'amount', 'tien', 'tiền', 'debit', 'credit'], Math.min(2, hdr.length - 1)));
    setTypeCol(findCol(['loai', 'loại', 'type', 'thu/chi'], -1));
    if (!walletId && activeWallets[0]) setWalletId(activeWallets[0].id);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setFileName(file.name);
    const lowerName = file.name.toLowerCase();

    if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const wb = XLSX.read(reader.result, { type: 'array', cellDates: false });
          const firstSheet = wb.Sheets[wb.SheetNames[0]];
          const sheetRows = XLSX.utils.sheet_to_json<any[]>(firstSheet, { header: 1, raw: false, dateNF: 'yyyy-mm-dd' });
          const strRows = (sheetRows || []).map((r) => (r || []).map((cell) => String(cell ?? '').trim()));
          applyParsedTable(strRows);
        } catch {
          setError('Không đọc được tệp Excel. Vui lòng kiểm tra lại định dạng .xlsx / .xls.');
        }
      };
      reader.readAsArrayBuffer(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      applyParsedTable(parseCsvText(text));
    };
    reader.readAsText(file, 'utf-8');
  };

  const handlePreview = async () => {
    if (!walletId) {
      setError('Vui lòng chọn ví đích trước khi đối soát.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const mapped = rawRows.map((r) => {
        const rawAmt = parseAmountCell(r[amountCol] || '');
        const rawTypeCell = typeCol >= 0 ? (r[typeCol] || '').toUpperCase() : '';
        let type = '';
        if (rawTypeCell.includes('CHUYỂN') || rawTypeCell.includes('CHUYEN') || rawTypeCell.includes('TRANSFER')) {
          type = 'TRANSFER';
        } else if (rawTypeCell.includes('THU') || rawTypeCell.includes('INCOME') || rawTypeCell.includes('CREDIT')) {
          type = 'INCOME';
        } else if (rawTypeCell.includes('CHI') || rawTypeCell.includes('EXPENSE') || rawTypeCell.includes('DEBIT')) {
          type = 'EXPENSE';
        }
        return {
          date: r[dateCol] || '',
          description: r[descCol] || '',
          amount: rawAmt,
          type,
          walletId,
        };
      });

      const res = await axiosClient.post('/transactions/import/preview', {
        defaultWalletId: walletId,
        skipDuplicates,
        rows: mapped,
      });
      setPreviewRows(res.data?.rows || []);
      setStep('preview');
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Lỗi khi đối soát tệp sao kê');
    } finally {
      setLoading(false);
    }
  };

  const updateRowCategory = (rowIndex: number, newCatId: number) => {
    setPreviewRows((prev) =>
      prev.map((r) => {
        if (r.rowIndex !== rowIndex) return r;
        const cat = categories.find((c) => c.id === newCatId);
        return {
          ...r,
          categoryId: newCatId || null,
          categoryName: cat?.name || null,
          categoryColor: cat?.color || null,
        };
      })
    );
  };

  const handleCommit = async () => {
    setLoading(true);
    setError('');
    try {
      const payloadRows = previewRows
        .filter((r) => r.valid)
        .map((r) => ({
          date: r.date,
          amount: r.amount,
          type: r.type,
          description: r.description,
          walletId: r.walletId || walletId,
          categoryId: r.categoryId,
        }));

      const res = await axiosClient.post('/transactions/import/commit', {
        defaultWalletId: walletId,
        skipDuplicates,
        rows: payloadRows,
      });
      setCommitResult(res.data);
      setStep('done');
      await onImported();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Lỗi khi lưu giao dịch từ sao kê');
    } finally {
      setLoading(false);
    }
  };

  const validNonDupCount = previewRows.filter((r) => r.valid && (!skipDuplicates || !r.duplicate)).length;
  const duplicateCount = previewRows.filter((r) => r.valid && r.duplicate).length;
  const invalidCount = previewRows.filter((r) => !r.valid).length;

  return (
    <div
      onClick={() => { if (!loading) handleClose(); }}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-black/[0.09] max-w-3xl w-full p-6 max-h-[90dvh] flex flex-col overflow-hidden shadow-xl"
      >
        <div className="flex items-center justify-between pb-4 border-b border-black/[0.06] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#141413] text-white flex items-center justify-center">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-[#141413]">Import & Đối soát Sao kê CSV / Excel</h3>
              <p className="text-xs text-[#575753]">Tự động ánh xạ cột, gán danh mục theo từ khóa và phát hiện trùng lặp</p>
            </div>
          </div>
          <button type="button" onClick={handleClose} aria-label="Đóng cửa sổ nhập sao kê" className="p-2 text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] rounded-lg cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-4 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-[#B9382C] text-xs font-medium">
              {error}
            </div>
          )}

          {step === 'upload' && (
            <div className="space-y-4">
              <div className="p-6 rounded-xl border-2 border-dashed border-black/[0.12] bg-[#f7f7f5] text-center space-y-3">
                <Upload className="w-8 h-8 text-[#141413] mx-auto" />
                <div>
                  <div className="text-sm font-semibold text-[#141413]">
                    {fileName ? `Đã chọn: ${fileName} (${rawRows.length} dòng)` : 'Chọn tệp sao kê .CSV hoặc Excel (.XLSX / .XLS)'}
                  </div>
                  <p className="text-xs text-[#575753] mt-0.5">Hỗ trợ tệp CSV UTF-8 và bảng tính Excel xuất trực tiếp từ ngân hàng / ví điện tử</p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <label className="min-h-[40px] inline-flex items-center px-4 py-2 rounded-lg bg-[#141413] hover:bg-[#2a2a28] text-white text-xs font-semibold cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#1F5F5B]">
                    Chọn tệp CSV / Excel
                    <input type="file" accept=".csv,.xlsx,.xls,.txt" onChange={handleFileChange} className="sr-only" />
                  </label>
                  <button
                    type="button"
                    onClick={handleDownloadSample}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-white border border-black/[0.09] hover:bg-[#f0efea] text-[#141413] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Tải file CSV mẫu
                  </button>
                </div>
              </div>

              {headers.length > 0 && (
                <div className="p-4 rounded-xl bg-[#f7f7f5] border border-black/[0.06] space-y-3">
                  <div className="text-xs font-semibold text-[#575753]">Cấu hình ánh xạ cột & Ví đích</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-medium text-[#141413] mb-1">Ví áp dụng</label>
                      <LedgerSelect
                        value={String(walletId)}
                        onChange={(v) => setWalletId(Number(v))}
                        title="Chọn ví áp dụng"
                        compact
                        options={activeWallets.map((w) => ({ value: String(w.id), label: w.name }))}
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#141413] mb-1">Cột Ngày giao dịch</label>
                      <LedgerSelect
                        value={String(dateCol)}
                        onChange={(v) => setDateCol(Number(v))}
                        title="Chọn cột ngày"
                        compact
                        options={headers.map((h, i) => ({ value: String(i), label: h || `Cột ${i + 1}` }))}
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#141413] mb-1">Cột Mô tả / Diễn giải</label>
                      <LedgerSelect
                        value={String(descCol)}
                        onChange={(v) => setDescCol(Number(v))}
                        title="Chọn cột mô tả"
                        compact
                        options={headers.map((h, i) => ({ value: String(i), label: h || `Cột ${i + 1}` }))}
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#141413] mb-1">Cột Số tiền (âm = Chi, dương = Thu)</label>
                      <LedgerSelect
                        value={String(amountCol)}
                        onChange={(v) => setAmountCol(Number(v))}
                        title="Chọn cột số tiền"
                        compact
                        options={headers.map((h, i) => ({ value: String(i), label: h || `Cột ${i + 1}` }))}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-medium text-[#141413] mb-1">Cột Loại giao dịch (Tùy chọn)</label>
                      <LedgerSelect
                        value={String(typeCol)}
                        onChange={(v) => setTypeCol(Number(v))}
                        title="Chọn cột loại giao dịch"
                        compact
                        options={[
                          { value: '-1', label: 'Tự suy luận từ dấu (+/-) số tiền' },
                          ...headers.map((h, i) => ({ value: String(i), label: h || `Cột ${i + 1}` })),
                        ]}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 'preview' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-[#f7f7f5] border border-black/[0.06] text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-[#141413]">Tổng: {previewRows.length} dòng</span>
                  <span className="text-[#1F5F5B] font-semibold">Hợp lệ: {validNonDupCount}</span>
                  {duplicateCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-[#C4922B] font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5" /> Trùng lặp: {duplicateCount}
                    </span>
                  )}
                  {invalidCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-[#B9382C] font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5" /> Lỗi bỏ qua: {invalidCount}
                    </span>
                  )}
                </div>
                <label className="inline-flex items-center gap-2 font-medium text-[#141413] cursor-pointer">
                  <input type="checkbox" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} className="rounded" />
                  Tự động bỏ qua dòng trùng lặp
                </label>
              </div>

              <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                {previewRows.map((row) => (
                  <div
                    key={row.rowIndex}
                    className={
                      'p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ' +
                      (!row.valid
                        ? 'bg-rose-50/70 border-rose-200 opacity-85'
                        : row.duplicate
                        ? 'bg-amber-50/60 border-amber-200 opacity-90'
                        : 'bg-white border-black/[0.07]')
                    }
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-[#141413] truncate">{row.description || '(Trống mô tả)'}</span>
                        {!row.valid && (
                          <span className="px-2 py-0.5 rounded-md bg-rose-100 text-[#B9382C] text-[10px] font-semibold">
                            Không hợp lệ
                          </span>
                        )}
                        {row.valid && row.duplicate && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 text-[#C4922B] text-[10px] font-semibold">
                            Trùng lặp
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#575753] mt-0.5">
                        {row.date ? String(row.date).slice(0, 10) : '—'}
                        {!row.valid && row.error ? ` • ${row.error}` : ''}
                        {row.valid && row.duplicateReason ? ` • ${row.duplicateReason}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {row.valid && (row.type === 'INCOME' || row.type === 'EXPENSE') && (
                        <div className="w-36 sm:w-40">
                          <LedgerSelect
                            value={String(row.categoryId || 0)}
                            onChange={(v) => updateRowCategory(row.rowIndex, Number(v))}
                            title="Chọn danh mục giao dịch"
                            compact
                            subtle
                            align="right"
                            options={[
                              { value: '0', label: 'Chưa phân loại' },
                              ...categories
                                .filter((c) => c.type === row.type)
                                .map((c) => ({
                                  value: String(c.id),
                                  label: c.name,
                                  dotColor: resolveCategoryColor(c.name, c.color, c.type),
                                })),
                            ]}
                          />
                        </div>
                      )}
                      <span
                        className={
                          'font-bold tabular-nums min-w-[92px] text-right ' +
                          (!row.valid ? 'text-[#8a8a84] line-through' : row.type === 'INCOME' ? 'text-[#1F5F5B]' : 'text-[#C25432]')
                        }
                      >
                        {!row.valid ? formatVND(row.amount) : `${row.type === 'INCOME' ? '+' : '-'}${formatVND(row.amount)}`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 'done' && commitResult && (
            <div className="py-8 text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 text-[#1F5F5B] mx-auto" />
              <div className="text-lg font-bold text-[#141413]">Đối soát & Nhập sao kê thành công</div>
              <div className="text-sm text-[#575753] tabular-nums">
                Đã nhập <strong className="text-[#1F5F5B] tabular-nums">{commitResult.importedCount}</strong> giao dịch ({formatVND(commitResult.totalImportedAmount)})
                {commitResult.skippedDuplicates > 0 && ` • Đã loại bỏ ${commitResult.skippedDuplicates} giao dịch trùng lặp`}.
              </div>
            </div>
          )}
        </div>

        <div className="pt-4 border-t border-black/[0.06] flex justify-end gap-2 shrink-0">
          {step === 'upload' && (
            <>
              <button type="button" onClick={handleClose} className="min-h-[42px] px-4 py-2 rounded-lg text-sm text-[#575753] hover:bg-[#f0efea] cursor-pointer">Hủy</button>
              <button
                type="button"
                disabled={loading || rawRows.length === 0}
                onClick={handlePreview}
                className="min-h-[42px] px-5 py-2 rounded-lg bg-[#141413] hover:bg-[#2a2a28] disabled:opacity-40 text-white text-sm font-medium cursor-pointer"
              >
                {loading ? 'Đang đối soát...' : 'Tiếp tục & Kiểm tra trùng lặp'}
              </button>
            </>
          )}
          {step === 'preview' && (
            <>
              <button type="button" onClick={() => setStep('upload')} className="min-h-[42px] px-4 py-2 rounded-lg text-sm text-[#575753] hover:bg-[#f0efea] cursor-pointer">Quay lại</button>
              <button
                type="button"
                disabled={loading || validNonDupCount === 0}
                onClick={handleCommit}
                className="min-h-[42px] px-5 py-2 rounded-lg bg-[#141413] hover:bg-[#2a2a28] disabled:opacity-40 text-white text-sm font-medium cursor-pointer"
              >
                {loading ? 'Đang lưu...' : `Nhập ${validNonDupCount} giao dịch hợp lệ`}
              </button>
            </>
          )}
          {step === 'done' && (
            <button type="button" onClick={handleClose} className="min-h-[42px] px-5 py-2 rounded-lg bg-[#141413] hover:bg-[#2a2a28] text-white text-sm font-medium cursor-pointer">Hoàn tất</button>
          )}
        </div>
      </div>
    </div>
  );
}
