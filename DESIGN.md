---
name: "Miras (مِراس)"
description: "منصة مقررات واختبارات جامعية؛ كرّاسة بحبر نيلي واحد. React + Tailwind v4، App.tsx وindex.css في الجذر، و46 طبقة CSS في src/design تُحمَّل بعدهما بترتيب src/main.tsx."
colors: {
  miras-brand: "#4338CA", miras-brand-hover: "#3B31B4", miras-brand-strong: "#312E81", miras-brand-ink: "#312E81",
  miras-brand-tint: "#EEF0FE", miras-brand-line: "#DCDCFB", miras-brand-on: "#FFFFFF", miras-surface: "#FFFFFF",
  miras-surface-2: "#F5F7FB", miras-surface-3: "#EDF1F8", miras-line: "#E6EAF2", miras-line-soft: "#EFF2F7",
  miras-ink: "#0B1020", miras-ink-2: "#46506A", miras-ink-3: "#5E6983", calm-urgent: "#d6455d",
  calm-warn: "#c27b0a", calm-ok: "#14956b", calm-info: "var(--miras-brand)", miras-splash-from: "#1A1560"
}
colors-dark: {
  miras-brand: "#8B80FF", miras-brand-hover: "#9C93FF", miras-brand-strong: "#B4ACFF", miras-brand-ink: "#C9C4FF",
  miras-brand-tint: "#221E4D", miras-brand-line: "#322C6B", miras-brand-on: "#0B0A1F", miras-surface: "#12121C",
  miras-surface-2: "#0A0A12", miras-surface-3: "#1B1B29", miras-line: "#262636", miras-line-soft: "#1F1F2E",
  miras-ink: "#F2F4FA", miras-ink-2: "#AFB6C9", miras-ink-3: "#9AA2B8", calm-urgent: "#f0788c",
  calm-warn: "#e0a640", calm-ok: "#46c79c", miras-splash-from: "#0A0A12"
}
typography:
  sans: { family: "\"Tajawal\", \"IBM Plex Sans Arabic\", \"Noto Sans Arabic\", \"Plus Jakarta Sans\", ui-sans-serif, system-ui, sans-serif", loaded-weights: [400, 500, 700, 800, 900] }
  naskh: { family: "\"Miras Naskh\", \"Amiri\", \"Noto Naskh Arabic\", \"Tajawal\", serif", loaded-weights: [700], use: "العناوين والأرقام فقط" }
  mono: { family: "\"JetBrains Mono\", ui-monospace, SFMono-Regular, monospace", loaded-weights: [400, 500, 700] }
  caption: { class: "text-[12px]", weight: "font-bold" }
  body-small: { class: "text-sm" }
  teacher-title: { size: "clamp(1.7rem, 1.2rem + 1.2vw, 2.15rem)", weight: 700, family: "naskh" }
  student-name: { size: "clamp(1.35rem, 1.1rem + 0.8vw, 1.6rem)", weight: 700, family: "naskh" }
rounded: { miras-r-md: "14px", miras-r-lg: "20px", miras-r-xl: "26px", full: "rounded-full" }
spacing: {
  touch: "44px", icon-stroke: 1.75, dock-item-min-height: "46px", dock-icon: "20px",
  grid-size: "28px"
}
motion: {
  mo-ease: "cubic-bezier(0.2, 0.7, 0.2, 1)", mo-fast: "120ms", mo-base: "180ms", mo-slow: "260ms",
  mo-rise: "8px", mo-step: "40ms"
}
---

# DESIGN.md — مِراس (Miras)

> نظام التصميم البصري لمِراس، مكتوباً ليقرأه إنسانٌ ووكيلٌ ذكيّ معاً.
> **كل قيمةٍ هنا مقيسةٌ من الشيفرة نفسها** (`index.css` في الجذر، و`src/design/miras-calm.css` و`miras-identity.css` و`miras-polish.css` و`miras-dna-theme.css`، و`index.html`)،
> لا مقترحةً ولا مؤلَّفة. إن اختلف هذا الملف عن الشيفرة فالشيفرة هي الحق، ويُصحَّح هذا الملف — لا العكس.
>
> الصيغة على مواصفة `DESIGN.md` (Google Stitch). هذا الملف يحلّ محلّ `docs/DESIGN.md` ويضمّ قواعده كلها.

---

## ١) الجوّ البصري والفلسفة

مِراس = المران والإتقان. الواجهة **كرّاسة بحبر نيلي** (`src/design/miras-identity.css`): ورقة مربّعات خفيفة، أرقام وعناوين بخط نسخ كأنها خُطّت بالقلم، مسطرة تدريج صغيرة تحت الرقم، وزاوية بطاقة مطويّة كورقة امتحان.

