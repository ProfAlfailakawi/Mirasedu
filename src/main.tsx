import {Component, StrictMode, type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import {MotionConfig} from 'motion/react';
import {installAppUpdate, markUpdateReload, pageIsBusy} from './shared/app-update';
import {discardOrphanedDemoSession, installDemoTransport} from './shared/demo-transport';
import {installFileDrop} from './shared/file-drop';
import NativeAppRequired from './components/NativeAppRequired';
import {isAnyNativeShell} from './shared/install-banner';

const isMirasNativeApp = isAnyNativeShell();
const MIRAS_WEB_TEACHER_MODE_KEY = 'miras_web_teacher_mode';
const hasStoredTeacherWebSession = () => {
  try {
    const stored = localStorage.getItem('miras_teacher_session');
    const teacher = stored ? JSON.parse(stored) : null;
    if (teacher?.authToken && (teacher.email || teacher.id)) return true;
  } catch {}
  try {
    const stored = sessionStorage.getItem('miras_public_teacher_session_v1');
    const teacher = stored ? JSON.parse(stored) : null;
    return !!(
      teacher?.authToken &&
      teacher?.publicDeviceSession &&
      Number(teacher?.publicDeviceExpiresAt || 0) > Date.now()
    );
  } catch {
    return false;
  }
};
const isMirasTeacherWebEntry = !isMirasNativeApp && (() => {
  const hasTeacherSession = hasStoredTeacherWebSession();
  try {
    const explicitTeacherEntry = new URLSearchParams(location.search).get('miras_teacher') === '1';
    if (hasTeacherSession) sessionStorage.setItem(MIRAS_WEB_TEACHER_MODE_KEY, '1');
    return explicitTeacherEntry || hasTeacherSession || sessionStorage.getItem(MIRAS_WEB_TEACHER_MODE_KEY) === '1';
  } catch {
    return new URLSearchParams(location.search).get('miras_teacher') === '1' || hasTeacherSession;
  }
})();
const isMirasAppContext = isMirasNativeApp || isMirasTeacherWebEntry;

// قبل أي طلب يخرج من هذه الصفحة — ومنها بلاغ حاجز العرض أدناه: كل نداء إلى
// `/api/` في لسانٍ داخل البيئة التجريبية يجب أن يحمل معرّف صندوقه، وإلا خرج
// إلى البيانات الحقيقية. التفصيل وسببه في `shared/demo-transport.ts`.
if (isMirasAppContext) installDemoTransport();
// وجلسةُ عرضٍ بلا صندوق تُطرح قبل أن يخرج طلب: وإلا ردّ الخادم كل نداء بـ401
// ولا مخرج للزائر إلا مسح التخزين بيده. التفصيل في `shared/demo-transport.ts`.
if (isMirasAppContext) discardOrphanedDemoSession();
// سحب الملفات وإفلاتها على مناطق الرفع القائمة — التفصيل في `shared/file-drop.ts`.
if (isMirasAppContext) installFileDrop();
// تشخيص ركن الودجت (iPhone Duo): لا يُحمَّل إلا مع ?duo-debug=1 — التفصيل في `shared/duo-debug.ts`.
if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('duo-debug')) {
  void import('./shared/duo-debug').then(m => m.installDuoDebug()).catch(() => undefined);
}
// Google AI Studio edits the root App.tsx/index.css files. Keep those files as
// the single production source so preview, build, and Firebase Hosting cannot
// silently drift onto different copies of the interface.
import App from '../App.tsx';
import '../index.css';
import './design/dna.css';
import './design/miras-dna-theme.css';
import './design/miras-final.css';
import './design/miras-code-cards.css';
import './design/miras-card-layout.css';
import './design/miras-codes-top.css';
import './design/miras-home-panels.css';
import './design/miras-lists-plus.css';
import './design/miras-login-plus.css';
import './design/miras-codes-plus.css';
import './design/miras-courses-plus.css';
import './design/miras-student-home-plus.css';
import './design/miras-teacher-home-plus.css';
import './design/miras-checkbox.css';
import './design/miras-card-unify.css';
import './design/miras-exam-grade.css';
import './design/miras-exam-watermark.css';
import './design/miras-exam-question.css';
import './design/miras-exam-bar.css';
import './design/miras-exam-timer.css';
import './design/miras-follow.css';
import './design/miras-reveal.css';
import './design/miras-teacher-home.css';
import './design/miras-submissions.css';
import './design/miras-students.css';
import './design/miras-codes.css';
import './design/miras-teacher-screens.css';
import './design/miras-transitions.css';
import './design/miras-student-lists.css';
import './design/miras-teacher-courses.css';
import './design/miras-student-header.css';
import './design/miras-student-home.css';
import './design/miras-visual-complete.css';
// آخر طبقة تُحمَّل — كما يعلن رأس الملف (كانت تُستورد ثالثةً فلا يصحّ ادعاء «الأخيرة»).
import './design/miras-calm.css';
// طبقة الهوية البصرية «الكرّاسة» — تُحمَّل بعد calm.css (عرض فقط).
import './design/miras-identity.css';
// طبقة الصقل والحركة (الجولة الثانية) — آخر الطبقات، عرض فقط.
import './design/miras-polish.css';
// طبقة المقاس المتجاوب (Duo/كل الشاشات) — آخر الطبقات، عرض فقط.
import './design/miras-duo-layouts.css';
import './design/miras-beauty.css';
// طبقة التهذيب (جولة ١٢ نوفمبر) — آخر الطبقات، عرض فقط.
import './design/miras-refine.css';
// نمط iPhone Duo المعتمد (2026-11-19) — آخر الطبقات، عرض فقط، على الدوو وحده.
import './design/miras-duo-pattern.css';
// حركة شريط التنقّل (بصرية فقط): مؤشّرٌ منزلق وضغطة فورية وتحوّل متّصل — آخر الطبقات.
import './design/miras-dock-motion.css';
// تحديث بصري 2026 لشاشة الدخول — عرض فقط.
import './design/miras-refresh-2026.css';
import './design/miras-pages-polish.css';
import './design/miras-phase1.css';
import './design/miras-signature.css';
// «حسابٌ واحد»: أزرار الدخول بحساب أبل/قوقل المربوط وورقة الربط — عرض فقط.
import './design/miras-linked-sign-in.css';
// المظهر التلقائي (الليلي افتراضيٌّ لمن جهازه داكن): سدّ ما بقي فاتحاً — آخر الطبقات، عرض فقط.
import './design/miras-theme-auto.css';
// «الإبهار» (Dec 9 2026): ترويسة بسطرين، دخول بلا تمرير داخلي، رسالة داخل العرض الآمن، وتوقيع «ورقة الحبر». الأخيرة دائماً.
import './design/miras-wow.css';
import './design/miras-app-access.css';
import { installDockMotion } from './design/dockMotion';

