/**
 * Turns a class name into the URL-safe part of a student join link.
 * "Spanish 2 — Period 3!" -> "spanish-2-period-3"
 */
export function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
