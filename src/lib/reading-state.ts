/**
 * Client-side localStorage store for reading progress, dog-ear bookmarks,
 * and saved text excerpts. 100% local and private — no backend required.
 */

export interface ReadingEntry {
  bookSlug: string;
  bookTitle: string;
  author: string;
  cover?: string;
  format: "markdown" | "pdf";
  href: string;
  chapterSlug?: string;
  chapterTitle?: string;
  chapterIndex?: number;
  totalChapters?: number;
  scrollRatio?: number;
  pdfPage?: number;
  pdfTotalPages?: number;
  completedChapters?: string[];
  updatedAt: number;
}

export interface BookmarkItem {
  id: string;
  bookSlug: string;
  bookTitle: string;
  author: string;
  chapterSlug?: string;
  chapterTitle: string;
  href: string;
  scrollRatio?: number;
  createdAt: number;
}

export interface ExcerptItem {
  id: string;
  bookSlug: string;
  bookTitle: string;
  author: string;
  chapterTitle: string;
  href: string;
  text: string;
  createdAt: number;
}

export interface ReadingStore {
  progress: Record<string, ReadingEntry>;
  bookmarks: BookmarkItem[];
  excerpts: ExcerptItem[];
}

const STORAGE_KEY = "wooden-shelf-reading-v1";
export const STATE_EVENT = "wooden-shelf:state-change";

const emptyStore = (): ReadingStore => ({
  progress: {},
  bookmarks: [],
  excerpts: [],
});

export function loadStore(): ReadingStore {
  if (typeof window === "undefined") return emptyStore();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<ReadingStore>;
    return {
      progress: parsed.progress && typeof parsed.progress === "object" ? parsed.progress : {},
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
      excerpts: Array.isArray(parsed.excerpts) ? parsed.excerpts : [],
    };
  } catch {
    return emptyStore();
  }
}

export function saveStore(store: ReadingStore): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    window.dispatchEvent(new CustomEvent(STATE_EVENT, { detail: store }));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function recordReadingProgress(
  entry: Omit<ReadingEntry, "updatedAt" | "completedChapters"> & {
    markCompleted?: boolean;
  },
): ReadingStore {
  const store = loadStore();
  const prev = store.progress[entry.bookSlug];
  const completed = new Set<string>(prev?.completedChapters ?? []);
  if (entry.markCompleted && entry.chapterSlug) {
    completed.add(entry.chapterSlug);
  }
  const { markCompleted: _mark, ...rest } = entry;
  store.progress[entry.bookSlug] = {
    ...prev,
    ...rest,
    completedChapters: Array.from(completed),
    updatedAt: Date.now(),
  };
  saveStore(store);
  return store;
}

export function getBookProgress(bookSlug: string): ReadingEntry | undefined {
  return loadStore().progress[bookSlug];
}

export function getRecentReadings(limit = 6): ReadingEntry[] {
  const store = loadStore();
  return Object.values(store.progress)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, limit);
}

export function getBookPercent(entry?: ReadingEntry): number {
  if (!entry) return 0;
  if (entry.format === "pdf" && entry.pdfTotalPages && entry.pdfTotalPages > 0) {
    return Math.min(100, Math.round(((entry.pdfPage ?? 1) / entry.pdfTotalPages) * 100));
  }
  const total = entry.totalChapters ?? 1;
  if (total <= 1) {
    return Math.min(100, Math.round((entry.scrollRatio ?? 0) * 100));
  }
  const completedCount = entry.completedChapters?.length ?? 0;
  const currentFrac = entry.chapterSlug && entry.completedChapters?.includes(entry.chapterSlug)
    ? 0
    : entry.scrollRatio ?? 0;
  return Math.min(100, Math.round(((completedCount + currentFrac) / total) * 100));
}

export function isBookmarked(bookSlug: string, chapterSlug?: string): boolean {
  const store = loadStore();
  return store.bookmarks.some(
    (b) => b.bookSlug === bookSlug && (b.chapterSlug ?? "") === (chapterSlug ?? ""),
  );
}

export function toggleBookmark(
  item: Omit<BookmarkItem, "id" | "createdAt">,
): { active: boolean; store: ReadingStore } {
  const store = loadStore();
  const idx = store.bookmarks.findIndex(
    (b) => b.bookSlug === item.bookSlug && (b.chapterSlug ?? "") === (item.chapterSlug ?? ""),
  );
  let active: boolean;
  if (idx >= 0) {
    store.bookmarks.splice(idx, 1);
    active = false;
  } else {
    store.bookmarks.unshift({
      ...item,
      id: `${item.bookSlug}:${item.chapterSlug ?? "pdf"}:${Date.now()}`,
      createdAt: Date.now(),
    });
    active = true;
  }
  saveStore(store);
  return { active, store };
}

export function removeBookmark(id: string): ReadingStore {
  const store = loadStore();
  store.bookmarks = store.bookmarks.filter((b) => b.id !== id);
  saveStore(store);
  return store;
}

export function addExcerpt(
  item: Omit<ExcerptItem, "id" | "createdAt">,
): { added: boolean; store: ReadingStore } {
  const store = loadStore();
  const cleanText = item.text.trim().replace(/\s+/g, " ");
  if (!cleanText) return { added: false, store };
  const duplicate = store.excerpts.some(
    (e) => e.bookSlug === item.bookSlug && e.text === cleanText,
  );
  if (duplicate) return { added: false, store };
  store.excerpts.unshift({
    ...item,
    text: cleanText,
    id: `ex:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
  });
  saveStore(store);
  return { added: true, store };
}

export function removeExcerpt(id: string): ReadingStore {
  const store = loadStore();
  store.excerpts = store.excerpts.filter((e) => e.id !== id);
  saveStore(store);
  return store;
}

export function exportNotesMarkdown(): string {
  const store = loadStore();
  const lines: string[] = [
    "# 木间书斋 · 书签与摘录",
    "",
    `> 导出时间：${new Date().toLocaleString("zh-CN")}`,
    "",
  ];

  if (store.excerpts.length > 0) {
    lines.push("## 书摘金句", "");
    for (const ex of store.excerpts) {
      lines.push(`> ${ex.text}`);
      lines.push(`> ——《${ex.bookTitle}》· ${ex.chapterTitle}（${ex.author}）`);
      lines.push("");
    }
  }

  if (store.bookmarks.length > 0) {
    lines.push("## 折角书签", "");
    for (const bm of store.bookmarks) {
      const pct = bm.scrollRatio ? `（约 ${Math.round(bm.scrollRatio * 100)}%）` : "";
      lines.push(`- 《${bm.bookTitle}》 · ${bm.chapterTitle}${pct} — ${bm.href}`);
    }
    lines.push("");
  }

  const recent = getRecentReadings(10);
  if (recent.length > 0) {
    lines.push("## 阅读足迹", "");
    for (const r of recent) {
      const pct = getBookPercent(r);
      const detail =
        r.format === "pdf"
          ? `第 ${r.pdfPage ?? 1} / ${r.pdfTotalPages ?? "?"} 页`
          : r.chapterTitle ?? "已翻开";
      lines.push(`- 《${r.bookTitle}》 · ${detail}（${pct}%）`);
    }
    lines.push("");
  }

  return lines.join("\n");
}
