// الموسوعة الحيّة داخل مِراس (public/encyclopedia/living): نسخة من ملفات الموسوعة نفسها تُقدَّم من عنوان مِراس، فلا يخرج الطالب إلى موقع آخر.
// بعد كل تحديث للموسوعة: node scripts/sync-living.mjs <مسار مجلد living المصدر>
import fs from "node:fs";
import path from "node:path";

const from = path.resolve(process.argv[2] || "");
if (!fs.existsSync(path.join(from, "app.js"))) {
  console.error("usage: node scripts/sync-living.mjs <…/public/living>");
  process.exit(1);
}
const to = path.resolve(import.meta.dirname, "../public/encyclopedia/living");
fs.rmSync(to, { recursive: true, force: true });
fs.cpSync(from, to, { recursive: true });

// سطر العنوان المطبوع على الصورة وعلى الشهادة: مِراس بدل عنوان موقع المصدر.
const app = path.join(to, "app.js");
const printed = /[\w-]+\.com\/living/g;
const text = fs.readFileSync(app, "utf8");
const found = text.match(printed) || [];
if (found.length !== 2) throw new Error(`expected 2 printed addresses in app.js, found ${found.length}: ${found.join(", ")}`);
fs.writeFileSync(app, text.replace(printed, "مِراس"));
// الملفات تحت /encyclopedia/ لأن عامل مِراس يترك هذا المسار، فلا تُكتب صفحة الموسوعة فوق نسخة التطبيق المحفوظة.
const page = path.join(to, "index.html");
fs.writeFileSync(page, fs.readFileSync(page, "utf8").replaceAll('src="/living/', 'src="/encyclopedia/living/'));
// العنوان هنا مجلد ينتهي بشرطة (/encyclopedia/living/)، فالنسخة المحفوظة ونطاق العامل هما المجلد نفسه.
for (const [name, was, now] of [
  ["sw.js", /const PAGE = [^\n]+/, "const PAGE = BASE.href; // …/living/ (the page itself)"],
  ["app.js", /const scope = [^\n]+/, "const scope = new URL('.', import.meta.url).pathname;"],
]) {
  const file = path.join(to, name);
  const body = fs.readFileSync(file, "utf8");
  if (!was.test(body)) throw new Error(`${name}: ${was} not found`);
  fs.writeFileSync(file, body.replace(was, now));
}
console.log(`living copied, ${found.length} printed addresses changed`);
