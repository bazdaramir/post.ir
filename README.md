# post.ir redesign

بازطراحی صفحه‌ی اصلی شرکت ملی پست با هیرو و پیشخوان سه‌بعدی (Three.js).

## اجرا روی لپ‌تاپ

پیش‌نیاز: [Node.js](https://nodejs.org) نسخه‌ی ۱۸ یا بالاتر و Git.

```bash
git clone https://github.com/bazdaramir/post.ir.git
cd post.ir
npm install
npm run serve
```

سپس در مرورگر (ترجیحاً Chrome) این آدرس را باز کنید:

```
http://localhost:5178
```

- فایل `index.html` را مستقیم (با دابل‌کلیک) باز نکنید؛ حتماً از طریق `npm run serve` باز شود.
- اگر پورت 5178 اشغال بود: `npx http-server -p 5200 -c-1 .` و سپس `http://localhost:5200`.
- صحنه‌های سه‌بعدی به WebGL نیاز دارند (شتاب‌دهی سخت‌افزاری مرورگر روشن باشد).

## ساخت دوباره‌ی کامپوننت‌ها

سورس دو صحنه‌ی سه‌بعدی در `src/` است. بعد از تغییر آن‌ها:

```bash
npm run build
```

این دستور `assets/postal-hero.min.js` و `assets/post-office-counter.min.js` را دوباره می‌سازد.

## ساختار

- `index.html`, `styles.css`, `main.js` — صفحه
- `src/hero`, `src/counter` — سورس صحنه‌های سه‌بعدی
- `assets/brand/` — لوگو، آیکون‌ها و طرح هدر برگرفته از post.ir (متعلق به شرکت ملی پست)
- `assets/fonts/` — فونت وزیرمتن (مجوز OFL)
