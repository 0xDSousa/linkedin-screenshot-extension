const MAX_SLUG_LENGTH = 40;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatTimestamp(date: Date): string {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  const seconds = pad2(date.getSeconds());
  return `${year}-${month}-${day}-${hours}${minutes}${seconds}`;
}

export function slugifyAuthor(author: string | null | undefined): string {
  if (!author) return "post";
  const normalized = author
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, "");
  return normalized || "post";
}

export function buildScreenshotFilename(
  author: string | null | undefined,
  date: Date = new Date()
): string {
  const slug = slugifyAuthor(author);
  const timestamp = formatTimestamp(date);
  return `linkedin-${slug}-${timestamp}.png`;
}
