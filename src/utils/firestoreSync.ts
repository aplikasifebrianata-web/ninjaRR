import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { RiskAppData } from '../types/risk';
import { SEED_DATA } from '../data/seedData';
import { db, handleFirestoreError, OperationType } from './firebase';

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

export async function loadWorkspaceFromFirestore(fallbackData: RiskAppData): Promise<{
  data: RiskAppData;
  existed: boolean;
  hashes: SectionHashMap;
}> {
  try {
    const sectionsRef = collection(
      db,
      WORKSPACE_COLLECTION,
      WORKSPACE_DOC_ID,
      SECTIONS_SUBCOLLECTION
    );
    const snap = await getDocs(query(sectionsRef, limit(30)));

    if (snap.empty) {
      // First-time initialization: seed current workspace into Firestore once
      const initialHashes = computeSectionHashes(fallbackData);
      await writeSectionsBatch(fallbackData, [...SECTION_KEYS]);
      return {
        data: fallbackData,
        existed: false,
        hashes: initialHashes,
      };
    }

    const partial: Partial<RiskAppData> = {};
    snap.forEach((docSnap) => {
      const key = docSnap.id as SectionKey;
      if ((SECTION_KEYS as readonly string[]).includes(key)) {
        const raw = docSnap.data();
        if (raw && 'payload' in raw) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (partial as any)[key] = raw.payload;
        }
      }
    });

    const merged = mergePartialIntoAppData(partial, fallbackData);
    return {
      data: merged,
      existed: true,
      hashes: computeSectionHashes(merged),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, SECTIONS_PATH);
  }
}

async function writeSectionsBatch(
  data: RiskAppData,
  keysToWrite: SectionKey[]
): Promise<void> {
  if (keysToWrite.length === 0) return;

  try {
    const batch = writeBatch(db);
    const workspaceDocRef = doc(db, WORKSPACE_COLLECTION, WORKSPACE_DOC_ID);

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
        db,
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

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, SECTIONS_PATH);
  }
}

export async function saveChangedSectionsToFirestore(
  data: RiskAppData,
  previousHashes: SectionHashMap | null
): Promise<{ savedKeys: SectionKey[]; nextHashes: SectionHashMap }> {
  const nextHashes = computeSectionHashes(data);
  const changedKeys = SECTION_KEYS.filter(
    (key) => !previousHashes || previousHashes[key] !== nextHashes[key]
  );

  if (changedKeys.length === 0) {
    return { savedKeys: [], nextHashes };
  }

  await writeSectionsBatch(data, changedKeys);
  return { savedKeys: changedKeys, nextHashes };
}

export function formatFirestoreUserMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/permission|insufficient/i.test(raw)) {
    return 'Akses database Firestore ditolak (PERMISSION_DENIED). Pastikan Firestore Rules pada project ninjarr-521f9 mengizinkan baca/tulis pada koleksi simris_workspaces.';
  }
  if (/quota/i.test(raw)) {
    return 'Kuota harian Firestore terlampaui. Data tetap tersimpan sementara di browser.';
  }
  if (/offline|network|unavailable/i.test(raw)) {
    return 'Koneksi ke Firebase Firestore sedang offline. Perubahan disimpan sementara di browser.';
  }
  return 'Gagal menyinkronkan data ke Firebase Firestore. Data tetap tersimpan di browser.';
}
