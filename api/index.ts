import express from 'express';
import type { Express, NextFunction, Request, Response, Router } from 'express';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const GEMINI_MODEL = 'gemini-helium';

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB raw binary cap
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/csv',
  'text/markdown',
  'application/json',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const STRATEGIC_RISK_CATEGORIES = [
  'Kebijakan',
  'Bencana',
  'Kecurangan/Fraud',
  'Kepatuhan',
  'Operasional',
  'Pemangku Kepentingan',
  'Kemitraan',
] as const;

const STRATEGIC_CAUSE_SOURCES = ['Internal', 'Eksternal'] as const;
const STRATEGIC_CAUSE_TYPES = [
  'Man',
  'Method',
  'Machine',
  'Environment',
  'Management/Control',
  'Money',
] as const;
const STRATEGIC_CONTROLABILITY = ['Controlable', 'Uncontrolable'] as const;
const STRATEGIC_IMPACT_TYPES = ['Keuangan', 'Kinerja', 'Reputasi', 'Hukum'] as const;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY belum dikonfigurasi. Tambahkan Environment Variable GEMINI_API_KEY di Vercel (Settings > Environment Variables) lalu Redeploy, atau pada panel Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? Math.round(val) : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function pickEnum<T extends string>(
  val: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  if (typeof val === 'string') {
    const exact = allowed.find((a) => a.toLowerCase() === val.trim().toLowerCase());
    if (exact) return exact;
  }
  return fallback;
}

function cleanStr(val: unknown, maxLen = 1500): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

async function extractExcelTextFromBuffer(buf: Buffer): Promise<string> {
  // Lazy dynamic import avoids CJS/ESM cold-start overhead on non-Excel AI calls
  const excelMod = await import('exceljs');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ExcelJS = ((excelMod as any).default ?? excelMod) as typeof import('exceljs');
  const wb = new ExcelJS.Workbook();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await wb.xlsx.load(buf as any);
  const parts: string[] = [];
  let charBudget = 60000;
  for (const ws of wb.worksheets) {
    if (charBudget <= 0) break;
    parts.push(`=== SHEET: ${ws.name} ===`);
    ws.eachRow((row, rowNumber) => {
      if (charBudget <= 0) return;
      const vals: string[] = [];
      row.eachCell({ includeEmpty: false }, (cell) => {
        const text = cell.text?.trim();
        if (text) vals.push(text);
      });
      if (vals.length > 0) {
        const line = `R${rowNumber}: ${vals.join(' | ')}`;
        parts.push(line);
        charBudget -= line.length + 1;
      }
    });
  }
  return parts.join('\n');
}

type DocumentContentBlock =
  | { type: 'text'; text: string }
  | { type: 'document'; mime_type: string; data: string }
  | { type: 'image'; mime_type: string; data: string };

