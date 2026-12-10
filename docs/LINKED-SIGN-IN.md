# «حسابٌ واحد» — الدخول بحساب أبل أو قوقل المربوط

> منقول من schedule-kw (#712، #716–#722) ومكيَّف لمصادقة مِراس الخاصة (جلسات HMAC، بلا Firebase Auth).
> الخادم: `src/server/identityLinks.ts` · المشترك: `src/shared/linked-sign-in.ts` · الواجهة: `src/components/LinkedSignIn.tsx` و`src/shared/linked-sign-in-client.ts` · iPhone: `apple/ios/App/App/IdentitySheet.swift` و`Screens/Logic/IdentitySheetLogic.swift`.

## النموذج

1. الحسابات لا تُنشأ من هنا أبداً. ينشئها المدير/المعلّم، أو يفعّلها الطالب بكود المقرر كما هو الحال.
2. صاحب الحساب، بعد دخوله بكلمة المرور، يفتح قائمة حسابه ← «حساب أبل أو قوقل» ← «ربط».
3. بعدها يدخل من شاشة الدخول بزرّ «الدخول بحساب أبل/قوقل» بلمسة.
4. حسابات الإدارة (`isAdminEmail` أو دور admin) لا تُربط: تدخل بكلمة المرور والبصمة وحدهما. لا يبدأ لها ربط، وأي ربطٍ قديمٍ لها يُرفض عند الدخول «غير مربوط».
5. هوية غير مربوطة تُرفض برسالة «غير مربوط» ولا تُنشئ حساباً، **حتى لو حمل رمزها بريد المدير**: الربط بمعرّف الهوية (`sub`) المجزّأ وحده، والبريد لا يُستعمل لأي قرار.

## لماذا لم نُضف Firebase Auth

مِراس يصدر جلساته بنفسه (`createMirasSessionToken`، HMAC، كعكة `miras_session` أو ترويسة Bearer)، ويطبّق عند الدخول حرّاساً لا يعرفها Firebase: قفل الجهاز للطالب، حجب الوصول، متصفح الاختبار الآمن، جلسات الكمبيوتر العام. إضافة Firebase Auth كانت ستعني نظامي هوية متوازيين وجسراً بينهما يجب أن يطابق تلك الحراس. بدلاً من ذلك:

- نتحقق من رمز الهوية (ID token) بأنفسنا بمكتبة `jose` على مفاتيح المزوّد المنشورة (JWKS): RS256 فقط، المُصدِر، الجمهور، `azp`، عمر أقصى 15 دقيقة، و`nonce` مقارنةً ثابتة الزمن.
- الدخول الناجح يمرّ بالدالة نفسها التي يمرّ بها الدخول بالبصمة (`responseForPasskeyUser`)، ثم يصدر جلسة مِراس العادية. لا جلسة من نوعٍ جديد ولا طريق يتجاوز الحرّاس.

## التدفّق في المتصفح

1. `POST /api/auth/identity/{signin|link}/start` ← رابط المزوّد + `bind` (سرٌّ لهذا التبويب في sessionStorage؛ Firebase Hosting يحذف كل كعكة عدا `__session` قبل Cloud Run، فلا كعكة ربط).
2. قوقل: `response_type=id_token`، `response_mode=fragment`. أبل: `response_type=code id_token`، `response_mode=fragment`، بلا نطاقات (الـcode لا يُبدَّل أبداً).
3. صفحة العودة `GET /api/auth/identity/{provider}/return` تقرأ «#» وتمحوه من العنوان، وترسل الرمز إلى `POST …/complete` مع `bind`. CSP صارمة، سكربت من الأصل نفسه فقط، `no-store`.
4. الخادم يعيد تذكرة لمرة واحدة (دقيقتان) وتوجيهاً إلى `/?idp=continue`؛ الصفحة تصرفها بـ`/redeem` (دخول) أو `/link/confirm` (ربط، بجلسة صاحب الحساب نفسه).

## التدفّق في تطبيق iPhone (iOS 17.4+)

الصفحة تولّد verifier وتسجّل challenge = SHA-256 لدى الخادم، ثم تطلب من التطبيق فتح ورقة `ASWebAuthenticationSession` على `/api/auth/identity/app/start?challenge=…`. الورقة تنتهي على `https://mirasedu.web.app/app-handoff/done#code=…` (رابط https لنطاقنا، لا يستقبله إلا تطبيقنا بفضل `webcredentials`). الكود لا يُصرف إلا مع الـverifier الذي بقي في الصفحة.

- iOS أقدم من 17.4 وAndroid وتطبيق Mac: لا أزرار (لا ورقة آمنة هناك). الحسابات المربوطة تعمل من المتصفح.

## خصائص الأمان

| الخاصية | أين |
|---|---|
| قائمة مسارات حرفية (13) يقارنها اختبار بما سُجّل | `IDENTITY_ROUTES` |
| `state` لمرة واحدة ومربوط بالتبويب (`bind`)، و`nonce` في الرمز | `complete()` |
| عدّاد كلمة المرور الخاطئة يُفحص ويُحجز في خطوة متزامنة قبل التحقق (5 في الدقيقة) | `link/start` |
| الطالب يؤكّد كلمة مروره دائماً عند الربط (جلسته تتجدّد بصمت)؛ المعلّم إن مضى على دخوله أكثر من 10 دقائق | `link/start` |
| لا ربط من كمبيوتر عام ولا من جهاز غير جهاز الجلسة ولا في البيئة التجريبية | `linkingSession()` |
| هوية واحدة لحساب واحد، وحساب أبل/قوقل واحد لكل حساب | `commitLink()` |
| كل تغيير أو إعادة تعيين لكلمة المرور يُسقط الربط، وكذلك حذف الطالب. فشل الإسقاط بعد حفظ كلمة المرور يُسجَّل خطأً ولا يعيد 500 (وللأستاذ احتياط: كل ربطٍ أقدم من `passwordUpdatedAt` ساقط) | `revokeIdentityLinksFor` في `server.ts`، و`db.ts` |
| **تدوير متغيّرَي كلمة مرور الإقلاع (`MIRAS_ADMIN_PASSWORD_HASH`، `MIRAS_TEACHER_PASSWORD_HASH`) لا يُسقط أي ربط**: لا يمرّ بمسار تغيير كلمة المرور ولا يغيّر `passwordUpdatedAt`. لإسقاط ربط أستاذٍ إقلاعي غيّر كلمة مروره من اللوحة أو ألغِ الربط من قائمة حسابه (والمدير لا يُربط أصلاً) | — |
| حدود طلبات مستقلة لكل مسار وسخيّة (شعبة 30–40 طالباً خلف NAT واحد لا تصل 429)؛ `/redeem` يعدّ الإخفاقات وحدها؛ السكربتان وصفحة نهاية الورقة بلا حدّ | `IDENTITY_RATE_LIMITS` |
| طلبات POST/DELETE من الصفحة نفسها فقط: `Sec-Fetch-Site`/`Origin` same-origin أو أصلٌ مسموح | `sameOriginOnly` |
| الدخول بحساب مربوط يمرّ بقفل سطح الدخول الصارم للطالب (`strictLoginSurface`) كالدخول بكلمة المرور | `responseForPasskeyUser` |
| لا رمز ولا `sub` ولا تذكرة ولا بريد في السجلات أو سجل النشاط | اختبار التسرّب |
| المخزَّن: `sha256(provider|sub)` وبريد مقنّع للعرض فقط | `IdentityLinkRecord` |

الحالة العابرة (التدفّقات والتذاكر) في ذاكرة العملية. هذا صحيح لأن `miras-api` يعمل بنسخة واحدة (`--max-instances=1`)؛ إن زاد العدد يجب نقلها إلى مخزن مشترك.

## الإعداد (يقوم به المالك)

متغيّرات البيئة على خدمة Cloud Run `miras-api` (المنطقة `us-central1`، المشروع `meras-320eb`):

| المتغيّر | القيمة |
|---|---|
| `IDENTITY_GOOGLE_CLIENT_ID` | معرّف عميل قوقل من نوع «Web application» |
| `IDENTITY_APPLE_SERVICES_ID` | Services ID لـSign in with Apple |
| `IDENTITY_EXTRA_ORIGINS` | اختياري: أصول https إضافية مفصولة بفواصل |

ما يُسجَّل لدى المزوّدَين:

- قوقل — Authorized JavaScript origins: `https://mirasedu.web.app` · Authorized redirect URIs: `https://mirasedu.web.app/api/auth/identity/google/return`
- أبل — Services ID مربوط بالمعرّف الأساسي `com.dralfailakawi.miras` (الفريق `55V8UB9X3H`) · Domains: `mirasedu.web.app` · Return URLs: `https://mirasedu.web.app/api/auth/identity/apple/return`

مزوّدٌ متغيّره غير معيّن يبقى مطفأً: زرّه مخفي ومساراته ترفض.

## الاختبارات

- `tests/identity-links.test.ts` — المسارات على Express حقيقي بمفاتيح RSA محلية.
- `tests/flows.identity.mjs` — على الخادم الحقيقي (ضمن `npm run test:flows`).
- `tests/linked-sign-in-client.test.ts` — منطق الواجهة.
- `apple/NativeTests/Tests/NativeCoreTests/IdentitySheetTests.swift` — منطق ورقة iPhone (`swift test`).
