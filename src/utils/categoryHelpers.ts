import { CustomCategory } from '../types';

export function getCategoryByName(
  categories: CustomCategory[],
  categoryName: string | null
): CustomCategory | undefined {
  if (!categoryName) return undefined;
  return categories.find(cat => cat.name === categoryName);
}

/** Build category badge colors from its custom color. */
export function getCategoryStyles(
  category: CustomCategory | undefined,
  defaultColor: string = "#6b7280"
): React.CSSProperties {
  const bgColor = category?.color || defaultColor;
  return {
    backgroundColor: `${bgColor}20`,
    color: bgColor,
    border: `1px solid ${bgColor}40`
  };
}
