// بيانات مساق «موسوعة تكنولوجيا التعليم» داخل مِراس.
// الوحدات العشر هي نفسها وحدات صفحة المراجعة (public/encyclopedia/review)،
// وكل وحدة تُربط بفصلها في الموسوعة المرئية وبمحاضراتها في العرض التقديمي.
import slidesData from "./slides.json";
import videosData from "./videos.json";

export const ENCYCLOPEDIA_TITLE = "موسوعة تكنولوجيا التعليم";
export const ENCYCLOPEDIA_AUTHORS = "د. أحمد الفيلكاوي · د. عبدالعزيز العنزي";
// صور الشرائح تُنشر مع الموقع (public/encyclopedia/slides). المقاطع أثقل من أن
// تُحفظ في المستودع، فتبقى في حاوية مِراس الخاصة ويبثّها الخادم برمز وسائط.
export const ENCYCLOPEDIA_SLIDES = "/encyclopedia/slides";
export const ENCYCLOPEDIA_REVIEW_URL = "/encyclopedia/review/index.html";
export const ENCYCLOPEDIA_LIVING_URL = "https://dr-alfailakawi.com/living/";

export type EncyclopediaUnit = {
  n: number;
  color: string;
  title: string;
  page?: number;
  /** الباب والفصل المقابلان في الموسوعة المرئية (قناة الشروحات). */
  door?: number;
  chapter?: number;
  chapterTitle?: string;
  /** عبارة البحث عن لحظات الشرح داخل كلام الفيديوهات. */
  query: string;
  /** محطة إثرائية: شرائح وفيديو فقط، بلا مراجعة ولا اختبار. */
  bonus?: boolean;
};

export const UNITS: EncyclopediaUnit[] = [
  { n: 1, color: "#f4a259", title: "المفاهيم الأساسية", page: 27, door: 1, chapter: 1, chapterTitle: "المفاهيم الأساسية في تكنولوجيا التعليم", query: "مفهوم تكنولوجيا التعليم" },
  { n: 2, color: "#e9c46a", title: "تاريخ الفصول التكنولوجية", page: 66, door: 1, chapter: 2, chapterTitle: "نظرة تاريخية في تكنولوجيا التعليم", query: "تاريخ تكنولوجيا التعليم" },
  { n: 3, color: "#ff5d73", title: "عناصر الاتصال التعليمي", page: 108, door: 1, chapter: 3, chapterTitle: "التعليم ونظرية الاتصال التعليمي", query: "عناصر الاتصال التعليمي" },
  { n: 4, color: "#c77dff", title: "الألوان", query: "الألوان في التعليم" },
  { n: 5, color: "#4cc9f0", title: "الوسائل التعليمية", page: 102, door: 3, chapter: 3, chapterTitle: "تكنولوجيا الوسائل التعليمية", query: "الوسائل التعليمية" },
  { n: 6, color: "#ffb000", title: "الألعاب التعليمية", page: 312, door: 2, chapter: 4, chapterTitle: "استراتيجيات التعليم بمساعدة الحاسب الآلي", query: "الألعاب التعليمية" },
  { n: 7, color: "#2ec4b6", title: "التلعيب واللوعبة في التعليم", page: 319, query: "التلعيب" },
  { n: 8, color: "#5b8cff", title: "الكمبيوتر", page: 224, door: 2, chapter: 3, chapterTitle: "الحاسوب التعليمي", query: "الحاسوب التعليمي" },
  { n: 9, color: "#f15bb5", title: "التعليم الإلكتروني", page: 240, door: 2, chapter: 5, chapterTitle: "التعليم الإلكتروني والتعليم عن بُعد", query: "التعليم الإلكتروني" },
  { n: 10, color: "#06d6a0", title: "الشبكات الاجتماعية", page: 340, door: 3, chapter: 5, chapterTitle: "نماذج الشبكة العنكبوتية في التعليم", query: "الشبكات الاجتماعية" },
  { n: 11, color: "#9aa7c7", title: "آفاق التقنية", door: 3, chapter: 2, chapterTitle: "العالم الافتراضي", query: "الواقع الافتراضي", bonus: true },
];

export const CORE_UNITS = UNITS.filter((unit) => !unit.bonus);

export type EncyclopediaLecture = { id: number; unit: number; title: string; slides: number[] };
export type EncyclopediaSlide = { t?: string; v?: string };

const LECTURES = (slidesData as { lectures: EncyclopediaLecture[] }).lectures;
const SLIDES = (slidesData as unknown as { slides: Record<string, EncyclopediaSlide> }).slides;
// المحاضرة الثانية تجمع «معنى التكنولوجيا» وتاريخها، فتخدم الوحدتين الأولى والثانية.
const EXTRA_LECTURES: Record<number, number[]> = { 2: [2] };

export function lecturesForUnit(unit: number): EncyclopediaLecture[] {
  const extra = EXTRA_LECTURES[unit] || [];
  return LECTURES.filter((lecture) => lecture.unit === unit || extra.includes(lecture.id));
}

export function lectureById(id: number) {
  return LECTURES.find((lecture) => lecture.id === id) || null;
}

