export const CASHFLOW_COLORS = {
  income: '#1F5F5B',
  incomeHover: '#174946',
  expense: '#D97742',
  expenseHover: '#C26533',
  incomeText: '#1F5F5B',
  expenseText: '#C25432',
} as const;

export const LEDGER_CATEGORY_PALETTE = [
  '#C85A32',
  '#2B4C7E',
  '#1F6E66',
  '#8C4A6B',
  '#C4922B',
  '#4F6F52',
  '#6B5B95',
  '#5C5B57',
] as const;

const EXTRA_MUTED_COLORS = new Set(['#1F5F5B', '#3B7A6C']);

function normalizeText(input?: string): string {
  if (!input) return '';
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

export function resolveCategoryColor(
  name?: string,
  rawColor?: string,
  type?: string
): string {
  const normalizedRaw = (rawColor || '').trim().toUpperCase();
  if (
    normalizedRaw &&
    ((LEDGER_CATEGORY_PALETTE as readonly string[]).includes(normalizedRaw) ||
      EXTRA_MUTED_COLORS.has(normalizedRaw))
  ) {
    return normalizedRaw;
  }

  const normalizedName = normalizeText(name);
  if (normalizedName) {
    if (
      normalizedName.includes('an uong') ||
      normalizedName.includes('cafe') ||
      normalizedName.includes('tra sua') ||
      normalizedName.includes('thuc pham')
    ) {
      return '#C85A32';
    }
    if (
      normalizedName.includes('nha o') ||
      normalizedName.includes('tien nha') ||
      normalizedName.includes('hoa don') ||
      normalizedName.includes('dien nuoc')
    ) {
      return '#2B4C7E';
    }
    if (
      normalizedName.includes('di chuyen') ||
      normalizedName.includes('xang') ||
      normalizedName.includes('grab') ||
      normalizedName.includes('giao thong')
    ) {
      return '#1F6E66';
    }
    if (
      normalizedName.includes('mua sam') ||
      normalizedName.includes('quan ao') ||
      normalizedName.includes('shopee')
    ) {
      return '#8C4A6B';
    }
    if (
      normalizedName.includes('giai tri') ||
      normalizedName.includes('du lich') ||
      normalizedName.includes('phim')
    ) {
      return '#C4922B';
    }
    if (
      normalizedName.includes('suc khoe') ||
      normalizedName.includes('y te') ||
      normalizedName.includes('hoc tap') ||
      normalizedName.includes('giao duc')
    ) {
      return '#4F6F52';
    }
    if (
      normalizedName.includes('dau tu') ||
      normalizedName.includes('dich vu') ||
      normalizedName.includes('cong nghe')
    ) {
      return '#6B5B95';
    }
    if (normalizedName.includes('luong')) {
      return '#1F5F5B';
    }
    if (normalizedName.includes('thuong')) {
      return '#3B7A6C';
    }
    if (normalizedName.includes('thu nhap')) {
      return '#4F6F52';
    }
    if (normalizedName.includes('khac')) {
      return '#5C5B57';
    }
  }

  if (type === 'TRANSFER') {
    return '#2B4C7E';
  }

  if (!normalizedName) {
    return '#5C5B57';
  }

  let hash = 0;
  for (let i = 0; i < normalizedName.length; i += 1) {
    hash = (hash * 31 + normalizedName.charCodeAt(i)) >>> 0;
  }
  return LEDGER_CATEGORY_PALETTE[hash % LEDGER_CATEGORY_PALETTE.length];
}
