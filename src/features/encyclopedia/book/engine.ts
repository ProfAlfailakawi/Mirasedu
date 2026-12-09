// البحث الذكي في متن «موسوعة تكنولوجيا التعليم» — منقول من موقع المؤلف
// (src/lib/book-quotes.ts و src/lib/book-knowledge.ts)، مقصوراً على الموسوعة.
// يعمل كله في جهاز الطالب على فهرس محمَّل من GitHub Pages، فلا يكلّف الخادم شيئاً.
import { buildSmartQueryPlan, extendSmartQueryPlan, scoreSmartFields } from "./smartSearch";

export type BookPassage = { id: string; text: string; page: number; section: string; conceptTitle?: string };
export type BookConcept = { id: string; title: string; pageStart: number; pageEnd: number; keywords: string[]; summary: string; question: string };
export type BookRecord = { slug: string; title: string; role: string; topTerms: string[]; concepts: BookConcept[] };
export type BookIndex = { book: BookRecord; passages: BookPassage[] };

export type BookHit = {
  id: string;
  kind: "concept" | "passage";
  text: string;
  page: number;
  section: string;
  score: number;
};

/** «الفصل الثالث: الحاسوب التعليمي» ← «الحاسوب التعليمي». */
export const chapterOf = (section: string) => section.replace(/^[^:]*:\s*/u, "").trim();

const SKIP_CONCEPT = /^(?:مقدمة|الخاتمة|قائمة المراجع)|الدراسات السابقة/u;

function bestConcept(index: BookIndex, query: string) {
  const plan = buildSmartQueryPlan(query);
  let best: { concept: BookConcept; score: number } | null = null;
  for (const concept of index.book.concepts.filter((item) => !SKIP_CONCEPT.test(item.title))) {
    const score = scoreSmartFields(plan, [
      { value: concept.title, weight: 6.5, phraseWeight: 1.8, exactWeight: 2 },
      { value: concept.keywords.join(" "), weight: 3.5 },
      { value: concept.question, weight: 2.6 },
      { value: concept.summary, weight: 2.2 },
      { value: index.book.title, weight: 0.3 },
      { value: index.book.topTerms.join(" "), weight: 0.25 },
    ]);
    if (!best || score > best.score) best = { concept, score };
  }
  return best;
}

/** فهم السؤال كما يفهمه موقع المؤلف: تفسير مختصر وصيغ مقترحة أدق. */
export function understandQuestion(query: string) {
  const plan = buildSmartQueryPlan(query);
  return { interpretation: plan.interpretation as string, suggestions: (plan.suggestions as string[]).slice(0, 3) };
}

/**
 * أقرب ما في متن الموسوعة إلى سؤال الطالب: المحور المفهرس أولاً ثم المقاطع
 * الموثّقة بصفحاتها. `section` يحصر البحث في فصل واحد («اسأل هذا الفصل»).
 */
export function searchBook(index: BookIndex, query: string, options: { limit?: number; section?: string } = {}): BookHit[] {
  const limit = options.limit ?? 8;
  const plan = buildSmartQueryPlan(query);
  if (!plan.directRoots.length && !plan.semanticRoots.length) return [];
  const scope = options.section ? index.passages.filter((passage) => chapterOf(passage.section) === options.section) : index.passages;
  const selected = bestConcept(index, query);
  const conceptPlan = selected && selected.score > 12
    ? extendSmartQueryPlan(plan, `${selected.concept.title} ${selected.concept.keywords.join(" ")} ${selected.concept.summary} ${selected.concept.question}`)
    : null;

  const hits: BookHit[] = [];
  for (const passage of scope) {
    let score = scoreSmartFields(plan, [
      { value: passage.text, weight: 1.75, phraseWeight: 1.08 },
      { value: passage.conceptTitle, weight: 5.2, phraseWeight: 1.65, exactWeight: 1.7 },
      { value: passage.section, weight: 4.2, phraseWeight: 1.45 },
      { value: index.book.title, weight: 1.25 },
    ]);
    if (conceptPlan && selected) {
      score += scoreSmartFields(conceptPlan, [
        { value: passage.text, weight: 0.48 },
        { value: passage.conceptTitle, weight: 1.45 },
        { value: passage.section, weight: 1.2 },
      ]);
      const distance = Math.abs(Number(passage.page || 0) - selected.concept.pageStart);
      if (distance <= 12) score += Math.max(0, 10 - distance * 0.65);
    }
    if (score > 9) hits.push({ id: passage.id, kind: "passage", text: passage.text, page: passage.page, section: passage.section, score });
  }

  const conceptInScope = !options.section || (selected && chapterOf(selected.concept.title) === options.section);
  if (selected && selected.score > 18 && conceptInScope) {
    hits.push({
      id: `concept-${selected.concept.id}`,
      kind: "concept",
      text: selected.concept.summary || selected.concept.question,
      page: selected.concept.pageStart,
      section: selected.concept.title,
      score: selected.score + 72,
    });
  }

  const seen = new Set<string>();
  return hits
    .sort((left, right) => right.score - left.score || left.page - right.page)
    .filter((hit) => (seen.has(hit.id) ? false : (seen.add(hit.id), true)))
    .slice(0, limit);
}
