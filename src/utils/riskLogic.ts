import { MatrixMode, RiskLevelInfo } from '../types/risk';

export const RISK_CATEGORIES = [
  'Kebijakan',
  'Bencana',
  'Kecurangan/Fraud',
  'Kepatuhan',
  'Operasional',
  'Pemangku Kepentingan',
  'Kemitraan',
  'Reputasi',
  'Keuangan',
] as const;

export const STRATEGIC_RISK_CATEGORIES = [
  'Kebijakan',
  'Bencana',
  'Kecurangan/Fraud',
  'Kepatuhan',
  'Operasional',
  'Pemangku Kepentingan',
  'Kemitraan',
] as const;

export const CAUSE_SOURCES = ['Internal', 'Eksternal'] as const;
export const CAUSE_TYPES = [
  'Man',
  'Method',
  'Machine',
  'Environment',
  'Management/Control',
  'Money',
  'Material',
] as const;

export const STRATEGIC_CAUSE_TYPES = [
  'Man',
  'Method',
  'Machine',
  'Environment',
  'Management/Control',
  'Money',
] as const;

export const CONTROLABILITY_OPTIONS = ['Controlable', 'Uncontrolable'] as const;
export const IMPACT_TYPES = ['Keuangan', 'Kinerja', 'Reputasi', 'Hukum', 'Pelayanan Publik'] as const;
export const STRATEGIC_IMPACT_TYPES = ['Keuangan', 'Kinerja', 'Reputasi', 'Hukum'] as const;

export const DASAR_HUKUM = [
  {
    nomor: 'PERBUP Blora No. 42 Tahun 2022',
    judul: 'Pedoman Penyelenggaraan Manajemen Risiko di Lingkungan Pemerintah Kabupaten Blora',
    ringkasan:
      'Menetapkan kerangka kerja, struktur pemilik risiko, skala dampak & kemungkinan 4×4, serta ambang batas selera risiko (Risk Appetite) di perangkat daerah.',
  },
  {
    nomor: 'SE Bupati Blora No. 050/1132/2024',
    judul: 'Penyusunan dan Pemutakhiran Register Risiko Perangkat Daerah Tahun 2024',
    ringkasan:
      'Arahan penyelarasan identifikasi risiko strategis dan operasional terhadap dokumen perencanaan daerah (RPJMD, Renstra, RKPD, dan Renja).',
  },
  {
    nomor: 'SE Bupati Blora No. 000.7.2/1607/2025',
    judul: 'Penguatan Pengendalian Intern dan Rencana Tindak Pengendalian (RTP) OPD',
    ringkasan:
      'Mewajibkan setiap perangkat daerah menyusun celah pengendalian, RTP terukur, serta pemantauan triwulanan atas risiko prioritas.',
  },
  {
    nomor: 'SE Bupati Blora No. 000.7.2/0311/2026',
    judul: 'Standardisasi Kertas Kerja Pembantu Identifikasi Risiko Tahun 2026–2027',
    ringkasan:
      'Penyesuaian kertas kerja 12 sheet menuju kesiapan transisi skala matriks 5×5 sesuai rekomendasi peningkatan maturitas SPIP BPKP.',
  },
];

export const SCALE_LABELS_4X4 = {
  dampak: [
    { nilai: 1, label: 'Tidak Signifikan', deskripsi: 'Gangguan minimal pada layanan/tujuan, dampak keuangan < 1% anggaran.' },
    { nilai: 2, label: 'Kurang Signifikan', deskripsi: 'Keterlambatan layanan terbatas, keluhan lokal, dampak keuangan 1%–5%.' },
    { nilai: 3, label: 'Signifikan', deskripsi: 'Capaian IKU/program terganggu nyata, sorotan media lokal, dampak 5%–10%.' },
    { nilai: 4, label: 'Sangat Signifikan', deskripsi: 'Kegagalan tujuan strategis, temuan audit material/hukum, dampak > 10%.' },
  ],
  kemungkinan: [
    { nilai: 1, label: 'Jarang Terjadi', deskripsi: 'Probabilitas < 10% dalam 1 tahun, sangat jarang terjadi.' },
    { nilai: 2, label: 'Kadang Terjadi', deskripsi: 'Probabilitas 10%–30% dalam 1 tahun, terjadi pada kondisi tertentu.' },
    { nilai: 3, label: 'Sering Terjadi', deskripsi: 'Probabilitas 30%–60% dalam 1 tahun, berulang secara periodik.' },
    { nilai: 4, label: 'Sangat Sering', deskripsi: 'Probabilitas > 60% dalam 1 tahun, hampir pasti terjadi tanpa kontrol.' },
  ],
};

