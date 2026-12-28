export type MatrixMode = '4x4' | '5x5';

export type RiskCategory =
  | 'Kebijakan'
  | 'Bencana'
  | 'Kecurangan/Fraud'
  | 'Kepatuhan'
  | 'Operasional'
  | 'Pemangku Kepentingan'
  | 'Kemitraan'
  | 'Reputasi'
  | 'Keuangan';

export type CauseSource = 'Internal' | 'Eksternal';
export type CauseType =
  | 'Man'
  | 'Method'
  | 'Machine'
  | 'Environment'
  | 'Management/Control'
  | 'Money'
  | 'Material';
export type Controlability = 'Controlable' | 'Uncontrolable';
export type ImpactType = 'Keuangan' | 'Kinerja' | 'Reputasi' | 'Hukum' | 'Pelayanan Publik';

export type SheetId =
  | 'kebijakan'
  | 'ruang-lingkup'
  | 'konteks-pemda'
  | 'konteks-strategis'
  | 'identifikasi-strategis'
  | 'rtp-strategis'
  | 'infokom-strategis'
  | 'konteks-operasional'
  | 'identifikasi-operasional'
  | 'rtp-operasional'
  | 'infokom-operasional'
  | 'helper-prioritas'
  | 'dasar-hukum';

export type LegalBasisCategory =
  | 'kebijakan_risiko'
  | 'rpjmd'
  | 'renstra'
  | 'rkpd_renja'
  | 'dpa'
  | 'lainnya';

export interface UploadedDocumentMeta {
  name: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
}

export interface LegalBasisItem {
  id: string;
  nomor: string;
  judul: string;
  kategori: LegalBasisCategory;
  tahun: string;
  ringkasan: string;
  masuk_ruang_lingkup: boolean;
  target_modul: SheetId[];
  uploaded_file?: UploadedDocumentMeta;
}

export interface RiskPolicyConfig {
  matrixMode: MatrixMode;
  riskAppetite: number;
  tahunPenilaian: string;
  namaOpd: string;
  kepalaOpd: string;
}

export interface ScopeItem {
  id: string;
  nomor: number;
  sumber_data: string;
  keterangan: string;
}

export interface PemdaStrategicContext {
  id: string;
  no: number;
  dasar_hukum_id?: string;
  misi_tujuan_rpjmd: string;
  indikator_tujuan: string;
  sasaran_rpjmd: string;
  indikator_sasaran: string;
  program_rpjmd: string;
  indikator_program: string;
  ai_generated?: boolean;
  ai_generated_at?: string;
}

export interface StrategicContext {
  id: string;
  tujuan_strategis: string;
  sasaran_strategis: string;
  iku: string;
  target_iku: number;
  satuan_iku: string;
  ai_generated?: boolean;
  ai_generated_at?: string;
}

export interface StrategicRisk {
  id: string;
  context_id?: string;
  no_tujuan: number;
  tujuan_strategis: string;
  no_sasaran: number;
  sasaran_strategis: string;
  iku: string;
  kode: string;
  tahun: string;
  no_risiko: string;
  jenis_risiko: RiskCategory;
  uraian_risiko: string;
  pemilik_risiko: string;
  uraian_sebab: string;
  sumber_sebab: CauseSource;
  jenis_sebab: CauseType;
  c_uc: Controlability;
  uraian_dampak: string;
  pihak_terkena: string;
  jenis_dampak: ImpactType;
  skala_dampak: number;
  ket_dampak: string;
  skala_kemungkinan: number;
  ket_kemungkinan: string;
  ai_generated?: boolean;
  ai_generated_at?: string;
}

export interface RtpRecord {
  risk_id: string;
  pengendalian_sudah_ada: string;
  celah_pengendalian: string;
  rencana_tindak_pengendalian: string;
  residual_skala_dampak: number;
  residual_skala_kemungkinan: number;
  ai_generated?: boolean;
  ai_generated_at?: string;
}

export interface InfokomMonitoringRecord {
  risk_id: string;
  media_sarana: string;
  penyedia_informasi: string;
  penerima_informasi: string;
  rencana_waktu_infokom: string;
  realisasi_waktu_infokom: string;
  ket_infokom: string;
  metode_pemantauan: string;
  pj_pemantauan: string;
  rencana_waktu_pemantauan: string;
  realisasi_waktu_pemantauan: string;
  ket_pemantauan: string;
}

export interface ProgramBudget {
  id: string;
  program: string;
  indikator_program: string;
  target_program: number;
  satuan_target_program: string;
  anggaran_program: number;
  total_anggaran_belanja: number;
  anggaran_program_perubahan: number | null;
  total_anggaran_belanja_perubahan: number | null;
}

export interface ActivitySubActivity {
  id: string;
  program: string;
  kegiatan: string;
  sub_kegiatan: string;
  indikator: string;
  target: number;
  satuan: string;
}

export interface OperationalRisk {
  id: string;
  no_program: number;
  program: string;
  no_kegiatan: number;
  kegiatan: string;
  no_sub_kegiatan: number;
  sub_kegiatan: string;
  indikator: string;
  tahapan_proses_bisnis: string;
  kode: string;
  tahun: string;
  no_risiko: string;
  jenis_risiko: RiskCategory;
  uraian_risiko: string;
  pemilik_risiko: string;
  uraian_sebab: string;
  sumber_sebab: CauseSource;
  jenis_sebab: CauseType;
  c_uc: Controlability;
  uraian_dampak: string;
  pihak_terkena: string;
  jenis_dampak: ImpactType;
  skala_dampak: number;
  ket_dampak: string;
  skala_kemungkinan: number;
  ket_kemungkinan: string;
}

export interface RiskAppData {
  policy: RiskPolicyConfig;
  legalBases: LegalBasisItem[];
  scopeItems: ScopeItem[];
  pemdaContexts: PemdaStrategicContext[];
  strategicContexts: StrategicContext[];
  strategicRisks: StrategicRisk[];
  strategicRtp: Record<string, RtpRecord>;
  strategicInfokom: Record<string, InfokomMonitoringRecord>;
  programBudgets: ProgramBudget[];
  activitySubActivities: ActivitySubActivity[];
  operationalRisks: OperationalRisk[];
  operationalRtp: Record<string, RtpRecord>;
  operationalInfokom: Record<string, InfokomMonitoringRecord>;
  renstraCatalog?: StrategicContext[];
}

export interface RiskLevelInfo {
  label: string;
  shortLabel: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  cellBg: string;
  cellText: string;
  hexFill: string;
  hexFont: string;
}