- **لون هوية واحد:** النيلي `--miras-brand`. بطاقات الأرقام والاختصارات كلها به.
- **اللون للحالة فقط:** كهرماني للتحذير، أحمر للخطر/الحذف، أخضر لنجاح فعلي. لا ألوان للزينة.
- **هدوء:** أيقونات الرأس رمادية محايدة (`--miras-ink-2`)، والجرس وحده بلون الهوية.
- **طبقات لا إعادة كتابة:** `App.tsx` و`index.css` في الجذر يعيد Google AI Studio توليدهما، فكل تعديل بصري يُكتب طبقةً في `src/design/*.css` تُحمَّل بعدهما (`src/main.tsx:25-80`).
- **نافذتان لا تظهران معاً:** الجولة أولاً ثم التنبيه. Esc يغلق أي نافذة.

---

## ٢) لوحة الألوان وأدوارها

الرموز المعتمدة هي «نظام مِراس البصري — v3» في `index.css:17749-17786` (`:root`) و`index.css:17788-17812` (`[data-theme="dark"]`). لا تعيد أي طبقة في `src/design` تعريف هذه الرموز. `data-theme` يوضع دائماً (`light` أو `dark`) قبل أول رسم (`index.html`). **أي لون جديد يمرّ عبر المتغيّرات (`--miras-*`، `--calm-*`) ليعمل في النهاري والليلي.**

### النهار (`:root`)

| الرمز | القيمة | الدور |
|---|---|---|
| `--miras-brand` | `#4338CA` | النيلي: الأفعال، حلقة التركيز، بطاقات الأرقام |
| `--miras-brand-hover` | `#3B31B4` | تمرير |
| `--miras-brand-strong` / `--miras-brand-ink` | `#312E81` / `#312E81` | نص نيلي غامق |
| `--miras-brand-tint` | `#EEF0FE` | خلفية نيلية خفيفة |
| `--miras-brand-line` | `#DCDCFB` | حدّ نيلي |
| `--miras-brand-on` | `#FFFFFF` | نص فوق النيلي |
| `--miras-surface` | `#FFFFFF` | البطاقات (وهو `theme-color`) |
| `--miras-surface-2` | `#F5F7FB` | أرضية الصفحة |
| `--miras-surface-3` | `#EDF1F8` | سطح غائر/حقول |
| `--miras-line` / `--miras-line-soft` | `#E6EAF2` / `#EFF2F7` | الحدّ / الأخفّ |
| `--miras-ink` | `#0B1020` | النص الأساسي |
| `--miras-ink-2` | `#46506A` | النص الثانوي وأيقونات الرأس |
| `--miras-ink-3` | `#5E6983` | النص الثالث (رُفع من `#6B7690` لتحقيق AA) |
| `--calm-urgent` | `#d6455d` | خطر/حذف (`src/design/miras-calm.css:8`) |
| `--calm-warn` | `#c27b0a` | تحذير |
| `--calm-ok` | `#14956b` | نجاح فعلي |
| `--calm-info` | `var(--miras-brand)` | معلومة |
| `--miras-splash-from` | `#1A1560` | بداية تدرّج شاشة الإطلاق |

### الليل (`[data-theme="dark"]`)

| الرمز | القيمة | الدور |
|---|---|---|
| `--miras-brand` | `#8B80FF` | النيلي — **يفتح** في الليل |
| `--miras-brand-hover` | `#9C93FF` | تمرير (أفتح) |
| `--miras-brand-strong` / `--miras-brand-ink` | `#B4ACFF` / `#C9C4FF` | نص نيلي |
| `--miras-brand-tint` | `#221E4D` | خلفية نيلية |
| `--miras-brand-line` | `#322C6B` | حدّ نيلي |
| `--miras-brand-on` | `#0B0A1F` | نص **داكن** فوق النيلي الفاتح |
| `--miras-surface` | `#12121C` | البطاقات |
| `--miras-surface-2` | `#0A0A12` | أرضية الصفحة (وهو `theme-color`) |
| `--miras-surface-3` | `#1B1B29` | الحقول |
| `--miras-line` / `--miras-line-soft` | `#262636` / `#1F1F2E` | الحدّ |
| `--miras-ink` / `--miras-ink-2` / `--miras-ink-3` | `#F2F4FA` / `#AFB6C9` / `#9AA2B8` | سلّم النص |
| `--calm-urgent` / `--calm-warn` / `--calm-ok` | `#f0788c` / `#e0a640` / `#46c79c` | الحالات |
| `--miras-splash-from` | `#0A0A12` | شاشة الإطلاق |

### ألوان مفروضة من خارج مِراس: زرّا أبل وقوقل

زرّا «الدخول بحساب أبل/قوقل» وعلامتاهما (`src/components/LinkedSignIn.tsx`) بألوان تشترطها إرشادات Sign in with Apple وGoogle Identity، فلا تُعاد إلى النيلي ولا تُعدّ لون هوية ثانياً. معرّفة رموزاً في `src/design/miras-linked-sign-in.css` وحدها:

| الرمز | النهار | الليل |
|---|---|---|
| `--miras-idp-apple-bg` / `--miras-idp-apple-ink` | `#000000` / `#FFFFFF` | `#FFFFFF` / `#000000` |
| `--miras-idp-google-bg` / `--miras-idp-google-ink` | `#FFFFFF` / `#1F1F1F` | `#131314` / `#E3E3E3` |
| `--miras-idp-google-line` | `#747775` | `#8E918F` |

