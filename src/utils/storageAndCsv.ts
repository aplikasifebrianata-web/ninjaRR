import { RiskAppData } from '../types/risk';
import { SEED_DATA } from '../data/seedData';

const STORAGE_KEY = 'simris_dinsos_pppa_blora_v2';

const LEGACY_SEED_SCOPE_IDS = new Set([
  'scope-1',
  'scope-2',
  'scope-3',
  'scope-4',
  'scope-5',
]);

export function loadAppData(): RiskAppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(SEED_DATA);
    const parsed = JSON.parse(raw) as Partial<RiskAppData>;
    const hasLegalBases = Array.isArray(parsed.legalBases);
    const rawScopes = Array.isArray(parsed.scopeItems) ? parsed.scopeItems : SEED_DATA.scopeItems;
    // Migrate older saved data so default 5 perencanaan items don't duplicate once legalBases is introduced
    const migratedScopes = hasLegalBases
      ? rawScopes
      : rawScopes.filter((s) => !LEGACY_SEED_SCOPE_IDS.has(s.id));

    return {
      policy: { ...SEED_DATA.policy, ...(parsed.policy ?? {}) },
      legalBases: hasLegalBases ? parsed.legalBases! : structuredClone(SEED_DATA.legalBases),
      scopeItems: migratedScopes,
      pemdaContexts: Array.isArray(parsed.pemdaContexts) ? parsed.pemdaContexts : SEED_DATA.pemdaContexts,
      strategicContexts: Array.isArray(parsed.strategicContexts)
        ? parsed.strategicContexts
        : SEED_DATA.strategicContexts,
      strategicRisks: Array.isArray(parsed.strategicRisks)
        ? parsed.strategicRisks
        : SEED_DATA.strategicRisks,
      strategicRtp: parsed.strategicRtp && typeof parsed.strategicRtp === 'object'
        ? parsed.strategicRtp
        : SEED_DATA.strategicRtp,
      strategicInfokom: parsed.strategicInfokom && typeof parsed.strategicInfokom === 'object'
        ? parsed.strategicInfokom
        : SEED_DATA.strategicInfokom,
      programBudgets: Array.isArray(parsed.programBudgets)
        ? parsed.programBudgets
        : SEED_DATA.programBudgets,
      activitySubActivities: Array.isArray(parsed.activitySubActivities)
        ? parsed.activitySubActivities
        : SEED_DATA.activitySubActivities,
      operationalRisks: Array.isArray(parsed.operationalRisks)
        ? parsed.operationalRisks
        : SEED_DATA.operationalRisks,
      operationalRtp: parsed.operationalRtp && typeof parsed.operationalRtp === 'object'
        ? parsed.operationalRtp
        : SEED_DATA.operationalRtp,
      operationalInfokom: parsed.operationalInfokom && typeof parsed.operationalInfokom === 'object'
        ? parsed.operationalInfokom
        : SEED_DATA.operationalInfokom,
      renstraCatalog: Array.isArray(parsed.renstraCatalog) ? parsed.renstraCatalog : [],
    };
  } catch {
    return structuredClone(SEED_DATA);
  }
}

export function saveAppData(data: RiskAppData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function resetAppDataToSeed(): RiskAppData {
  const fresh = structuredClone(SEED_DATA);
  saveAppData(fresh);
  return fresh;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportDataToJson(data: RiskAppData): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const tahun = data.policy.tahunPenilaian || '2027';
  downloadBlob(blob, `SIMRIS_Dinsos_PPPA_Blora_${tahun}.json`);
}

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportRowsToCsv(
  headers: string[],
  rows: (string | number | null | undefined)[][],
  filename: string
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  // UTF-8 BOM so Excel opens Indonesian characters cleanly
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, filename);
}

export function validateImportedJson(rawText: string): { ok: true; data: RiskAppData } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as Partial<RiskAppData>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Format JSON tidak valid.' };
    }
    if (!parsed.policy && !Array.isArray(parsed.strategicRisks) && !Array.isArray(parsed.operationalRisks)) {
      return { ok: false, error: 'Berkas JSON tidak memuat struktur data SIMRIS yang dikenali.' };
    }
    const merged: RiskAppData = {
      policy: { ...SEED_DATA.policy, ...(parsed.policy ?? {}) },
      legalBases: Array.isArray(parsed.legalBases) ? parsed.legalBases : structuredClone(SEED_DATA.legalBases),
      scopeItems: Array.isArray(parsed.scopeItems) ? parsed.scopeItems : [],
      pemdaContexts: Array.isArray(parsed.pemdaContexts) ? parsed.pemdaContexts : [],
      strategicContexts: Array.isArray(parsed.strategicContexts) ? parsed.strategicContexts : [],
      strategicRisks: Array.isArray(parsed.strategicRisks) ? parsed.strategicRisks : [],
      strategicRtp: parsed.strategicRtp && typeof parsed.strategicRtp === 'object' ? parsed.strategicRtp : {},
      strategicInfokom: parsed.strategicInfokom && typeof parsed.strategicInfokom === 'object' ? parsed.strategicInfokom : {},
      programBudgets: Array.isArray(parsed.programBudgets) ? parsed.programBudgets : [],
      activitySubActivities: Array.isArray(parsed.activitySubActivities) ? parsed.activitySubActivities : [],
      operationalRisks: Array.isArray(parsed.operationalRisks) ? parsed.operationalRisks : [],
      operationalRtp: parsed.operationalRtp && typeof parsed.operationalRtp === 'object' ? parsed.operationalRtp : {},
      operationalInfokom: parsed.operationalInfokom && typeof parsed.operationalInfokom === 'object' ? parsed.operationalInfokom : {},
      renstraCatalog: Array.isArray(parsed.renstraCatalog) ? parsed.renstraCatalog : [],
    };
    return { ok: true, data: merged };
  } catch {
    return { ok: false, error: 'Gagal membaca berkas JSON. Pastikan format berkas valid.' };
  }
}
