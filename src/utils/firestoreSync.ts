import {
  collection,
  doc,
  getDocsFromServer,
  limit,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { RiskAppData } from '../types/risk';
import { SEED_DATA } from '../data/seedData';
import {
  firebaseConfig,
  FirestoreErrorInfo,
  getFirestoreDb,
  getStoredDatabaseId,
  handleFirestoreError,
  OperationType,
  withTimeout,
} from './firebase';

export const WORKSPACE_COLLECTION = 'simris_workspaces';
export const WORKSPACE_DOC_ID = 'dinsos-pppa-blora';
export const SECTIONS_SUBCOLLECTION = 'sections';

export const SECTION_KEYS = [
  'policy',
  'legalBases',
  'scopeItems',
  'pemdaContexts',
  'strategicContexts',
  'strategicRisks',
  'strategicRtp',
  'strategicInfokom',
  'programBudgets',
  'activitySubActivities',
  'operationalRisks',
  'operationalRtp',
  'operationalInfokom',
  'renstraCatalog',
] as const;

export type SectionKey = (typeof SECTION_KEYS)[number];
export type SectionHashMap = Record<SectionKey, string>;

const SECTIONS_PATH = `${WORKSPACE_COLLECTION}/${WORKSPACE_DOC_ID}/${SECTIONS_SUBCOLLECTION}`;
const FIRESTORE_OP_TIMEOUT_MS = 12000;

/** Strip undefined fields recursively because Firestore rejects undefined values */
function sanitizeForFirestore<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function computeSectionHashes(data: RiskAppData): SectionHashMap {
  const hashes = {} as SectionHashMap;
  for (const key of SECTION_KEYS) {
    const val = data[key] ?? (key === 'renstraCatalog' ? [] : SEED_DATA[key]);
    hashes[key] = JSON.stringify(val);
  }
  return hashes;
}

function mergePartialIntoAppData(
  partial: Partial<RiskAppData>,
  fallback: RiskAppData
): RiskAppData {
  return {
    policy: {
      ...SEED_DATA.policy,
      ...(fallback.policy ?? {}),
      ...(partial.policy ?? {}),
    },
    legalBases: Array.isArray(partial.legalBases)
      ? partial.legalBases
      : fallback.legalBases,
    scopeItems: Array.isArray(partial.scopeItems)
      ? partial.scopeItems
      : fallback.scopeItems,
    pemdaContexts: Array.isArray(partial.pemdaContexts)
      ? partial.pemdaContexts
      : fallback.pemdaContexts,
    strategicContexts: Array.isArray(partial.strategicContexts)
      ? partial.strategicContexts
      : fallback.strategicContexts,
    strategicRisks: Array.isArray(partial.strategicRisks)
      ? partial.strategicRisks
      : fallback.strategicRisks,
    strategicRtp:
      partial.strategicRtp && typeof partial.strategicRtp === 'object'
        ? partial.strategicRtp
        : fallback.strategicRtp,
    strategicInfokom:
      partial.strategicInfokom && typeof partial.strategicInfokom === 'object'
        ? partial.strategicInfokom
        : fallback.strategicInfokom,
    programBudgets: Array.isArray(partial.programBudgets)
      ? partial.programBudgets
      : fallback.programBudgets,
    activitySubActivities: Array.isArray(partial.activitySubActivities)
      ? partial.activitySubActivities
      : fallback.activitySubActivities,
    operationalRisks: Array.isArray(partial.operationalRisks)
      ? partial.operationalRisks
      : fallback.operationalRisks,
    operationalRtp:
      partial.operationalRtp && typeof partial.operationalRtp === 'object'
        ? partial.operationalRtp
        : fallback.operationalRtp,
    operationalInfokom:
      partial.operationalInfokom && typeof partial.operationalInfokom === 'object'
        ? partial.operationalInfokom
        : fallback.operationalInfokom,
    renstraCatalog: Array.isArray(partial.renstraCatalog)
      ? partial.renstraCatalog
      : fallback.renstraCatalog ?? [],
  };
}

async function writeSectionsBatch(
  data: RiskAppData,
  keysToWrite: SectionKey[],
  databaseId?: string
): Promise<void> {
  if (keysToWrite.length === 0) return;

  const activeDbId = (databaseId ?? getStoredDatabaseId()).trim() || '(default)';
  const targetDb = getFirestoreDb(activeDbId);

  try {
    const batch = writeBatch(targetDb);
    const workspaceDocRef = doc(targetDb, WORKSPACE_COLLECTION, WORKSPACE_DOC_ID);

    batch.set(
      workspaceDocRef,
      {
        namaOpd: data.policy.namaOpd,
        tahunPenilaian: data.policy.tahunPenilaian,
        matrixMode: data.policy.matrixMode,
        riskAppetite: data.policy.riskAppetite,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    for (const key of keysToWrite) {
      const value = data[key] ?? (key === 'renstraCatalog' ? [] : SEED_DATA[key]);
      const sectionRef = doc(
        targetDb,
        WORKSPACE_COLLECTION,
        WORKSPACE_DOC_ID,
        SECTIONS_SUBCOLLECTION,
        key
      );
      batch.set(sectionRef, {
        section: key,
        payload: sanitizeForFirestore(value),
        updatedAt: serverTimestamp(),
      });
    }

    await withTimeout(
      batch.commit(),
      FIRESTORE_OP_TIMEOUT_MS,
      `deadline-exceeded: Penyimpanan ke Cloud Firestore (${activeDbId}) melewati batas waktu 12 detik. Pastikan database Firestore sudah dibuat di Firebase Console proyek ${firebaseConfig.projectId}.`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, SECTIONS_PATH, activeDbId);
  }
}

export async function pullWorkspaceFromFirestore(
  fallbackData: RiskAppData,
  databaseId?: string
): Promise<{
  data: RiskAppData;
  existed: boolean;
  sectionsFound: number;
  hashes: SectionHashMap;
}> {
  const activeDbId = (databaseId ?? getStoredDatabaseId()).trim() || '(default)';
  const targetDb = getFirestoreDb(activeDbId);

  try {
    const sectionsRef = collection(
      targetDb,
      WORKSPACE_COLLECTION,
      WORKSPACE_DOC_ID,
      SECTIONS_SUBCOLLECTION
    );
    const snap = await withTimeout(
      getDocsFromServer(query(sectionsRef, limit(30))),
      FIRESTORE_OP_TIMEOUT_MS,
      `deadline-exceeded: Pembacaan dari Cloud Firestore (${activeDbId}) melewati batas waktu 12 detik. Pastikan database Firestore sudah dibuat di proyek ${firebaseConfig.projectId}.`
    );

    if (snap.empty) {
      return {
        data: fallbackData,
        existed: false,
        sectionsFound: 0,
        hashes: computeSectionHashes(fallbackData),
      };
    }

    const partial: Partial<RiskAppData> = {};
    let sectionsFound = 0;
    snap.forEach((docSnap) => {
      const key = docSnap.id as SectionKey;
      if ((SECTION_KEYS as readonly string[]).includes(key)) {
        const raw = docSnap.data();
        if (raw && 'payload' in raw) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (partial as any)[key] = raw.payload;
          sectionsFound += 1;
        }
      }
    });

    const merged = mergePartialIntoAppData(partial, fallbackData);
    return {
      data: merged,
      existed: sectionsFound > 0,
      sectionsFound,
      hashes: computeSectionHashes(merged),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, SECTIONS_PATH, activeDbId);
  }
}

export async function loadWorkspaceFromFirestore(
  fallbackData: RiskAppData,
  databaseId?: string
): Promise<{
  data: RiskAppData;
  existed: boolean;
  hashes: SectionHashMap;
}> {
  const pulled = await pullWorkspaceFromFirestore(fallbackData, databaseId);
  if (!pulled.existed) {
    await writeSectionsBatch(fallbackData, [...SECTION_KEYS], databaseId);
    return {
      data: fallbackData,
      existed: false,
      hashes: computeSectionHashes(fallbackData),
    };
  }
  return {
    data: pulled.data,
    existed: true,
    hashes: pulled.hashes,
  };
}

export async function pushWorkspaceToFirestore(
  data: RiskAppData,
  databaseId?: string
): Promise<{
  sectionsWritten: number;
  hashes: SectionHashMap;
}> {
  await writeSectionsBatch(data, [...SECTION_KEYS], databaseId);
  return {
    sectionsWritten: SECTION_KEYS.length,
    hashes: computeSectionHashes(data),
  };
}

export async function saveChangedSectionsToFirestore(
  data: RiskAppData,
  previousHashes: SectionHashMap | null,
  databaseId?: string
): Promise<{ savedKeys: SectionKey[]; nextHashes: SectionHashMap }> {
  const nextHashes = computeSectionHashes(data);
  const changedKeys = SECTION_KEYS.filter(
    (key) => !previousHashes || previousHashes[key] !== nextHashes[key]
  );

  if (changedKeys.length === 0) {
    return { savedKeys: [], nextHashes };
  }

  await writeSectionsBatch(data, changedKeys, databaseId);
  return { savedKeys: changedKeys, nextHashes };
}

export interface ParsedFirestoreError {
  message: string;
  technicalDetail: string;
  needsConsoleSetup: boolean;
}

export function parseFirestoreErrorDetails(err: unknown): ParsedFirestoreError {
  const rawStr = err instanceof Error ? err.message : String(err);
  let parsed: Partial<FirestoreErrorInfo> | null = null;
  try {
    const candidate = JSON.parse(rawStr);
    if (candidate && typeof candidate === 'object' && 'error' in candidate) {
      parsed = candidate as Partial<FirestoreErrorInfo>;
    }
  } catch {
    // plain error string
  }

  const innerMsg = parsed?.error || rawStr;
  const code = parsed?.code || '';
  const dbId = parsed?.databaseId || getStoredDatabaseId();
  const combined = `${code} ${innerMsg}`;
  const technicalDetail = code ? `[${code}] ${innerMsg}` : innerMsg;

  if (/permission-denied|permission|insufficient|access_denied|403/i.test(combined)) {
    return {
      message: `Akses ditolak oleh Firestore Rules pada proyek ${firebaseConfig.projectId} (Database: ${dbId}). Publikasikan aturan keamanan (Rules) di Firebase Console agar koleksi simris_workspaces diizinkan.`,
      technicalDetail,
      needsConsoleSetup: true,
    };
  }

  if (
    /not-found|does not exist|deadline-exceeded|timeout|the client is offline|unavailable/i.test(
      combined
    )
  ) {
    return {
      message: `Database Cloud Firestore "${dbId}" pada proyek ${firebaseConfig.projectId} belum ditemukan atau belum diaktifkan di Firebase Console. Pastikan Anda sudah membuat Cloud Firestore Database (bukan hanya proyek) dan Database ID sesuai.`,
      technicalDetail,
      needsConsoleSetup: true,
    };
  }

  if (/quota|resource-exhausted/i.test(combined)) {
    return {
      message: 'Kuota harian Firestore terlampaui. Data Anda tetap aman tersimpan di browser.',
      technicalDetail,
      needsConsoleSetup: false,
    };
  }

  return {
    message: `Sinkronisasi ke Firebase Firestore (${firebaseConfig.projectId}) gagal. Data tetap tersimpan aman di browser.`,
    technicalDetail,
    needsConsoleSetup: true,
  };
}

export function formatFirestoreUserMessage(err: unknown): string {
  return parseFirestoreErrorDetails(err).message;
}