ألوان علامة قوقل الأربعة (`#EA4335` `#4285F4` `#FBBC05` `#34A853`) داخل الشكل نفسه كما تنشره قوقل.

**كيف يعمل الليل:** `App.tsx` مكتوب بأصناف Tailwind فاتحة (`bg-white`، `text-slate-700`، `bg-indigo-600`…)، والليل يعيد خرائطها إلى الرموز بقواعد `[data-theme="dark"] .bg-white { … !important }` (القسم «٧» من v3، `index.css:17855` فما بعد): الأسطح البيضاء → `--miras-surface`، `slate-50` → `--miras-surface-3`، نصوص `slate-900…300` → `--miras-ink…ink-3`، و`indigo-600/700` → `--miras-brand`. نحو 770 محدِّداً من هذا النوع (615 في `index.css` و155 في `src/design`).

---

## ٣) قواعد الطباعة

| الاستعمال | العائلة | المصدر | الأوزان المحمّلة |
|---|---|---|---|
| الواجهة كلها | `--font-sans` = Tajawal (`index.css:4`) | Google Fonts (`index.html:11`) | 400 · 500 · 700 · 800 · 900 |
| العناوين والأرقام | `--mi-naskh` = `"Miras Naskh"` (أميري Bold مُجزَّأ) | محلي: `src/assets/fonts/Amiri-Bold-subset.woff2` | 700 |
| الأكواد | `--font-mono` = JetBrains Mono (`index.css:5`) | Google Fonts | 400 · 500 · 700 |

- **شاشة الدخول: سطح واحد هادئ.** الخلفية مسطّحة `--miras-surface-2` (لا شبكة نقاط ولا هالات ولا تدرّج)، والبطاقة `--miras-r-lg` بحدّ `--miras-line` وظل `--miras-e2`، وزر المتابعة نيلي مسطّح `--miras-brand` بظل `--miras-e1` بلا تدرّج ولا توهّج. على سطح المكتب (≥1024px) تُخفى لوحة التقويم/القائمة/الشبكة الزجاجية في `.miras-r26-showcase` بـCSS، وتبقى اللوحة النيلية المسطّحة بعلامة الحلقة والجملة، وتتوسّط البطاقةُ ومسطرة الحبر منطقةَ النموذج. لون الحلقة الفاتح `--r26-soft` (`#c9c4ff`) بدل التيل `#7ee0d0` السابق. الملفات: `miras-login-plus.css` و`miras-refresh-2026.css` وقاعدة البطاقة في `miras-identity.css`.
- **الدخول على الارتفاع القصير (≤480px، مثل Duo مغلقاً 600×350):** يُحجز صفّ علوي (`padding-top: 52px`) فوق «تسجيل الدخول» لزرّي الوضع والتثبيت كي لا يتراكبا مع العنوان. الملف: `miras-beauty.css` (القسم ٩).
- **خط النسخ** للعناوين والأرقام فقط: عنوان لوحة المعلم `clamp(1.7rem, 1.2rem + 1.2vw, 2.15rem)`، اسم الطالب `clamp(1.35rem, 1.1rem + 0.8vw, 1.6rem)`، عنوان بطاقة الدخول `2rem`، وقيم بطاقات الأرقام — كلها وزن 700 و`letter-spacing: 0`. بقية الواجهة Tajawal.
- **لا سلّم خط بالرموز.** الأغلب بأصناف Tailwind: `text-[12px]` (663 موضعاً) و`text-xs` و`text-sm` للمتن، و`text-lg` … `text-2xl` للعناوين؛ والوزن الغالب `font-bold` (700).
- **العربية لا تُباعَد:** `[dir="rtl"] … { letter-spacing: normal !important }` على كل العناصر عدا `.font-mono` والأرقام الجدولية (`index.css:17833`).
- **المصطلحات:** «كود» فقط، لا «رمز» ولا «كرت»/«كروت» (كود المقرر، كود التفعيل، أرشيف الأكواد). الاستثناء: «رمز QR» و«رمز أمان اليوم». «أدخل» بهمزة قطع. «استعادة كلمة المرور» لا «استرجاع» وحدها.
- **الأيقونات:** عائلة واحدة lucide بسماكة خط **1.75** في كل مكان — JSX (`strokeWidth={1.75}`) وCSS (`svg.lucide { stroke-width: 1.75 }`، `src/design/miras-calm.css:20`). لا `strokeWidth` مختلف. لا إيموجي في الواجهة؛ استعمل أيقونة lucide بدلاً منه.

---

## ٤) تنسيق المكوّنات

