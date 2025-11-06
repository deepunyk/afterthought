/**
 * Category helper utilities
 * Functions for working with custom categories
 */

import { CustomCategory } from '../types';

/**
 * Find a category by name
 *
 * @param categories - Array of custom categories
 * @param categoryName - Name of the category to find
 * @returns Category object if found, undefined otherwise
 *
 * @example
 * const category = getCategoryByName(categories, "bug report");
 * console.log(category?.color); // "#ef4444"
 */
export function getCategoryByName(
  categories: CustomCategory[],
  categoryName: string | null
): CustomCategory | undefined {
  if (!categoryName) return undefined;
  return categories.find(cat => cat.name === categoryName);
}

/**
 * Get CSS styles for a category badge
 * Returns inline styles with the category's color
 *
 * @param category - Category object (can be undefined)
 * @param defaultColor - Default color to use if category not found (default: "#6b7280")
 * @returns Object with backgroundColor, color, and border styles
 *
 * @example
 * const styles = getCategoryStyles(category);
 * <span style={styles}>Bug Report</span>
 */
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

/**
 * Sort categories alphabetically by name
 *
 * @param categories - Array of custom categories
 * @returns Sorted copy of the categories array
 */
export function sortCategoriesAlphabetically(categories: CustomCategory[]): CustomCategory[] {
  return [...categories].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Get categories that create tasks automatically
 *
 * @param categories - Array of custom categories
 * @returns Array of category names that create tasks
 */
export function getTaskCreatingCategories(categories: CustomCategory[]): string[] {
  return categories
    .filter(cat => cat.creates_tasks)
    .map(cat => cat.name);
}

/**
 * Check if a category should create tasks
 *
 * @param categories - Array of custom categories
 * @param categoryName - Name of the category to check
 * @returns true if the category creates tasks, false otherwise
 */
export function shouldCreateTasks(
  categories: CustomCategory[],
  categoryName: string | null
): boolean {
  if (!categoryName) return false;
  const category = getCategoryByName(categories, categoryName);
  return category?.creates_tasks ?? false;
}
