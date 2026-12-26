import {
  Utensils,
  Zap,
  Wallet,
  Sparkles,
  ShoppingBag,
  Car,
  Home,
  Coffee,
  Briefcase,
  Gift,
  BookOpen,
  HeartPulse,
  Film,
  Gamepad2,
  Plane,
  TrendingUp,
  PiggyBank,
  Banknote,
  Smartphone,
  Dumbbell,
  Users,
  Shirt,
  Receipt,
  Tag,
  MoreHorizontal,
  ArrowLeftRight,
  type LucideIcon,
} from 'lucide-react';
import { resolveCategoryColor } from '../utils/ledgerColors';

export interface CategoryIconDef {
  key: string;
  label: string;
  Icon: LucideIcon;
}

export const CATEGORY_ICON_CATALOG: CategoryIconDef[] = [
  { key: 'utensils', label: 'Ăn uống', Icon: Utensils },
  { key: 'coffee', label: 'Cà phê', Icon: Coffee },
  { key: 'zap', label: 'Hóa đơn & Điện nước', Icon: Zap },
  { key: 'home', label: 'Nhà ở', Icon: Home },
  { key: 'shopping-bag', label: 'Mua sắm', Icon: ShoppingBag },
  { key: 'car', label: 'Di chuyển', Icon: Car },
  { key: 'wallet', label: 'Thưởng & Phụ cấp', Icon: Wallet },
  { key: 'sparkles', label: 'Thu nhập ngoài', Icon: Sparkles },
  { key: 'briefcase', label: 'Tiền lương', Icon: Briefcase },
  { key: 'banknote', label: 'Doanh thu', Icon: Banknote },
  { key: 'gift', label: 'Quà tặng', Icon: Gift },
  { key: 'book-open', label: 'Học tập', Icon: BookOpen },
  { key: 'heart-pulse', label: 'Sức khỏe', Icon: HeartPulse },
  { key: 'film', label: 'Giải trí', Icon: Film },
  { key: 'gamepad-2', label: 'Trò chơi', Icon: Gamepad2 },
  { key: 'plane', label: 'Du lịch', Icon: Plane },
  { key: 'trending-up', label: 'Đầu tư', Icon: TrendingUp },
  { key: 'piggy-bank', label: 'Tiết kiệm', Icon: PiggyBank },
  { key: 'shirt', label: 'Thời trang', Icon: Shirt },
  { key: 'smartphone', label: 'Công nghệ', Icon: Smartphone },
  { key: 'dumbbell', label: 'Thể thao', Icon: Dumbbell },
  { key: 'users', label: 'Gia đình', Icon: Users },
  { key: 'receipt', label: 'Dịch vụ', Icon: Receipt },
  { key: 'more-horizontal', label: 'Khác', Icon: MoreHorizontal },
];

const ICON_MAP: Record<string, LucideIcon> = {
  ...Object.fromEntries(CATEGORY_ICON_CATALOG.map((item) => [item.key, item.Icon])),
  tag: Tag,
  'arrow-left-right': ArrowLeftRight,
};

const PALETTE_PASTEL_MAP: Record<string, string> = {
  '#C85A32': '#FDE1C3',
  '#C4922B': '#FEF3C7',
  '#2B4C7E': '#D9EEFE',
  '#1F6E66': '#D8F1EB',
  '#1F5F5B': '#DCF3E8',
  '#3B7A6C': '#DCF3E8',
  '#4F6F52': '#E1F0E2',
  '#8C4A6B': '#FCE0EE',
  '#6B5B95': '#E9E3FF',
  '#5C5B57': '#EEEDE8',
};

