# Jadwal Jaga

Mengubah PDF jadwal jaga satu unit menjadi kalender bulanan untuk satu nama.

1. Pilih PDF jadwal.
2. Pilih nama.
3. Bagikan atau simpan sebagai gambar, simpan ke kalender HP (`.ics`), atau cetak.

Hijau muda berarti tidak jaga, `C` berarti cuti, dan tanggal merah mengikuti kolom merah di PDF. Kalau ada tukar jaga, ketuk tanggalnya untuk mengganti shift; shift lama tetap tampil dicoret.

PDF dibaca di browser dan tidak dikirim ke server. Jadwal terakhir disimpan di browser itu saja. **Jangan commit PDF jadwal asli ke repo ini**; `contoh.pdf` memakai nama fiktif.

Cetak memakai kertas landscape. Pilih A4 atau A3 di dialog cetak; ukurannya menyesuaikan dan selalu satu halaman.

## Format PDF yang didukung

PDF hasil ekspor Google Sheets atau Excel (bukan scan) yang punya:

- baris tanggal 1 sampai akhir bulan,
- kolom nomor urut dan nama di sebelah kiri,
- nama bulan dan tahun, misalnya "Bulan Januari 2027".

Jam shift diambil dari keterangan di PDF (`P : 07.20 - 14.20`). Arti kode dan jam cadangan ada di `js/shifts.js`.

## Deploy

Tidak ada proses build. Di **Settings > Pages**, pilih **Deploy from a branch**, lalu `main` dan `/ (root)`.

## Pengembangan

```sh
npx serve .                 # jalankan di komputer
npm i --no-save playwright && npx playwright install chromium
node test/run.mjs           # uji di browser
```

Memakai [PDF.js](https://mozilla.github.io/pdf.js/) (Apache 2.0) dan font Hind (OFL), keduanya disertakan di repo.