async function buildDocumentInputBlocks(
  fileName: string,
  mimeType: string,
  base64Data: string,
  promptText: string
): Promise<DocumentContentBlock[]> {
  const normalizedMime = (mimeType || '').toLowerCase().split(';')[0].trim();
  const ext = path.extname(fileName || '').toLowerCase();

  let effectiveMime = normalizedMime;
  if (!effectiveMime || effectiveMime === 'application/octet-stream') {
    if (ext === '.pdf') effectiveMime = 'application/pdf';
    else if (ext === '.xlsx')
      effectiveMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    else if (ext === '.csv') effectiveMime = 'text/csv';
    else if (ext === '.txt' || ext === '.md') effectiveMime = 'text/plain';
    else if (ext === '.png') effectiveMime = 'image/png';
    else if (ext === '.jpg' || ext === '.jpeg') effectiveMime = 'image/jpeg';
  }

  if (!ALLOWED_MIME_TYPES.has(effectiveMime)) {
    throw new Error(
      `Format dokumen "${fileName}" (${effectiveMime || 'tidak dikenal'}) belum didukung. Gunakan PDF, Excel (.xlsx), CSV, TXT, atau gambar (PNG/JPG).`
    );
  }

  const rawBuffer = Buffer.from(base64Data, 'base64');
  if (rawBuffer.length === 0) {
    throw new Error('Berkas dokumen kosong atau tidak dapat dibaca.');
  }
  if (rawBuffer.length > MAX_FILE_BYTES) {
    throw new Error('Ukuran dokumen melebihi batas maksimal 15 MB.');
  }

  if (effectiveMime === 'application/pdf') {
    return [
      {
        type: 'document',
        mime_type: 'application/pdf',
        data: base64Data,
      },
      { type: 'text', text: promptText },
    ];
  }

  if (effectiveMime.startsWith('image/')) {
    return [
      {
        type: 'image',
        mime_type: effectiveMime,
        data: base64Data,
      },
      { type: 'text', text: promptText },
    ];
  }

  if (
    effectiveMime ===
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    effectiveMime === 'application/vnd.ms-excel'
  ) {
    const extracted = await extractExcelTextFromBuffer(rawBuffer);
    if (!extracted.trim()) {
      throw new Error('Berkas Excel tidak memiliki teks yang dapat diekstrak.');
    }
    return [
      {
        type: 'text',
        text: `ISI DOKUMEN EXCEL (${fileName}):\n${extracted}\n\n${promptText}`,
      },
    ];
  }

  // Plain text / CSV / JSON / Markdown
  const textContent = rawBuffer.toString('utf-8').slice(0, 80000);
  return [
    {
      type: 'text',
      text: `ISI DOKUMEN (${fileName}):\n${textContent}\n\n${promptText}`,
    },
  ];
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const rawMsg = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|belum dikonfigurasi/i.test(rawMsg)) {
    return {
      status: 400,
      message: /belum dikonfigurasi/i.test(rawMsg)
        ? rawMsg
        : 'Kunci API Gemini tidak valid atau belum terpasang. Periksa GEMINI_API_KEY pada Environment Variables Vercel atau Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(rawMsg)) {
    return {
      status: 429,
      message:
        'Kuota permintaan AI sementara terlampaui. Silakan coba beberapa saat lagi atau periksa kuota GEMINI_API_KEY Anda.',
    };
  }
  return {
    status: 500,
    message: rawMsg || 'Terjadi kesalahan saat memproses permintaan AI.',
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|belum dikonfigurasi/i.test(msg)) {
    return false;
  }
  return /429|RESOURCE_EXHAUSTED|quota|500|502|503|504|UNAVAILABLE|DEADLINE_EXCEEDED|timeout|fetch failed|ECONNRESET|ETIMEDOUT|JSON/i.test(
    msg
  );
}

async function callGeminiWithRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt >= maxAttempts || !isRetryableGeminiError(err)) {
        throw err;
      }
      const delayMs = Math.min(8000, 1200 * Math.pow(2, attempt - 1));
      await sleep(delayMs);
    }
  }
  throw lastErr;
}

function parseJsonResponse<T>(rawText: string | undefined, fallback: T): T {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) return fallback;
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('Respons JSON AI tidak dapat diurai.');
  }
}

/**
 * Safe JSON body parser compatible with both Node Express (`server.ts`)
 * and Vercel Serverless Functions (where Vercel may pre-parse `req.body`).
 */
export function mountSafeJsonParser(app: Express): void {
  const jsonParser = express.json({ limit: '25mb' });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.body !== undefined) {
      if (typeof req.body === 'string' && req.body.trim()) {
        try {
          req.body = JSON.parse(req.body);
        } catch {
          // leave raw string
        }
      } else if (Buffer.isBuffer(req.body) && req.body.length > 0) {
        try {
          req.body = JSON.parse(req.body.toString('utf-8'));
        } catch {
          // leave buffer
        }
      }
      next();
      return;
    }
    jsonParser(req, res, next);
  });
}