**شريط المعلم `.miras-dock-v2`** (`App.tsx:29179`؛ أنماطه في `<style>` داخل `App.tsx:34423-34540` «MIRAS DOCK V23»): لوح زجاجي واحد `.teacher-orbit-dock.miras-dock-shell-v2` — حشو `6px 8px`، زاوية 24px، خلفية `rgba(255, 255, 255, 0.9)` مع `blur(22px) saturate(1.3)`، وفي الليل `--miras-surface` بحدّ `--miras-line` (`index.css:18215`). المسار `.miras-teacher-nav-track` شبكة أعمدة متساوية؛ العنصر `button.miras-dock-item` أيقونة 20px (سماكة 1.75) فوق تسمية، ارتفاع أدنى 46px وزاوية 15px؛ النشط `.is-active`؛ وفي الوسط زر البحث المرفوع `.miras-dock-fab` — الإجراء الرئيسي. للمعلم العادي خمس خانات (`.miras-teacher-five-nav`) بتسمية 12px، وللمشرف سبع. سفلي على الجوال (`.teacher-nav-mobile`) وأفقي على المكتب (`.teacher-nav-desktop`) حيث النشط «قلم تظليل» تحت التسمية (`src/design/miras-refine.css:10-22`). حركته في `src/design/miras-dock-motion.css`.

**ترويسة المعلم `.teacher-command-header`:** عنوان بخط النسخ داخل `.miras-teacher-heading-block` وشريحة الحساب `.miras-teacher-account-pill`. **زر الحساب** `.miras-acct-button` بصورة رمزية 34px دائرية بتدرّج `--miras-brand` → `--miras-brand-strong` (`src/design/miras-signature.css`).

**منتقي المظهر** (`src/components/AccountMenu.tsx:37-43`): ثلاثة خيارات «تلقائي / نهاري / ليلي» داخل قائمة الحساب (وفي شاشة إنشاء الحساب). المفتاح `miras_theme`، والافتراضي `auto`؛ `index.html` يطبّقه قبل أول رسم ويضع `data-theme` و`data-theme-pref`.

**الزر الأساسي:** خلفية `--miras-brand` ونص `--miras-brand-on`. **الزر الأساسي بأيقونة فقط ممنوع:** يلزم نص ظاهر بجانبها (`.miras-btn-labeled`، `.miras-btn-labeled-sm`، `src/design/miras-calm.css:1227`). على الجوال يُختصر النص («قفل» بدل «قفل المقرر») ولا يُحذف.

**البطاقة:** `--miras-surface` بحدّ `--miras-line` وزاوية `--miras-r-lg` أو `--miras-r-xl` وظلّ `.miras-shadow-1`. بطاقة الرقم `.miras-metric-card` قيمتها بخط النسخ.
**الحقل (ليلاً):** `--miras-surface-3`، نص `--miras-ink`، حدّ `--miras-line`.
**التركيز:** `outline: 2px solid var(--miras-brand)` بإزاحة 2px (`index.css:17838`).
**شارة العدد:** بركن الأيقونة لا فوقها؛ لا يتراكب عنصران يمسّان المنطقة نفسها.
**طقم DNA** (`src/design/dna.css` + `miras-dna-theme.css`): رموز `--dna-*` مربوطة برموز مِراس، وحالاته `--dna-warn #A16207`، `--dna-danger #B42318`، `--dna-info #3F5F8F`.

**الزجاج الموجود فعلاً:** لوح الشريط السفلي (blur 22px) — مكتوب باليد داخل `App.tsx`.

---

## ٥) مبادئ التخطيط

- **نصف القطر ثلاث قيم فقط** (`index.css:17773-17775`): `--miras-r-md` 14px · `--miras-r-lg` 20px · `--miras-r-xl` 26px. تُكتب في JSX `rounded-[var(--miras-r-lg)]`، و`.rounded-3xl` مُطبَّع إلى `--miras-r-xl`. الشارات والصور `rounded-full`.
- **الورق:** قشرتا المعلم والطالب (`.meras-teacher-shell`، `.meras-student-shell`) خلفيتهما `--miras-surface-2` بشبكة مربّعات `--mi-grid` بحجم `--mi-grid-size: 28px`.
- **كثافة المعلم:** `.teacher-density-compact` يضيّق `main` إلى 1180px ويصغّر الحشو والفجوات.
- **طبقة التجاوب** في `src/design/miras-duo-layouts.css` (بعرض النافذة، ومنها وضع الطيّ).
- **ترتيب الطبقات عقد:** 49 استيراد CSS في `src/main.tsx` (`index.css` ثم 48 طبقة)؛ لا تُدمج الملفات (انظر ٧).

---

## ٦) العمق والارتفاع

أربعة مستويات فقط + توهّج (`index.css:17778-17782`)، تُستعمل أصنافاً (`.miras-shadow-1…4`، `.miras-shadow-glow`) لا قيماً داخل `shadow-[]`:

