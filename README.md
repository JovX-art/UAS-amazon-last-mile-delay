# Amazon Last-Mile Delivery Delay Risk & Prescriptive Decision Engine

Aplikasi web interaktif *full-stack* (**Next.js 15 + Tailwind CSS + Python FastAPI**) dan notebook pemodelan klasifikasi CRISP-DM (**AM552 Data Science of IS — Kelompok 10**) untuk prediksi keterlambatan pengiriman *last-mile* menggunakan model **Random Forest (Tuned)** (`ROC-AUC 0,9625` · `Akurasi 90,11%` · `Gap F1 latih–uji 0,0188` pada 43.594 pengiriman tervalidasi).

- **Live Prototype (Vercel)**: https://uas-amazon-last-mile-delay.vercel.app
- **Author (Klasifikasi & Deployment)**: Prince Jovan Mahkotarama (`682024024`)

## Struktur Repository

- **`notebooks/`** — Notebook klasifikasi & dataset agar dapat langsung direproduksi (*Run All*):
  - `682024024_10_DS.ipynb` — Pipeline CRISP-DM klasifikasi lengkap (EDA, Eksperimen A–F, perbandingan 4 model, *hyperparameter tuning* & validasi 4 metode *tuning* 4.2.1, *threshold tuning* OOF, *Permutation Importance*, analisis *confounding*, *Responsible AI*, dan ekspor artefak `.joblib`).
  - `amazon_delivery.csv` — Dataset mentah *Amazon Delivery Dataset* (43.739 baris × 16 kolom). Kredit & sumber resmi: [Sujal Suthar — Amazon Delivery Dataset (Kaggle)](https://www.kaggle.com/datasets/sujalsuthar/amazon-delivery-dataset).
  - *(Catatan: Notebook pendekatan clustering dikelola secara terpisah oleh anggota tim terkait sesuai pembagian kerja & kepemilikan kode.)*
- **`frontend/`** — Antarmuka web produksi Next.js 15 (*deployed* di Vercel).
- **`backend/`** — Layanan REST API inferensi FastAPI + artefak `model_keterlambatan_amazon.joblib` (*deployed* di Railway).

## Fitur Utama

### Frontend (`frontend/` — siap deploy ke Vercel)
- **Simulasi Pesanan Tunggal & Live Auto-Predict**: Dual-mode input lokasi (Koordinat Haversine + 5 preset kota India *atau* slider jarak `Distance_km`), 4 skenario cepat 1-klik, diagram alur inferensi animatif (`01 → 04`), *Risk Gauge* interaktif, serta daftar rekomendasi mitigasi operasional (*Responsible AI*, bebas diskriminasi usia).
- **Simulasi Intervensi What-If**: Mengukur sensitivitas perubahan rating kurir, jarak *micro-hub*, dan armada terhadap probabilitas keterlambatan sebelum dan sesudah intervensi.
- **Global Policy Threshold Switcher**: Berpindah secara instan antara `Prime (0.45)`, `Seimbang (0.64)`, dan `Ketat (0.78)` yang langsung menyinkronkan tab `Simulasi` maupun `Batch CSV`.
- **Batch CSV Uploader & Screener**: Unggah berkas CSV (maks. 20 MB / hingga 50.000 baris, mendukung penuh `amazon_delivery.csv`) atau muat 120 sampel nyata, penyaringan otomatis pesanan `High Risk (>65%)`, transparansi audit data korup/imputasi, dan *streaming* ekspor CSV penuh.
- **Dashboard Analitik & Kalkulator ROI**: Grafik Efek Pareto (`27,1% → 86,3%`), perbandingan 3 lapis *Raw vs Final*, *Permutation Feature Importance*, distribusi wilayah & audit *confounding* armada, serta kalkulator dampak bisnis bulanan interaktif yang tersinkronisasi dengan `GET /api/analytics`.

### Backend (`backend/` — siap deploy ke Render / Railway / Docker)
- FastAPI + `model_keterlambatan_amazon.joblib` (`scikit-learn==1.9.0`) + validasi Pydantic ketat (`Literal`) & batas upload 20 MB:
  - `GET /health` — status server, daftar fitur, & konfigurasi ambang kebijakan
  - `POST /api/predict` — inferensi pesanan tunggal + *feature engineering* Haversine + *Prescriptive Decision Engine*
  - `POST /api/what-if` — simulasi *counterfactual* observasional sebelum vs sesudah intervensi
  - `POST /api/batch` — *screening* massal CSV (*vectorized*, hingga 50.000 baris) dengan pelacakan baris korup & imputasi
  - `GET /api/batch/export/{batch_id}` — unduh *streaming* seluruh baris hasil prediksi CSV
  - `GET /api/batch/sample` — 120 sampel nyata untuk demo cepat
  - `GET /api/analytics` — metrik evaluasi model terverifikasi

---

## Menjalankan Secara Lokal

### 1. Backend FastAPI (Port 8000)
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend Next.js (Port 3000)
```bash
cd frontend
npm install
npm run dev
```

Atau di Windows PowerShell (dari root folder):
```powershell
.\start-dev.ps1
```

Buka **http://localhost:3000** (dan dokumentasi Swagger API di **http://127.0.0.1:8000/docs**).

---

## Panduan Deploy Online (Render + Vercel)

### 1. Deploy Backend FastAPI ke Render (Docker / Python)
1. Buka [Render](https://render.com) → **New Web Service** → hubungkan repository GitHub ini.
2. Atur **Root Directory** = `backend`.
3. Pilih Runtime **Docker** *(otomatis menggunakan `backend/Dockerfile` dengan `python:3.12-slim` & `scikit-learn==1.9.0`)* atau Python (`pip install -r requirements.txt` / `uvicorn main:app --host 0.0.0.0 --port $PORT`).
4. Setelah live, salin URL backend (contoh: `https://amazon-delivery-api.onrender.com`).

### 2. Deploy Frontend Next.js ke Vercel
1. Buka [Vercel](https://vercel.com) → **Add New Project** → impor repository GitHub yang sama.
2. Atur **Root Directory** = `frontend`.
3. Tambahkan Environment Variable:
   - `NEXT_PUBLIC_API_URL` = URL backend Render Anda (tanpa `/` di akhir).
4. Klik **Deploy**.
