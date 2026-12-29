import {
  CauseSource,
  CauseType,
  Controlability,
  ImpactType,
  MatrixMode,
  RiskCategory,
} from '../types/risk';

export interface ExtractedRpjmdRow {
  misi_tujuan_rpjmd: string;
  indikator_tujuan: string;
  sasaran_rpjmd: string;
  indikator_sasaran: string;
  program_rpjmd: string;
  indikator_program: string;
}

export interface ExtractedRenstraRow {
  tujuan_strategis: string;
  sasaran_strategis: string;
  iku: string;
  target_iku: number;
  satuan_iku: string;
}

export interface GeneratedStrategicRiskFields {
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

export interface GeneratedRtpFields {
  pengendalian_sudah_ada: string;
  celah_pengendalian: string;
  rencana_tindak_pengendalian: string;
  residual_skala_dampak: number;
  residual_skala_kemungkinan: number;
}

async function postAiJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const rawText = await res.text();
  let payload: Record<string, unknown> = {};
  if (rawText.trim()) {
    try {
      payload = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      // non-json error response
    }
  }
  if (!res.ok) {
    if (typeof payload.error === 'string' && payload.error.trim()) {
      throw new Error(payload.error);
    }
    if (res.status === 404) {
      throw new Error(
        'Endpoint API AI tidak ditemukan (404). Pastikan folder api/ dan vercel.json sudah terdeploy ke Vercel.'
      );
    }
    if (res.status === 413) {
      throw new Error(
        'Ukuran berkas terlalu besar untuk batas serverless Vercel (maks. ~3 MB). Kompres PDF atau unggah file Excel/CSV/TXT yang lebih ringkas.'
      );
    }
    if (res.status === 504) {
      throw new Error(
        'Permintaan AI melewati batas waktu server (504). Silakan coba ulangi kembali.'
      );
    }
    const plainSnippet = rawText
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
    if (plainSnippet) {
      throw new Error(`Permintaan AI gagal (kode ${res.status}): ${plainSnippet}`);
    }
    throw new Error(`Permintaan AI gagal (kode ${res.status}).`);
  }
  return payload as T;
}

export async function extractRpjmdFromDocument(params: {
  fileName: string;
  mimeType: string;
  base64Data: string;
  opdName?: string;
}): Promise<ExtractedRpjmdRow[]> {
  const data = await postAiJson<{ rows: ExtractedRpjmdRow[] }>(
    '/api/ai/extract-rpjmd',
    params
  );
  return Array.isArray(data.rows) ? data.rows : [];
}

export async function extractRenstraFromDocument(params: {
  fileName: string;
  mimeType: string;
  base64Data: string;
  opdName?: string;
  tahunPenilaian?: string;
}): Promise<ExtractedRenstraRow[]> {
  const data = await postAiJson<{ rows: ExtractedRenstraRow[] }>(
    '/api/ai/extract-renstra',
    params
  );
  return Array.isArray(data.rows) ? data.rows : [];
}

export async function generateStrategicRiskWithAi(params: {
  tujuan_strategis: string;
  sasaran_strategis: string;
  iku: string;
  target_iku?: number;
  satuan_iku?: string;
  nama_opd?: string;
  matrix_mode: MatrixMode;
  skala_dampak?: number;
  skala_kemungkinan?: number;
  existing_risks?: string[];
}): Promise<GeneratedStrategicRiskFields> {
  const data = await postAiJson<{ result: GeneratedStrategicRiskFields }>(
    '/api/ai/generate-strategic-risk',
    params
  );
  return data.result;
}

export interface BatchStrategicRiskRequestItem {
  item_index: number;
  tujuan_strategis: string;
  sasaran_strategis: string;
  iku: string;
  target_iku?: number;
  satuan_iku?: string;
  existing_risks?: string[];
}

export async function generateStrategicRisksBatchWithAi(params: {
  items: BatchStrategicRiskRequestItem[];
  nama_opd?: string;
  matrix_mode: MatrixMode;
}): Promise<Array<{ item_index: number; result: GeneratedStrategicRiskFields }>> {
  const data = await postAiJson<{
    results: Array<{ item_index: number; result: GeneratedStrategicRiskFields }>;
  }>('/api/ai/generate-strategic-risk-batch', params);
  return Array.isArray(data.results) ? data.results : [];
}

export async function generateRtpWithAi(params: {
  kode_risiko: string;
  uraian_risiko: string;
  uraian_sebab: string;
  uraian_dampak: string;
  pemilik_risiko: string;
  skala_dampak: number;
  skala_kemungkinan: number;
  matrix_mode: MatrixMode;
  nama_opd?: string;
}): Promise<GeneratedRtpFields> {
  const data = await postAiJson<{ result: GeneratedRtpFields }>(
    '/api/ai/generate-rtp',
    params
  );
  return data.result;
}
