<div align="center">

# 📷 Camera Timestamp

### Weather & Location

Ambil foto dengan tanggal, waktu, lokasi GPS, dan cuaca langsung pada gambar.

![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React%20Native-0.88-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6.x-3178C6?logo=typescript&logoColor=white)
![Expo Router](https://img.shields.io/badge/Navigation-Expo%20Router-000020?logo=expo&logoColor=white)

</div>

## ✨ Tentang aplikasi

**Camera Timestamp – Weather & Location** adalah aplikasi kamera mobile berbasis Expo. Foto preview diberi watermark berisi informasi saat pengambilan, lalu dapat disimpan atau dibagikan sebagai JPG.

### Fitur

- 📸 Kamera belakang dengan pilihan kamera depan/belakang
- 🕒 Tanggal dan waktu pengambilan foto
- 📍 Koordinat GPS dan nama lokasi dari reverse geocoding
- 🌤️ Temperatur dan kondisi cuaca dari [Open-Meteo](https://open-meteo.com/)
- 🖼️ Watermark menyatu dengan foto hasil capture
- 💾 Simpan ke galeri atau gunakan menu berbagi sebagai alternatif
- 🔄 Perbarui informasi lokasi dan cuaca

## 📷 Tampilan aplikasi

### Layar kamera

![Screenshot layar kamera Camera Timestamp](assets/images/Screenshot_20261217_150938_Expo%20Go.jpg)

### Preview dengan watermark

![Screenshot preview foto dengan watermark](assets/images/Screenshot_20261217_135549_Expo%20Go.jpg)

### Hasil foto

Foto berikut adalah hasil JPG dengan watermark yang sudah menyatu pada gambar:

![Hasil foto dengan watermark tanggal, lokasi, koordinat, dan cuaca](assets/images/IMG-20261217-WA0092.jpg)

## 🧰 Teknologi

| Teknologi | Penggunaan |
| --- | --- |
| React Native + TypeScript | Aplikasi mobile |
| Expo SDK 58 | Runtime dan modul native |
| Expo Router | Navigasi aplikasi |
| `expo-camera` | Preview kamera dan pengambilan foto |
| `expo-location` | GPS dan reverse geocoding |
| Open-Meteo | Data temperatur dan cuaca tanpa API key |
| `expo-media-library` | Penyimpanan foto |
| `expo-sharing` | Alternatif berbagi JPG |
| `react-native-view-shot` | Capture foto beserta watermark |

## 🚀 Menjalankan aplikasi

```bash
npm install
npx expo start -c
```

Buka proyek dengan **Expo Go** di perangkat Android/iOS atau jalankan emulator dari terminal Expo.

## 📱 Cara mencoba

1. Izinkan akses kamera dan lokasi saat diminta.
2. Tunggu informasi lokasi dan cuaca tampil di layar kamera.
3. Ganti kamera depan/belakang bila diperlukan, lalu ambil foto.
4. Periksa preview dan watermark pada foto.
5. Tekan **Simpan / Bagikan**.
6. Jika penyimpanan langsung tidak diizinkan Expo Go, pilih aplikasi Photos/Gallery dari menu berbagi dan selesaikan penyimpanan di aplikasi tersebut.

> **Catatan Expo Go Android:** izin media dapat berbeda menurut versi Android dan Expo Go. Jika simpan langsung ditolak, aplikasi membuka share sheet. Menu berbagi tidak otomatis menyimpan foto; pilih aplikasi tujuan yang mendukung penyimpanan gambar.

## 🔐 Izin aplikasi

Deskripsi izin kamera, lokasi, dan galeri dikonfigurasi dalam [`app.json`](./app.json). Cuaca diambil dari Open-Meteo dan tidak memerlukan API key.