export const SCALE_LABELS_5X5 = {
  dampak: [
    { nilai: 1, label: 'Tidak Signifikan', deskripsi: 'Dampak sangat kecil terhadap capaian kinerja maupun anggaran.' },
    { nilai: 2, label: 'Minor', deskripsi: 'Penurunan mutu layanan ringan, dapat diselesaikan di tingkat bidang.' },
    { nilai: 3, label: 'Moderat', deskripsi: 'Terganggunya sebagian target sub kegiatan dan keluhan masyarakat.' },
    { nilai: 4, label: 'Signifikan', deskripsi: 'Target IKU/program tidak tercapai signifikan dan risiko reputasi daerah.' },
    { nilai: 5, label: 'Sangat Signifikan', deskripsi: 'Dampak luas pada masyarakat rentan, implikasi hukum, dan audit BPK.' },
  ],
  kemungkinan: [
    { nilai: 1, label: 'Hampir Tidak Terjadi', deskripsi: 'Probabilitas < 5%, hanya terjadi pada keadaan luar biasa.' },
    { nilai: 2, label: 'Jarang Terjadi', deskripsi: 'Probabilitas 5%–20%, dapat terjadi sekali dalam beberapa tahun.' },
    { nilai: 3, label: 'Kadang Terjadi', deskripsi: 'Probabilitas 20%–50%, berpotensi terjadi dalam tahun berjalan.' },
    { nilai: 4, label: 'Sering Terjadi', deskripsi: 'Probabilitas 50%–80%, kerap muncul pada siklus pelaksanaan anggaran.' },
    { nilai: 5, label: 'Hampir Pasti Terjadi', deskripsi: 'Probabilitas > 80%, terjadi berulang jika tidak dimitigasi.' },
  ],
};

export function getMaxScale(mode: MatrixMode): number {
  return mode === '4x4' ? 4 : 5;
}

export function clampScale(value: number, mode: MatrixMode): number {
  const max = getMaxScale(mode);
  const num = Number.isFinite(value) ? Math.round(value) : 1;
  return Math.max(1, Math.min(max, num));
}

export function computeRiskScore(dampak: number, kemungkinan: number, mode: MatrixMode): number {
  const d = clampScale(dampak, mode);
  const k = clampScale(kemungkinan, mode);
  return d * k;
}

export function getRiskLevel(score: number, mode: MatrixMode): RiskLevelInfo {
  if (mode === '4x4') {
    if (score >= 12) {
      return {
        label: 'Sangat Tinggi',
        shortLabel: 'S. Tinggi',
        bgClass: 'bg-red-50',
        textClass: 'text-red-800',
        borderClass: 'border-red-200',
        cellBg: 'bg-red-100 hover:bg-red-200/80',
        cellText: 'text-red-900',
        hexFill: 'FECACA',
        hexFont: '991B1B',
      };
    }
    if (score >= 6) {
      return {
        label: 'Tinggi',
        shortLabel: 'Tinggi',
        bgClass: 'bg-amber-50',
        textClass: 'text-amber-900',
        borderClass: 'border-amber-200',
        cellBg: 'bg-amber-100 hover:bg-amber-200/80',
        cellText: 'text-amber-950',
        hexFill: 'FDE68A',
        hexFont: '92400E',
      };
    }
    if (score >= 3) {
      return {
        label: 'Rendah',
        shortLabel: 'Rendah',
        bgClass: 'bg-sky-50',
        textClass: 'text-sky-900',
        borderClass: 'border-sky-200',
        cellBg: 'bg-sky-100 hover:bg-sky-200/80',
        cellText: 'text-sky-950',
        hexFill: 'BAE6FD',
        hexFont: '075985',
      };
    }
    return {
      label: 'Sangat Rendah',
      shortLabel: 'S. Rendah',
      bgClass: 'bg-emerald-50',
      textClass: 'text-emerald-800',
      borderClass: 'border-emerald-200',
      cellBg: 'bg-emerald-100 hover:bg-emerald-200/80',
      cellText: 'text-emerald-950',
      hexFill: 'BBF7D0',
      hexFont: '166534',
    };
  }

  // Skala 5x5 (Rekomendasi BPKP)
  if (score >= 20) {
    return {
      label: 'Sangat Tinggi',
      shortLabel: 'S. Tinggi',
      bgClass: 'bg-red-50',
      textClass: 'text-red-800',
      borderClass: 'border-red-200',
      cellBg: 'bg-red-100 hover:bg-red-200/80',
      cellText: 'text-red-900',
      hexFill: 'FECACA',
      hexFont: '991B1B',
    };
  }
  if (score >= 16) {
    return {
      label: 'Tinggi',
      shortLabel: 'Tinggi',
      bgClass: 'bg-orange-50',
      textClass: 'text-orange-900',
      borderClass: 'border-orange-200',
      cellBg: 'bg-orange-100 hover:bg-orange-200/80',
      cellText: 'text-orange-950',
      hexFill: 'FED7AA',
      hexFont: '9A3412',
    };
  }
  if (score >= 12) {
    return {
      label: 'Moderate',
      shortLabel: 'Moderate',
      bgClass: 'bg-yellow-50',
      textClass: 'text-yellow-900',
      borderClass: 'border-yellow-200',
      cellBg: 'bg-yellow-100 hover:bg-yellow-200/80',
      cellText: 'text-yellow-950',
      hexFill: 'FEF08A',
      hexFont: '854D0E',
    };
  }
  if (score >= 6) {
    return {
      label: 'Rendah',
      shortLabel: 'Rendah',
      bgClass: 'bg-sky-50',
      textClass: 'text-sky-900',
      borderClass: 'border-sky-200',
      cellBg: 'bg-sky-100 hover:bg-sky-200/80',
      cellText: 'text-sky-950',
      hexFill: 'BAE6FD',
      hexFont: '075985',
    };
  }
  return {
    label: 'Sangat Rendah',
    shortLabel: 'S. Rendah',
    bgClass: 'bg-emerald-50',
    textClass: 'text-emerald-800',
    borderClass: 'border-emerald-200',
    cellBg: 'bg-emerald-100 hover:bg-emerald-200/80',
    cellText: 'text-emerald-950',
    hexFill: 'BBF7D0',
    hexFont: '166534',
  };
}

export function formatRupiah(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(value);
}

export function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
