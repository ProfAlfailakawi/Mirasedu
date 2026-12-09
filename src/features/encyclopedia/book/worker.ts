// عامل خلفي للبحث في متن الموسوعة: الفهرس والمعجم والتقييم كلها هنا، فلا تتجمد
// الواجهة على الجوال أثناء مطابقة 936 مقطعاً.
import type { BookIndex } from "./engine";

type Request = { id: number; query: string; section?: string; limit?: number; url: string; warm?: boolean };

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
        const index = { book: data.book, passages: data.passages };
        // تسخين: بحث أول يبني فهرس المعجم وجذور المقاطع الـ936 مرة واحدة، فيأتي
        // أول سؤال حقيقي من الطالب بسرعة الأسئلة التالية.
        engine.searchBook(index, "تكنولوجيا التعليم");
        return { engine, index };
      })
      .catch((error) => {
        ready = null;
        throw error;
      });
  }
  return ready;
}

let latest = 0;

self.onmessage = async (event: MessageEvent<Request>) => {
  const { id, query, section, limit, url, warm } = event.data;
  if (!warm) latest = id;
  try {
    const { engine, index } = await load(url);
    if (warm) return;
    // الطالب يكتب بسرعة: لا نحسب سؤالاً حلّ محلّه سؤال أحدث في الطابور.
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (id !== latest) {
      (self as any).postMessage({ id, hits: [], understanding: { interpretation: "", suggestions: [] }, stale: true });
      return;
    }
    const hits = engine.searchBook(index, query, { section, limit });
    const understanding = engine.understandQuestion(query);
    (self as any).postMessage({ id, hits, understanding });
  } catch (error) {
    (self as any).postMessage({ id, error: String((error as Error)?.message || error) });
  }
};