export function createAiRouter(): Router {
  const router = express.Router();

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
      runtime: process.env.VERCEL ? 'vercel' : 'node',
    });
  });

  // 1. Extract RPJMD -> 0. Konteks Strategis Pemda
  router.post('/ai/extract-rpjmd', async (req: Request, res: Response) => {
    try {
      const { fileName, mimeType, base64Data, opdName } = req.body ?? {};
      if (typeof fileName !== 'string' || typeof base64Data !== 'string') {
        res.status(400).json({ error: 'File dokumen RPJMD wajib disertakan.' });
        return;
      }

      const ai = getAiClient();
      const targetOpd =
        cleanStr(opdName, 200) ||
        'Dinas Sosial, Pemberdayaan Perempuan dan Perlindungan Anak Kabupaten Blora';

      const promptText = `Anda adalah analis perencanaan pemerintah daerah Indonesia yang ahli membaca dokumen RPJMD.
Bacalah dokumen RPJMD terlampir secara cermat, lalu ekstrak baris-baris Konteks Strategis Pemda yang relevan (khususnya yang terkait urusan ${targetOpd}, atau seluruh misi/tujuan/sasaran/program utama yang terdapat dalam dokumen).
Kembalikan JSON dengan daftar "rows" berisi objek dengan field:
- misi_tujuan_rpjmd: Misi dan/atau Tujuan RPJMD
- indikator_tujuan: Indikator Tujuan RPJMD
- sasaran_rpjmd: Sasaran RPJMD
- indikator_sasaran: Indikator Sasaran RPJMD
- program_rpjmd: Program Prioritas / Program RPJMD
- indikator_program: Indikator Program RPJMD

Aturan penting:
- Gunakan Bahasa Indonesia formal birokrasi sesuai isi dokumen.
- Jangan mengarang data yang bertentangan dengan dokumen; jika suatu kolom indikator tidak tertulis eksplisit pada baris tersebut, rangkum indikator terkait dari bagian dokumen yang sama secara akurat.
- Ekstrak minimal 1 hingga maksimal 20 baris terpenting yang lengkap.`;

      const inputBlocks = await buildDocumentInputBlocks(
        fileName,
        mimeType || '',
        base64Data,
        promptText
      );

      const parsed = await callGeminiWithRetry(async () => {
        const interaction = await ai.interactions.create({
          model: GEMINI_MODEL,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          input: inputBlocks as any,
          store: false,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                rows: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      misi_tujuan_rpjmd: { type: 'string' },
                      indikator_tujuan: { type: 'string' },
                      sasaran_rpjmd: { type: 'string' },
                      indikator_sasaran: { type: 'string' },
                      program_rpjmd: { type: 'string' },
                      indikator_program: { type: 'string' },
                    },
                    required: [
                      'misi_tujuan_rpjmd',
                      'indikator_tujuan',
                      'sasaran_rpjmd',
                      'indikator_sasaran',
                      'program_rpjmd',
                      'indikator_program',
                    ],
                  },
                },
              },
              required: ['rows'],
            },
          },
        });

        return parseJsonResponse<{ rows?: Array<Record<string, unknown>> }>(
          interaction.output_text,
          { rows: [] }
        );
      });

      const rows = (Array.isArray(parsed.rows) ? parsed.rows : [])
        .map((r) => ({
          misi_tujuan_rpjmd: cleanStr(r.misi_tujuan_rpjmd, 600),
          indikator_tujuan: cleanStr(r.indikator_tujuan, 600),
          sasaran_rpjmd: cleanStr(r.sasaran_rpjmd, 600),
          indikator_sasaran: cleanStr(r.indikator_sasaran, 600),
          program_rpjmd: cleanStr(r.program_rpjmd, 600),
          indikator_program: cleanStr(r.indikator_program, 600),
        }))
        .filter((r) => r.misi_tujuan_rpjmd || r.sasaran_rpjmd || r.program_rpjmd);

      res.json({ rows });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Extract RENSTRA -> 1.1 Penetapan Konteks Strategis
  router.post('/ai/extract-renstra', async (req: Request, res: Response) => {
    try {
      const { fileName, mimeType, base64Data, opdName, tahunPenilaian } = req.body ?? {};
      if (typeof fileName !== 'string' || typeof base64Data !== 'string') {
        res.status(400).json({ error: 'File dokumen RENSTRA wajib disertakan.' });
        return;
      }

      const ai = getAiClient();
      const targetOpd =
        cleanStr(opdName, 200) ||
        'Dinas Sosial, Pemberdayaan Perempuan dan Perlindungan Anak Kabupaten Blora';
      const tahun = cleanStr(tahunPenilaian, 10) || '2027';

      const promptText = `Anda adalah analis perencanaan OPD Indonesia yang ahli membaca dokumen RENSTRA Perangkat Daerah (${targetOpd}).
Bacalah dokumen RENSTRA terlampir secara menyeluruh dan ekstrak seluruh hubungan hierarki Tujuan Strategis -> Sasaran Strategis -> Indikator Kinerja Utama (IKU) -> Target IKU (prioritaskan target tahun ${tahun} atau target akhir jika tahun ${tahun} tidak tercantum) -> Satuan IKU.
Kembalikan JSON dengan daftar "rows" berisi objek dengan field:
- tujuan_strategis: teks Tujuan Strategis (gunakan penulisan yang konsisten persis sama untuk setiap Sasaran/IKU yang berada di bawah Tujuan Strategis yang sama agar dapat dikelompokkan berdasarkan Tujuan Strategis)
- sasaran_strategis: teks Sasaran Strategis
- iku: teks Indikator Kinerja Utama (IKU) / Indikator Sasaran
- target_iku: angka target numerik (number, misalnya 95 atau 100 atau 820)
- satuan_iku: satuan target (misalnya %, Poin, Indeks, Orang, Dokumen, Kasus)

Pastikan Bahasa Indonesia formal birokrasi sesuai dokumen dan ekstrak minimal 1 hingga maksimal 30 baris IKU.`;

      const inputBlocks = await buildDocumentInputBlocks(
        fileName,
        mimeType || '',
        base64Data,
        promptText
      );

      const parsed = await callGeminiWithRetry(async () => {
        const interaction = await ai.interactions.create({
          model: GEMINI_MODEL,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          input: inputBlocks as any,
          store: false,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                rows: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      tujuan_strategis: { type: 'string' },
                      sasaran_strategis: { type: 'string' },
                      iku: { type: 'string' },
                      target_iku: { type: 'number' },
                      satuan_iku: { type: 'string' },
                    },
                    required: [
                      'tujuan_strategis',
                      'sasaran_strategis',
                      'iku',
                      'target_iku',
                      'satuan_iku',
                    ],
                  },
                },
              },
              required: ['rows'],
            },
          },
        });

        return parseJsonResponse<{ rows?: Array<Record<string, unknown>> }>(
          interaction.output_text,
          { rows: [] }
        );
      });

      const rows = (Array.isArray(parsed.rows) ? parsed.rows : [])
        .map((r) => {
          const targetNum = Number(r.target_iku);
          return {
            tujuan_strategis: cleanStr(r.tujuan_strategis, 600),
            sasaran_strategis: cleanStr(r.sasaran_strategis, 600),
            iku: cleanStr(r.iku, 600),
            target_iku: Number.isFinite(targetNum) ? targetNum : 0,
            satuan_iku: cleanStr(r.satuan_iku, 80) || '%',
          };
        })
        .filter((r) => r.tujuan_strategis && r.iku);

      res.json({ rows });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. AI Auto-fill 1.2 Identifikasi & Analisis Risiko Strategis
  router.post('/ai/generate-strategic-risk', async (req: Request, res: Response) => {
    try {
      const {
        tujuan_strategis,
        sasaran_strategis,
        iku,
        target_iku,
        satuan_iku,
        nama_opd,
        matrix_mode,
        skala_dampak,
        skala_kemungkinan,
        existing_risks,
      } = req.body ?? {};

      const cleanIku = cleanStr(iku, 600);
      const cleanSasaran = cleanStr(sasaran_strategis, 600);
      const cleanTujuan = cleanStr(tujuan_strategis, 600);

      if (!cleanIku && !cleanSasaran) {
        res.status(400).json({
          error: 'Tujuan, Sasaran Strategis, dan IKU wajib dipilih terlebih dahulu.',
        });
        return;
      }

      const maxScale = matrix_mode === '5x5' ? 5 : 4;
      const lockedDampak =
        skala_dampak !== undefined && skala_dampak !== null && skala_dampak !== ''
          ? clampInt(skala_dampak, 1, maxScale, 3)
          : null;
      const lockedKemungkinan =
        skala_kemungkinan !== undefined &&
        skala_kemungkinan !== null &&
        skala_kemungkinan !== ''
          ? clampInt(skala_kemungkinan, 1, maxScale, 3)
          : null;

      const opd =
        cleanStr(nama_opd, 200) ||
        'Dinas Sosial, Pemberdayaan Perempuan dan Perlindungan Anak Kabupaten Blora';

      const existingHint =
        Array.isArray(existing_risks) && existing_risks.length > 0
          ? `\nHindari mengulang uraian risiko yang sudah ada berikut:\n- ${existing_risks
              .slice(0, 8)
              .map((x) => cleanStr(x, 200))
              .join('\n- ')}`
          : '';

      const scaleConstraint =
        lockedDampak && lockedKemungkinan
          ? `Gunakan tepat skala_dampak = ${lockedDampak} dan skala_kemungkinan = ${lockedKemungkinan} (skala 1 s.d. ${maxScale}), lalu susun ket_dampak dan ket_kemungkinan yang selaras persis dengan angka skala tersebut.`
          : `Tentukan skala_dampak (1 s.d. ${maxScale}) dan skala_kemungkinan (1 s.d. ${maxScale}) yang realistis (semakin besar angkanya semakin berat dampak / semakin sering kemungkinan), lalu susun ket_dampak dan ket_kemungkinan yang menjelaskan alasan skala tersebut secara konkret.`;

      const prompt = `Anda adalah konsultan Manajemen Risiko Pemerintah Daerah (SPIP Terintegrasi BPKP & PERBUP Blora No. 42/2022) untuk ${opd}.
Susun isian lengkap Identifikasi dan Analisis Risiko Strategis (Sheet 1.2) berdasarkan konteks strategis berikut:
- Tujuan Strategis: ${cleanTujuan}
- Sasaran Strategis: ${cleanSasaran}
- IKU: ${cleanIku}${target_iku !== undefined ? ` (Target: ${target_iku} ${cleanStr(satuan_iku, 40)})` : ''}${existingHint}

${scaleConstraint}

Aturan pilihan enum WAJIB persis salah satu dari daftar berikut:
- jenis_risiko: ${STRATEGIC_RISK_CATEGORIES.join(' | ')}
- sumber_sebab: ${STRATEGIC_CAUSE_SOURCES.join(' | ')}
- jenis_sebab: ${STRATEGIC_CAUSE_TYPES.join(' | ')}
- c_uc: ${STRATEGIC_CONTROLABILITY.join(' | ')}
- jenis_dampak: ${STRATEGIC_IMPACT_TYPES.join(' | ')}

Gunakan Bahasa Indonesia formal birokrasi yang tajam, spesifik, dan operasional untuk OPD Kabupaten Blora.`;

      const ai = getAiClient();
      const raw = await callGeminiWithRetry(async () => {
        const interaction = await ai.interactions.create({
          model: GEMINI_MODEL,
          input: prompt,
          store: false,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                jenis_risiko: { type: 'string', enum: [...STRATEGIC_RISK_CATEGORIES] },
                uraian_risiko: { type: 'string' },
                pemilik_risiko: { type: 'string' },
                uraian_sebab: { type: 'string' },
                sumber_sebab: { type: 'string', enum: [...STRATEGIC_CAUSE_SOURCES] },
                jenis_sebab: { type: 'string', enum: [...STRATEGIC_CAUSE_TYPES] },
                c_uc: { type: 'string', enum: [...STRATEGIC_CONTROLABILITY] },
                uraian_dampak: { type: 'string' },
                pihak_terkena: { type: 'string' },
                jenis_dampak: { type: 'string', enum: [...STRATEGIC_IMPACT_TYPES] },
                skala_dampak: { type: 'integer' },
                ket_dampak: { type: 'string' },
                skala_kemungkinan: { type: 'integer' },
                ket_kemungkinan: { type: 'string' },
              },
              required: [
                'jenis_risiko',
                'uraian_risiko',
                'pemilik_risiko',
                'uraian_sebab',
                'sumber_sebab',
                'jenis_sebab',
                'c_uc',
                'uraian_dampak',
                'pihak_terkena',
                'jenis_dampak',
                'skala_dampak',
                'ket_dampak',
                'skala_kemungkinan',
                'ket_kemungkinan',
              ],
            },
          },
        });
        return parseJsonResponse<Record<string, unknown>>(interaction.output_text, {});
      });

      res.json({
        result: {
          jenis_risiko: pickEnum(raw.jenis_risiko, STRATEGIC_RISK_CATEGORIES, 'Operasional'),
          uraian_risiko: cleanStr(raw.uraian_risiko, 800),
          pemilik_risiko: cleanStr(raw.pemilik_risiko, 200) || 'Kepala Dinas Sosial P3A',
          uraian_sebab: cleanStr(raw.uraian_sebab, 800),
          sumber_sebab: pickEnum(raw.sumber_sebab, STRATEGIC_CAUSE_SOURCES, 'Internal'),
          jenis_sebab: pickEnum(raw.jenis_sebab, STRATEGIC_CAUSE_TYPES, 'Method'),
          c_uc: pickEnum(raw.c_uc, STRATEGIC_CONTROLABILITY, 'Controlable'),
          uraian_dampak: cleanStr(raw.uraian_dampak, 800),
          pihak_terkena: cleanStr(raw.pihak_terkena, 300),
          jenis_dampak: pickEnum(raw.jenis_dampak, STRATEGIC_IMPACT_TYPES, 'Kinerja'),
          skala_dampak: lockedDampak ?? clampInt(raw.skala_dampak, 1, maxScale, 3),
          ket_dampak: cleanStr(raw.ket_dampak, 600),
          skala_kemungkinan: lockedKemungkinan ?? clampInt(raw.skala_kemungkinan, 1, maxScale, 3),
          ket_kemungkinan: cleanStr(raw.ket_kemungkinan, 600),
        },
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3b. AI Batch Auto-fill 1.2 Identifikasi & Analisis Risiko Strategis (multi-IKU in one Gemini call)
  router.post('/ai/generate-strategic-risk-batch', async (req: Request, res: Response) => {
    try {
      const { items, nama_opd, matrix_mode } = req.body ?? {};
      if (!Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'Daftar IKU untuk generate massal wajib diisi.' });
        return;
      }

      const safeItems = items
        .slice(0, 8)
        .map((rawItem: Record<string, unknown>, idx: number) => ({
          item_index:
            typeof rawItem?.item_index === 'number' && Number.isFinite(rawItem.item_index)
              ? Math.trunc(rawItem.item_index)
              : idx,
          tujuan_strategis: cleanStr(rawItem?.tujuan_strategis, 500),
          sasaran_strategis: cleanStr(rawItem?.sasaran_strategis, 500),
          iku: cleanStr(rawItem?.iku, 500),
          target_iku: rawItem?.target_iku,
          satuan_iku: cleanStr(rawItem?.satuan_iku, 40),
          existing_risks: Array.isArray(rawItem?.existing_risks)
            ? rawItem.existing_risks
                .slice(0, 4)
                .map((x) => cleanStr(x, 180))
                .filter(Boolean)
            : [],
        }))
        .filter((it) => it.iku || it.sasaran_strategis);

      if (safeItems.length === 0) {
        res.status(400).json({ error: 'Tidak ada data IKU valid untuk diproses.' });
        return;
      }

      const maxScale = matrix_mode === '5x5' ? 5 : 4;
      const opd =
        cleanStr(nama_opd, 200) ||
        'Dinas Sosial, Pemberdayaan Perempuan dan Perlindungan Anak Kabupaten Blora';

      const itemListBlock = safeItems
        .map((it) => {
          const targetLine =
            it.target_iku !== undefined && it.target_iku !== null
              ? ` (Target: ${it.target_iku} ${it.satuan_iku})`
              : '';
          const avoidLine =
            it.existing_risks.length > 0
              ? `\n  Hindari mengulang risiko: ${it.existing_risks.join('; ')}`
              : '';
          return `item_index=${it.item_index}:\n  - Tujuan Strategis: ${it.tujuan_strategis}\n  - Sasaran Strategis: ${it.sasaran_strategis}\n  - IKU: ${it.iku}${targetLine}${avoidLine}`;
        })
        .join('\n\n');

      const prompt = `Anda adalah konsultan Manajemen Risiko Pemerintah Daerah (SPIP Terintegrasi BPKP & PERBUP Blora No. 42/2022) untuk ${opd}.
Susun Identifikasi dan Analisis Risiko Strategis (Sheet 1.2) untuk SELURUH ${safeItems.length} item IKU berikut.
Anda WAJIB menghasilkan tepat ${safeItems.length} objek di dalam array "results", dengan nilai "item_index" persis sama dengan daftar di bawah:

${itemListBlock}

Aturan WAJIB untuk setiap item:
- Tentukan skala_dampak (1 s.d. ${maxScale}) dan skala_kemungkinan (1 s.d. ${maxScale}) yang realistis serta selaras dengan ket_dampak dan ket_kemungkinan.
- jenis_risiko WAJIB salah satu dari: ${STRATEGIC_RISK_CATEGORIES.join(' | ')}
- sumber_sebab WAJIB salah satu dari: ${STRATEGIC_CAUSE_SOURCES.join(' | ')}
- jenis_sebab WAJIB salah satu dari: ${STRATEGIC_CAUSE_TYPES.join(' | ')}
- c_uc WAJIB salah satu dari: ${STRATEGIC_CONTROLABILITY.join(' | ')}
- jenis_dampak WAJIB salah satu dari: ${STRATEGIC_IMPACT_TYPES.join(' | ')}
- Gunakan Bahasa Indonesia formal birokrasi yang ringkas, tajam, dan spesifik untuk masing-masing IKU.`;

      const ai = getAiClient();
      const parsed = await callGeminiWithRetry(async () => {
        const interaction = await ai.interactions.create({
          model: GEMINI_MODEL,
          input: prompt,
          store: false,
          generation_config: { thinking_level: 'minimal' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                results: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      item_index: { type: 'integer' },
                      jenis_risiko: { type: 'string', enum: [...STRATEGIC_RISK_CATEGORIES] },
                      uraian_risiko: { type: 'string' },
                      pemilik_risiko: { type: 'string' },
                      uraian_sebab: { type: 'string' },
                      sumber_sebab: { type: 'string', enum: [...STRATEGIC_CAUSE_SOURCES] },
                      jenis_sebab: { type: 'string', enum: [...STRATEGIC_CAUSE_TYPES] },
                      c_uc: { type: 'string', enum: [...STRATEGIC_CONTROLABILITY] },
                      uraian_dampak: { type: 'string' },
                      pihak_terkena: { type: 'string' },
                      jenis_dampak: { type: 'string', enum: [...STRATEGIC_IMPACT_TYPES] },
                      skala_dampak: { type: 'integer' },
                      ket_dampak: { type: 'string' },
                      skala_kemungkinan: { type: 'integer' },
                      ket_kemungkinan: { type: 'string' },
                    },
                    required: [
                      'item_index',
                      'jenis_risiko',
                      'uraian_risiko',
                      'pemilik_risiko',
                      'uraian_sebab',
                      'sumber_sebab',
                      'jenis_sebab',
                      'c_uc',
                      'uraian_dampak',
                      'pihak_terkena',
                      'jenis_dampak',
                      'skala_dampak',
                      'ket_dampak',
                      'skala_kemungkinan',
                      'ket_kemungkinan',
                    ],
                  },
                },
              },
              required: ['results'],
            },
          },
        });
        return parseJsonResponse<{ results?: Array<Record<string, unknown>> }>(
          interaction.output_text,
          { results: [] }
        );
      });

      const rawList = Array.isArray(parsed.results) ? parsed.results : [];
      const validIndexSet = new Set(safeItems.map((it) => it.item_index));
      const seenIndices = new Set<number>();

      const normalizedResults = rawList
        .map((raw, pos) => {
          const explicitIdx =
            typeof raw.item_index === 'number' && Number.isFinite(raw.item_index)
              ? Math.trunc(raw.item_index)
              : Number(raw.item_index);
          let resolvedIdx: number | undefined =
            Number.isFinite(explicitIdx) &&
            validIndexSet.has(explicitIdx) &&
            !seenIndices.has(explicitIdx)
              ? explicitIdx
              : safeItems[pos]?.item_index;
          if (resolvedIdx === undefined || seenIndices.has(resolvedIdx)) {
            resolvedIdx = safeItems.find((it) => !seenIndices.has(it.item_index))?.item_index;
          }
          if (resolvedIdx === undefined) return null;
          seenIndices.add(resolvedIdx);

          const uraianRisiko = cleanStr(raw.uraian_risiko, 800);
          if (!uraianRisiko) return null;

          return {
            item_index: resolvedIdx,
            result: {
              jenis_risiko: pickEnum(raw.jenis_risiko, STRATEGIC_RISK_CATEGORIES, 'Operasional'),
              uraian_risiko: uraianRisiko,
              pemilik_risiko: cleanStr(raw.pemilik_risiko, 200) || 'Kepala Dinas Sosial P3A',
              uraian_sebab: cleanStr(raw.uraian_sebab, 800),
              sumber_sebab: pickEnum(raw.sumber_sebab, STRATEGIC_CAUSE_SOURCES, 'Internal'),
              jenis_sebab: pickEnum(raw.jenis_sebab, STRATEGIC_CAUSE_TYPES, 'Method'),
              c_uc: pickEnum(raw.c_uc, STRATEGIC_CONTROLABILITY, 'Controlable'),
              uraian_dampak: cleanStr(raw.uraian_dampak, 800),
              pihak_terkena: cleanStr(raw.pihak_terkena, 300),
              jenis_dampak: pickEnum(raw.jenis_dampak, STRATEGIC_IMPACT_TYPES, 'Kinerja'),
              skala_dampak: clampInt(raw.skala_dampak, 1, maxScale, 3),
              ket_dampak: cleanStr(raw.ket_dampak, 600),
              skala_kemungkinan: clampInt(raw.skala_kemungkinan, 1, maxScale, 3),
              ket_kemungkinan: cleanStr(raw.ket_kemungkinan, 600),
            },
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      res.json({ results: normalizedResults });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4. AI Auto-fill 1.3 / 2.3 RTP & Residual Risk Expectation
  router.post('/ai/generate-rtp', async (req: Request, res: Response) => {
    try {
      const {
        kode_risiko,
        uraian_risiko,
        uraian_sebab,
        uraian_dampak,
        pemilik_risiko,
        skala_dampak,
        skala_kemungkinan,
        matrix_mode,
        nama_opd,
      } = req.body ?? {};

      const cleanRisk = cleanStr(uraian_risiko, 800);
      if (!cleanRisk) {
        res.status(400).json({ error: 'Uraian risiko wajib tersedia untuk menyusun RTP.' });
        return;
      }

      const maxScale = matrix_mode === '5x5' ? 5 : 4;
      const curD = clampInt(skala_dampak, 1, maxScale, 4);
      const curK = clampInt(skala_kemungkinan, 1, maxScale, 3);
      const opd =
        cleanStr(nama_opd, 200) ||
        'Dinas Sosial, Pemberdayaan Perempuan dan Perlindungan Anak Kabupaten Blora';

      const prompt = `Anda adalah auditor & ahli Manajemen Risiko SPIP Pemerintah Daerah untuk ${opd}.
Susun Rencana Tindak Pengendalian (RTP) dan analisis ekspektasi risiko residual untuk risiko prioritas berikut:
- Kode Risiko: ${cleanStr(kode_risiko, 60)}
- Uraian Risiko: ${cleanRisk}
- Penyebab: ${cleanStr(uraian_sebab, 800)}
- Dampak: ${cleanStr(uraian_dampak, 800)}
- Pemilik Risiko: ${cleanStr(pemilik_risiko, 200)}
- Skala Awal (Mode ${maxScale}x${maxScale}): Dampak = ${curD}, Kemungkinan = ${curK}, Skor = ${curD * curK}

Hasilkan JSON yang formal, konkret, dan dapat diaudit:
- pengendalian_sudah_ada: pengendalian intern yang lazimnya sudah berjalan saat ini di OPD
- celah_pengendalian: kelemahan/celah spesifik dari pengendalian yang sudah ada sehingga risiko tetap terjadi
- rencana_tindak_pengendalian: langkah pengendalian baru/penguatan yang terukur, realistis, dan menutup celah pengendalian tersebut
- residual_skala_dampak: ekspektasi skala dampak setelah RTP berjalan (bilangan bulat 1 s.d. ${curD})
- residual_skala_kemungkinan: ekspektasi skala kemungkinan setelah RTP berjalan (bilangan bulat 1 s.d. ${curK}, idealnya lebih rendah dari ${curK})`;

      const ai = getAiClient();
      const raw = await callGeminiWithRetry(async () => {
        const interaction = await ai.interactions.create({
          model: GEMINI_MODEL,
          input: prompt,
          store: false,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                pengendalian_sudah_ada: { type: 'string' },
                celah_pengendalian: { type: 'string' },
                rencana_tindak_pengendalian: { type: 'string' },
                residual_skala_dampak: { type: 'integer' },
                residual_skala_kemungkinan: { type: 'integer' },
              },
              required: [
                'pengendalian_sudah_ada',
                'celah_pengendalian',
                'rencana_tindak_pengendalian',
                'residual_skala_dampak',
                'residual_skala_kemungkinan',
              ],
            },
          },
        });
        return parseJsonResponse<Record<string, unknown>>(interaction.output_text, {});
      });

      res.json({
        result: {
          pengendalian_sudah_ada: cleanStr(raw.pengendalian_sudah_ada, 800),
          celah_pengendalian: cleanStr(raw.celah_pengendalian, 800),
          rencana_tindak_pengendalian: cleanStr(raw.rencana_tindak_pengendalian, 1000),
          residual_skala_dampak: clampInt(
            raw.residual_skala_dampak,
            1,
            maxScale,
            Math.max(1, curD - 1)
          ),
          residual_skala_kemungkinan: clampInt(
            raw.residual_skala_kemungkinan,
            1,
            maxScale,
            Math.max(1, curK - 1)
          ),
        },
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  return router;
}

// Lazily built Express instance for Vercel Serverless Function invocation
let vercelApp: Express | null = null;

function getVercelApp(): Express {
  if (!vercelApp) {
    const app = express();
    mountSafeJsonParser(app);

    const aiRouter = createAiRouter();
    // Mount on both /api and / so routes resolve regardless of prefix forwarding
    app.use('/api', aiRouter);
    app.use('/', aiRouter);

    // Ensure unmatched API routes return JSON instead of HTML
    app.use((req: Request, res: Response) => {
      res.status(404).json({
        error: `Rute API tidak ditemukan: ${req.method} ${req.url}`,
      });
    });

    // Ensure middleware/body-parser errors return JSON instead of HTML
    app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      const msg = err instanceof Error ? err.message : String(err);
      res.status(status).json({
        error: msg || 'Terjadi kesalahan internal pada server AI.',
      });
    });

    vercelApp = app;
  }
  return vercelApp;
}

/**
 * Default Vercel Serverless Function handler (`api/index.ts`).
 * Self-contained with zero relative imports so Node ESM on Vercel never fails
 * with ERR_MODULE_NOT_FOUND, and normalizes rewrite paths (`?__path=...`).
 */
export default function handler(req: Request, res: Response): void {
  try {
    const rawUrl = req.url || '/';
    if (rawUrl.includes('__path=')) {
      try {
        const parsed = new URL(rawUrl, 'http://localhost');
        const forwardedPath = parsed.searchParams.get('__path');
        if (forwardedPath) {
          parsed.searchParams.delete('__path');
          const remainingQs = parsed.searchParams.toString();
          const cleanPath = forwardedPath.replace(/^\/+/, '');
          req.url = `/api/${cleanPath}${remainingQs ? `?${remainingQs}` : ''}`;
        }
      } catch {
        // retain original req.url
      }
    }

    const app = getVercelApp();
    app(req, res);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!res.headersSent) {
      res.status(500).json({ error: `Kesalahan inisialisasi server AI: ${msg}` });
    }
  }
}
