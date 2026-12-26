import { useCallback, useEffect, useState } from 'react';
import { Lock, Delete, LogOut, ShieldCheck, EyeOff, KeyRound, X } from 'lucide-react';

const pinStorageKey = (userId: number) => `finmind_pin_hash_${userId}`;
const autoHideStorageKey = (userId: number) => `finmind_auto_hide_bal_${userId}`;

async function sha256Pin(userId: number, pin: string): Promise<string> {
  const raw = `htr_finmind_v1:${userId}:${pin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback for non-secure local contexts
  let h = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv1a_${(h >>> 0).toString(16)}`;
}

export function hasPinConfigured(userId?: number): boolean {
  if (!userId) return false;
  return Boolean(localStorage.getItem(pinStorageKey(userId)));
}

export async function verifyPinHash(userId: number, pin: string): Promise<boolean> {
  const saved = localStorage.getItem(pinStorageKey(userId));
  if (!saved) return true;
  const candidate = await sha256Pin(userId, pin);
  return saved === candidate;
}

export async function savePinHash(userId: number, pin: string): Promise<void> {
  const hashed = await sha256Pin(userId, pin);
  localStorage.setItem(pinStorageKey(userId), hashed);
}

export function clearPinHash(userId: number): void {
  localStorage.removeItem(pinStorageKey(userId));
}

export function getAutoHideBalance(userId?: number): boolean {
  if (!userId) return false;
  return localStorage.getItem(autoHideStorageKey(userId)) === '1';
}

export function setAutoHideBalancePref(userId: number, enabled: boolean): void {
  if (enabled) localStorage.setItem(autoHideStorageKey(userId), '1');
  else localStorage.removeItem(autoHideStorageKey(userId));
}

interface PinLockOverlayProps {
  userId: number;
  userName?: string;
  userEmail?: string;
  onUnlocked: () => void;
  onLogout: () => void;
}