| الرمز | النهار | الليل |
|---|---|---|
| `--miras-e1` | `0 1px 2px rgba(11,16,32,.04), 0 2px 8px rgba(11,16,32,.04)` | `0 1px 2px rgba(0,0,0,.44), 0 2px 8px rgba(0,0,0,.34)` |
| `--miras-e2` | `0 2px 4px rgba(11,16,32,.04), 0 8px 20px rgba(11,16,32,.06)` | `0 2px 4px rgba(0,0,0,.44), 0 8px 20px rgba(0,0,0,.40)` |
| `--miras-e3` | `0 4px 10px rgba(11,16,32,.05), 0 18px 44px rgba(11,16,32,.09)` | `0 4px 10px rgba(0,0,0,.46), 0 18px 44px rgba(0,0,0,.46)` |
| `--miras-e4` | `0 8px 20px rgba(11,16,32,.07), 0 34px 84px rgba(11,16,32,.14)` | `0 8px 20px rgba(0,0,0,.50), 0 34px 84px rgba(0,0,0,.56)` |
| `--miras-glow` | `0 10px 26px rgba(67,56,202,.26)` | `0 10px 26px rgba(139,128,255,.28)` |

**سلّم الارتفاع:** `--miras-surface-2` → `--miras-surface` بحدّ `--miras-line` → `e1` للبطاقة → `e2`/`e3` للقوائم والنوافذ → `e4` لأعلى طبقة. `--miras-glow` للفعل الأساسي وحده.

---

## ٧) افعل ولا تفعل

**افعل**

- اكتب كل تعديل بصري طبقةً جديدة أو في طبقة قائمة داخل `src/design/`، لا في `App.tsx` / `index.css` الجذريين.
- استعمل `--miras-*` و`--calm-*` لكل لون، و`--miras-r-*` لكل زاوية، و`.miras-shadow-*` لكل ظلّ، و`--mo-*` للحركة.
- اجعل الحركة داخل `MotionConfig reducedMotion="user"` (`src/main.tsx:341`).
- اختبر كل صنف Tailwind فاتح جديد في الليل: إن لم تكن له قاعدة `[data-theme="dark"]` فلن يتبع.

**لا تفعل**

- ❌ لا لون ثانٍ للهوية ولا ألوان للزينة.
- ❌ لا `strokeWidth` غير 1.75، ولا إيموجي.
- ❌ لا زر أساسي بأيقونة فقط.
- ❌ لا «رمز» ولا «كرت» بدل «كود».
- ❌ لا `letter-spacing` على العربية.
- ❌ **لا تدمج ملفات `src/design/*.css` في طبقة واحدة** (عمل مستقبلي غير منجز عمداً): محفوف بالمخاطر لتداخل `!important` و`:not(#_)`؛ يحتاج لقطات مقارنة قبل أي دمج.
- ❌ لا ظلّ بقيمة عشوائية داخل `shadow-[]` (Tailwind v4 لا يقبل متغيّراً متعدّد الطبقات هناك).
- ❌ لا تغيّر الشعار ولا الأيقونات ولا شاشة الإطلاق.

---

## ٨) السلوك التجاوبيّ

- **هدف اللمس 44px على الأقل** (40px حدّاً أدنى لأدوات العرض التجريبي على سطح المكتب). تُكتب `px` لا `rem` كي لا يدفع تكبير النص الصفّ خارج الشاشة (`src/design/miras-calm.css:66`).
- **الجوال:** شريط المعلم سفلي؛ بخمس خانات تسميته 12px حتى 320px، وبسبع خانات `clamp(10.5px, 2.85vw, 12px)` (`index.css:18961`).
- **المكتب:** الشريط أفقي `.teacher-nav-desktop` بتسمية 12px.
- **iPhone Duo وكل الشاشات:** `src/design/miras-duo-layouts.css` و`miras-duo-pattern.css` (تحت `html[data-device="duo"]`).
- **iPhone Duo — «كتاب مفتوح» و«وضع الوقفة»:** التسليمات على الداخلية عرضاً صفحتان (الكشف يميناً، والحلّ يساراً). ووضع الوقفة (`src/components/DuoStandPulse.tsx`) يعرض نبض الاختبار: أرقامه للقراءة من بعيد (24 للعنوان، 18 للتسمية، `clamp(64px,14vw,112px)` للرقم)، وأهدافه 56px. هذه المقاسات خاصة بوضع الوقفة وحده.
- **تقليل الحركة:** `prefers-reduced-motion: reduce` يضغط كل `animation` و`transition` إلى `.01ms` (`index.css:17845`)، وحركة `motion/react` تتبع `reducedMotion="user"`.
- **المظهر التلقائي:** `src/design/miras-theme-auto.css` يسدّ ما بقي فاتحاً لمن جهازه داكن.

---

## ٩) دليل الوكيل الذكيّ

انسخ الكتلة التالية إلى أيّ وكيلٍ يولّد واجهةً لمِراس:

