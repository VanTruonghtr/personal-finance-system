import React, { useEffect, useState } from 'react';
import axiosClient from '../api/axiosClient';
import { User as UserIcon, X } from 'lucide-react';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: any;
  onUpdated: (nextUser: any) => void;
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

export default function ProfileModal({ isOpen, onClose, user, onUpdated }: ProfileModalProps) {
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [monthlyBudget, setMonthlyBudget] = useState(user?.monthlyBudgetLimit ? formatInputMoney(user.monthlyBudgetLimit) : '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setSuccess('');
    axiosClient.get('/auth/me').then((res) => {
      if (res.data) {
        setFullName(res.data.fullName || '');
        setMonthlyBudget(res.data.monthlyBudgetLimit > 0 ? formatInputMoney(res.data.monthlyBudgetLimit) : '');
      }
    }).catch(() => {
      setFullName(user?.fullName || '');
    });
    // Only refresh profile fields when modal opens; avoid wiping success toast right after save
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, loading, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const res = await axiosClient.put('/auth/profile', {
        fullName: fullName.trim(),
        monthlyBudgetLimit: parseInputMoney(monthlyBudget),
      });
      const updated = {
        ...user,
        fullName: res.data.fullName,
        role: res.data.role,
        monthlyBudgetLimit: res.data.monthlyBudgetLimit,
      };
      localStorage.setItem('user', JSON.stringify(updated));
      onUpdated(updated);
      setSuccess('Đã lưu hồ sơ và ngân sách tổng tháng');
      window.setTimeout(() => onClose(), 900);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Cập nhật hồ sơ thất bại');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      onClick={() => { if (!loading) onClose(); }}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50"
    >
      <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl border border-black/[0.09] max-w-md w-full p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-[#141413] flex items-center gap-2">
            <UserIcon className="w-5 h-5 text-[#141413]" /> Hồ sơ & Ngân sách tổng
          </h3>
          <button type="button" onClick={onClose} aria-label="Đóng hồ sơ" className="p-2 text-[#8a8a84] hover:text-[#141413] hover:bg-[#f0efea] rounded-lg cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && <div className="mb-3 p-3 rounded-lg bg-rose-50 border border-rose-200 text-[#B9382C] text-xs font-medium">{error}</div>}
        {success && <div className="mb-3 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-[#1F5F5B] text-xs font-medium">{success}</div>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-[#141413] mb-1">Email tài khoản</label>
            <input type="text" value={user?.email || ''} disabled className="w-full px-3.5 py-2.5 rounded-lg bg-[#f7f7f5] border border-black/[0.06] text-sm text-[#575753]" />
          </div>
          <div>
            <label className="block text-sm font-medium text-[#141413] mb-1">Họ và tên hiển thị</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 border border-black/[0.09] rounded-lg text-sm text-[#141413]"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-[#141413] mb-1">Ngân sách chi tiêu tổng/tháng (VNĐ)</label>
            <input
              type="text"
              inputMode="numeric"
              value={monthlyBudget}
              onChange={(e) => setMonthlyBudget(formatInputMoney(e.target.value))}
              placeholder="VD: 10.000.000 (Để trống = cộng hạn mức từng danh mục)"
              className="w-full px-3.5 py-2.5 border border-black/[0.09] rounded-lg text-sm font-semibold text-[#141413] tabular-nums"
            />
            <p className="text-[11px] text-[#575753] mt-1">
              Dùng để tính chỉ số "Nên chi tối đa / ngày" và cảnh báo nhịp độ chi tiêu hàng tháng.
            </p>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="min-h-[42px] px-4 py-2 text-sm text-[#575753] hover:bg-[#f0efea] rounded-lg cursor-pointer">Hủy</button>
            <button type="submit" disabled={loading} className="min-h-[42px] px-5 py-2 text-sm bg-[#141413] hover:bg-[#2a2a28] text-white rounded-lg font-medium cursor-pointer disabled:opacity-50">
              {loading ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
