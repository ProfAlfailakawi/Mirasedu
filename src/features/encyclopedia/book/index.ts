// البحث في متن الموسوعة من الواجهة. الفهرس (936 مقطعاً + محاور الكتاب + معجم
// التخصص) على GitHub Pages المجاني، يُحمَّل مرة واحدة عند أول بحث ويخزّنه المتصفح،
// ويجري البحث في عامل خلفي داخل جهاز الطالب: لا خادم ولا تكلفة.
import type { BookHit } from "./engine";

export type { BookHit } from "./engine";

export const ENCYCLOPEDIA_BOOK_INDEX_URL = "https://profalfailakawi.github.io/miras-encyclopedia/book/v1/encyclopedia.json";

export type BookAnswer = {
  hits: BookHit[];
  understanding: { interpretation: string; suggestions: string[] };
};

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (answer: BookAnswer) => void; reject: (error: Error) => void }>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: "ency-book-search" });
    worker.onmessage = (event: MessageEvent<{ id: number; error?: string; stale?: boolean } & BookAnswer>) => {
      const entry = pending.get(event.data.id);
      if (!entry) return;
      pending.delete(event.data.id);
      if (event.data.stale) return; // حلّ محلّه سؤال أحدث؛ الواجهة تنتظر ذاك.
      if (event.data.error) entry.reject(new Error(event.data.error));
      else entry.resolve({ hits: event.data.hits, understanding: event.data.understanding });
    };
    worker.onerror = () => {
      for (const entry of pending.values()) entry.reject(new Error("book search worker"));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

/** يُستدعى عند فتح الموسوعة: يجلب الفهرس ويسخّن المحرّك في الخلفية قبل أول سؤال. */
export function warmBookSearch() {
  try {
    getWorker().postMessage({ id: 0, query: "", url: ENCYCLOPEDIA_BOOK_INDEX_URL, warm: true });
  } catch {
    /* بيئة بلا عوامل خلفية: يبقى التحميل عند أول بحث. */
  }
}

export function askBook(query: string, options: { section?: string; limit?: number } = {}): Promise<BookAnswer> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, query, section: options.section, limit: options.limit, url: ENCYCLOPEDIA_BOOK_INDEX_URL });
  });
}
