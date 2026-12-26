import React, { useEffect, useState } from 'react';
import axiosClient from '../api/axiosClient';
import { Tag, Plus, Trash2 } from 'lucide-react';
import { resolveCategoryColor } from '../utils/ledgerColors';
import { LedgerSelect } from './LedgerSelect';
import { CategoryIconBadge } from './CategoryIcon';

interface KeywordRulesPanelProps {
  categories: any[];
}

export default function KeywordRulesPanel({ categories }: KeywordRulesPanelProps) {
  const [rules, setRules] = useState<any[]>([]);
  const [keyword, setKeyword] = useState('');
  const [categoryId, setCategoryId] = useState<number>(categories[0]?.id || 0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchRules = async () => {
    try {
      const res = await axiosClient.get('/rules');
      setRules(res.data || []);
    } catch {
      setRules([]);
    }
  };

  useEffect(() => {
    fetchRules();
  }, []);

  useEffect(() => {
    if (!categoryId && categories.length > 0) setCategoryId(categories[0].id);
  }, [categories, categoryId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyword.trim() || !categoryId) return;
    setLoading(true);
    setError('');
    try {
      await axiosClient.post('/rules', { keyword: keyword.trim(), categoryId, priority: 10 });
      setKeyword('');
      await fetchRules();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không thể thêm quy tắc từ khóa');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await axiosClient.delete(`/rules/${id}`);
      await fetchRules();
    } catch {
      return;
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-black/[0.08] p-5 sm:p-6 space-y-5">
      <div>
        <h3 className="text-base font-bold text-[#141413] flex items-center gap-2">
          <Tag className="w-4 h-4 text-[#141413]" />
          Quy tắc tự động phân loại theo từ khóa
        </h3>
        <p className="text-xs text-[#575753] mt-1">
          Gắn từ khóa quen thuộc (VD: "Grab", "Xăng", "Highlands", "Shopee") vào danh mục để hệ thống tự nhận diện khi Nhập nhanh chi tiêu và Import sao kê CSV.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-[#B9382C] text-xs font-medium">{error}</div>
      )}

      <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder='Từ khóa (VD: Grab, Xăng, Trà sữa...)'
          required
          className="flex-1 min-w-0 min-h-[42px] px-4 py-2 bg-[#f7f7f5] focus:bg-white border border-black/[0.08] rounded-xl text-sm text-[#141413] focus:outline-none focus:border-[#141413]"
        />
        <div className="sm:w-56">
          <LedgerSelect
            value={String(categoryId || '')}
            onChange={(v) => setCategoryId(Number(v))}
            title="Chọn danh mục áp dụng"
            placeholder="Chọn danh mục..."
            options={categories.map((c) => ({
              value: String(c.id),
              label: `${c.name} (${c.type === 'INCOME' ? 'Thu' : 'Chi'})`,
              dotColor: resolveCategoryColor(c.name, c.color, c.type),
            }))}
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="min-h-[42px] px-5 py-2 rounded-xl bg-[#141413] hover:bg-[#2a2a28] text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" /> Thêm quy tắc
        </button>
      </form>

      {rules.length === 0 ? (
        <div className="py-8 text-center text-xs text-[#8a8a84] bg-[#f7f7f5] rounded-xl border border-dashed border-black/[0.08]">
          Chưa có quy tắc cá nhân nào. Hệ thống vẫn đang dùng bộ từ khóa tiếng Việt mặc định.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {rules.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-[#f7f7f5] border border-black/[0.06]">
              <div className="flex items-center gap-2.5 min-w-0">
                <CategoryIconBadge
                  name={r.category?.name}
                  icon={r.category?.icon}
                  color={r.category?.color}
                  type={r.category?.type}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#141413] truncate">“{r.keyword}”</div>
                  <div className="text-xs text-[#575753] mt-0.5 truncate">{r.category?.name}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(r.id)}
                className="p-1.5 text-[#8a8a84] hover:text-[#B9382C] hover:bg-[#B9382C]/10 rounded-lg cursor-pointer shrink-0"
                title="Xóa quy tắc"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