export function PinLockOverlay({
  userId,
  userName,
  userEmail,
  onUnlocked,
  onLogout,
}: PinLockOverlayProps) {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState('');
  const [failCount, setFailCount] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState(0);

  const tryVerify = useCallback(
    async (pinValue: string) => {
      if (Date.now() < cooldownUntil) return;
      const ok = await verifyPinHash(userId, pinValue);
      if (ok) {
        setDigits('');
        setError('');
        setFailCount(0);
        onUnlocked();
      } else {
        const nextFail = failCount + 1;
        setFailCount(nextFail);
        setDigits('');
        if (nextFail >= 5) {
          setCooldownUntil(Date.now() + 15000);
          setError('Nhập sai 5 lần. Tạm khóa 15 giây để bảo vệ tài khoản.');
        } else {
          setError(`Mã PIN chưa đúng (còn ${5 - nextFail} lần thử)`);
        }
      }
    },
    [userId, cooldownUntil, failCount, onUnlocked]
  );

  const pushDigit = useCallback(
    (d: string) => {
      if (Date.now() < cooldownUntil) return;
      setError('');
      setDigits((prev) => (prev.length >= 4 ? prev : prev + d));
    },
    [cooldownUntil]
  );

  const popDigit = useCallback(() => {
    setDigits((prev) => prev.slice(0, -1));
  }, []);

  useEffect(() => {
    if (digits.length !== 4) return;
    const id = window.setTimeout(() => {
      void tryVerify(digits);
    }, 80);
    return () => window.clearTimeout(id);
  }, [digits, tryVerify]);

  useEffect(() => {
    if (!cooldownUntil) return;
    const remaining = cooldownUntil - Date.now();
    if (remaining <= 0) {
      setCooldownUntil(0);
      setFailCount(0);
      setError('');
      return;
    }
    const id = window.setTimeout(() => {
      setCooldownUntil(0);
      setFailCount(0);
      setError('');
    }, remaining);
    return () => window.clearTimeout(id);
  }, [cooldownUntil]);

  useEffect(() => {
    window.dispatchEvent(new Event('finmind:lock'));
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        pushDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        popDigit();
      } else if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [pushDigit, popDigit]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Màn hình khóa bảo mật bằng mã PIN"
      className="fixed inset-0 z-[100] bg-[#F7F7F5] flex flex-col items-center justify-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] select-none"
    >
      <div className="w-full max-w-xs text-center space-y-6">
        <div className="space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#141413] text-white flex items-center justify-center mx-auto shadow-sm">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-bold text-[#141413]">HTR FinMind đã khóa</h2>
          <p className="text-xs text-[#575753] truncate">
            {userName || 'Tài khoản cá nhân'} {userEmail ? `• ${userEmail}` : ''}
          </p>
        </div>

        {/* 4 PIN Dots */}
        <div className="space-y-2">
          <div className="flex items-center justify-center gap-3.5 py-1">
            {[0, 1, 2, 3].map((idx) => {
              const filled = idx < digits.length;
              return (
                <span
                  key={idx}
                  className={
                    'w-3.5 h-3.5 rounded-full border transition-colors ' +
                    (filled
                      ? 'bg-[#141413] border-[#141413]'
                      : 'bg-white border-black/[0.22]')
                  }
                />
              );
            })}
          </div>
          <div className="min-h-[18px] text-xs font-medium text-[#B9382C]">
            {error || <span className="text-[#8a8a84]">Nhập mã PIN 4 số để mở khóa</span>}
          </div>
        </div>

        {/* 3x4 Keypad (56px touch targets for Android) */}
        <div className="grid grid-cols-3 gap-3 max-w-[252px] mx-auto">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => pushDigit(n)}
              className="h-14 rounded-2xl bg-white hover:bg-[#ecebe5] active:bg-[#e2e1da] border border-black/[0.08] text-lg font-bold text-[#141413] tabular-nums flex items-center justify-center cursor-pointer transition-colors shadow-2xs"
            >
              {n}
            </button>
          ))}
          <div />
          <button
            type="button"
            onClick={() => pushDigit('0')}
            className="h-14 rounded-2xl bg-white hover:bg-[#ecebe5] active:bg-[#e2e1da] border border-black/[0.08] text-lg font-bold text-[#141413] tabular-nums flex items-center justify-center cursor-pointer transition-colors shadow-2xs"
          >
            0
          </button>
          <button
            type="button"
            onClick={popDigit}
            aria-label="Xóa chữ số vừa nhập"
            className="h-14 rounded-2xl bg-[#f0efea] hover:bg-[#e5e4de] text-[#141413] flex items-center justify-center cursor-pointer transition-colors"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#575753] hover:text-[#B9382C] cursor-pointer pt-2"
        >
          <LogOut className="w-3.5 h-3.5" />
          Quên mã PIN? Đăng xuất để xác thực lại
        </button>
      </div>
    </div>
  );
}

