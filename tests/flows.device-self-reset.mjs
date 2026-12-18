// «نسيت كلمة المرور» من الجهاز المعتمد: الطالب يغيّر كلمته بنفسه بلا طلب للأستاذ،
// وأي جهاز آخر يبقى على طريق الأستاذ. تبديل الجهاز لا يتأثر.
import { api, makeJar, createReporter, AA } from "./lib.mjs";

const { check, done } = createReporter("FLOWS / DEVICE SELF PASSWORD RESET");
const SAFARI_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const S = "1001", PW = "pass1001", OWN = { deviceToken: "tok-1001", ua: SAFARI_UA }, OTHER = { deviceToken: "tok-stranger", ua: SAFARI_UA };

const owner = makeJar();
let r = await api("POST", "/api/auth/login", { idNumber: AA, password: process.env.TEST_TEACHER_PASSWORD || "change-me-in-ci" }, { deviceToken: "self-reset-teacher", jar: owner });
check("teacher logs in", r.ok);
const pendingFor = async () => {
  const list = await api("GET", "/api/teacher/password-reset-requests", undefined, { jar: owner });
  return (list.data.requests || []).filter((x) => x.studentId === S && x.status === "new").length;
};
r = await api("POST", "/api/auth/login", { idNumber: S, password: PW }, OWN);
check("approved device logs in", r.ok, JSON.stringify(r.data).slice(0, 160));
const before = await pendingFor();

// جهاز غريب: يبقى الطلب للأستاذ ولا يُفتح له التغيير الذاتي.
r = await api("POST", "/api/auth/forgot-password", { idNumber: S }, OTHER);
check("other device still routes to the teacher", r.ok && !r.data.deviceReset, JSON.stringify(r.data));
check("other device created a teacher request", (await pendingFor()) === before + 1);
r = await api("POST", "/api/auth/device-reset-password", { idNumber: S, newPassword: "StrangerPass1" }, OTHER);
check("other device cannot self-reset", r.status === 403 && r.data.code === "DEVICE_NOT_APPROVED", JSON.stringify(r.data));
r = await api("POST", "/api/auth/device-reset-password", { idNumber: S, newPassword: "NoTokenPass1" }, { ua: SAFARI_UA });
check("request without a device token cannot self-reset", r.status === 403, JSON.stringify(r.data));

// الجهاز المعتمد: لا طلب للأستاذ، ويغيّر الكلمة مباشرة.
r = await api("POST", "/api/auth/forgot-password", { idNumber: S }, OWN);
check("approved device gets the self-reset path", r.ok && r.data.deviceReset === true, JSON.stringify(r.data));
check("approved device created no teacher request", (await pendingFor()) === before + 1);
r = await api("POST", "/api/auth/device-reset-password", { idNumber: S, newPassword: "123" }, OWN);
check("weak password is refused", r.status === 400, JSON.stringify(r.data));
r = await api("POST", "/api/auth/device-reset-password", { idNumber: S, newPassword: "SelfPass771" }, OWN);
check("approved device sets a new password", r.ok && r.data.success === true, JSON.stringify(r.data));
r = await api("POST", "/api/auth/login", { idNumber: S, password: "SelfPass771" }, OWN);
check("new password logs in on the approved device", r.ok && r.data.success === true, JSON.stringify(r.data).slice(0, 160));
r = await api("POST", "/api/auth/login", { idNumber: S, password: PW }, OWN);
check("old password no longer works", !r.ok);
r = await api("POST", "/api/auth/login", { idNumber: S, password: "SelfPass771" }, OTHER);
check("device lock is unchanged: other device still blocked", !r.ok, JSON.stringify(r.data).slice(0, 160));

// الحد اليومي: مرتان ثم يُرفض.
r = await api("POST", "/api/auth/device-reset-password", { idNumber: S, newPassword: "SelfPass772" }, OWN);
check("second self-reset of the day works", r.ok, JSON.stringify(r.data));
r = await api("POST", "/api/auth/forgot-password", { idNumber: S }, OWN);
check("third request of the day is capped", r.status === 429, JSON.stringify(r.data));
r = await api("POST", "/api/auth/device-reset-password", { idNumber: S, newPassword: "SelfPass773" }, OWN);
check("third self-reset of the day is capped", r.status === 429, JSON.stringify(r.data));
r = await api("POST", "/api/auth/login", { idNumber: S, password: "SelfPass772" }, OWN);
check("password stays the last accepted one", r.ok && r.data.success === true);
done();