/* علامات الدوو (عرض فقط): «duo» لشاشةٍ شبه مربّعة (الخارجية 466×678 والداخلية 669×951)،
   فكل iPhone (نسبته ≥1.7) وكل iPad (أعرض من 700) «other» ولا يتغيّر. «shell» تطبيقٌ أو متصفّح.
   «widgetSide» جهة ودجت الساعة كما يبلغها iOS عبر safe-area (صفرٌ في Safari). */
{
  const root = document.documentElement;
  const w = globalThis as any;
  /* على الجهاز الحقيقي نسبة الشاشة الخارجية ≈1.484، فحدّ 1.48 المقيس على المحاكي أسقطها.
     القرار الآن على iPhone أو غلاف iOS وحدهما، بأيّ قرينةٍ من ثلاث: شاشةٌ شبه مربّعة (الضلع القصير 400–720
     والنسبة ≤ 1.62؛ كل iPhone ≥ 1.78 وكل iPad أعرض من 720)، أو الشيء نفسه بأبعاد screen.avail*،
     أو ضلع النافذة القصير بين 500 و720 (لا iPhone يبلغ 500). وغلاف iOS يُبلغ «ios» على iPad أيضاً، فكل فرعٍ يشترط ضلع الشاشة القصير ≤ 720 (كل iPad ≥ 744) فيبقى iPad «other». */
  const isAppleHandheld = () => /iPhone|iPod/.test(navigator.userAgent) || w.Capacitor?.getPlatform?.() === "ios";
  const nearSquare = (a: number, b: number) => { const lo = Math.min(a, b), hi = Math.max(a, b); return lo >= 400 && lo <= 720 && hi / lo <= 1.62; };
  const markDevice = () => {
    const duo = isAppleHandheld() && (
      nearSquare(screen.width, screen.height) ||
      nearSquare(screen.availWidth, screen.availHeight) ||
      (Math.min(innerWidth, innerHeight) > 500 && Math.min(innerWidth, innerHeight) <= 720 && Math.min(screen.width, screen.height) <= 720)
    );
    root.dataset.device = duo ? "duo" : "other";
  };
  root.dataset.shell = isMirasNativeApp ? "app" : "browser";
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)";
  root.appendChild(probe);
  const markSide = () => {
    const cs = getComputedStyle(probe), l = parseFloat(cs.paddingLeft) || 0, r = parseFloat(cs.paddingRight) || 0;
    let side = l > 20 && l > r ? "left" : r > 20 ? "right" : "none";
    /* الداخلية عرضاً داخل التطبيق: قد يبلغ iOS حدوداً صفرية والساعة قائمةٌ في الركن الأعلى الأيمن، فكان عنوان الصفحة
       وقائمة المقرر تحتها. نحجز الركن دائماً (المرجع ProfAlfailakawi/schedule-kw#654). */
    /* صفحة أضيق من ٩٠٠ هنا هي عمود التفاصيل في الغلاف (٨٦٦): عمود الساعة خارجها أصلاً فلا يُحجز داخلها ثانيةً. */
    if (side === "none" && root.dataset.shell === "app" && root.dataset.device === "duo" && innerWidth > 900 &&
        matchMedia("screen and (orientation: landscape) and (min-width: 860px) and (max-width: 1000px) and (min-height: 500px) and (max-height: 760px)").matches) side = "right";
    root.dataset.widgetSide = side;
  };
  markDevice(); markSide();
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(markSide).observe(probe);
  addEventListener("resize", () => { markDevice(); requestAnimationFrame(markSide); setTimeout(markSide, 400); });
  addEventListener("orientationchange", () => setTimeout(() => { markDevice(); markSide(); }, 300));
}