```
الهوية: منصة مقررات واختبارات عربية RTL، كرّاسة بحبر نيلي واحد. Tailwind v4؛ التعديل البصري طبقة في src/design/*.css.
النهار: نيلي #4338CA (تمرير #3B31B4، نص #312E81، خلفية #EEF0FE، حدّ #DCDCFB) · سطح #FFFFFF · أرضية #F5F7FB · حدّ #E6EAF2
النص نهاراً: #0B1020 · #46506A · #5E6983
الليل: نيلي #8B80FF (نص #B4ACFF، خلفية #221E4D، حدّ #322C6B، فوقه #0B0A1F) · سطح #12121C · أرضية #0A0A12 · حدّ #262636
النص ليلاً: #F2F4FA · #AFB6C9 · #9AA2B8
الحالات --calm-*: خطر #d6455d · تحذير #c27b0a · نجاح #14956b (ليلاً #f0788c · #e0a640 · #46c79c) · معلومة = النيلي
الخط Tajawal (400/500/700/800/900) · العناوين والأرقام "Miras Naskh" (أميري 700) · الأكواد JetBrains Mono
نصف القطر --miras-r-md 14 · --miras-r-lg 20 · --miras-r-xl 26px فقط
الظلال .miras-shadow-1…4 و.miras-shadow-glow فقط
الأيقونات lucide بسماكة 1.75 · لا إيموجي · الزر الأساسي بنص ظاهر دائماً · هدف اللمس 44px
الحركة --mo-ease cubic-bezier(0.2,0.7,0.2,1) بمدد 120/180/260ms
المظهر: html[data-theme] = light/dark · المنتقي تلقائي/نهاري/ليلي في قائمة الحساب (AccountMenu.tsx)
التنقل: شريط المعلم .miras-dock-v2 (سفلي على الجوال، أفقي على المكتب)
المصطلح «كود» لا «رمز» · «أدخل» بهمزة · «استعادة كلمة المرور»
```

**أسئلة يجب أن يجيب عنها الوكيل بنعم قبل التسليم:**

1. هل كُتب التعديل في `src/design/` لا في الملفين الجذريين؟
2. هل كل لون من `--miras-*` / `--calm-*`، وكل صنف Tailwind فاتح له مقابل ليلي؟
3. هل كل زاوية من `--miras-r-*` وكل ظلّ من `.miras-shadow-*`؟
4. هل كل أيقونة lucide بسماكة 1.75، وكل زر أساسي معه نص ظاهر؟
5. هل كل هدف لمس 44px ولا يتراكب عنصران؟
6. هل استُعمل «كود» لا «رمز»؟
7. هل بقيت الطبقات غير مدموجة وترتيب `src/main.tsx` كما هو؟

## ١٠) قواعد العائلة (مشتركة بين كل تطبيقات المالك)

هذا القسم واحد حرفياً في كل مستودع. يتغيّر بين التطبيقات اللون والخط والتوقيع البصري فقط؛ هذه القواعد لا تتغيّر.

**الطبقات**

- طبقة واحدة: لا بطاقة داخل بطاقة، ولا خلفيات مسطّرة أو شبكية خلف المحتوى.
- فعل رئيسي واحد في كل شاشة بلون التطبيق؛ بقية الأفعال محايدة.
- لا عناصر عائمة فوق المحتوى. ما يحتاج أن يبقى ظاهراً مكانه شريط التنقل أو الترويسة.
- المحتوى يبدأ في النصف الأعلى من الشاشة الأولى على الجوال؛ الترويسة سطر واحد.

**الزجاج**

- الزجاج لطبقة التنقل وحدها: الشريط السفلي، الترويسة، الورقة السفلية، القوائم. لا زجاج على بطاقات المحتوى ولا فوق نص يُقرأ.
- وصفة واحدة: حيث تُستعمل مكتبة `glisse` فهي المصدر (متغيّراتها `--lg-*`)، وحيث لا تُستعمل يُعاد استعمال وصفة شريط التنقل القائمة. لا وصفات `backdrop-filter` جديدة مكتوبة باليد.
- يصير معتماً مع `prefers-reduced-transparency` و`prefers-contrast: more`.
- مع `glisse` على Android يُطفأ الانكسار (`data-glisse-refraction="off"`) ويبقى الغباش واللون.
- مع `glisse` في صفحة عربية: الشريط يُرسم `dir="ltr"` وتُعكس عناصره، لأن الإصدار 1.0.2 يضع عدسة التحديد من اليسار دائماً.

**المظهر**

- الافتراضي يتبع الجهاز، ومعه منتقٍ بثلاثة خيارات: تلقائي / نهاري / ليلي.
- الوضعان مواطنان متساويان: كل شاشة تُفحص فيهما قبل التسليم.
- لا لون حرفي في مكوّن. كل لون يأتي من رمز دلالي.
- ألوان الحالات بأدوار ثابتة: نجاح، تحذير، معلومة، خطأ، محايد. اللون للحالة لا للزينة.

**الطباعة**

- سلّم خط من ست إلى سبع درجات. لا مقاسات عشوائية خارج السلّم.
- أصغر نص 12px، والنص الثانوي يحقق تباين AA.
- لا تغليظ مزيّف: لا يُطلب وزن غير محمّل فعلاً.

**الحركة**

- ثلاث مدد: 120ms و180ms و260ms، ومنحنى واحد `cubic-bezier(.2,.7,.2,1)`.
- `prefers-reduced-motion` يوقف الانتقالات والحركات معاً.

