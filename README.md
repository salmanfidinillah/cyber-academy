# Cyber Academy AI

Cyber Academy AI adalah platform belajar keamanan siber berbasis web. Project ini menggabungkan materi bertahap, kuis, simulasi aman, dan pencatatan progres agar topik cybersecurity lebih mudah dipelajari dari dasar sampai lanjutan.

Project ini dikembangkan untuk Lomba FTI Festival 2026 kategori Web Development.

## Demo

[Buka Siberaga di Cloudflare](https://siberaga.salmansegaf52.workers.dev/)

Gunakan email dan kata sandi Firebase. Tombol Google muncul setelah hostname Workers terdaftar di Firebase Authentication. AI Tutor dan AI Insight sedang dinonaktifkan. Gambar dan dokumen lomba memperlihatkan versi sebelumnya.

## Tampilan Aplikasi

### Landing Page

![Landing page Cyber Academy AI](docs/screenshots/landing-desktop.png)


### Dashboard desktop

![Landing page Cyber Academy AI](docs/screenshots/dashboard-desktop.png)


### Dashboard Mobile

![Bagian atas Dashboard Cyber Academy AI di mobile](docs/screenshots/dashboard-mobile-top.jpeg)

![Ringkasan progress Dashboard Cyber Academy AI di mobile](docs/screenshots/dashboard-mobile-content.jpeg)

### Tampilan Mobile

![Landing page mobile Cyber Academy AI](docs/screenshots/landing-mobile.jpeg)

### Sertifikat

![Sertifikat Cyber Academy AI](docs/screenshots/certificate.png)

## Tentang Project

Materi keamanan siber sering terasa teknis bagi pemula, sementara ancaman seperti phishing, penipuan pesan, pencurian akun, dan penyalahgunaan data dekat dengan aktivitas sehari-hari. Cyber Academy AI dibuat sebagai tempat belajar yang menggabungkan penjelasan, latihan pengambilan keputusan, dan evaluasi dalam satu alur.

Pengguna dapat memilih jalur belajar, menyelesaikan lesson dan kuis, mencoba simulasi fiktif yang aman, lalu melihat perkembangan XP, level, streak, badge, dan sertifikatnya.

## Fitur Utama

- Autentikasi email/password dan Google melalui Firebase Authentication, termasuk verifikasi email dan reset password.
- Tiga learning path: Beginner, Intermediate, dan Advanced.
- Course, lesson, dan kuis bertahap dengan aturan akses serta progress yang diproses backend.
- Empat simulasi defensif: email phishing, WhatsApp scam, vishing, dan analisis malware dalam sandbox fiktif.
- Riwayat AI lama tetap tersimpan selama fitur AI nonaktif.
- Progress, XP, level, streak, dan transaksi reward yang dijaga server agar tidak ditentukan oleh browser.
- Empat badge milestone dan sertifikat learning path yang dapat diverifikasi melalui halaman publik.
- Halaman profil, pengaturan akun, avatar, dan keamanan akun.
- Panel admin untuk pengguna dengan custom claim admin guna mengelola pengguna dan konten yang didukung API.

## Data Pembelajaran

Katalog pada source diperiksa oleh test integritas dan berisi:

| Data | Jumlah |
| --- | ---: |
| Learning path | 3 |
| Course | 25 |
| Lesson | 79 |
| Quiz | 25 |
| Question | 160 |

Pembagian course per jalur:

- Beginner: 4 course
- Intermediate: 10 course
- Advanced: 11 course

## Arsitektur Cloudflare

- Vite membangun aplikasi React di `dist/`. Cloudflare Workers Static Assets melayani halaman dan aset.
- `edge/worker.ts` menjalankan Express dari `app.ts` untuk `/api/*`. `server.ts` menyediakan server Node lokal.
- Firebase Authentication mempertahankan UID pengguna. API memeriksa tanda tangan, masa berlaku dan status sesi, lalu memeriksa akses aplikasi di profil Supabase. Perubahan akses dari panel admin berlaku di Siberaga. Identitas Firebase dikelola terpisah.
- `edge/store.ts` mengirim operasi baca dan tulis ke Edge Function `siberaga-store`. PostgreSQL menyimpan dokumen JSONB dan memeriksa revisi koleksi saat transaksi. Akses RPC dibatasi untuk service role. Avatar baru disimpan di bucket privat dan dapat ditampilkan lewat URL berkas yang dibagikan.
- `src/features.ts` menonaktifkan AI di antarmuka dan server. Permintaan ke endpoint AI menghasilkan `AI_DISABLED` tanpa memanggil penyedia model.

## User Flow

Alur utama pengguna dimulai dari registrasi atau login, verifikasi email, onboarding, memilih jalur belajar, menyelesaikan lesson dan kuis, lalu melihat progress serta pencapaian. Course dan learning path berikutnya mengikuti kondisi progress yang diperiksa backend.

![User flow Cyber Academy AI](docs/diagrams/user-flow.png)

Detail alur tersedia pada [User Flow](docs/user-flow.md).

## Pengembangan dan deployment

Gunakan Node.js 22 atau lebih baru. Salin `.env.example` ke `.env` dan isi konfigurasi server untuk lingkungan pengembangan. Gunakan proyek terpisah untuk pengujian tulis.

```sh
npm ci
npm run dev
```

Untuk menjalankan hasil build dengan Node, gunakan `npm run build:node` lalu `NODE_ENV=production npm start`.

### Menyiapkan lingkungan baru

1. Terapkan migrasi dalam `supabase/migrations/` pada database baru. Jangan terapkan ulang pada database yang sudah dimigrasikan.
2. Buat kunci acak yang kuat. Simpan kuncinya sebagai secret `STORE_KEY` di Worker. Simpan digest SHA-256 heksadesimal dari nilai persis tanpa baris baru sebagai secret `WORKER_KEY_SHA256` di Supabase. Jangan menaruh kedua nilai tersebut di Git atau variabel Vite.
3. Deploy fungsi dengan `supabase functions deploy siberaga-store --no-verify-jwt` setelah menautkan proyek tujuan. Fungsi memeriksa kunci Worker sendiri. Kunci service role tetap berada di Supabase.
4. Periksa nama Worker dan `SUPABASE_URL` di `wrangler.jsonc`, proyek Firebase di `firebase-applet-config.json`, dan domain Firebase Auth di `edge/worker.ts`. Tambahkan hostname yang dipakai ke Authorized domains untuk login Google.
5. Periksa konfigurasi dan tes sebelum merilis.

```sh
npm run typecheck
npm test -- --maxWorkers=2
npm run build
npx wrangler@4.177.0 deploy --dry-run
npx wrangler@4.177.0 deploy
```

Periksa `/api/health`, katalog, login, profil, dan progres setelah rilis. Konfigurasi ini menggunakan alamat Workers tanpa mengubah DNS domain utama.

### Data lama

Skrip ekspor Firestore digunakan sekali dengan endpoint impor sementara yang sekarang dinonaktifkan. Jangan ulangi impor atau menjalankan seed saat deployment. Skrip Firebase lama dan dokumentasi lomba mengacu pada sistem sebelum migrasi. Perubahan baru di Supabase tidak disinkronkan kembali ke Firestore. Sebelum memulihkan sistem lama, rekonsiliasi perubahan data terlebih dahulu.

## Dokumentasi Lomba

Folder `docs/` berisi dokumen project, API, struktur data, arsitektur, alur pengguna, design system, screenshot, diagram, dan wireframe. Dokumen tersebut disertakan untuk membantu juri dan pengembang memahami implementasi tanpa harus menelusuri seluruh source lebih dahulu.

## Developer

**Salman Fidinillah**  
Pengembang Cyber Academy AI

## Kompetisi

**FTI Festival 2026 — Web Development**