interface SecuritySettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: number;
  autoHideBalance: boolean;
  onChangeAutoHide: (enabled: boolean) => void;
  onLockNow: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export function SecuritySettingsModal({
  isOpen,
  onClose,
  userId,
  autoHideBalance,
  onChangeAutoHide,
  onLockNow,
  onNotify,
}: SecuritySettingsModalProps) {
  const [pinEnabled, setPinEnabled] = useState(() => hasPinConfigured(userId));
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [mode, setMode] = useState<'IDLE' | 'SET' | 'REMOVE'>('IDLE');
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setPinEnabled(hasPinConfigured(userId));
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setMode('IDLE');
      setError('');
    }
  }, [isOpen, userId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (pinEnabled) {
      const ok = await verifyPinHash(userId, currentPin);
      if (!ok) {
        setError('Mã PIN hiện tại không chính xác.');
        return;
      }
    }
    if (!/^\d{4}$/.test(newPin)) {
      setError('Mã PIN mới phải gồm đúng 4 chữ số.');
      return;
    }
    if (newPin !== confirmPin) {
      setError('Mã PIN xác nhận không khớp.');
      return;
    }
    await savePinHash(userId, newPin);
    setPinEnabled(true);
    setMode('IDLE');
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    onNotify?.('Đã bật mã PIN khóa bảo mật 4 số', 'success');
  };

  const handleRemovePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const ok = await verifyPinHash(userId, currentPin);
    if (!ok) {
      setError('Mã PIN hiện tại không chính xác.');
      return;
    }
    clearPinHash(userId);
    setPinEnabled(false);
    setMode('IDLE');
    setCurrentPin('');
    onNotify?.('Đã tắt khóa màn hình bằng mã PIN', 'info');
  };

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Bảo mật màn hình và quyền riêng tư"
      className="fixed inset-0 bg-black/45 flex items-center justify-center p-4 z-50"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-black/[0.09] max-w-md w-full max-h-[90dvh] overflow-y-auto p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-[#141413] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#1F5F5B]" />
            <span>Khóa bảo mật & Quyền riêng tư</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cài đặt bảo mật"
            className="p-2 text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auto hide balance toggle */}
        <div className="p-4 rounded-xl bg-[#f7f7f5] border border-black/[0.06] flex items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <EyeOff className="w-4 h-4 text-[#141413] shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-[#141413]">Tự ẩn số dư khi mở ứng dụng</div>
              <p className="text-xs text-[#575753] mt-0.5">
                Che tổng tài sản thành •••••••• ₫ mỗi khi mở app ở nơi công cộng
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoHideBalance}
            onClick={() => {
              const next = !autoHideBalance;
              setAutoHideBalancePref(userId, next);
              onChangeAutoHide(next);
            }}
            className={
              'w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ' +
              (autoHideBalance ? 'bg-[#1F5F5B]' : 'bg-black/20')
            }
          >
            <span
              className={
                'block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ' +
                (autoHideBalance ? 'translate-x-5' : 'translate-x-0')
              }
            />
          </button>
        </div>

        {/* PIN Lock config */}
        <div className="p-4 rounded-xl bg-[#f7f7f5] border border-black/[0.06] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#141413]" />
              <span className="text-sm font-semibold text-[#141413]">Khóa màn hình bằng mã PIN 4 số</span>
            </div>
            <span
              className={
                'px-2 py-0.5 rounded-md text-[11px] font-semibold ' +
                (pinEnabled ? 'bg-emerald-50 text-[#1F5F5B]' : 'bg-white text-[#575753]')
              }
            >
              {pinEnabled ? 'Đang bật' : 'Chưa bật'}
            </span>
          </div>
          <p className="text-xs text-[#575753]">
            Tự khóa khi mở lại ứng dụng, khi để chạy nền quá 3 phút hoặc khi bấm nút Khóa nhanh trên thanh công cụ.
          </p>

          {mode === 'IDLE' && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setMode('SET');
                  setError('');
                }}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#141413] hover:bg-[#2a2a28] text-white text-xs font-semibold cursor-pointer"
              >
                {pinEnabled ? 'Đổi mã PIN' : 'Thiết lập mã PIN'}
              </button>
              {pinEnabled && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLockNow();
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-[#ecebe5] border border-black/[0.09] text-[#141413] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" /> Khóa ngay
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('REMOVE');
                      setError('');
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold text-[#B9382C] hover:bg-rose-50 cursor-pointer"
                  >
                    Tắt mã PIN
                  </button>
                </>
              )}
            </div>
          )}

          {mode === 'SET' && (
            <form onSubmit={handleSavePin} className="space-y-2.5 pt-2 border-t border-black/[0.06]">
              {error && <div className="text-xs font-medium text-[#B9382C]">{error}</div>}
              {pinEnabled && (
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="Nhập mã PIN hiện tại (4 số)"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-white border border-black/[0.09] text-sm tracking-widest tabular-nums"
                />
              )}
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                required
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Mã PIN mới (4 chữ số)"
                className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-white border border-black/[0.09] text-sm tracking-widest tabular-nums"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                required
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Nhập lại mã PIN mới"
                className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-white border border-black/[0.09] text-sm tracking-widest tabular-nums"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setMode('IDLE')}
                  className="px-3 py-1.5 rounded-lg text-xs text-[#575753] hover:bg-black/[0.05] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-[#141413] text-white text-xs font-semibold cursor-pointer"
                >
                  Lưu mã PIN
                </button>
              </div>
            </form>
          )}

          {mode === 'REMOVE' && (
            <form onSubmit={handleRemovePin} className="space-y-2.5 pt-2 border-t border-black/[0.06]">
              {error && <div className="text-xs font-medium text-[#B9382C]">{error}</div>}
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                required
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Nhập mã PIN hiện tại để tắt"
                className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-white border border-black/[0.09] text-sm tracking-widest tabular-nums"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setMode('IDLE')}
                  className="px-3 py-1.5 rounded-lg text-xs text-[#575753] hover:bg-black/[0.05] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-[#B9382C] text-white text-xs font-semibold cursor-pointer"
                >
                  Xác nhận tắt PIN
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