// ───────────────────────────────────────────────────────────────────────────
// حاجز عرض الواجهة (Render Guard)
//
// المشكلة: لم يكن في التطبيق أي ErrorBoundary، فأي استثناء غير متوقع أثناء رسم
// الواجهة كان يُسقط شجرة React بالكامل ويترك الطالب أمام «صفحة بيضاء فارغة» بلا
// أي تفسير. يحدث ذلك بوضوح في اللحظات التي تلي إدخال كود التفعيل لأول مرة عندما
// يكون الطالب داخلاً من جهاز/متصفح سبق استخدامه من حساب آخر (هاتف مشترى من صديق،
// أو متصفح مسجَّل فيه حساب آخر): تظهر رسالة النجاح ثم تنهار إعادة الرسم فتبيضّ
// الشاشة دون رسالة واضحة.
//
// هذا الحاجز يلتقط ذلك الانهيار ويعرض رسالة عربية واضحة مع خيارات استرجاع فعّالة،
// بدل الشاشة البيضاء. لا يغيّر أي ميزة قائمة؛ فهو لا يعمل إطلاقاً إلا في الحالة
// التي كانت أصلاً معطوبة (الشاشة البيضاء).
// ───────────────────────────────────────────────────────────────────────────
class MirasRenderGuard extends Component<
  {children: ReactNode},
  {failed: boolean}
