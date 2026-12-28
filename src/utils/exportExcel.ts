import ExcelJS from 'exceljs';
import { InfokomMonitoringRecord, RiskAppData, RtpRecord } from '../types/risk';
import {
  clampScale,
  computeRiskScore,
  DASAR_HUKUM,
  getRiskLevel,
} from './riskLogic';
import { downloadBlob } from './storageAndCsv';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'CBD5E1' } },
  left: { style: 'thin', color: { argb: 'CBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'CBD5E1' } },
  right: { style: 'thin', color: { argb: 'CBD5E1' } },
};

const HEADER_FILL_NAVY: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: '0F2942' },
};

const HEADER_FILL_SUB: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: '1E3A5F' },
};

const HEADER_FILL_LIGHT: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'E2E8F0' },
};

function sanitizeSheetName(name: string): string {
  // Excel forbids: \ / ? * : [ ] and length > 31 chars
  const cleaned = name
    .replace(/\[/g, '(')
    .replace(/\]/g, ')')
    .replace(/[\\/?*:]/g, '-')
    .trim();
  return cleaned.length > 31 ? cleaned.slice(0, 31).trim() : cleaned;
}

function styleHeaderCell(
  cell: ExcelJS.Cell,
  variant: 'primary' | 'secondary' | 'light' = 'primary'
) {
  const isLight = variant === 'light';
  cell.font = {
    name: 'Calibri',
    size: 10,
    bold: true,
    color: { argb: isLight ? '0F172A' : 'FFFFFF' },
  };
  cell.fill =
    variant === 'primary'
      ? HEADER_FILL_NAVY
      : variant === 'secondary'
        ? HEADER_FILL_SUB
        : HEADER_FILL_LIGHT;
  cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  cell.border = THIN_BORDER;
}

function styleDataRow(row: ExcelJS.Row, colCount: number, startCol = 1) {
  row.alignment = { vertical: 'top', wrapText: true };
  for (let c = startCol; c < startCol + colCount; c++) {
    const cell = row.getCell(c);
    cell.font = { name: 'Calibri', size: 10, color: { argb: '0F172A' } };
    cell.border = THIN_BORDER;
    if (!cell.alignment) {
      cell.alignment = { vertical: 'top', wrapText: true };
    }
  }
}

function applyRiskColorCell(
  cell: ExcelJS.Cell,
  score: number,
  mode: '4x4' | '5x5'
) {
  const level = getRiskLevel(score, mode);
  cell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: level.hexFill },
  };
  cell.font = {
    name: 'Calibri',
    size: 10,
    bold: true,
    color: { argb: level.hexFont },
  };
  cell.alignment = { horizontal: 'center', vertical: 'middle' };
  cell.numFmt = '0';
}

