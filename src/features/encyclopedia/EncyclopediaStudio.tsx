// مساق «موسوعة تكنولوجيا التعليم» — واجهة الطالب.
// فكرة العرض: خريطة مترو للمقرر. كل وحدة محطة بلونها، والشاشة تأخذ لون المحطة
// عند دخولها. كل شاشة تعرض شيئاً واحداً فقط: المسار، أو المحطة، أو شريحة، أو
// فيديو — بلا لوحات جانبية ولا زحام.
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import {
  CORE_UNITS,
  ENCYCLOPEDIA_LIVING_BROWSER_URL,
  ENCYCLOPEDIA_LIVING_URL,
  ENCYCLOPEDIA_REVIEW_URL,
  ENCYCLOPEDIA_TITLE,
  MIRAS_STORE_KEY,
  REVIEW_STORE_KEY,
  UNITS,
  daysUntil,
  formatClock,
  lectureById,
  lecturesForUnit,
  mistakesCount,
  normalizeArabic,
  readJson,
  searchSlides,
  slideImage,
  slideInfo,
  unitsDone,
  videoEmbed,
  videoLabel,
  videoThumb,
  videosForUnit,
  writeJson,
  type EncyclopediaLecture,
  type EncyclopediaUnit,
  type MirasProgress,
  type ReviewStore,
} from "./data";
import { askBook, warmBookSearch, type BookHit } from "./book";
import "./encyclopedia.css";

type Moment = {
  videoId: string;
  startSeconds: number;
  excerpt: string;
  doorNumber: number;
  chapterNumber: number;
  videoNumber: number;
};

type Screen =
  | { k: "home" }
  | { k: "unit"; n: number }
  | { k: "watch"; n: number; play?: { id: string; start: number } }
  | { k: "slides"; n: number; lecture: number; at?: number }
  | { k: "review"; hash: string; title: string; n?: number }
  | { k: "ar"; n: number }
  | { k: "living"; n: number }
  | { k: "search"; n?: number };

export type EncyclopediaStudioProps = {
  studentId: string;
  headers: () => Record<string, string>;
  initialProgress: Record<string, any>;
  examDate?: string;
  theme: "light" | "dark";
  onClose: () => void;
  onProgress?: (store: ReviewStore) => void;
};

