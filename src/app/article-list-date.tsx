import type { WrittenDate } from "@/core/markup/parse";

const two = (n: number) => String(n).padStart(2, "0");

export function ArticleListDate({ publishedAt, writtenDate }: { publishedAt: Date | null; writtenDate?: WrittenDate }) {
  if (writtenDate) return <time dateTime={writtenDate.dateTime}>写于 {writtenDate.label}</time>;
  if (!publishedAt) return null;

  const date = new Date(publishedAt);
  const parts = [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())];
  return <time dateTime={parts.join("-")}>{parts.join(".")}</time>;
}
