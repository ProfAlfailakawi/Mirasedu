// عامل خلفي للبحث في متن الموسوعة: الفهرس والمعجم والتقييم كلها هنا، فلا تتجمد
// الواجهة على الجوال أثناء مطابقة 936 مقطعاً.
import type { BookIndex } from "./engine";

type Request = { id: number; query: string; section?: string; limit?: number; url: string };

let ready: Promise<{ engine: typeof import("./engine"); index: BookIndex }> | null = null;

function load(url: string) {
  if (!ready) {
    ready = fetch(url, { cache: "force-cache" })
      .then((response) => {
        if (!response.ok) throw new Error(`book index ${response.status}`);
        return response.json();
      })
      .then(async (data: BookIndex & { glossary: unknown[] }) => {
        if (!Array.isArray(data?.passages) || !data.book) throw new Error("book index shape");
        // المعجم يُقرأ لحظة تقييم الوحدة؛ يجب أن يكون حاضراً قبل استيرادها.
        (globalThis as any).__mirasEncyGlossary = Array.isArray(data.glossary) ? data.glossary : [];
        const engine = await import("./engine");
        return { engine, index: { book: data.book, passages: data.passages } };
      })
      .catch((error) => {
        ready = null;
        throw error;
      });
  }
  return ready;
}

self.onmessage = async (event: MessageEvent<Request>) => {
  const { id, query, section, limit, url } = event.data;
  try {
    const { engine, index } = await load(url);
    const hits = engine.searchBook(index, query, { section, limit });
    const understanding = engine.understandQuestion(query);
    (self as any).postMessage({ id, hits, understanding });
  } catch (error) {
    (self as any).postMessage({ id, error: String((error as Error)?.message || error) });
  }
};