> {
  state = {failed: false};

  static getDerivedStateFromError() {
    return {failed: true};
  }

  componentDidCatch(error: unknown, info: unknown) {
    // نسجّل الخطأ في الكونسول لتشخيصه، ونبلّغ الرادار فوراً — انهيار الواجهة
    // (الشاشة البيضاء) كان أخطر خطأ غير مرئي لأحد.
    try {
      console.error('Miras render guard caught a UI error:', error, info);
    } catch {}
    try {
      void fetch('/api/monitor/report', {
        method: 'POST',
        keepalive: true,
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          message:
            'انهيار واجهة (شاشة بيضاء): ' +
            String((error as any)?.message || error).slice(0, 200),
          stack: String((error as any)?.stack || '').slice(0, 1400),
          url: location.pathname + '#react-crash',
          source: 'client',
          role: '',
          userId: '',
        }),
      }).catch(() => undefined);
    } catch {}
  }

  // إعادة فتح البرنامج مع الإبقاء على جلسة الطالب: إن كان الكود قد فُعّل بالفعل
  // فستُحمّل صفحته مباشرة بعد أن تستقر البيانات.
  private reopen = () => {
    try {
      window.location.reload();
    } catch {}
  };

  // البدء من جديد: نمسح جلسة الطالب/الأستاذ المحفوظة محلياً فقط (دون لمس هوية
  // الجهاز المربوط) ثم نعيد التحميل لتظهر شاشة الدخول نظيفة. مفيد عندما يكون
  // المتصفح يحمل جلسة حساب آخر.
  private restartClean = () => {
    try {
      localStorage.removeItem('miras_student_session');
      localStorage.removeItem('miras_teacher_session');
    } catch {}
    try {
      window.location.reload();
    } catch {}
  };

  render() {
    if (!this.state.failed) return (this as any).props.children;
    return (
      <div
        dir="rtl"
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          background: '#f4f5f8',
          fontFamily:
            "'Tajawal','Cairo','Segoe UI',system-ui,-apple-system,sans-serif",
          textAlign: 'center',
          color: '#0f172a',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '440px',
            background: 'rgba(255,255,255,0.95)',
            border: '1px solid rgba(255,255,255,0.7)',
            borderRadius: '28px',
            padding: '32px 26px',
            boxShadow: '0 30px 80px rgba(15,23,42,0.12)',
          }}
        >
          <div
            aria-hidden="true"
            style={{
              width: '58px',
              height: '58px',
              margin: '0 auto 18px',
              display: 'grid',
              placeItems: 'center',
              borderRadius: '18px',
              background: '#eef2ff',
              color: '#4338ca',
              fontSize: '28px',
              fontWeight: 900,
            }}
          >
            !
          </div>
          <h1
            style={{
              fontSize: '19px',
              fontWeight: 900,
              margin: '0 0 12px',
              lineHeight: 1.5,
            }}
          >
            تعذّر عرض الصفحة
          </h1>
          <p
            style={{
              fontSize: '13px',
              fontWeight: 700,
              lineHeight: 2,
              color: '#475569',
              margin: '0 0 8px',
            }}
          >
            قد يكون هذا الجهاز أو المتصفح مستخدماً من حساب آخر (مثل هاتف سبق
            استخدامه من زميل)، أو حدث تعذّر مؤقت بعد إدخال الكود.
          </p>
          <p
            style={{
              fontSize: '12px',
              fontWeight: 700,
              lineHeight: 1.9,
              color: '#64748b',
              margin: '0 0 22px',
            }}
          >
            إن ظهرت لك رسالة نجاح التفعيل فإن كودك غالباً قد سُجِّل بالفعل. جرّب
            «إعادة فتح البرنامج» أولاً.
          </p>
          <div style={{display: 'grid', gap: '10px'}}>
            <button
              type="button"
              onClick={this.reopen}
              style={{
                width: '100%',
                padding: '13px 18px',
                borderRadius: '16px',
                border: 'none',
                cursor: 'pointer',
                background: '#0f172a',
                color: '#ffffff',
                fontSize: '13px',
                fontWeight: 900,
                fontFamily: 'inherit',
              }}
            >
              إعادة فتح البرنامج
            </button>
            <button
              type="button"
              onClick={this.restartClean}
              style={{
                width: '100%',
                padding: '13px 18px',
                borderRadius: '16px',
                border: '1px solid #e2e8f0',
                cursor: 'pointer',
                background: '#ffffff',
                color: '#0f172a',
                fontSize: '13px',
                fontWeight: 900,
                fontFamily: 'inherit',
              }}
            >
              تسجيل الدخول من جديد
            </button>
          </div>
          <p
            style={{
              fontSize: '11px',
              fontWeight: 700,
              lineHeight: 1.9,
              color: '#94a3b8',
              margin: '20px 0 0',
            }}
          >
            إذا تكرّر ظهور هذه الرسالة فهذا الجهاز مرتبط بحساب آخر؛ راجع أستاذ
            المقرر لتبديل الجهاز المعتمد.
          </p>
        </div>
      </div>
    );
  }
}

const isMirasSebEntry = () => {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('miras_seb') === '1' || params.get('seb') === '1' || !!params.get('seb_token') || /SafeExamBrowser|SEB/i.test(navigator.userAgent);
  } catch {
    return /SafeExamBrowser|SEB/i.test(navigator.userAgent);
  }
};

const mountApp = () => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <MirasRenderGuard>
        <MotionConfig reducedMotion="user">
          {isMirasNativeApp ? <App /> : isMirasTeacherWebEntry ? <App webTeacherOnly /> : <NativeAppRequired />}
        </MotionConfig>
      </MirasRenderGuard>
    </StrictMode>,
  );
  // يُستخدم بواسطة شبكة إنقاذ SEB في index.html لإلغاء مهلة الإنقاذ بعد
  // تحميل الواجهة بنجاح.
  try {
    (window as any).__mirasAppMounted = true;
  } catch {}
};

