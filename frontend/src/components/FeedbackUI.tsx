import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastState = {
  type: 'success' | 'error' | 'info';
  message: string;
} | null;

export type ConfirmState = {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
} | null;

export function ToastBanner({
  toast,
  onClose,
}: {
  toast: ToastState;
  onClose: () => void;
}) {
  if (!toast) return null;

  const tone =
    toast.type === 'success'
      ? 'border-[#1F5F5B]/25 bg-white text-[#141413]'
      : toast.type === 'error'
      ? 'border-[#B9382C]/30 bg-white text-[#141413]'
      : 'border-black/[0.12] bg-white text-[#141413]';

  return (
    <div className="fixed top-[calc(1rem+env(safe-area-inset-top))] right-4 z-[90] max-w-sm w-[calc(100vw-32px)] pointer-events-auto">
      <div
        role="status"
        className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-xs font-medium ${tone}`}
      >
        {toast.type === 'success' && (
          <CheckCircle2 className="w-4 h-4 text-[#1F5F5B] shrink-0 mt-0.5" />
        )}
        {toast.type === 'error' && (
          <AlertTriangle className="w-4 h-4 text-[#B9382C] shrink-0 mt-0.5" />
        )}
        {toast.type === 'info' && (
          <Info className="w-4 h-4 text-[#141413] shrink-0 mt-0.5" />
        )}
        <span className="flex-1 leading-relaxed">{toast.message}</span>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 -mr-1 -my-1 rounded-lg text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] cursor-pointer shrink-0"
          aria-label="Đóng thông báo"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export function ConfirmModal({
  state,
  onClose,
}: {
  state: ConfirmState;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, busy, onClose]);

  if (!state) return null;

  const handleConfirm = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await state.onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-[80]">
      <div className="bg-white rounded-2xl border border-black/[0.09] max-w-sm w-full p-5 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={
                'w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ' +
                (state.danger
                  ? 'bg-rose-50 text-[#B9382C]'
                  : 'bg-[#f0efea] text-[#141413]')
              }
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h3 className="text-base font-bold text-[#141413]">{state.title}</h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Đóng hộp thoại xác nhận"
            className="p-2 -mr-1 -mt-1 rounded-lg text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#575753] leading-relaxed">{state.message}</p>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 text-xs font-semibold text-[#575753] hover:bg-[#f0efea] rounded-lg cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirm}
            className={
              'min-h-[40px] px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer disabled:opacity-50 ' +
              (state.danger
                ? 'bg-[#B9382C] hover:bg-[#992D23]'
                : 'bg-[#141413] hover:bg-[#2a2a28]')
            }
          >
            {busy ? 'Đang xử lý...' : state.confirmLabel || 'Xác nhận'}
          </button>
        </div>
      </div>
    </div>
  );
}