**اللمس والتجاوب**

- أهداف اللمس 44px فأكثر.
- المناطق الآمنة محترمة في الأعلى والأسفل، ولا تمرير أفقي لجسم الصفحة على 375px.
- RTL أصل: خصائص منطقية (`inset-inline`, `margin-inline`) لا `left`/`right`.
- عربية كاملة: لا عناصر متصفح خام بالإنجليزية (منتقي تاريخ، قوائم، رسائل تحقق).

**الحالات**

- لكل شاشة حالة فراغ وخطأ وتحميل مرسومة: أيقونة وجملة وزر واحد.

**حدود ثابتة**

- الشعار والأيقونة والـ favicon وعلامة شاشة الإطلاق مجمّدة. لا تُغيَّر.
- كل تغيير في الموقع يُستكمل في Apple وGoogle وعلى iPhone Duo (انظر `AGENTS.md`).
- لا تغيّر جماليات قائمة بلا طلب صريح من المالك.
- إن اختلف هذا الملف عن الشيفرة فالشيفرة هي الحق، ويُصحَّح الملف.

## ١١) انجراف معروف

| الموضوع | القيمة (أ) | القيمة (ب) | المعتمد للتوحيد |
|---|---|---|---|
| النيلي في النهار | `--miras-brand` `#4338CA` (`index.css:17753`) | أصناف Tailwind مباشرة: `bg-indigo-600` (59 موضعاً) و`text-indigo-700` (150) في `App.tsx`، و`#4f46e5` حرفي في الشريط (`App.tsx:34497`، `:34524`) مع تدرّج إلى أزرق `#3b82f6` في زر البحث (`:34536`) و27 موضعاً في `index.css` | `--miras-brand`. الليل يعيد خريطة `indigo-600/700` إلى الرمز (`index.css:17909`) والنهار لا — بحسب ترتيب التحميل، غير مفحوص في المتصفح |
| ألوان الشريط حرفية | رموز `--miras-ink-3` / `--miras-surface` | `#64748b`، `#0f172a`، `rgba(255, 255, 255, 0.9)`، `rgba(79, 70, 229, 0.1)` داخل `<style>` في `App.tsx:34430-34497` | رموز `--miras-*` (الليل يعالج اللوح وحده في `index.css:18215`) |
| مقاس تسمية الشريط | `9px` (`App.tsx:34512`) | `clamp(10.5px, 2.85vw, 12px)` (`index.css:18961`)، و`12px` للخمس خانات (`src/design/miras-final.css:38`) وللمكتب (`:44`) | `12px` (حدّ العائلة الأدنى). الفائز على الجوال بسبع خانات هو `clamp` وقد ينزل إلى 10.5px، و«التسليمات» إلى 9.5px (`index.css:18967`) — بحسب ترتيب التحميل، غير مفحوص في المتصفح |
| نصف قطر البطاقة | `--miras-r-md/lg/xl` 14/20/26px «ثلاث قيم فقط» (`index.css:17773`) | `--miras-card-radius: 16px` (`index.css:12`)، `24px` و`15px` في الشريط (`App.tsx:34432`، `:34477`)، `rounded-[28px]` (2) و`rounded-[30px]` (1)، و`rounded-2xl` (430) / `rounded-xl` (137) غير مُطبَّعين | `--miras-r-*`؛ v3 طبّع `.rounded-3xl` وحده |
| ظلّ البطاقة | `--miras-e1…e4` (`index.css:17778`) | `--miras-card-shadow: 0 10px 26px rgba(15, 23, 42, .045)` و`-hover` (`index.css:13-14`) | `--miras-e*` |
| رموز متنافسة | `--miras-*` (v3) | `--calm-*` (`src/design/miras-calm.css:7-17`)، `--dna-*` (`src/design/miras-dna-theme.css:3-23`)، `--mi-*` (`src/design/miras-identity.css:20-31`)، `--mo-*` (`src/design/miras-polish.css:16-21`) | `--miras-*` للهوية والأسطح؛ `--calm-*` للحالات؛ `--mo-*` للحركة؛ `--dna-*` و`--mi-*` طبقتا ربط |
| ألوان الحالة مكرّرة | `--calm-warn #c27b0a`، `--calm-urgent #d6455d` | `--dna-warn #A16207`، `--dna-danger #B42318` (`src/design/miras-dna-theme.css:16`، `:18`)، وليلاً `#FBBF4D` / `#FB7C90` / `#4ADE9A` حرفية (`index.css:17919-17921`) | `--calm-*` |
| احتياط قديم | `--miras-ink-3` `#5E6983` (`index.css:17770`) | احتياط `--dna-muted: var(--miras-ink-3, #6B7690)` (`src/design/miras-dna-theme.css:8`) | `#5E6983` (الاحتياط لا يُستعمل ما دام الرمز معرّفاً) |
| منحنى الحركة | `--mo-ease` `cubic-bezier(0.2, 0.7, 0.2, 1)` (`src/design/miras-polish.css:16`) | `--dna-ease` `cubic-bezier(0.22, 0.78, 0.24, 1)` (`src/design/dna.css:32`)، و`.18s ease` / `.16s ease` حرفية (`App.tsx:34483`، `index.css:17595`) | `--mo-*` (تطابق قاعدة العائلة) |
| وزن غير محمّل | Tajawal محمّل 400/500/700/800/900 (`index.html:11`) | `font-weight: 600` لتسمية الشريط (`src/design/miras-calm.css:245`) و`font-semibold` (24 موضعاً في `App.tsx`) | 500 أو 700 |
| سماكة الأيقونة | 1.75 (`src/design/miras-calm.css:20`) | `strokeWidth={2.2}` (موضع واحد في `App.tsx`) | 1.75 |
| مقاسات تحت 12px | حدّ العائلة 12px | `text-[8.8px]`، `text-[8.5px]` في `App.tsx`، و`9px` أعلاه | 12px |
| عدد الطبقات | `docs/DESIGN.md`: «36 ملفاً» | 50 ملف CSS في `src/design`، منها 48 مستوردة في `src/main.tsx` (`dna-motion.css` و`journey.css` غير مستوردين هناك) | 48 مستوردة (الرقم القديم متقادم) |
| تعليق «تُقرأ أخيراً» | رأس v3: «تُقرأ هذه الطبقة أخيراً» (`index.css:17746`) | `index.css` هو **أول** ملف يُحمَّل، وبعده 46 طبقة | الطبقات اللاحقة تفوز عند تساوي التخصيص؛ رموز v3 نفسها لا يعيد تعريفها أحد |
| عنصر عائم | قاعدة العائلة: لا عناصر عائمة | `.miras-dock-fab` زر بحث مرفوع فوق الشريط (`App.tsx:34521`) | جزء من شريط التنقل لا عنصر حرّ؛ موثَّق |
| الزجاج | قاعدة العائلة: `glisse` و`--lg-*` | `backdrop-filter: blur(22px) saturate(1.3)` باليد (`App.tsx:34438`) | `glisse` (غير موجودة في `package.json`) |