mountApp();
// شريط تنقّل المعلّم الرئيسي: على الهاتف والدوو وحدهما؛ iPad وسطح المكتب كما هما.
if (isMirasAppContext && (document.documentElement.dataset.device === 'duo' || matchMedia('(max-width: 743px)').matches)) {
  installDockMotion({ dock: '.miras-teacher-nav-track', link: '.miras-dock-item:not(.miras-dock-fab)', active: '.miras-dock-item.is-active' });
}

// التحديث الذاتي الصامت: بصمة الإصدار، منارتها، ثم التحديث والتصعيد عند اللزوم.
if (isMirasAppContext) installAppUpdate();

const MIRAS_CLIENT_BUILD_VERSION = 'miras-v80-radar-compact-again-20260712';

// ───────────────────────────────────────────────────────────────────────────
// تفعيل صامت للعامل المنتظِر
//
// كان هنا شريط «تحديث جديد جاهز» بزرّ «حدّث الآن». وهذا يطلب من المستخدم أن يُصلح
// البرنامج بيده، وأكثر مستخدمي مِراس ليسوا تقنيين. صار التفعيل صامتاً: العامل
// الجديد يُؤمر بتخطّي الانتظار فوراً، وإعادة التحميل تأتي من controllerchange
// أدناه — ولا تقع فوق عملٍ جارٍ.
// ───────────────────────────────────────────────────────────────────────────
const activateWaitingWorker = (worker: ServiceWorker | null | undefined) => {
  try {
    if (!worker || isMirasSebEntry()) return;
    worker.postMessage({type: 'SKIP_WAITING'});
  } catch {}
};

if ('serviceWorker' in navigator) {
  if (!isMirasAppContext) {
    // Retire old browser PWAs so they cannot keep opening a cached web app.
    navigator.serviceWorker
      .getRegistrations()
      .then(registrations => Promise.all(registrations.map(registration => registration.unregister())))
      .catch(() => undefined);
    if ('caches' in window) {
      window.caches.keys()
        .then(keys => Promise.all(keys
          .filter(key => key.startsWith('miras-shell-') || key.startsWith('miras-static-'))
          .map(key => window.caches.delete(key))))
        .catch(() => undefined);
    }
  } else {
    let mirasControllerReloaded = false;
    // A first visit has no controller yet; the new worker claiming the page then
    // fires controllerchange too. Reloading there loaded the page twice and cut
    // the first-visit splash to a blink, so only a real update (an old worker
    // being replaced) reloads.
    const mirasHadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!mirasHadController || mirasControllerReloaded || isMirasSebEntry()) return;
      mirasControllerReloaded = true;
      try {
        const key = `miras-sw-refresh:${MIRAS_CLIENT_BUILD_VERSION}`;
        if (sessionStorage.getItem(key) === '1') return;
        sessionStorage.setItem(key, '1');
      } catch {}
      // لا تُعاد الصفحة فوق عملٍ جارٍ (حوار مفتوح، سحب، كتابة): نؤجّل أربع ثوانٍ.
      const reloadWhenIdle = () => {
        if (pageIsBusy()) { window.setTimeout(reloadWhenIdle, 4000); return; }
        markUpdateReload();
        window.location.reload();
      };
      reloadWhenIdle();
    });

    window.addEventListener('load', () => {
      if (isMirasSebEntry()) {
        navigator.serviceWorker
          .getRegistrations()
          .then(registrations => Promise.all(registrations.map(registration => registration.unregister())))
          .catch(() => undefined);
        return;
      }
      navigator.serviceWorker
        .register(`/sw.js?v=${encodeURIComponent(MIRAS_CLIENT_BUILD_VERSION)}`)
        .then(registration => {
          // عامل خدمة جديد ينتظر بالفعل عند فتح التطبيق → اعرض الشريط لتفعيله بضغطة.
          if (registration.waiting && navigator.serviceWorker.controller) {
            activateWaitingWorker(registration.waiting);
          }
          try {
            registration.addEventListener('updatefound', () => {
              const worker = registration.installing;
              worker?.addEventListener('statechange', () => {
                // اكتمل تنزيل نسخة جديدة وهناك نسخة تعمل حالياً = تحديث حقيقي.
                if (worker.state === 'installed' && navigator.serviceWorker.controller) {
                  activateWaitingWorker(worker);
                }
              });
            });
          } catch {}
          return registration.update();
        })
        .catch(() => undefined);
    });
  }
}