export async function exportWorkbookToXlsx(data: RiskAppData): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SIMRIS Dinsos PPPA Kab. Blora';
  wb.created = new Date();

  const { policy } = data;
  const mode = policy.matrixMode;
  const tahun = policy.tahunPenilaian || '2027';

  // =========================================================================
  // SHEET 1: Kebijakan Risiko (A:S)
  // =========================================================================
  const ws1 = wb.addWorksheet(sanitizeSheetName('Kebijakan Risiko'));
  ws1.columns = [
    { width: 6 },  // A
    { width: 18 }, // B
    { width: 12 }, // C
    { width: 12 }, // D
    { width: 12 }, // E
    { width: 12 }, // F
    { width: 6 },  // G
    { width: 16 }, // H
    { width: 12 }, // I
    { width: 22 }, // J
    { width: 4 },  // K (spacer)
    { width: 18 }, // L
    { width: 10 }, // M
    { width: 10 }, // N
    { width: 10 }, // O
    { width: 10 }, // P
    { width: 10 }, // Q
    { width: 16 }, // R
    { width: 24 }, // S
  ];

  ws1.mergeCells('A1:J1');
  ws1.getCell('A1').value = 'PEDOMAN EXISTING — SKALA MATRIKS 4×4 (PERBUP BLORA 42/2022)';
  styleHeaderCell(ws1.getCell('A1'), 'primary');

  ws1.mergeCells('L1:S1');
  ws1.getCell('L1').value = 'SARAN PERBAIKAN — SKALA MATRIKS 5×5 (REKOMENDASI BPKP)';
  styleHeaderCell(ws1.getCell('L1'), 'secondary');
  ws1.getRow(1).height = 24;

  ws1.mergeCells('A2:J2');
  ws1.getCell('A2').value = `OPD: ${policy.namaOpd} | Tahun: ${tahun} | Mode Aktif: ${mode} | Risk Appetite: ≥ ${policy.riskAppetite}`;
  ws1.getCell('A2').font = { name: 'Calibri', size: 10, italic: true };

  // Left: 4x4 Matrix (B4:F8)
  ws1.getCell('B4').value = 'Kemungkinan \\ Dampak';
  styleHeaderCell(ws1.getCell('B4'), 'light');
  for (let d = 1; d <= 4; d++) {
    const cell = ws1.getCell(4, 2 + d);
    cell.value = `Dampak ${d}`;
    styleHeaderCell(cell, 'light');
  }
  const labels4K = ['', '1 - Jarang', '2 - Kadang', '3 - Sering', '4 - Sangat Sering'];
  for (let rowIdx = 0; rowIdx < 4; rowIdx++) {
    const k = 4 - rowIdx;
    const r = 5 + rowIdx;
    const lblCell = ws1.getCell(r, 2);
    lblCell.value = labels4K[k];
    styleHeaderCell(lblCell, 'light');
    for (let d = 1; d <= 4; d++) {
      const c = ws1.getCell(r, 2 + d);
      c.value = k * d;
      c.border = THIN_BORDER;
      applyRiskColorCell(c, k * d, '4x4');
    }
  }

  // Left Legend (H4:J8)
  ws1.getCell('H4').value = 'Tingkat Risiko';
  ws1.getCell('I4').value = 'Skor';
  ws1.getCell('J4').value = 'Keterangan';
  styleHeaderCell(ws1.getCell('H4'), 'light');
  styleHeaderCell(ws1.getCell('I4'), 'light');
  styleHeaderCell(ws1.getCell('J4'), 'light');
  const legend4 = [
    ['Sangat Rendah', '1 – 2', 'Dapat diterima', 1],
    ['Rendah', '3 – 4', 'Dapat diterima', 3],
    ['Tinggi', '6 – 9', 'Skor ≥ 9 Risiko Prioritas', 8],
    ['Sangat Tinggi', '12 – 16', 'Risiko Prioritas Utama (Wajib RTP)', 16],
  ] as const;
  legend4.forEach((item, i) => {
    const r = 5 + i;
    ws1.getCell(r, 8).value = item[0];
    applyRiskColorCell(ws1.getCell(r, 8), item[3], '4x4');
    ws1.getCell(r, 8).border = THIN_BORDER;
    ws1.getCell(r, 9).value = item[1];
    ws1.getCell(r, 9).alignment = { horizontal: 'center', vertical: 'middle' };
    ws1.getCell(r, 9).border = THIN_BORDER;
    ws1.getCell(r, 10).value = item[2];
    ws1.getCell(r, 10).border = THIN_BORDER;
  });

  // Right: 5x5 Matrix (L4:Q9)
  ws1.getCell('L4').value = 'Kemungkinan \\ Dampak';
  styleHeaderCell(ws1.getCell('L4'), 'light');
  for (let d = 1; d <= 5; d++) {
    const cell = ws1.getCell(4, 12 + d);
    cell.value = `D${d}`;
    styleHeaderCell(cell, 'light');
  }
  const labels5K = ['', '1 - Hampir Tidak', '2 - Jarang', '3 - Kadang', '4 - Sering', '5 - Hampir Pasti'];
  for (let rowIdx = 0; rowIdx < 5; rowIdx++) {
    const k = 5 - rowIdx;
    const r = 5 + rowIdx;
    const lblCell = ws1.getCell(r, 12);
    lblCell.value = labels5K[k];
    styleHeaderCell(lblCell, 'light');
    for (let d = 1; d <= 5; d++) {
      const c = ws1.getCell(r, 12 + d);
      c.value = k * d;
      c.border = THIN_BORDER;
      applyRiskColorCell(c, k * d, '5x5');
    }
  }

  // Right Legend (R4:S9)
  ws1.getCell('R4').value = 'Tingkat (5×5)';
  ws1.getCell('S4').value = 'Rentang Skor';
  styleHeaderCell(ws1.getCell('R4'), 'light');
  styleHeaderCell(ws1.getCell('S4'), 'light');
  const legend5 = [
    ['Sangat Rendah', '1 – 5', 2],
    ['Rendah', '6 – 11', 8],
    ['Moderate', '12 – 15', 12],
    ['Tinggi', '16 – 19', 16],
    ['Sangat Tinggi', '20 – 25', 25],
  ] as const;
  legend5.forEach((item, i) => {
    const r = 5 + i;
    ws1.getCell(r, 18).value = item[0];
    applyRiskColorCell(ws1.getCell(r, 18), item[2], '5x5');
    ws1.getCell(r, 18).border = THIN_BORDER;
    ws1.getCell(r, 19).value = item[1];
    ws1.getCell(r, 19).alignment = { horizontal: 'center', vertical: 'middle' };
    ws1.getCell(r, 19).border = THIN_BORDER;
  });

  // Dasar Hukum section (A11:J...) pulled dynamically from master legalBases
  ws1.mergeCells('A11:J11');
  ws1.getCell('A11').value = 'DASAR HUKUM PENYELENGGARAAN MANAJEMEN RISIKO';
  styleHeaderCell(ws1.getCell('A11'), 'primary');
  const policyLegalDocs = data.legalBases.filter(
    (lb) => lb.kategori === 'kebijakan_risiko' || lb.target_modul.includes('kebijakan')
  );
  const legalListForSheet1 =
    policyLegalDocs.length > 0
      ? policyLegalDocs
      : DASAR_HUKUM;

  legalListForSheet1.forEach((reg, idx) => {
    const r = 12 + idx;
    ws1.getCell(r, 1).value = idx + 1;
    ws1.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'top' };
    ws1.getCell(r, 1).border = THIN_BORDER;
    ws1.mergeCells(r, 2, r, 4);
    ws1.getCell(r, 2).value = reg.nomor;
    ws1.getCell(r, 2).font = { name: 'Calibri', size: 10, bold: true };
    ws1.getCell(r, 2).border = THIN_BORDER;
    ws1.mergeCells(r, 5, r, 10);
    ws1.getCell(r, 5).value = reg.ringkasan ? `${reg.judul} — ${reg.ringkasan}` : reg.judul;
    ws1.getCell(r, 5).alignment = { wrapText: true, vertical: 'top' };
    ws1.getCell(r, 5).border = THIN_BORDER;
    ws1.getRow(r).height = 32;
  });

  // =========================================================================
  // SHEET 2: 0. Ruang Lingkup (A:B) — Otomatis dari Dasar Hukum + Manual
  // =========================================================================
  const ws2 = wb.addWorksheet(sanitizeSheetName('0. Ruang Lingkup'));
  ws2.columns = [
    { width: 10 },
    { width: 88 },
  ];
  ws2.mergeCells('A1:B1');
  ws2.getCell('A1').value = 'Ruang Lingkup Identifikasi Risiko';
  styleHeaderCell(ws2.getCell('A1'), 'primary');
  ws2.getRow(1).height = 24;

  ws2.getCell('A2').value = 'No';
  ws2.getCell('B2').value = 'Sumber Data:';
  styleHeaderCell(ws2.getCell('A2'), 'light');
  styleHeaderCell(ws2.getCell('B2'), 'light');

  const autoScopeRows = data.legalBases
    .filter((lb) => lb.masuk_ruang_lingkup || lb.target_modul.includes('ruang-lingkup'))
    .map((lb) => {
      const label = lb.judul.toLowerCase().includes(lb.nomor.toLowerCase())
        ? lb.judul
        : `${lb.nomor} — ${lb.judul}`;
      return lb.ringkasan ? `${label} (${lb.ringkasan})` : label;
    });

  const manualScopeRows = [...data.scopeItems]
    .sort((a, b) => a.nomor - b.nomor)
    .map((item) =>
      item.keterangan ? `${item.sumber_data} (${item.keterangan})` : item.sumber_data
    );

  const combinedScopeRows = [...autoScopeRows, ...manualScopeRows];
  combinedScopeRows.forEach((text, idx) => {
    const row = ws2.addRow([idx + 1, text]);
    styleDataRow(row, 2);
    row.getCell(1).alignment = { horizontal: 'center', vertical: 'top' };
    row.getCell(1).numFmt = '0';
  });

  // =========================================================================
  // SHEET 3: 0. Konteks Strategis Pemda (A:G)
  // =========================================================================
  const ws3 = wb.addWorksheet(sanitizeSheetName('0. Konteks Strategis Pemda'));
  ws3.columns = [
    { width: 8 },
    { width: 32 },
    { width: 26 },
    { width: 32 },
    { width: 26 },
    { width: 32 },
    { width: 28 },
  ];
  ws3.mergeCells('A1:A2');
  ws3.getCell('A1').value = 'No';
  ws3.mergeCells('B1:G1');
  ws3.getCell('B1').value = 'RPJMD';
  const ws3Sub = [
    'Misi/ Tujuan RPJMD',
    'Indikator Tujuan',
    'Sasaran RPJMD',
    'Indikator Sasaran',
    'Program RPJMD',
    'Indikator Program',
  ];
  ws3Sub.forEach((h, i) => {
    ws3.getCell(2, 2 + i).value = h;
    styleHeaderCell(ws3.getCell(2, 2 + i), 'secondary');
  });
  styleHeaderCell(ws3.getCell('A1'), 'primary');
  styleHeaderCell(ws3.getCell('B1'), 'primary');
  ws3.getRow(1).height = 22;
  ws3.getRow(2).height = 24;

  [...data.pemdaContexts]
    .sort((a, b) => a.no - b.no)
    .forEach((p) => {
      const row = ws3.addRow([
        p.no,
        p.misi_tujuan_rpjmd,
        p.indikator_tujuan,
        p.sasaran_rpjmd,
        p.indikator_sasaran,
        p.program_rpjmd,
        p.indikator_program,
      ]);
      styleDataRow(row, 7);
      row.getCell(1).alignment = { horizontal: 'center', vertical: 'top' };
      row.getCell(1).numFmt = '0';
    });

  // =========================================================================
  // SHEET 4: 1.1 Penetapan Konteks Strategis (A:E)
  // =========================================================================
  const ws4 = wb.addWorksheet(sanitizeSheetName('1.1 Penetapan Konteks Strategis'));
  ws4.columns = [
    { width: 36 },
    { width: 36 },
    { width: 36 },
    { width: 16 },
    { width: 16 },
  ];
  const ws4Header = ws4.addRow([
    'Tujuan Strategis',
    'Sasaran Strategis',
    'IKU',
    'Target IKU',
    'Satuan IKU',
  ]);
  ws4Header.height = 24;
  for (let c = 1; c <= 5; c++) styleHeaderCell(ws4Header.getCell(c), 'primary');

  data.strategicContexts.forEach((sc) => {
    const row = ws4.addRow([
      sc.tujuan_strategis,
      sc.sasaran_strategis,
      sc.iku,
      Number(sc.target_iku) || 0,
      sc.satuan_iku,
    ]);
    styleDataRow(row, 5);
    row.getCell(4).alignment = { horizontal: 'right', vertical: 'top' };
    row.getCell(4).numFmt = '#,##0.##';
  });

  // =========================================================================
  // SHEET 5: 1.2 Identifikasi dan Analisis Risiko Strategis (A:W)
  // =========================================================================
  const ws5 = wb.addWorksheet(sanitizeSheetName('1.2 Identifikasi Risiko Strat'));
  ws5.columns = [
    { width: 6 },  // A No
    { width: 28 }, // B Tujuan
    { width: 6 },  // C No
    { width: 28 }, // D Sasaran
    { width: 28 }, // E IKU
    { width: 8 },  // F Kode
    { width: 8 },  // G Tahun
    { width: 10 }, // H No Risiko
    { width: 14 }, // I Jenis
    { width: 32 }, // J Uraian
    { width: 22 }, // K Pemilik
    { width: 28 }, // L Sebab Uraian
    { width: 12 }, // M Sumber
    { width: 12 }, // N Jenis
    { width: 14 }, // O C/UC
    { width: 28 }, // P Dampak Uraian
    { width: 22 }, // Q Pihak Terkena
    { width: 16 }, // R Jenis
    { width: 12 }, // S Skala Dampak
    { width: 24 }, // T Ket.
    { width: 14 }, // U Skala Kemungkinan
    { width: 24 }, // V Ket.
    { width: 14 }, // W Skala Risiko
  ];

  // Merged 2-row headers
  const ws5SingleMerges: [string, string][] = [
    ['A1:A2', 'No'],
    ['B1:B2', 'Tujuan Strategis'],
    ['C1:C2', 'No'],
    ['D1:D2', 'Sasaran Strategis'],
    ['E1:E2', 'IKU'],
    ['O1:O2', 'C/UC'],
  ];
  ws5SingleMerges.forEach(([range, text]) => {
    ws5.mergeCells(range);
    const cell = ws5.getCell(range.split(':')[0]);
    cell.value = text;
    styleHeaderCell(cell, 'primary');
  });

  const ws5GroupMerges: [string, string][] = [
    ['F1:K1', 'Risiko'],
    ['L1:N1', 'Sebab'],
    ['P1:R1', 'Dampak'],
    ['S1:W1', 'Analisis Risiko'],
  ];
  ws5GroupMerges.forEach(([range, text]) => {
    ws5.mergeCells(range);
    const cell = ws5.getCell(range.split(':')[0]);
    cell.value = text;
    styleHeaderCell(cell, 'primary');
  });

  const ws5Row2: Record<number, string> = {
    6: 'Kode',
    7: 'Tahun',
    8: 'No Risiko',
    9: 'Jenis',
    10: 'Uraian',
    11: 'Pemilik',
    12: 'Uraian',
    13: 'Sumber',
    14: 'Jenis',
    16: 'Uraian',
    17: 'Pihak yang Terkena',
    18: 'Jenis',
    19: 'Skala Dampak',
    20: 'Ket.',
    21: 'Skala Kemungkinan',
    22: 'Ket.',
    23: 'Skala Risiko',
  };
  Object.entries(ws5Row2).forEach(([col, text]) => {
    const cell = ws5.getCell(2, Number(col));
    cell.value = text;
    styleHeaderCell(cell, 'secondary');
  });
  ws5.getRow(1).height = 22;
  ws5.getRow(2).height = 26;

  data.strategicRisks.forEach((r) => {
    const d = clampScale(r.skala_dampak, mode);
    const k = clampScale(r.skala_kemungkinan, mode);
    const score = d * k;
    const rowIdx = ws5.rowCount + 1;
    const row = ws5.addRow([
      Number(r.no_tujuan) || 1,
      r.tujuan_strategis,
      Number(r.no_sasaran) || 1,
      r.sasaran_strategis,
      r.iku,
      r.kode,
      r.tahun,
      r.no_risiko,
      r.jenis_risiko,
      r.uraian_risiko,
      r.pemilik_risiko,
      r.uraian_sebab,
      r.sumber_sebab,
      r.jenis_sebab,
      r.c_uc,
      r.uraian_dampak,
      r.pihak_terkena,
      r.jenis_dampak,
      d,
      r.ket_dampak,
      k,
      r.ket_kemungkinan,
      { formula: `S${rowIdx}*U${rowIdx}`, result: score },
    ]);
    styleDataRow(row, 23);
    [1, 3, 6, 7, 8, 19, 21].forEach((col) => {
      row.getCell(col).alignment = { horizontal: 'center', vertical: 'top' };
    });
    row.getCell(19).numFmt = '0';
    row.getCell(21).numFmt = '0';
    applyRiskColorCell(row.getCell(23), score, mode);
  });

  // Helper to build Sheet 1.3 / 2.3 (A:L)
  const buildRtpSheet = (
    sheetTitle: string,
    risks: (typeof data.strategicRisks)[number][] | (typeof data.operationalRisks)[number][],
    rtpMap: Record<string, RtpRecord>
  ) => {
    const ws = wb.addWorksheet(sanitizeSheetName(sheetTitle));
    ws.columns = [
      { width: 8 },  // A Kode
      { width: 14 }, // B No Risiko
      { width: 30 }, // C Risiko
      { width: 26 }, // D Sebab
      { width: 26 }, // E Dampak
      { width: 20 }, // F Pemilik
      { width: 28 }, // G Uraian Pengendalian yang Sudah Ada
      { width: 28 }, // H Celah Pengendalian
      { width: 32 }, // I Rencana Tindak Pengendalian
      { width: 13 }, // J Skala Dampak
      { width: 15 }, // K Skala Kemungkinan
      { width: 14 }, // L Skala Risiko
    ];

    const singleHeaders: [string, string][] = [
      ['A1:A2', 'Kode'],
      ['B1:B2', 'No Risiko'],
      ['C1:C2', 'Risiko'],
      ['D1:D2', 'Sebab'],
      ['E1:E2', 'Dampak'],
      ['F1:F2', 'Pemilik'],
      ['G1:G2', 'Uraian Pengendalian yang Sudah Ada'],
      ['H1:H2', 'Celah Pengendalian'],
      ['I1:I2', 'Rencana Tindak Pengendalian'],
    ];
    singleHeaders.forEach(([range, text]) => {
      ws.mergeCells(range);
      const cell = ws.getCell(range.split(':')[0]);
      cell.value = text;
      styleHeaderCell(cell, 'primary');
    });

    ws.mergeCells('J1:L1');
    ws.getCell('J1').value = 'Analisis Risiko Setelah RTP';
    styleHeaderCell(ws.getCell('J1'), 'primary');
    ['Skala Dampak', 'Skala Kemungkinan', 'Skala Risiko'].forEach((t, idx) => {
      const cell = ws.getCell(2, 10 + idx);
      cell.value = t;
      styleHeaderCell(cell, 'secondary');
    });
    ws.getRow(1).height = 22;
    ws.getRow(2).height = 28;

    const priorityList = risks.filter(
      (r) => computeRiskScore(r.skala_dampak, r.skala_kemungkinan, mode) >= policy.riskAppetite
    );

    priorityList.forEach((r) => {
      const rtp = rtpMap[r.id];
      const rd = rtp ? clampScale(rtp.residual_skala_dampak, mode) : null;
      const rk = rtp ? clampScale(rtp.residual_skala_kemungkinan, mode) : null;
      const resScore = rd !== null && rk !== null ? rd * rk : null;
      const rowIdx = ws.rowCount + 1;
      const row = ws.addRow([
        r.kode,
        `${r.kode}.${r.tahun}.${r.no_risiko}`,
        r.uraian_risiko,
        r.uraian_sebab,
        r.uraian_dampak,
        r.pemilik_risiko,
        rtp?.pengendalian_sudah_ada ?? '',
        rtp?.celah_pengendalian ?? '',
        rtp?.rencana_tindak_pengendalian ?? '',
        rd,
        rk,
        resScore !== null ? { formula: `J${rowIdx}*K${rowIdx}`, result: resScore } : null,
      ]);
      styleDataRow(row, 12);
      row.getCell(1).alignment = { horizontal: 'center', vertical: 'top' };
      row.getCell(2).alignment = { horizontal: 'center', vertical: 'top' };
      row.getCell(10).alignment = { horizontal: 'center', vertical: 'top' };
      row.getCell(11).alignment = { horizontal: 'center', vertical: 'top' };
      row.getCell(10).numFmt = '0';
      row.getCell(11).numFmt = '0';
      if (resScore !== null) {
        applyRiskColorCell(row.getCell(12), resScore, mode);
      }
    });
  };

  // Helper to build Sheet 1.4 / 2.4 (A:L)
  const buildInfokomSheet = (
    sheetTitle: string,
    risks: (typeof data.strategicRisks)[number][] | (typeof data.operationalRisks)[number][],
    rtpMap: Record<string, RtpRecord>,
    infokomMap: Record<string, InfokomMonitoringRecord>
  ) => {
    const ws = wb.addWorksheet(sanitizeSheetName(sheetTitle));
    ws.columns = [
      { width: 34 }, // A Kegiatan Pengendalian
      { width: 26 }, // B Media
      { width: 20 }, // C Penyedia
      { width: 22 }, // D Penerima
      { width: 18 }, // E Rencana Waktu
      { width: 18 }, // F Realisasi Waktu
      { width: 24 }, // G Keterangan
      { width: 26 }, // H Metode Pemantauan
      { width: 22 }, // I PJ Pemantauan
      { width: 18 }, // J Rencana Waktu Pemantauan
      { width: 18 }, // K Realisasi Waktu
      { width: 24 }, // L Keterangan
    ];

    ws.mergeCells('A1:A2');
    ws.getCell('A1').value = 'Kegiatan Pengendalian yang Dilakukan';
    styleHeaderCell(ws.getCell('A1'), 'primary');

    ws.mergeCells('B1:G1');
    ws.getCell('B1').value = 'Informasi dan Komunikasi';
    styleHeaderCell(ws.getCell('B1'), 'primary');

    ws.mergeCells('H1:L1');
    ws.getCell('H1').value = 'Pemantauan RTP';
    styleHeaderCell(ws.getCell('H1'), 'primary');

    const row2Headers = [
      'Media/Bentuk Sarana Pengkomunikasian',
      'Penyedia Informasi',
      'Penerima Informasi',
      'Rencana Waktu Pelaksanaan',
      'Realisasi Waktu Pelaksanaan',
      'Keterangan',
      'Bentuk/Metode Pemantauan yang Diperlukan',
      'Penanggung Jawab Pemantauan',
      'Rencana Waktu Pelaksanaan Pemantauan',
      'Realisasi Waktu Pelaksanaan',
      'Keterangan',
    ];
    row2Headers.forEach((h, idx) => {
      const cell = ws.getCell(2, 2 + idx);
      cell.value = h;
      styleHeaderCell(cell, 'secondary');
    });
    ws.getRow(1).height = 22;
    ws.getRow(2).height = 30;

    const priorityList = risks.filter(
      (r) => computeRiskScore(r.skala_dampak, r.skala_kemungkinan, mode) >= policy.riskAppetite
    );

    priorityList.forEach((r) => {
      const rtp = rtpMap[r.id];
      const info = infokomMap[r.id];
      const row = ws.addRow([
        rtp?.rencana_tindak_pengendalian || `[${r.kode}.${r.tahun}.${r.no_risiko}] Belum diisi`,
        info?.media_sarana ?? '',
        info?.penyedia_informasi ?? '',
        info?.penerima_informasi ?? '',
        info?.rencana_waktu_infokom ?? '',
        info?.realisasi_waktu_infokom ?? '',
        info?.ket_infokom ?? '',
        info?.metode_pemantauan ?? '',
        info?.pj_pemantauan ?? '',
        info?.rencana_waktu_pemantauan ?? '',
        info?.realisasi_waktu_pemantauan ?? '',
        info?.ket_pemantauan ?? '',
      ]);
      styleDataRow(row, 12);
    });
  };

  // =========================================================================
  // SHEET 6 & 7: 1.3 & 1.4
  // =========================================================================
  buildRtpSheet('1.3 Risiko Prioritas & RTP Str', data.strategicRisks, data.strategicRtp);
  buildInfokomSheet(
    '1.4 Infokom & Mon RTP Strategis',
    data.strategicRisks,
    data.strategicRtp,
    data.strategicInfokom
  );

  // =========================================================================
  // SHEET 8: 2.1 Penetapan Konteks Operasional (A:O, I kosong)
  // =========================================================================
  const ws8 = wb.addWorksheet(sanitizeSheetName('2.1 Penetapan Konteks Ops'));
  ws8.columns = [
    { width: 28 }, // A Program
    { width: 30 }, // B Indikator Program
    { width: 12 }, // C Target
    { width: 16 }, // D Satuan Target Program
    { width: 20 }, // E Anggaran Program
    { width: 20 }, // F Total Anggaran Belanja
    { width: 22 }, // G Anggaran Program Perubahan
    { width: 22 }, // H Total Anggaran Belanja Perubahan
    { width: 4 },  // I (kosong pemisah)
    { width: 26 }, // J Program
    { width: 30 }, // K Kegiatan
    { width: 32 }, // L Sub Kegiatan
    { width: 30 }, // M Indikator
    { width: 12 }, // N Target
    { width: 14 }, // O Satuan
  ];

  const leftHeaders = [
    'Program',
    'Indikator Program',
    'Target',
    'Satuan Target Program',
    'Anggaran Program',
    'Total Anggaran Belanja',
    'Anggaran Program Perubahan (Optional)',
    'Total Anggaran Belanja Perubahan (Opsional)',
  ];
  const rightHeaders = [
    'Program',
    'Kegiatan',
    'Sub Kegiatan',
    'Indikator',
    'Target',
    'Satuan',
  ];

  leftHeaders.forEach((h, i) => {
    const c = ws8.getCell(1, 1 + i);
    c.value = h;
    styleHeaderCell(c, 'primary');
  });
  rightHeaders.forEach((h, i) => {
    const c = ws8.getCell(1, 10 + i);
    c.value = h;
    styleHeaderCell(c, 'secondary');
  });
  ws8.getRow(1).height = 30;

  const maxRows8 = Math.max(data.programBudgets.length, data.activitySubActivities.length);
  for (let i = 0; i < maxRows8; i++) {
    const rIdx = 2 + i;
    const pb = data.programBudgets[i];
    const act = data.activitySubActivities[i];
    const row = ws8.getRow(rIdx);
    row.alignment = { vertical: 'top', wrapText: true };

    if (pb) {
      row.getCell(1).value = pb.program;
      row.getCell(2).value = pb.indikator_program;
      row.getCell(3).value = Number(pb.target_program) || 0;
      row.getCell(3).numFmt = '#,##0.##';
      row.getCell(4).value = pb.satuan_target_program;
      row.getCell(5).value = Number(pb.anggaran_program) || 0;
      row.getCell(5).numFmt = '#,##0';
      row.getCell(6).value = Number(pb.total_anggaran_belanja) || 0;
      row.getCell(6).numFmt = '#,##0';
      if (pb.anggaran_program_perubahan !== null && pb.anggaran_program_perubahan !== undefined) {
        row.getCell(7).value = Number(pb.anggaran_program_perubahan);
        row.getCell(7).numFmt = '#,##0';
      }
      if (pb.total_anggaran_belanja_perubahan !== null && pb.total_anggaran_belanja_perubahan !== undefined) {
        row.getCell(8).value = Number(pb.total_anggaran_belanja_perubahan);
        row.getCell(8).numFmt = '#,##0';
      }
      styleDataRow(row, 8, 1);
      [3, 5, 6, 7, 8].forEach((c) => {
        row.getCell(c).alignment = { horizontal: 'right', vertical: 'top' };
      });
    }

    if (act) {
      row.getCell(10).value = act.program;
      row.getCell(11).value = act.kegiatan;
      row.getCell(12).value = act.sub_kegiatan;
      row.getCell(13).value = act.indikator;
      row.getCell(14).value = Number(act.target) || 0;
      row.getCell(14).numFmt = '#,##0.##';
      row.getCell(15).value = act.satuan;
      styleDataRow(row, 6, 10);
      row.getCell(14).alignment = { horizontal: 'right', vertical: 'top' };
    }
  }

  // =========================================================================
  // SHEET 9: 2.2 Identifikasi dan Analisis Risiko Operasional (A:Z)
  // =========================================================================
  const ws9 = wb.addWorksheet(sanitizeSheetName('2.2 Identifikasi Risiko Ops'));
  ws9.columns = [
    { width: 6 },  // A No
    { width: 24 }, // B Program
    { width: 6 },  // C No
    { width: 26 }, // D Kegiatan
    { width: 6 },  // E No
    { width: 28 }, // F Sub Kegiatan
    { width: 26 }, // G Indikator
    { width: 26 }, // H Tahapan Proses Bisnis
    { width: 8 },  // I Kode
    { width: 8 },  // J Tahun
    { width: 10 }, // K No Risiko
    { width: 14 }, // L Jenis
    { width: 32 }, // M Uraian
    { width: 22 }, // N Pemilik
    { width: 28 }, // O Sebab Uraian
    { width: 12 }, // P Sumber
    { width: 12 }, // Q Jenis
    { width: 14 }, // R C/UC
    { width: 28 }, // S Dampak Uraian
    { width: 22 }, // T Pihak Terkena
    { width: 16 }, // U Jenis
    { width: 12 }, // V Skala Dampak
    { width: 24 }, // W Ket.
    { width: 14 }, // X Skala Kemungkinan
    { width: 24 }, // Y Ket.
    { width: 14 }, // Z Skala Risiko
  ];

  const ws9SingleMerges: [string, string][] = [
    ['A1:A2', 'No'],
    ['B1:B2', 'Program'],
    ['C1:C2', 'No'],
    ['D1:D2', 'Kegiatan'],
    ['E1:E2', 'No'],
    ['F1:F2', 'Sub Kegiatan'],
    ['G1:G2', 'Indikator'],
    ['R1:R2', 'C/UC'],
  ];
  ws9SingleMerges.forEach(([range, text]) => {
    ws9.mergeCells(range);
    const cell = ws9.getCell(range.split(':')[0]);
    cell.value = text;
    styleHeaderCell(cell, 'primary');
  });

  const ws9GroupMerges: [string, string][] = [
    ['H1:N1', 'Risiko'],
    ['O1:Q1', 'Sebab'],
    ['S1:U1', 'Dampak'],
    ['V1:Z1', 'Analisis Risiko'],
  ];
  ws9GroupMerges.forEach(([range, text]) => {
    ws9.mergeCells(range);
    const cell = ws9.getCell(range.split(':')[0]);
    cell.value = text;
    styleHeaderCell(cell, 'primary');
  });

  const ws9Row2: Record<number, string> = {
    8: 'Tahapan Proses Bisnis',
    9: 'Kode',
    10: 'Tahun',
    11: 'No Risiko',
    12: 'Jenis',
    13: 'Uraian',
    14: 'Pemilik',
    15: 'Uraian',
    16: 'Sumber',
    17: 'Jenis',
    19: 'Uraian',
    20: 'Pihak yang Terkena',
    21: 'Jenis',
    22: 'Skala Dampak',
    23: 'Ket.',
    24: 'Skala Kemungkinan',
    25: 'Ket.',
    26: 'Skala Risiko',
  };
  Object.entries(ws9Row2).forEach(([col, text]) => {
    const cell = ws9.getCell(2, Number(col));
    cell.value = text;
    styleHeaderCell(cell, 'secondary');
  });
  ws9.getRow(1).height = 22;
  ws9.getRow(2).height = 26;

  data.operationalRisks.forEach((r) => {
    const d = clampScale(r.skala_dampak, mode);
    const k = clampScale(r.skala_kemungkinan, mode);
    const score = d * k;
    const rowIdx = ws9.rowCount + 1;
    const row = ws9.addRow([
      Number(r.no_program) || 1,
      r.program,
      Number(r.no_kegiatan) || 1,
      r.kegiatan,
      Number(r.no_sub_kegiatan) || 1,
      r.sub_kegiatan,
      r.indikator,
      r.tahapan_proses_bisnis,
      r.kode,
      r.tahun,
      r.no_risiko,
      r.jenis_risiko,
      r.uraian_risiko,
      r.pemilik_risiko,
      r.uraian_sebab,
      r.sumber_sebab,
      r.jenis_sebab,
      r.c_uc,
      r.uraian_dampak,
      r.pihak_terkena,
      r.jenis_dampak,
      d,
      r.ket_dampak,
      k,
      r.ket_kemungkinan,
      { formula: `V${rowIdx}*X${rowIdx}`, result: score },
    ]);
    styleDataRow(row, 26);
    [1, 3, 5, 9, 10, 11, 22, 24].forEach((col) => {
      row.getCell(col).alignment = { horizontal: 'center', vertical: 'top' };
    });
    row.getCell(22).numFmt = '0';
    row.getCell(24).numFmt = '0';
    applyRiskColorCell(row.getCell(26), score, mode);
  });

  // =========================================================================
  // SHEET 10 & 11: 2.3 & 2.4
  // =========================================================================
  buildRtpSheet('2.3 Risiko Ops Prioritas & RTP', data.operationalRisks, data.operationalRtp);
  buildInfokomSheet(
    '2.4 Infokom & Mon RTP Ops',
    data.operationalRisks,
    data.operationalRtp,
    data.operationalInfokom
  );

  // =========================================================================
  // SHEET 12: [HELPER] Risiko Prioritas -> (HELPER) Risiko Prioritas (A:T)
  // =========================================================================
  const ws12 = wb.addWorksheet(sanitizeSheetName('[HELPER] Risiko Prioritas'));
  ws12.columns = [
    { width: 14 }, // A No Risiko (Strat)
    { width: 30 }, // B Uraian Risiko
    { width: 20 }, // C Pemilik Risiko
    { width: 26 }, // D Sebab
    { width: 26 }, // E Dampak
    { width: 13 }, // F Skala Dampak
    { width: 15 }, // G Skala Kemungkinan
    { width: 13 }, // H Skala Risiko
    { width: 4 },  // I kosong
    { width: 16 }, // J Risk Appetite
    { width: 10 }, // K nilai Risk Appetite
    { width: 4 },  // L kosong
    { width: 14 }, // M No Risiko (Ops)
    { width: 30 }, // N Uraian Risiko
    { width: 20 }, // O Pemilik Risiko
    { width: 26 }, // P Sebab
    { width: 26 }, // Q Dampak
    { width: 13 }, // R Skala Dampak
    { width: 15 }, // S Skala Kemungkinan
    { width: 13 }, // T Skala Risiko
  ];

  const helperCols = [
    'No Risiko',
    'Uraian Risiko',
    'Pemilik Risiko',
    'Sebab',
    'Dampak',
    'Skala Dampak',
    'Skala Kemungkinan',
    'Skala Risiko',
  ];

  helperCols.forEach((h, i) => {
    const cLeft = ws12.getCell(1, 1 + i);
    cLeft.value = h;
    styleHeaderCell(cLeft, 'primary');

    const cRight = ws12.getCell(1, 13 + i);
    cRight.value = h;
    styleHeaderCell(cRight, 'secondary');
  });

  ws12.getCell('J1').value = 'Risk Appetite';
  styleHeaderCell(ws12.getCell('J1'), 'light');
  ws12.getCell('K1').value = Number(policy.riskAppetite) || 9;
  ws12.getCell('K1').font = { name: 'Calibri', size: 11, bold: true, color: { argb: '991B1B' } };
  ws12.getCell('K1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FEE2E2' } };
  ws12.getCell('K1').alignment = { horizontal: 'center', vertical: 'middle' };
  ws12.getCell('K1').border = THIN_BORDER;
  ws12.getCell('K1').numFmt = '0';
  ws12.getRow(1).height = 26;

  const stratPrio = data.strategicRisks.filter(
    (r) => computeRiskScore(r.skala_dampak, r.skala_kemungkinan, mode) >= policy.riskAppetite
  );
  const opsPrio = data.operationalRisks.filter(
    (r) => computeRiskScore(r.skala_dampak, r.skala_kemungkinan, mode) >= policy.riskAppetite
  );

  const maxPrioRows = Math.max(stratPrio.length, opsPrio.length);
  for (let i = 0; i < maxPrioRows; i++) {
    const rIdx = 2 + i;
    const row = ws12.getRow(rIdx);
    row.alignment = { vertical: 'top', wrapText: true };

    const sr = stratPrio[i];
    if (sr) {
      const d = clampScale(sr.skala_dampak, mode);
      const k = clampScale(sr.skala_kemungkinan, mode);
      const score = d * k;
      row.getCell(1).value = `${sr.kode}.${sr.tahun}.${sr.no_risiko}`;
      row.getCell(2).value = sr.uraian_risiko;
      row.getCell(3).value = sr.pemilik_risiko;
      row.getCell(4).value = sr.uraian_sebab;
      row.getCell(5).value = sr.uraian_dampak;
      row.getCell(6).value = d;
      row.getCell(7).value = k;
      row.getCell(8).value = { formula: `F${rIdx}*G${rIdx}`, result: score };
      styleDataRow(row, 8, 1);
      [1, 6, 7].forEach((c) => (row.getCell(c).alignment = { horizontal: 'center', vertical: 'top' }));
      row.getCell(6).numFmt = '0';
      row.getCell(7).numFmt = '0';
      applyRiskColorCell(row.getCell(8), score, mode);
    }

    const or = opsPrio[i];
    if (or) {
      const d = clampScale(or.skala_dampak, mode);
      const k = clampScale(or.skala_kemungkinan, mode);
      const score = d * k;
      row.getCell(13).value = `${or.kode}.${or.tahun}.${or.no_risiko}`;
      row.getCell(14).value = or.uraian_risiko;
      row.getCell(15).value = or.pemilik_risiko;
      row.getCell(16).value = or.uraian_sebab;
      row.getCell(17).value = or.uraian_dampak;
      row.getCell(18).value = d;
      row.getCell(19).value = k;
      row.getCell(20).value = { formula: `R${rIdx}*S${rIdx}`, result: score };
      styleDataRow(row, 8, 13);
      [13, 18, 19].forEach((c) => (row.getCell(c).alignment = { horizontal: 'center', vertical: 'top' }));
      row.getCell(18).numFmt = '0';
      row.getCell(19).numFmt = '0';
      applyRiskColorCell(row.getCell(20), score, mode);
    }
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, `Kertas_Kerja_Identifikasi_Risiko_Dinsos_PPPA_${tahun}.xlsx`);
}