const Icon = ({ d, size = 22 }: { d: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const I = {
  close: "M6 6l12 12M18 6L6 18",
  back: "M9 6l6 6-6 6",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  play: "M8 5.5v13l11-6.5z",
  slides: "M3 5h18v11H3zM8 20h8M12 16v4",
  map: "M12 3v4M12 17v4M5 12H3M21 12h-2M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z",
  ar: "M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M12 8l4 2.2v4.6L12 17l-4-2.2v-4.6z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  redo: "M4 12a8 8 0 1 0 2.6-5.9M4 4v4h4",
  expand: "M4 9V4h5M20 15v5h-5M20 9V4h-5M4 15v5h5",
  book: "M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2zM4 20a2 2 0 0 0 2 2h13v-4M9 8h6M9 11h4",
};

/** «الفصل الثالث: الحاسوب التعليمي» ← «الحاسوب التعليمي». */
const chapterOf = (section: string) => section.replace(/^[^:]*:\s*/u, "").trim();
const unitForSection = (section: string) => {
  const chapter = chapterOf(section);
  return UNITS.find((item) => item.chapterTitle === chapter) || null;
};

/** منحنى ناعم يمرّ بكل المحطات (Catmull-Rom → Bézier). */
function smoothPath(points: [number, number][]) {
  if (points.length < 2) return "";
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0]} ${p2[1]}`;
  }
  return d;
}

function useWide(ref: RefObject<HTMLElement | null>) {
  const [wide, setWide] = useState(() => (typeof window === "undefined" ? true : window.innerWidth >= 760));
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width || 0;
      if (width) setWide(width >= 700);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return wide;
}

/* ───────────────────────────── المسار ───────────────────────────── */
function MetroMap({ store, currentUnit, onOpen }: { store: ReviewStore; currentUnit: number; onOpen: (n: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const wide = useWide(ref);
  const layout = useMemo(() => {
    if (wide) {
      // صفّان: ست محطات من اليمين إلى اليسار ثم خمس عائدة — كخط مترو ينعطف.
      const top = [0, 1, 2, 3, 4, 5].map((i) => [902 - i * 161, 92 + (i % 2 ? -26 : 14)] as [number, number]);
      const bottom = [0, 1, 2, 3, 4].map((i) => [178 + i * 161, 292 + (i % 2 ? 22 : -14)] as [number, number]);
      return { w: 1000, h: 400, points: [...top, ...bottom] };
    }
    const points = UNITS.map((_, i) => [i % 2 ? 96 : 264, 62 + i * 104] as [number, number]);
    return { w: 360, h: 62 + (UNITS.length - 1) * 104 + 78, points };
  }, [wide]);
  const path = useMemo(() => smoothPath(layout.points), [layout]);
  const lastDone = CORE_UNITS.reduce((acc, unit, index) => (store[`u${unit.n}`] ? index : acc), -1);
  const fraction = lastDone < 0 ? 0 : lastDone / (UNITS.length - 1);

  return (
    <div ref={ref} className={`ency-map ${wide ? "is-wide" : "is-tall"}`} style={{ aspectRatio: `${layout.w} / ${layout.h}` }}>
      <svg viewBox={`0 0 ${layout.w} ${layout.h}`} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="ency-line" gradientUnits="userSpaceOnUse" x1={layout.points[0][0]} y1={layout.points[0][1]} x2={layout.points[layout.points.length - 1][0]} y2={layout.points[layout.points.length - 1][1]}>
            {UNITS.map((unit, i) => (
              <stop key={unit.n} offset={i / (UNITS.length - 1)} stopColor={unit.color} />
            ))}
          </linearGradient>
        </defs>
        <path d={path} className="ency-map-track" vectorEffect="non-scaling-stroke" />
        <path d={path} className="ency-map-progress" pathLength={1} strokeDasharray={`${fraction} 1`} stroke="url(#ency-line)" vectorEffect="non-scaling-stroke" />
      </svg>
      {UNITS.map((unit, i) => {
        const [x, y] = layout.points[i];
        const done = Boolean(store[`u${unit.n}`]);
        return (
          <button
            key={unit.n}
            type="button"
            className={`ency-station${done ? " is-done" : ""}${unit.n === currentUnit ? " is-current" : ""}${unit.bonus ? " is-bonus" : ""}`}
            style={{ insetInlineStart: "auto", left: `${(x / layout.w) * 100}%`, top: `${(y / layout.h) * 100}%`, ["--u" as any]: unit.color, ["--i" as any]: i }}
            onClick={() => onOpen(unit.n)}
            aria-label={`${unit.bonus ? "محطة إثرائية" : `الوحدة ${unit.n}`}: ${unit.title}${done ? " — راجعتها" : ""}`}
          >
            <span className="ency-station-dot">{done ? <Icon d={I.check} size={20} /> : unit.bonus ? "+" : unit.n}</span>
            <span className="ency-station-name">{unit.title}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ───────────────────────────── سينما الشرائح ───────────────────────────── */
function SlideCinema({ unit, lectures, lecture, startAt, onLecture, onPosition, onBack }: {
  unit: EncyclopediaUnit;
  lectures: EncyclopediaLecture[];
  lecture: EncyclopediaLecture;
  startAt: number;
  onLecture: (id: number) => void;
  onPosition: (lecture: number, position: number) => void;
  onBack: () => void;
}) {
  const total = lecture.slides.length;
  const [position, setPosition] = useState(() => Math.min(Math.max(0, startAt), total - 1));
  const [loaded, setLoaded] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const slide = lecture.slides[position];
  const info = slideInfo(slide);

  // يُعاد الموضع عند تبديل المحاضرة فقط؛ ربطه بـ startAt يعيد الطالب للخلف أثناء التقليب السريع.
  useEffect(() => { setPosition(Math.min(Math.max(0, startAt), total - 1)); }, [lecture.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setLoaded(false); onPosition(lecture.id, position); }, [lecture.id, position]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const next = lecture.slides[position + 1];
    if (next) { const img = new Image(); img.src = slideImage(next); }
  }, [lecture, position]);

  const go = useCallback((delta: number) => setPosition((p) => Math.min(total - 1, Math.max(0, p + delta))), [total]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // العرض عربي: السهم الأيسر يتقدّم والأيمن يعود، كتقليب صفحات كتاب عربي.
      if (event.key === "ArrowLeft" || event.key === " " || event.key === "PageDown") { event.preventDefault(); go(1); }
      else if (event.key === "ArrowRight" || event.key === "PageUp") { event.preventDefault(); go(-1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const fullscreen = () => {
    const node = stageRef.current as any;
    const doc = document as any;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) (doc.exitFullscreen || doc.webkitExitFullscreen)?.call(doc);
    else (node?.requestFullscreen || node?.webkitRequestFullscreen)?.call(node);
  };

  return (
    <div className="ency-cinema" ref={stageRef} style={{ ["--u" as any]: unit.color }}>
      <header className="ency-cinema-bar">
        <button type="button" className="ency-icon-btn" onClick={onBack} aria-label="العودة إلى المحطة"><Icon d={I.back} /></button>
        <div className="ency-cinema-title">
          <strong>{lecture.title}</strong>
          <span dir="ltr">{position + 1} / {total}</span>
        </div>
        <button type="button" className="ency-icon-btn" onClick={fullscreen} aria-label="ملء الشاشة"><Icon d={I.expand} size={19} /></button>
      </header>

      {lectures.length > 1 && (
        <div className="ency-cinema-lectures" role="tablist" aria-label="محاضرات الوحدة">
          {lectures.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={item.id === lecture.id} className={item.id === lecture.id ? "is-on" : ""} onClick={() => onLecture(item.id)}>{item.title}</button>
          ))}
        </div>
      )}

      <div
        className="ency-cinema-stage"
        onTouchStart={(event) => { const t = event.touches[0]; touch.current = { x: t.clientX, y: t.clientY }; }}
        onTouchEnd={(event) => {
          const start = touch.current; touch.current = null;
          if (!start) return;
          const t = event.changedTouches[0];
          const dx = t.clientX - start.x; const dy = t.clientY - start.y;
          if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.4) go(dx > 0 ? 1 : -1);
        }}
      >
        <div className="ency-cinema-frame">
          {!loaded && <span className="ency-cinema-loading" aria-hidden="true" />}
          <img key={slide} src={slideImage(slide)} alt={info.t || `الشريحة ${position + 1}`} onLoad={() => setLoaded(true)} className={loaded ? "is-in" : ""} draggable={false} />
        </div>
        <button type="button" className="ency-cinema-nav is-prev" onClick={() => go(-1)} disabled={position === 0} aria-label="الشريحة السابقة"><Icon d={I.back} /></button>
        <button type="button" className="ency-cinema-nav is-next" onClick={() => go(1)} disabled={position === total - 1} aria-label="الشريحة التالية"><Icon d={I.back} /></button>
      </div>

      <footer className="ency-cinema-foot">
        <div className="ency-scrub">
          <input type="range" min={0} max={total - 1} value={position} onChange={(event) => setPosition(Number(event.target.value))} aria-label="موضعك في العرض" style={{ ["--p" as any]: `${total > 1 ? (position / (total - 1)) * 100 : 0}%` }} />
        </div>
      </footer>
    </div>
  );
}

/* ───────────────────────────── الواجهة ───────────────────────────── */
export default function EncyclopediaStudio({ studentId, headers, initialProgress, examDate, theme, onClose, onProgress }: EncyclopediaStudioProps) {
  const [screen, setScreen] = useState<Screen>({ k: "home" });
  const [store, setStore] = useState<ReviewStore>(() => {
    const { m: _m, updatedAt: _u, ...review } = initialProgress || {};
    // حساب الطالب هو المرجع: ما في الخادم يغلب ما تركه مستخدم آخر على الجهاز.
    writeJson(REVIEW_STORE_KEY, review);
    return review;
  });
  const [extra, setExtra] = useState<MirasProgress>(() => {
    const value = (initialProgress?.m as MirasProgress) || {};
    writeJson(MIRAS_STORE_KEY, value);
    return value;
  });
  const extraRef = useRef(extra);
  extraRef.current = extra;
  const saveTimer = useRef<number | null>(null);

  const scheduleSave = useCallback(() => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const review = readJson<ReviewStore>(REVIEW_STORE_KEY, {});
      void fetch(`/api/students/${encodeURIComponent(studentId)}/encyclopedia`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify({ progress: { ...review, m: extraRef.current } }),
        keepalive: true,
      }).catch(() => undefined);
    }, 1400);
  }, [headers, studentId]);

  const patchExtra = useCallback((patch: (current: MirasProgress) => MirasProgress) => {
    setExtra((current) => {
      const next = patch(current);
      writeJson(MIRAS_STORE_KEY, next);
      extraRef.current = next;
      return next;
    });
    scheduleSave();
  }, [scheduleSave]);

  // صفحة المراجعة (داخل الإطار، من النطاق نفسه) تكتب في localStorage؛ حدث storage
  // يصلنا فنحدّث المسار ونحفظ في الخادم دون أي جسر خاص.
  useEffect(() => {
    const sync = () => {
      const next = readJson<ReviewStore>(REVIEW_STORE_KEY, {});
      setStore(next);
      onProgress?.(next);
      scheduleSave();
    };
    const onStorage = (event: StorageEvent) => { if (event.key === REVIEW_STORE_KEY) sync(); };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === "miras-encyclopedia-close") { sync(); setScreen((current) => (current.k === "review" && current.n ? { k: "unit", n: current.n } : { k: "home" })); }
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("message", onMessage);
    return () => { window.removeEventListener("storage", onStorage); window.removeEventListener("message", onMessage); };
  }, [onProgress, scheduleSave]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (!document.getElementById("ency-fonts")) {
      const link = document.createElement("link");
      link.id = "ency-fonts"; link.rel = "stylesheet"; link.href = "/encyclopedia/review/fonts.css";
      document.head.appendChild(link);
    }
    // تسخين البحث في نص الكتاب بعد أن تستقر الشاشة، كي يكون أول سؤال فورياً.
    const warm = window.setTimeout(warmBookSearch, 1200);
    return () => { document.body.style.overflow = previous; window.clearTimeout(warm); };
  }, []);

  const back = useCallback(() => {
    setScreen((current) => {
      if (current.k === "home") { onClose(); return current; }
      if (current.k === "search" && current.n) return { k: "unit", n: current.n };
      if (current.k === "unit" || current.k === "search") return { k: "home" };
      if (current.k === "living") return { k: "ar", n: current.n };
      if (current.k === "review") return current.n ? { k: "unit", n: current.n } : { k: "home" };
      return { k: "unit", n: (current as any).n };
    });
  }, [onClose]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") back(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back]);

  const openUnit = (n: number) => {
    patchExtra((current) => ({ ...current, last: { unit: n, at: new Date().toISOString() } }));
    setScreen({ k: "unit", n });
  };

  const done = unitsDone(store);
  const mistakes = mistakesCount(store);
  const nextUnit = CORE_UNITS.find((unit) => !store[`u${unit.n}`])?.n || CORE_UNITS[0].n;
  const resumeUnit = extra.last?.unit && UNITS.some((unit) => unit.n === extra.last!.unit) ? extra.last.unit : nextUnit;
  const examDays = daysUntil(examDate);
  const examWeek = examDays !== null && examDays >= 0 && examDays <= 7;
  const unit = "n" in screen && screen.n ? UNITS.find((item) => item.n === screen.n) || null : null;
  const livingInBrowser = (window as any).Capacitor?.getPlatform?.() === "android";
  const reviewSrc = (hash: string) => `${ENCYCLOPEDIA_REVIEW_URL}?embed=1&theme=${theme}#${hash}`;

  /* ── البحث ── */
  const [query, setQuery] = useState("");
  const [moments, setMoments] = useState<Moment[]>([]);
  const [momentsState, setMomentsState] = useState<"idle" | "loading" | "ready">("idle");
  const fetchMoments = useCallback((q: string, signal: AbortSignal) =>
    fetch(`/api/students/${encodeURIComponent(studentId)}/encyclopedia/search?${new URLSearchParams({ q })}`, { headers: headers(), signal })
      .then((response) => response.json())
      .then((data) => (Array.isArray(data?.moments) ? (data.moments as Moment[]) : [])), [headers, studentId]);

  useEffect(() => {
    if (screen.k !== "search") return;
    const clean = query.trim();
    if (clean.length < 2 || (screen.k === "search" && screen.n)) { setMoments([]); setMomentsState("idle"); return; }
    const controller = new AbortController();
    setMomentsState("loading");
    const timer = window.setTimeout(() => {
      fetchMoments(clean, controller.signal).then((list) => { setMoments(list); setMomentsState("ready"); }).catch(() => { if (!controller.signal.aborted) { setMoments([]); setMomentsState("ready"); } });
    }, 450);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [fetchMoments, query, screen]);

  /* ── البحث في نص الكتاب: عامل خلفي في جهاز الطالب على فهرس من GitHub Pages ── */
  const scopeUnit = screen.k === "search" && screen.n ? UNITS.find((item) => item.n === screen.n) || null : null;
  const scopeChapter = scopeUnit?.chapterTitle || "";
  const [bookHits, setBookHits] = useState<BookHit[]>([]);
  const [bookState, setBookState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [openHits, setOpenHits] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (screen.k !== "search") return;
    const clean = query.trim();
    if (clean.length < 2) { setBookHits([]); setBookState("idle"); return; }
    let live = true;
    setBookState("loading");
    const timer = window.setTimeout(() => {
      askBook(clean, { section: scopeChapter || undefined, limit: 8 })
        .then((answer) => { if (live) { setBookHits(answer.hits); setBookState("ready"); } })
        .catch(() => { if (live) { setBookHits([]); setBookState("error"); } });
    }, 120);
    return () => { live = false; window.clearTimeout(timer); };
  }, [query, scopeChapter, screen.k]);

  const slideHits = useMemo(() => (screen.k === "search" && !scopeChapter ? searchSlides(query) : []), [query, scopeChapter, screen.k]);
  const unitHits = useMemo(() => {
    const q = normalizeArabic(query);
    return q.length < 2 || scopeChapter ? [] : UNITS.filter((item) => normalizeArabic(item.title).includes(q));
  }, [query, scopeChapter]);

  /* ── لحظات الشرح داخل شاشة المشاهدة ── */
  const [unitMoments, setUnitMoments] = useState<Moment[]>([]);
  const watchUnit = screen.k === "watch" ? screen.n : 0;
  useEffect(() => {
    if (!watchUnit) return;
    const target = UNITS.find((item) => item.n === watchUnit);
    if (!target) return;
    const controller = new AbortController();
    setUnitMoments([]);
    fetchMoments(target.query, controller.signal).then(setUnitMoments).catch(() => undefined);
    return () => controller.abort();
  }, [fetchMoments, watchUnit]);

  const markWatched = (id: string) => patchExtra((current) => ({ ...current, watched: { ...(current.watched || {}), [id]: 1 } }));
  const unitForMoment = (moment: Moment) => UNITS.find((item) => item.door === moment.doorNumber && item.chapter === moment.chapterNumber);

  const body = (
    <div className={`ency ency-${theme}`} data-screen={screen.k} dir="rtl" lang="ar" role="dialog" aria-modal="true" aria-label={ENCYCLOPEDIA_TITLE} style={unit ? { ["--u" as any]: unit.color } : undefined}>
      {screen.k !== "slides" && (
        <header className="ency-bar">
          <button type="button" className="ency-icon-btn" onClick={back} aria-label={screen.k === "home" ? "إغلاق الموسوعة" : "رجوع"}>
            <Icon d={screen.k === "home" ? I.close : I.back} />
          </button>
          <div className="ency-bar-title">
            <strong>{screen.k === "review" ? screen.title : screen.k === "living" ? "الموسوعة الحيّة" : unit ? unit.title : ENCYCLOPEDIA_TITLE}</strong>
          </div>
          {screen.k !== "search" && screen.k !== "review" && screen.k !== "living" ? (
            <button type="button" className="ency-icon-btn" onClick={() => setScreen({ k: "search" })} aria-label="ابحث في الموسوعة"><Icon d={I.search} size={20} /></button>
          ) : <span className="ency-icon-gap" />}
        </header>
      )}

      {screen.k === "home" && (
        <main className="ency-scroll">
          <div className="ency-wrap">
            <section className="ency-hero">
              {examWeek ? (
                <>
                  <p className="ency-kicker">أسبوع الاختبار</p>
                  <h1>{examDays === 0 ? "الاختبار اليوم" : examDays === 1 ? "بقي يوم واحد" : examDays === 2 ? "بقي يومان" : `بقي ${examDays} أيام`}</h1>
                  <p className="ency-by">{mistakes ? `ابدأ بأخطائك (${mistakes})، ثم جرّب المحاكي.` : "جرّب محاكي الاختبار النهائي: 30 سؤالاً في 30 دقيقة."}</p>
                  <div className="ency-hero-actions">
                    <button type="button" className="ency-cta" onClick={() => setScreen({ k: "review", hash: "exam", title: "محاكي الاختبار النهائي" })}><Icon d={I.target} size={20} /><span>ابدأ المحاكي</span></button>
                    {mistakes > 0 && <button type="button" className="ency-ghost" onClick={() => setScreen({ k: "review", hash: "mistakes", title: "أخطائي" })}><Icon d={I.redo} size={19} /><span>أخطائي · {mistakes}</span></button>}
                  </div>
                </>
              ) : (
                <>
                  <h1>{ENCYCLOPEDIA_TITLE}</h1>
                  <div className="ency-hero-actions">
                    <button type="button" className="ency-cta" onClick={() => openUnit(resumeUnit)} style={{ ["--u" as any]: UNITS.find((item) => item.n === resumeUnit)?.color }}>
                      <Icon d={I.play} size={19} />
                      <span>{done || extra.last ? "أكمل" : "ابدأ"}: {UNITS.find((item) => item.n === resumeUnit)?.title}</span>
                    </button>
                    <span className="ency-count" aria-label={`راجعت ${done} من ${CORE_UNITS.length} وحدات`}><b>{done}</b><i>/ {CORE_UNITS.length}</i><em>راجعتها</em></span>
                  </div>
                </>
              )}
            </section>

            <MetroMap store={store} currentUnit={resumeUnit} onOpen={openUnit} />

            {!examWeek && (
              <section className="ency-prep" aria-label="الاستعداد للاختبار">
                <button type="button" onClick={() => setScreen({ k: "review", hash: "exam", title: "محاكي الاختبار النهائي" })}>
                  <Icon d={I.target} size={20} />
                  <span><b>محاكي الاختبار النهائي</b><i>{store.lastExam ? `آخر محاولة ${store.lastExam.s} / ${store.lastExam.t}` : "30 سؤالاً · 30 دقيقة"}</i></span>
                </button>
                <button type="button" onClick={() => setScreen({ k: "review", hash: "mistakes", title: "أخطائي" })}>
                  <Icon d={I.redo} size={20} />
                  <span><b>أخطائي</b><i>{mistakes ? `${mistakes} للمراجعة` : "لا توجد أخطاء بعد"}</i></span>
                </button>
              </section>
            )}
          </div>
        </main>
      )}

      {screen.k === "unit" && unit && (() => {
        const lectures = lecturesForUnit(unit.n);
        const videos = videosForUnit(unit);
        const slideCount = lectures.reduce((sum, lecture) => sum + lecture.slides.length, 0);
        const doneUnit = Boolean(store[`u${unit.n}`]);
        const firstLecture = lectures.find((lecture) => extra.slides?.[lecture.id] !== undefined) || lectures[0];
        const tiles = [
          { key: "watch", label: "شاهد", hint: videos.length ? `${videos.length} مقطعاً` : "لحظات من الشرح", icon: I.play, on: true, go: () => setScreen({ k: "watch", n: unit.n }) },
          { key: "slides", label: "الشرائح", hint: `${slideCount} شريحة`, icon: I.slides, on: lectures.length > 0, go: () => firstLecture && setScreen({ k: "slides", n: unit.n, lecture: firstLecture.id }) },
          { key: "map", label: "الخريطة", hint: "الوحدة في نظرة", icon: I.map, on: !unit.bonus, go: () => setScreen({ k: "review", hash: `mind${unit.n}`, title: `خريطة: ${unit.title}`, n: unit.n }) },
          { key: "ask", label: "اسأل الفصل", hint: "إجابات من نص الكتاب", icon: I.book, on: Boolean(unit.chapterTitle), go: () => { setQuery(""); setScreen({ k: "search", n: unit.n }); } },
          { key: "ar", label: "جرّب AR", hint: "الكتاب يتحرّك", icon: I.ar, on: true, go: () => setScreen({ k: "ar", n: unit.n }) },
          { key: "review", label: "اختبر نفسك", hint: doneUnit ? "راجعتها" : "بطاقات وأسئلة", icon: I.check, on: !unit.bonus, go: () => setScreen({ k: "review", hash: `u${unit.n}`, title: unit.title, n: unit.n }) },
        ].filter((tile) => tile.on);
        return (
          <main className="ency-scroll ency-unit">
            <div className="ency-wrap">
              <section className="ency-unit-head">
                <span className="ency-unit-n" aria-hidden="true">{unit.bonus ? "+" : String(unit.n).padStart(2, "0")}</span>
                <p className="ency-kicker">{unit.bonus ? "محطة إثرائية" : `الوحدة ${unit.n}${unit.page ? ` · ص ${unit.page}` : ""}`}</p>
                <h1>{unit.title}</h1>
                {doneUnit && <span className="ency-badge"><Icon d={I.check} size={16} />راجعتها</span>}
              </section>
              <nav className="ency-tiles" aria-label="أقسام المحطة">
                {tiles.map((tile, i) => (
                  <button key={tile.key} type="button" className="ency-tile" style={{ ["--i" as any]: i }} onClick={tile.go}>
                    <span className="ency-tile-ic"><Icon d={tile.icon} size={26} /></span>
                    <b>{tile.label}</b>
                    <i>{tile.hint}</i>
                  </button>
                ))}
              </nav>
            </div>
          </main>
        );
      })()}

      {screen.k === "watch" && unit && (() => {
        const videos = videosForUnit(unit);
        const playing = screen.play;
        return (
          <main className="ency-scroll">
            <div className="ency-wrap">
              {playing && (
                <div className="ency-player"><iframe key={`${playing.id}-${playing.start}`} src={videoEmbed(playing.id, playing.start)} title="شرح من الموسوعة المرئية" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen /></div>
              )}
              {unitMoments.length > 0 && (
                <section className="ency-sec">
                  <h2>لحظات من الشرح</h2>
                  <div className="ency-moments">
                    {unitMoments.slice(0, 4).map((moment) => (
                      <button key={`${moment.videoId}-${moment.startSeconds}`} type="button" onClick={() => { markWatched(moment.videoId); setScreen({ k: "watch", n: unit.n, play: { id: moment.videoId, start: moment.startSeconds } }); document.querySelector(".ency-scroll")?.scrollTo({ top: 0, behavior: "smooth" }); }}>
                        <span className="ency-moment-time" dir="ltr"><Icon d={I.play} size={14} />{formatClock(moment.startSeconds)}</span>
                        <span className="ency-moment-text">{moment.excerpt}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
              {videos.length > 0 && (
                <section className="ency-sec">
                  <h2>{unit.chapterTitle}</h2>
                  <div className="ency-videos">
                    {videos.map((video) => (
                      <button key={video.id} type="button" className={`ency-video${playing?.id === video.id ? " is-on" : ""}`} onClick={() => { markWatched(video.id); setScreen({ k: "watch", n: unit.n, play: { id: video.id, start: 0 } }); document.querySelector(".ency-scroll")?.scrollTo({ top: 0, behavior: "smooth" }); }}>
                        <span className="ency-video-thumb"><img src={videoThumb(video.id)} alt="" loading="lazy" decoding="async" /><span className="ency-video-play"><Icon d={I.play} size={20} /></span>{extra.watched?.[video.id] && <span className="ency-video-seen"><Icon d={I.check} size={13} /></span>}</span>
                        <span className="ency-video-label">{videoLabel(video)}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
              {!videos.length && !unitMoments.length && <p className="ency-empty">تُحمَّل لحظات الشرح…</p>}
            </div>
          </main>
        );
      })()}

      {screen.k === "slides" && unit && (() => {
        const lectures = lecturesForUnit(unit.n);
        const lecture = lectureById(screen.lecture) || lectures[0];
        if (!lecture) return null;
        return (
          <SlideCinema
            unit={unit}
            lectures={lectures}
            lecture={lecture}
            startAt={screen.at ?? extra.slides?.[lecture.id] ?? 0}
            onLecture={(id) => setScreen({ k: "slides", n: unit.n, lecture: id })}
            onPosition={(id, position) => patchExtra((current) => ({ ...current, slides: { ...(current.slides || {}), [id]: position } }))}
            onBack={back}
          />
        );
      })()}

      {screen.k === "review" && (
        <iframe className="ency-review" key={screen.hash} src={reviewSrc(screen.hash)} title={screen.title} />
      )}

      {screen.k === "ar" && unit && (
        <main className="ency-scroll">
          <div className="ency-wrap ency-ar">
            <span className="ency-ar-art" aria-hidden="true"><Icon d={I.ar} size={72} /></span>
            <h1>الموسوعة الحيّة</h1>
            <p>افتح كتابك على إحدى الصفحات الحيّة، ووجّه الكاميرا نحوها، وشاهد الورق يتحرّك بين يديك.</p>
            {livingInBrowser ? (
              <a className="ency-cta" href={ENCYCLOPEDIA_LIVING_BROWSER_URL} target="_blank" rel="noopener noreferrer"><Icon d={I.ar} size={20} /><span>افتح الموسوعة الحيّة</span></a>
            ) : (
              <button type="button" className="ency-cta" onClick={() => setScreen({ k: "living", n: unit.n })}><Icon d={I.ar} size={20} /><span>افتح الموسوعة الحيّة</span></button>
            )}
            <small>{livingInBrowser ? "تُفتح في المتصفح لأن الكاميرا تحتاج إذنه." : "يسألك الجهاز عن إذن الكاميرا أول مرة."}</small>
          </div>
        </main>
      )}

      {screen.k === "living" && (
        <iframe className="ency-review ency-living" src={ENCYCLOPEDIA_LIVING_URL} title="الموسوعة الحيّة" allow="camera; autoplay; fullscreen; web-share" />
      )}

      {screen.k === "search" && (
        <main className="ency-scroll">
          <div className="ency-wrap">
            <label className="ency-search">
              <Icon d={I.search} size={22} />
              <input autoFocus type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={scopeChapter ? "اسأل هذا الفصل بكلماتك…" : "اسأل الموسوعة بكلماتك: فكرة، مصطلح، سؤال…"} enterKeyHint="search" autoComplete="off" />
            </label>
            {scopeUnit && (
              <p className="ency-scope">
                <span>داخل فصل «{scopeChapter}»</span>
                <button type="button" onClick={() => setScreen({ k: "search" })}>كل الكتاب</button>
              </p>
            )}
            {query.trim().length < 2 && <p className="ency-empty">{scopeChapter ? "إجابات من نص هذا الفصل في الكتاب، بصفحاتها." : "يبحث في نص الكتاب والشرائح وكلام الفيديوهات معاً."}</p>}
            {bookHits.length > 0 && (
              <section className="ency-sec"><h2>من الكتاب</h2>
                <div className="ency-book-hits">
                  {bookHits.map((hit) => {
                    const target = scopeChapter ? null : unitForSection(hit.section);
                    return (
                      <article key={hit.id} className={`ency-book-hit${hit.kind === "concept" ? " is-concept" : ""}${target || scopeUnit ? "" : " is-plain"}${openHits[hit.id] ? " is-open" : ""}`} style={target ? { ["--u" as any]: target.color } : undefined}>
                        {hit.kind === "concept" && <span className="ency-book-kind">محور في الكتاب</span>}
                        <p onClick={() => setOpenHits((current) => ({ ...current, [hit.id]: !current[hit.id] }))}>{hit.text}</p>
                        <footer>
                          <span>ص {hit.page} · {chapterOf(hit.section)}</span>
                          {target && <button type="button" onClick={() => openUnit(target.n)}>افتح المحطة<Icon d={I.back} size={15} /></button>}
                        </footer>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}
            {unitHits.length > 0 && (
              <section className="ency-sec"><h2>المحطات</h2>
                <div className="ency-chips">{unitHits.map((item) => <button key={item.n} type="button" style={{ ["--u" as any]: item.color }} onClick={() => openUnit(item.n)}><b>{item.bonus ? "+" : item.n}</b>{item.title}</button>)}</div>
              </section>
            )}
            {moments.length > 0 && (
              <section className="ency-sec"><h2>داخل الفيديو</h2>
                <div className="ency-moments">
                  {moments.map((moment) => {
                    const target = unitForMoment(moment) || UNITS[0];
                    return (
                      <button key={`${moment.videoId}-${moment.startSeconds}`} type="button" onClick={() => { markWatched(moment.videoId); setScreen({ k: "watch", n: target.n, play: { id: moment.videoId, start: moment.startSeconds } }); }}>
                        <span className="ency-moment-time" dir="ltr"><Icon d={I.play} size={14} />{formatClock(moment.startSeconds)}</span>
                        <span className="ency-moment-text">{moment.excerpt}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
            {slideHits.length > 0 && (
              <section className="ency-sec"><h2>في الشرائح</h2>
                <div className="ency-slide-hits">
                  {slideHits.map((hit) => (
                    <button key={hit.slide} type="button" onClick={() => setScreen({ k: "slides", n: hit.lecture.unit, lecture: hit.lecture.id, at: hit.position })}>
                      <img src={slideImage(hit.slide)} alt="" loading="lazy" decoding="async" />
                      <span><b>{hit.lecture.title}</b><i>{hit.text}</i></span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            {query.trim().length >= 2 && momentsState !== "loading" && bookState !== "loading" && !bookHits.length && !moments.length && !slideHits.length && !unitHits.length && <p className="ency-empty">لا توجد نتيجة مطابقة. جرّب كلمة أخرى أو صياغة أقصر.</p>}
            {(momentsState === "loading" || bookState === "loading") && !bookHits.length && <p className="ency-empty">أبحث في الكتاب…</p>}
            {bookState === "error" && <p className="ency-empty">تعذّر فتح فهرس الكتاب الآن. أعد المحاولة بعد لحظة.</p>}
          </div>
        </main>
      )}
    </div>
  );

  return createPortal(body, document.body);
}
