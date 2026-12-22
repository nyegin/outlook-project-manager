# Proje Yönetimi · Outlook eklentisi

Yeni Outlook için kişisel proje yönetimi: maili göreve çevir veya mevcut göreve ekle, kategori hiyerarşisi,
proje ve proje dışı görevler, hesaba göre ayırma, Gantt (sürükle-bırak, bağımlılık, kritik yol), kaynak yükü,
durum raporu maili. Sunucu ve veritabanı yok; veriler kullanıcının bilgisayarında kalır.

## Kurulum

1. [manifest.xml](https://nyegin.github.io/outlook-project-manager/manifest.xml) dosyasını indirin.
2. Outlook › Uygulamalar › Eklentilerim › Özel eklenti ekle › Dosyadan ekle ile yükleyin.
3. Bir maili açın, Uygulamalar menüsünden "Proje Yönetimi"ni seçin. Paneli sabitleyebilirsiniz.

Eklenti, Microsoft posta kutularında (Outlook.com, Microsoft 365) çalışır; Gmail kutularında çalışmaz.
Uygulama dosyaları GitHub Pages'ten gelir, görev verileri yalnızca sizin bilgisayarınızda saklanır.

## Geliştirme

- Tarayıcıda deneme: `npm start` → http://localhost:3000 (Outlook dışında örnek bir mail ile açılır)
- Outlook'ta yerel deneme: `npm run certs` (bir kez), sonra `npm run start:https`,
  ardından `docs/manifest.local.xml` dosyasını yükleyin ("Proje Yönetimi (yerel)" olarak görünür).
- Manifest kontrolü: `npm run validate`

## Yapı

- `docs/` yayınlanan dosyalar (GitHub Pages bu klasörü sunar)
  - `taskpane.html` mail yan paneli, `app.html` proje penceresi
  - `js/store.js` veri, `js/host.js` Outlook bağlantısı, `js/gantt.js`, `js/report.js`, `js/ui.js`
- `docs/manifest.xml` yayın manifesti, `docs/manifest.local.xml` yerel geliştirme manifesti