function normalizeVi(input?: string): string {
  if (!input) return '';
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

export function resolveCategoryIconKey(
  name?: string,
  rawIcon?: string,
  type?: string
): string {
  if (type === 'TRANSFER') return 'arrow-left-right';

  const cleanedRaw = (rawIcon || '').trim().toLowerCase();
  const normalized = normalizeVi(name);

  // Respect explicit non-generic icon keys saved in DB
  if (cleanedRaw && ICON_MAP[cleanedRaw] && cleanedRaw !== 'tag') {
    return cleanedRaw;
  }

  if (normalized) {
    if (normalized.includes('cafe') || normalized.includes('ca phe') || normalized.includes('tra sua')) return 'coffee';
    if (normalized.includes('an uong') || normalized.includes('thuc pham') || normalized.includes('do an') || normalized.includes('com')) return 'utensils';
    if (normalized.includes('hoa don') || normalized.includes('tien ich') || normalized.includes('dien') || normalized.includes('nuoc') || normalized.includes('internet') || normalized.includes('wifi')) return 'zap';
    if (normalized.includes('nha o') || normalized.includes('tien nha') || normalized.includes('thue nha') || normalized.includes('tro')) return 'home';
    if (normalized.includes('di chuyen') || normalized.includes('xang') || normalized.includes('grab') || normalized.includes('xe') || normalized.includes('giao thong')) return 'car';
    if (normalized.includes('quan ao') || normalized.includes('thoi trang') || normalized.includes('lam dep')) return 'shirt';
    if (normalized.includes('mua sam') || normalized.includes('shopping') || normalized.includes('shopee') || normalized.includes('lazada')) return 'shopping-bag';
    if (normalized.includes('thuong') || normalized.includes('phu cap')) return 'wallet';
    if (normalized.includes('luong') || normalized.includes('cong viec') || normalized.includes('freelance')) return 'briefcase';
    if (normalized.includes('thu nhap')) return 'sparkles';
    if (normalized.includes('du lich') || normalized.includes('bay')) return 'plane';
    if (normalized.includes('suc khoe') || normalized.includes('y te') || normalized.includes('thuoc') || normalized.includes('kham')) return 'heart-pulse';
    if (normalized.includes('hoc tap') || normalized.includes('giao duc') || normalized.includes('sach') || normalized.includes('hoc phi')) return 'book-open';
    if (normalized.includes('game')) return 'gamepad-2';
    if (normalized.includes('giai tri') || normalized.includes('phim') || normalized.includes('nhac')) return 'film';
    if (normalized.includes('dau tu') || normalized.includes('chung khoan') || normalized.includes('co phieu')) return 'trending-up';
    if (normalized.includes('tiet kiem')) return 'piggy-bank';
    if (normalized.includes('the thao') || normalized.includes('gym')) return 'dumbbell';
    if (normalized.includes('cong nghe') || normalized.includes('dien thoai') || normalized.includes('laptop')) return 'smartphone';
    if (normalized.includes('gia dinh') || normalized.includes('ban be') || normalized.includes('bo me')) return 'users';
    if (normalized.includes('qua') || normalized.includes('bieu')) return 'gift';
    if (normalized.includes('dich vu')) return 'receipt';
    if (normalized.includes('khac')) return type === 'INCOME' ? 'sparkles' : 'more-horizontal';
  }

  return type === 'INCOME' ? 'sparkles' : 'tag';
}

export function resolveCategorySoftTint(
  name?: string,
  rawColor?: string,
  type?: string
): string {
  if (type === 'TRANSFER') return '#E3ECF8';

  const upperRaw = (rawColor || '').trim().toUpperCase();
  const normalized = normalizeVi(name);

  // If user/admin explicitly chose a ledger palette color, honor its matching pastel tint
  if (upperRaw && PALETTE_PASTEL_MAP[upperRaw]) {
    // Keep iconic screenshot-inspired pastel tint for default categories when color matches default semantic mapping
    if (normalized.includes('an uong') && upperRaw === '#C85A32') return '#FEF3C7';
    if ((normalized.includes('hoa don') || normalized.includes('nha o') || normalized.includes('tien nha')) && upperRaw === '#2B4C7E') return '#FDE1C3';
    if (normalized.includes('di chuyen') && upperRaw === '#1F6E66') return '#D9EEFE';
    if ((normalized.includes('thuong') || normalized.includes('thu nhap khac') || normalized.includes('thu nhap ngoai')) && (upperRaw === '#3B7A6C' || upperRaw === '#4F6F52')) return '#E9E3FF';
    return PALETTE_PASTEL_MAP[upperRaw];
  }

  // Semantic pastel mapping matching minimal soft squircle style
  if (normalized) {
    if (normalized.includes('an uong') || normalized.includes('cafe') || normalized.includes('tra sua') || normalized.includes('thuc pham')) return '#FEF3C7';
    if (normalized.includes('hoa don') || normalized.includes('tien nha') || normalized.includes('nha o') || normalized.includes('dien nuoc') || normalized.includes('tien ich')) return '#FDE1C3';
    if (normalized.includes('thuong') || normalized.includes('phu cap') || normalized.includes('thu nhap khac') || normalized.includes('thu nhap ngoai')) return '#E9E3FF';
    if (normalized.includes('mua sam') || normalized.includes('quan ao') || normalized.includes('thoi trang') || normalized.includes('shopee')) return '#FCE0EE';
    if (normalized.includes('di chuyen') || normalized.includes('xang') || normalized.includes('grab') || normalized.includes('du lich')) return '#D9EEFE';
    if (normalized.includes('luong') || normalized.includes('tiet kiem')) return '#DCF3E8';
    if (normalized.includes('hoc tap') || normalized.includes('giao duc') || normalized.includes('suc khoe') || normalized.includes('y te')) return '#E1F0E2';
    if (normalized.includes('giai tri') || normalized.includes('phim') || normalized.includes('game')) return '#FCE7E9';
    if (normalized.includes('dau tu') || normalized.includes('cong nghe')) return '#E4E8FA';
    if (normalized.includes('khac')) return type === 'INCOME' ? '#E9E3FF' : '#EEEDE8';
  }

  const resolvedHex = resolveCategoryColor(name, rawColor, type).toUpperCase();
  return PALETTE_PASTEL_MAP[resolvedHex] || '#EEEDE8';
}

interface CategoryIconBadgeProps {
  name?: string;
  icon?: string;
  color?: string;
  type?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', { box: string; icon: string; stroke: number }> = {
  xs: { box: 'w-6 h-6 rounded-[8px]', icon: 'w-3.5 h-3.5', stroke: 1.85 },
  sm: { box: 'w-8 h-8 rounded-[10px]', icon: 'w-4 h-4', stroke: 1.8 },
  md: { box: 'w-10 h-10 rounded-[13px]', icon: 'w-[18px] h-[18px]', stroke: 1.75 },
  lg: { box: 'w-11 h-11 rounded-[14px]', icon: 'w-5 h-5', stroke: 1.75 },
};

export function CategoryIconBadge({
  name,
  icon,
  color,
  type,
  size = 'md',
  className = '',
}: CategoryIconBadgeProps) {
  const iconKey = resolveCategoryIconKey(name, icon, type);
  const IconComp = ICON_MAP[iconKey] || Tag;
  const bg = resolveCategorySoftTint(name, color, type);
  const cfg = SIZE_CLASSES[size];

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center shrink-0 text-[#1C1B19] select-none ${cfg.box} ${className}`}
      style={{ backgroundColor: bg }}
    >
      <IconComp className={cfg.icon} strokeWidth={cfg.stroke} />
    </span>
  );
}

interface CategoryIconPickerProps {
  value: string;
  onChange: (iconKey: string) => void;
  color?: string;
  name?: string;
  type?: string;
  compact?: boolean;
}

export function CategoryIconPicker({
  value,
  onChange,
  color,
  name,
  type,
  compact = false,
}: CategoryIconPickerProps) {
  const activeKey = resolveCategoryIconKey(name, value, type);
  const previewBg = resolveCategorySoftTint(name, color, type);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#575753]">Biểu tượng danh mục</span>
        <div className="inline-flex items-center gap-2 text-xs text-[#575753]">
          <span>Xem trước:</span>
          <CategoryIconBadge name={name} icon={activeKey} color={color} type={type} size="sm" />
        </div>
      </div>
      <div className={'grid gap-1.5 ' + (compact ? 'grid-cols-4 sm:grid-cols-6' : 'grid-cols-6 sm:grid-cols-8')}>
        {CATEGORY_ICON_CATALOG.map(({ key, label, Icon }) => {
          const isSelected = activeKey === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key)}
              title={label}
              aria-label={`Chọn biểu tượng ${label}`}
              aria-pressed={isSelected}
              className={
                'h-10 rounded-xl flex items-center justify-center cursor-pointer transition-colors border focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#141413] ' +
                (isSelected
                  ? 'border-[#141413] text-[#141413] ring-1 ring-[#141413]'
                  : 'bg-[#f7f7f5] hover:bg-[#f0efea] border-black/[0.06] text-[#575753] hover:text-[#141413]')
              }
              style={isSelected ? { backgroundColor: previewBg } : undefined}
            >
              <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