---

## ١٢) صقل السطح والتنقّل

تستخدم قشرتا المعلم والطالب ضوءاً علوياً خفيفاً وملمساً دقيقاً من لون الهوية. تبقى البطاقات معتمة، وتستعمل الترويسة وشريط التنقّل الزجاج مع حدود وإضاءة داخلية. حلقة نسبة التقدم الموجودة هي التوقيع البصري للوحة المعلم. تتوزّع بطاقات الأرقام على مساحات متفاوتة في الشاشات الواسعة مع بقاء ترتيبها.

على الهاتف يظهر شريط المعلم ككبسولة مرتفعة تحترم المنطقة الآمنة؛ تبقى أسماء الأزرار متاحة لقارئ الشاشة وتظهر تسمية الوجهة الحالية. تتحرك العدسة عند الاختيار أو المعاينة بالفأرة ولوحة المفاتيح، وتتوقف الحركة عند طلب تقليلها. تبقى تخطيطات Duo الخاصة مستقلة.

## ودجت الشاشة الرئيسية (iPhone / iPad)

التوقيع: «صفحة الكرّاسة». ورق مربّعات دافئ بزاوية مطويّة، والموعد يتدلّى كفاصل كتاب (شريط بذيل مشقوق) عليه عدد الأيام بخط النسخ
(`GeezaPro-Bold` على iOS). الأسبوع سبعة فواصل، وفاصل اليوم ممتلئ؛ الاختبار نقطة حبر ممتلئة والتسليم معيّن مفرغ (المعنى بالشكل لا باللون وحده).
ألوان خاصة بالودجت وحدها (`MirasInk` في `apple/ios/App/Shared/MirasGlanceFaces.swift`):

| الرمز | النهار | الليل |
|---|---|---|
| الورق | `#FAF5EA` | `#17151F` |
| طيّة الزاوية | `#EDE4CF` | `#262333` |
| خطوط المربّعات | `#E9E0CB` | `#231F30` |
| الحبر | `#1B1A45` | `#F2F4FA` |
| الحبر الثانوي | `#545272` | `#AFB6C9` |
| النيلي | `#4338CA` | `#9C93FF` |
| التنبيه | `#8A5705` | `#E0A640` |

في الوضع الملوّن والشفاف تسقط الألوان ويبقى الشكل. العمر: قديمة بعد 12 ساعة، ومنتهية بعد 48. اسم المقرر في الأحجام المتوسطة والكبيرة فقط،
ولا شيء منه على شاشة القفل. لا عناوين اختبارات ولا درجات ولا أسماء أشخاص. القراءة: `src/server/live/miras-widget.ts`، وحزمة `apple/GlanceKit`
نسخة مطابقة لا تُعدَّل هنا. `WIDGET_GLANCE=off` يوقف القراءة و`WIDGET_PUSH=off` يوقف الإشعارات.
