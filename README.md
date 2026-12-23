# Khaled Law Bot

لوحة عربية لنشر وجدولة التغريدات على حساب X الخاص بالمكتب.

## متطلبات X Developer
- OAuth 2.0 User Authentication مفعّل.
- App type: Web App, Automated App or Bot.
- Scopes: `tweet.read tweet.write users.read offline.access`
- Callback / Redirect URL: `https://YOUR-RENDER-SERVICE.onrender.com/oauth/callback`

## إعداد Render
أنشئ Web Service من هذا المستودع واختر:
- Runtime: Node
- Build Command: `npm install`
- Start Command: `npm start`

أضف Environment Variables:
- `BASE_URL` = رابط خدمة Render الكامل بدون / في النهاية
- `X_CLIENT_ID` = OAuth 2.0 Client ID من X
- `X_CLIENT_SECRET` = OAuth 2.0 Client Secret من X (إن كان التطبيق confidential)
- `ADMIN_PASSWORD` = كلمة مرور قوية خاصة بلوحة التحكم
- `DATA_DIR` = `/var/data` إذا أضفت Persistent Disk إلى Render، وإلا اتركه فارغاً.

## أول تشغيل
1. بعد نشر الخدمة، انسخ رابط Render.
2. أضف رابط Callback أعلاه في إعدادات OAuth 2.0 في X، مع استبدال YOUR-RENDER-SERVICE.
3. أضف متغيرات البيئة في Render ثم أعد النشر.
4. افتح رابط Render، أدخل كلمة مرور لوحة التحكم، واضغط "ربط حساب X".
5. وافق على الصلاحيات. ارجع للوحة وانشر تغريدة تجريبية.

## تنبيه
التخزين المحلي على Render قد يضيع عند إعادة التشغيل إذا لم تضف Persistent Disk. لإبقاء رموز OAuth وجدول النشر بعد إعادة التشغيل، أضف قرصاً دائماً إلى Render واربطه على `/var/data` ثم اضبط `DATA_DIR=/var/data`.
لا تضع مفاتيح X أو كلمة المرور داخل GitHub أو ملفات الواجهة.
