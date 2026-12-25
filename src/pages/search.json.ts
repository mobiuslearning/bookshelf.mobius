import type { APIRoute } from "astro";
import {
  getBooks,
  getChapters,
  readHref,
  chapterSlug,
  coverFor,
} from "../lib/library";
import { categoryMap } from "../data/site";

function extractHeadings(body = ""): string[] {
  const matches = body.matchAll(/^#{2,3}\s+(.+)$/gm);
  const out: string[] = [];
  for (const m of matches) {
    const clean = m[1].replace(/[*_`\[\]()]/g, "").trim();
    if (clean) out.push(clean);
  }
  return out;
}

function stripMarkdown(body = ""): string {
  return body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/[*_~|>-]{2,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const GET: APIRoute = async () => {
  const books = await getBooks();
  const chapters = await getChapters();
  const bookMap = new Map(books.map((book) => [book.data.slug, book]));

  const bookItems = books.map((book) => ({
    type: "book" as const,
    title: book.data.title,
    author: book.data.author,
    category: book.data.category,
    categoryLabel: categoryMap[book.data.category].label,
    description: book.data.description,
    tags: book.data.tags,
    href: `/book/${book.data.slug}`,
    cover: coverFor(book),
    order: book.data.order,
  }));

  const chapterItems = chapters
    .map((chapter) => {
      const book = bookMap.get(chapter.data.book);
      if (!book) return null;
      const body = chapter.body ?? "";
      return {
        type: "chapter" as const,
        title: chapter.data.title,
        author: book.data.author,
        category: book.data.category,
        categoryLabel: categoryMap[book.data.category].label,
        summary: chapter.data.summary ?? "",
        headings: extractHeadings(body),
        content: stripMarkdown(body).slice(0, 2400),
        bookTitle: book.data.title,
        href: readHref(book, chapter),
        order: chapter.data.order,
        chapter: chapterSlug(chapter),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return new Response(JSON.stringify([...bookItems, ...chapterItems]), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
};
