import React, { useEffect, useState } from 'react';
import axiosClient from '../api/axiosClient';
import { Shield, Server, Users, Cpu, Plus, Trash2, Lock, RefreshCw, Pencil, Check, X } from 'lucide-react';
import { LEDGER_CATEGORY_PALETTE, resolveCategoryColor } from '../utils/ledgerColors';
import { LedgerSelect } from './LedgerSelect';
import { ConfirmModal } from './FeedbackUI';
import { CategoryIconBadge, CategoryIconPicker, resolveCategoryIconKey } from './CategoryIcon';

interface AdminPanelProps {
  onCategoriesChanged?: () => Promise<void> | void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const formatCount = (n: number) => new Intl.NumberFormat('vi-VN').format(n || 0);

const formatUptime = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds || 0));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days} ngày ${hours} giờ`;
  if (hours > 0) return `${hours} giờ ${mins} phút`;
  if (mins > 0) return `${mins} phút`;
  return '< 1 phút';
};

export default function AdminPanel({ onCategoriesChanged, onNotify }: AdminPanelProps) {
  const [stats, setStats] = useState<any>(null);
  const [defaultCats, setDefaultCats] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [name, setName] = useState('');
  const [type, setType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [color, setColor] = useState<string>(LEDGER_CATEGORY_PALETTE[0]);
  const [icon, setIcon] = useState<string>('tag');
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [editColor, setEditColor] = useState<string>(LEDGER_CATEGORY_PALETTE[0]);
  const [editIcon, setEditIcon] = useState<string>('tag');

  const [catFilter, setCatFilter] = useState<'ALL' | 'EXPENSE' | 'INCOME'>('ALL');
  const [pendingDelete, setPendingDelete] = useState<{ id: number; name: string } | null>(null);

  const [accessError, setAccessError] = useState('');
  const [actionError, setActionError] = useState('');

  const loadData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    try {
      const [sRes, cRes] = await Promise.all([
        axiosClient.get('/admin/stats'),
        axiosClient.get('/admin/default-categories'),
      ]);
      setStats(sRes.data);
      setDefaultCats(cRes.data || []);
      setAccessError('');
    } catch (err: any) {
      setAccessError(err?.response?.data?.message || 'Không có quyền truy cập trang Quản trị viên');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    setActionError('');
    try {
      const resolvedIcon = resolveCategoryIconKey(name.trim(), icon, type);
      await axiosClient.post('/admin/default-categories', { name: name.trim(), type, color, icon: resolvedIcon });
      const createdName = name.trim();
      setName('');
      setIcon('tag');
      await loadData(true);
      await onCategoriesChanged?.();
      onNotify?.(`Đã thêm danh mục mặc định "${createdName}"`, 'success');
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Không thể thêm danh mục mặc định';
      setActionError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (c: any) => {
    setEditingId(c.id);
    setEditName(c.name || '');
    setEditType(c.type === 'INCOME' ? 'INCOME' : 'EXPENSE');
    setEditColor(resolveCategoryColor(c.name, c.color, c.type));
    setEditIcon(resolveCategoryIconKey(c.name, c.icon, c.type));
    setActionError('');
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditName('');
  };

  const handleSaveEdit = async (id: number) => {
    if (!editName.trim() || submitting) return;
    setSubmitting(true);
    setActionError('');
    try {
      await axiosClient.put(`/admin/default-categories/${id}`, {
        name: editName.trim(),
        type: editType,
        color: editColor,
        icon: editIcon,
      });
      setEditingId(null);
      await loadData(true);
      await onCategoriesChanged?.();
      onNotify?.(`Đã cập nhật danh mục mặc định "${editName.trim()}"`, 'success');
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Không thể cập nhật danh mục mặc định';
      setActionError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    setActionError('');
    try {
      await axiosClient.delete(`/admin/default-categories/${target.id}`);
      await loadData(true);
      await onCategoriesChanged?.();
      onNotify?.(`Đã xóa danh mục mặc định "${target.name}"`, 'success');
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Không thể xóa danh mục mặc định này (có thể đang được liên kết với giao dịch).';
      setActionError(msg);
      onNotify?.(msg, 'error');
    }
  };

  if (accessError) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-black/[0.08] text-center text-sm text-[#B9382C] font-medium">
        {accessError}
      </div>
    );
  }

  const memUsed = Number(stats?.memoryUsedMb || 0);
  const memMax = Math.max(1, Number(stats?.memoryMaxMb || 1));
  const memPct = Math.min(100, Math.round((memUsed / memMax) * 100));

  const expenseCount = defaultCats.filter((c) => c.type !== 'INCOME').length;
  const incomeCount = defaultCats.filter((c) => c.type === 'INCOME').length;
  const filteredCats = defaultCats.filter((c) =>
    catFilter === 'ALL' ? true : catFilter === 'INCOME' ? c.type === 'INCOME' : c.type !== 'INCOME'
  );

  return (
    <div className="space-y-5 apple-tab-enter">
      <div className="p-4 rounded-xl bg-[#f0efea] border border-black/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#141413]">
        <div className="flex items-start sm:items-center gap-2.5">
          <Lock className="w-4 h-4 shrink-0 text-[#141413] mt-0.5 sm:mt-0" />
          <span className="leading-relaxed">
            <strong>Chế độ bảo mật quyền riêng tư:</strong> Quản trị viên chỉ theo dõi chỉ số vận hành tổng hợp và danh mục mặc định; tuyệt đối không có quyền xem giao dịch chi tiết của người dùng cá nhân.
          </span>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => loadData(true)}
          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white hover:bg-[#f7f7f5] border border-black/[0.09] text-xs font-semibold text-[#141413] inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413]"
        >
          <RefreshCw className={'w-3.5 h-3.5 ' + (refreshing ? 'animate-spin' : '')} />
          {refreshing ? 'Đang tải...' : 'Làm mới'}
        </button>
      </div>

      {loading && !stats ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="bg-white p-5 rounded-2xl border border-black/[0.08] h-28 flex items-center justify-center text-xs text-[#8a8a84]">
              Đang tải chỉ số vận hành...
            </div>
          ))}
        </div>
      ) : stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 apple-stagger">
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-black/[0.08] shadow-2xs">
            <div className="flex items-center justify-between text-xs text-[#575753]">
              <span>Trạng thái máy chủ</span>
              <Server className="w-4 h-4 text-[#1F5F5B] shrink-0" />
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#1F5F5B] shrink-0" />
              <span className="text-lg sm:text-xl font-bold text-[#1F5F5B]">
                {stats.status === 'UP' ? 'Hoạt động' : stats.status}
              </span>
            </div>
            <div className="text-[11px] text-[#8a8a84] mt-1 tabular-nums">
              Uptime: {formatUptime(stats.uptimeSeconds)}
            </div>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-black/[0.08] shadow-2xs">
            <div className="flex items-center justify-between text-xs text-[#575753]">
              <span>Tổng người dùng</span>
              <Users className="w-4 h-4 text-[#141413] shrink-0" />
            </div>
            <div className="text-xl sm:text-2xl font-bold text-[#141413] mt-2 tabular-nums">
              {formatCount(stats.totalUsers)}
            </div>
            <div className="text-[11px] text-[#8a8a84] mt-1 tabular-nums">
              {formatCount(stats.totalWallets)} ví đang quản lý
            </div>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-black/[0.08] shadow-2xs">
            <div className="flex items-center justify-between text-xs text-[#575753]">
              <span>Tổng giao dịch</span>
              <Shield className="w-4 h-4 text-[#2B4C7E] shrink-0" />
            </div>
            <div className="text-xl sm:text-2xl font-bold text-[#141413] mt-2 tabular-nums">
              {formatCount(stats.totalTransactionsCount)}
            </div>
            <div className="text-[11px] text-[#8a8a84] mt-1">
              Ẩn danh • Không hiển thị chi tiết
            </div>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-black/[0.08] shadow-2xs">
            <div className="flex items-center justify-between text-xs text-[#575753]">
              <span>Bộ nhớ JVM</span>
              <Cpu className="w-4 h-4 text-[#C4922B] shrink-0" />
            </div>
            <div className="text-lg sm:text-xl font-bold text-[#141413] mt-2 tabular-nums">
              {formatCount(memUsed)} / {formatCount(memMax)} MB
            </div>
            <div className="mt-1.5 space-y-1">
              <div className="w-full h-1.5 bg-black/[0.07] rounded-full overflow-hidden">
                <div
                  className={'h-full rounded-full ' + (memPct >= 85 ? 'bg-[#B9382C]' : memPct >= 65 ? 'bg-[#C4922B]' : 'bg-[#1F5F5B]')}
                  style={{ width: `${memPct}%` }}
                />
              </div>
              <div className="text-[11px] text-[#8a8a84] tabular-nums">
                {memPct}% sử dụng • {formatCount(stats.defaultCategoriesCount)} danh mục mặc định
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-black/[0.08] shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#141413]">Quản lý danh mục mặc định hệ thống</h3>
            <p className="text-xs text-[#575753] mt-0.5">
              Các danh mục dùng chung hiển thị cho toàn bộ tài khoản mới và người dùng chưa tùy chỉnh riêng.
            </p>
          </div>
          <div className="grid grid-cols-3 w-full sm:w-auto sm:inline-flex items-center p-1 rounded-xl bg-[#f0efea] text-xs">
            {[
              { id: 'ALL', label: `Tất cả (${defaultCats.length})` },
              { id: 'EXPENSE', label: `Khoản Chi (${expenseCount})` },
              { id: 'INCOME', label: `Khoản Thu (${incomeCount})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCatFilter(tab.id as any)}
                className={
                  'px-2 sm:px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer tabular-nums truncate text-center ' +
                  (catFilter === tab.id ? 'bg-white text-[#141413] shadow-2xs' : 'text-[#575753] hover:text-[#141413]')
                }
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {actionError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-[#B9382C]">
            {actionError}
          </div>
        )}

        <form onSubmit={handleAdd} className="p-4 rounded-xl bg-[#f7f7f5] border border-black/[0.06] space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Tên danh mục mặc định mới..."
              required
              className="flex-1 min-w-0 min-h-[42px] px-3.5 py-2 bg-white rounded-lg text-sm text-[#141413] border border-black/[0.09] focus:outline-none focus:border-[#141413]"
            />
            <div className="sm:w-44">
              <LedgerSelect
                value={type}
                onChange={(v) => setType(v as 'EXPENSE' | 'INCOME')}
                title="Loại danh mục"
                options={[
                  { value: 'EXPENSE', label: 'Khoản Chi', dotColor: '#D97742' },
                  { value: 'INCOME', label: 'Khoản Thu', dotColor: '#1F5F5B' },
                ]}
              />
            </div>
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="min-h-[42px] px-5 py-2 rounded-lg bg-[#141413] hover:bg-[#2a2a28] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413]"
            >
              <Plus className="w-4 h-4" /> Thêm mới
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#575753]">Màu nhận diện:</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {LEDGER_CATEGORY_PALETTE.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  aria-label={`Chọn màu ${swatch}`}
                  className={
                    'w-7 h-7 rounded-full cursor-pointer transition-transform ' +
                    (color === swatch ? 'ring-2 ring-offset-2 ring-[#141413] scale-110' : 'hover:scale-105')
                  }
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>

          <CategoryIconPicker
            value={icon}
            onChange={setIcon}
            color={color}
            name={name}
            type={type}
          />
        </form>

        {filteredCats.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#8a8a84] bg-[#f7f7f5] rounded-xl border border-dashed border-black/[0.08]">
            Chưa có danh mục mặc định nào trong nhóm này.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {filteredCats.map((c) => {
              const isEditing = editingId === c.id;
              if (isEditing) {
                return (
                  <div key={c.id} className="sm:col-span-2 p-3.5 rounded-xl bg-white border border-[#141413]/25 shadow-xs space-y-2.5">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-3 py-1.5 bg-[#f7f7f5] focus:bg-white rounded-lg text-sm text-[#141413] border border-black/[0.09] focus:outline-none focus:border-[#141413]"
                    />
                    <LedgerSelect
                      value={editType}
                      onChange={(v) => setEditType(v as 'EXPENSE' | 'INCOME')}
                      title="Loại danh mục"
                      compact
                      options={[
                        { value: 'EXPENSE', label: 'Khoản Chi', dotColor: '#D97742' },
                        { value: 'INCOME', label: 'Khoản Thu', dotColor: '#1F5F5B' },
                      ]}
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      {LEDGER_CATEGORY_PALETTE.map((swatch) => (
                        <button
                          key={swatch}
                          type="button"
                          onClick={() => setEditColor(swatch)}
                          aria-label={`Chọn màu ${swatch}`}
                          className={
                            'w-6 h-6 rounded-full cursor-pointer ' +
                            (editColor === swatch ? 'ring-2 ring-offset-1 ring-[#141413]' : '')
                          }
                          style={{ backgroundColor: swatch }}
                        />
                      ))}
                    </div>
                    <CategoryIconPicker
                      value={editIcon}
                      onChange={setEditIcon}
                      color={editColor}
                      name={editName}
                      type={editType}
                      compact
                    />
                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={cancelEdit}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#575753] hover:bg-[#f0efea] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" /> Hủy
                      </button>
                      <button
                        type="button"
                        disabled={submitting || !editName.trim()}
                        onClick={() => handleSaveEdit(c.id)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#141413] hover:bg-[#2a2a28] text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" /> Lưu
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div key={c.id} className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
                  <div className="flex items-center gap-3 min-w-0">
                    <CategoryIconBadge
                      name={c.name}
                      icon={c.icon}
                      color={c.color}
                      type={c.type}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#141413] truncate">{c.name}</div>
                      <div className="text-[11px] text-[#575753]">
                        {c.type === 'INCOME' ? 'Khoản Thu' : 'Khoản Chi'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(c)}
                      title="Chỉnh sửa danh mục mặc định"
                      aria-label={`Chỉnh sửa ${c.name}`}
                      className="p-2 text-[#8a8a84] hover:text-[#141413] hover:bg-black/[0.05] rounded-lg cursor-pointer transition"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete({ id: c.id, name: c.name })}
                      title="Xóa danh mục mặc định"
                      aria-label={`Xóa ${c.name}`}
                      className="p-2 text-[#8a8a84] hover:text-[#B9382C] hover:bg-[#B9382C]/10 rounded-lg cursor-pointer transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        state={
          pendingDelete
            ? {
                title: 'Xóa danh mục mặc định?',
                message: `Danh mục "${pendingDelete.name}" sẽ bị xóa khỏi danh sách mặc định hệ thống nếu không còn giao dịch hay quy tắc nào liên kết.`,
                confirmLabel: 'Xóa danh mục',
                danger: true,
                onConfirm: confirmDelete,
              }
            : null
        }
        onClose={() => setPendingDelete(null)}
      />
    </div>
  );
}