export function slideInfo(index: number): EncyclopediaSlide {
  return SLIDES[String(index)] || {};
}

export const slideImage = (index: number) =>
  `${ENCYCLOPEDIA_SLIDES}/${String(index).padStart(3, "0")}.webp`;
// Firebase Hosting يحذف ترويسة Range قبل أن تصل إلى Cloud Run، فيستلم المتصفح
// قطعة لم يطلبها. Chrome يتسامح، أما WebKit (Safari وتطبيق iPhone) فيتوقف عن
// التشغيل. لذلك تُطلب المقاطع من خادم Cloud Run مباشرة على النطاق الحي.
const ENCYCLOPEDIA_MEDIA_ORIGIN = "https://miras-api-538577909672.us-central1.run.app";
const mediaOrigin = () =>
  typeof window !== "undefined" && /(^|\.)(mirasedu\.web\.app|meras-320eb\.firebaseapp\.com)$/.test(window.location.hostname)
    ? ENCYCLOPEDIA_MEDIA_ORIGIN
    : "";
export const slideVideo = (media: string, token: string) =>
  `${mediaOrigin()}/api/encyclopedia-media/v/${media}.mp4?token=${encodeURIComponent(token)}`;

export type EncyclopediaVideo = { id: string; d: number; c: number; n: number; p: number };
const VIDEOS = videosData as EncyclopediaVideo[];

export function videosForUnit(unit: EncyclopediaUnit): EncyclopediaVideo[] {
  if (!unit.door || !unit.chapter) return [];
  return VIDEOS.filter((video) => video.d === unit.door && video.c === unit.chapter);
}

export const videoThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
export const videoEmbed = (id: string, start = 0) =>
  `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1${start > 0 ? `&start=${Math.floor(start)}` : ""}`;

const DOOR_ORDINALS = ["", "الأول", "الثاني", "الثالث", "الرابع", "الخامس"];
const CHAPTER_ORDINALS = ["", "الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"];
export function videoLabel(video: { d?: number; c?: number; n?: number }) {
  const parts: string[] = [];
  if (video.d) parts.push(`الباب ${DOOR_ORDINALS[video.d] || video.d}`);
  if (video.c) parts.push(`الفصل ${CHAPTER_ORDINALS[video.c] || video.c}`);
  if (video.n) parts.push(`المقطع ${video.n}`);
  return parts.join(" · ");
}

/** توحيد النص العربي للبحث: بلا تشكيل، وبتوحيد الألف والتاء المربوطة والياء. */
export function normalizeArabic(value: string) {
  return String(value || "")
    .toLowerCase()
    .replace(/[ً-ْـ]/g, "")
    .replace(/[إأآا]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}

export type SlideHit = { lecture: EncyclopediaLecture; position: number; slide: number; text: string };

let slideIndex: { lecture: EncyclopediaLecture; position: number; slide: number; text: string; norm: string }[] | null = null;
export function searchSlides(query: string, limit = 12): SlideHit[] {
  const tokens = normalizeArabic(query).split(" ").filter((token) => token.length >= 2);
  if (!tokens.length) return [];
  if (!slideIndex) {
    slideIndex = [];
    for (const lecture of LECTURES) {
      lecture.slides.forEach((slide, position) => {
        const text = SLIDES[String(slide)]?.t;
        if (text) slideIndex!.push({ lecture, position, slide, text, norm: normalizeArabic(text) });
      });
    }
  }
  const hits: (SlideHit & { score: number })[] = [];
  for (const entry of slideIndex) {
    let score = 0;
    for (const token of tokens) {
      if (!entry.norm.includes(token)) { score = 0; break; }
      score += token.length;
    }
    if (score) hits.push({ ...entry, score: score - entry.norm.length / 400 });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function formatClock(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// ─────────────── التقدّم ───────────────
// صفحة المراجعة تحفظ حالتها في localStorage['itq'] (وحدات مُراجَعة، أخطاء، آخر
// محاولة). مِراس يضيف حالته الخاصة (موضع الشرائح، ما شوهد) في مفتاح مستقل حتى
// لا يكتب الطرفان فوق بعضهما، ثم يدمجهما عند الحفظ في حساب الطالب.
export const REVIEW_STORE_KEY = "itq";
export const MIRAS_STORE_KEY = "itq_miras";

export type MirasProgress = {
  slides?: Record<string, number>;
  watched?: Record<string, 1>;
  last?: { unit: number; at: string };
};
export type ReviewStore = Record<string, any>;

export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* التخزين ممتلئ أو محجوب: التقدّم يبقى في الذاكرة ويُحفظ في الخادم. */
  }
}

export function unitsDone(store: ReviewStore) {
  return CORE_UNITS.filter((unit) => store[`u${unit.n}`]).length;
}

export function mistakesCount(store: ReviewStore) {
  return store.miss && typeof store.miss === "object" ? Object.keys(store.miss).length : 0;
}

export function daysUntil(dateText?: string) {
  if (!dateText || !/^\d{4}-\d{2}-\d{2}$/.test(dateText)) return null;
  const target = new Date(`${dateText}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}
