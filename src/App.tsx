import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  InfokomMonitoringRecord,
  RiskAppData,
  RiskPolicyConfig,
  RtpRecord,
  SheetId,
  UploadedDocumentMeta,
} from './types/risk';
import {
  exportDataToJson,
  loadAppData,
  resetAppDataToSeed,
  saveAppData,
  validateImportedJson,
} from './utils/storageAndCsv';
import {
  getStoredDatabaseId,
  setStoredDatabaseId,
  testFirestoreConnection,
} from './utils/firebase';
import {
  loadWorkspaceFromFirestore,
  parseFirestoreErrorDetails,
  pullWorkspaceFromFirestore,
  pushWorkspaceToFirestore,
  saveChangedSectionsToFirestore,
  SectionHashMap,
} from './utils/firestoreSync';
import { exportWorkbookToXlsx } from './utils/exportExcel';
import { TopMegaNavbar } from './components/layout/TopMegaNavbar';
import { DashboardPolicyView } from './components/sheets/DashboardPolicyView';
import { PemdaContextView, ScopeView } from './components/sheets/ScopeAndPemdaView';
import {
  StrategicContextView,
  StrategicRiskView,
} from './components/sheets/StrategicContextAndIdView';
import {
  OperationalContextView,
  OperationalRiskView,
} from './components/sheets/OperationalContextAndIdView';
import {
  InfokomMonitoringView,
  RtpPriorityView,
} from './components/sheets/RtpAndInfokomView';
import { HelperPriorityView } from './components/sheets/HelperPriorityView';
import { LegalBasisView } from './components/sheets/LegalBasisView';
import { ConfirmDialog } from './components/ui/ConfirmDialog';
import {
  DatabaseSyncModal,
  SyncActionType,
  SyncFeedback,
} from './components/ui/DatabaseSyncModal';
import {
  NavDirection,
  WorkflowStepNavigator,
} from './components/ui/WorkflowStepNavigator';
import { ProcessingOverlay } from './components/ui/ProcessingOverlay';
import { X } from 'lucide-react';

const SHEET_BREADCRUMB: Record<SheetId, { group: string; title: string }> = {
  kebijakan: { group: 'Dashboard', title: 'Kebijakan Risiko & Peta Matriks' },
  'ruang-lingkup': { group: 'A. Kebijakan & Konteks Awal', title: '0. Ruang Lingkup' },
  'konteks-pemda': { group: 'A. Kebijakan & Konteks Awal', title: '0. Konteks Strategis Pemda' },
  'konteks-strategis': { group: 'B. Risiko Strategis (Level 1)', title: '1.1 Penetapan Konteks Strategis' },
  'identifikasi-strategis': { group: 'B. Risiko Strategis (Level 1)', title: '1.2 Identifikasi & Analisis Risiko Strategis' },
  'rtp-strategis': { group: 'B. Risiko Strategis (Level 1)', title: '1.3 Risiko Strategis Prioritas & RTP' },
  'infokom-strategis': { group: 'B. Risiko Strategis (Level 1)', title: '1.4 Infokom & Monitoring RTP Strategis' },
  'konteks-operasional': { group: 'C. Risiko Operasional (Level 2)', title: '2.1 Penetapan Konteks Operasional' },
  'identifikasi-operasional': { group: 'C. Risiko Operasional (Level 2)', title: '2.2 Identifikasi & Analisis Risiko Operasional' },
  'rtp-operasional': { group: 'C. Risiko Operasional (Level 2)', title: '2.3 Risiko Ops Prioritas & RTP Ops' },
  'infokom-operasional': { group: 'C. Risiko Operasional (Level 2)', title: '2.4 Infokom & Monitoring RTP Operasional' },
  'helper-prioritas': { group: 'D. Pendukung & Otomatisasi', title: '[HELPER] Risiko Prioritas' },
  'dasar-hukum': { group: 'Referensi Utama', title: 'Master Dasar Hukum & Dokumen Perencanaan' },
};

export default function App() {
  const [data, setData] = useState<RiskAppData>(() => loadAppData());
  const [activeSheet, setActiveSheet] = useState<SheetId>('kebijakan');
  const [navDirection, setNavDirection] = useState<NavDirection>('fade');
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [databaseId, setDatabaseId] = useState<string>(() => getStoredDatabaseId());
  const [syncingAction, setSyncingAction] = useState<SyncActionType | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<SyncFeedback | null>(null);
  const [toast, setToast] = useState<{ message: string; isError?: boolean } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const firestoreConnectedRef = useRef(false);
  const lastSyncedHashesRef = useRef<SectionHashMap | null>(null);
  const latestDataRef = useRef<RiskAppData>(data);
  latestDataRef.current = data;
  const databaseIdRef = useRef<string>(databaseId);
  databaseIdRef.current = databaseId;

  const notify = (message: string, isError = false) => {
    setToast({ message, isError });
  };

  // Silent startup Firestore connection check & hydration (never throws console errors on boot)
  useEffect(() => {
    let active = true;
    const initFirestore = async () => {
      try {
        const activeDbId = databaseIdRef.current;
        const conn = await testFirestoreConnection(activeDbId);
        if (!active || !conn.ok) return;

        const loaded = await loadWorkspaceFromFirestore(latestDataRef.current, activeDbId);
        if (!active) return;

        lastSyncedHashesRef.current = loaded.hashes;
        firestoreConnectedRef.current = true;
        setLastSyncedAt(new Date().toISOString());
        if (loaded.existed) {
          saveAppData(loaded.data);
          setData(loaded.data);
        }
      } catch {
        // Keep local cache active; user can trigger manual sync from Kelola Data > Sinkronisasi Database
        if (active) {
          firestoreConnectedRef.current = false;
        }
      }
    };
    void initFirestore();
    return () => {
      active = false;
    };
  }, []);

  // Save to local cache immediately and debounce diff-only sync to Firestore when connected
  useEffect(() => {
    saveAppData(data);
    if (!firestoreConnectedRef.current) return;

    const timer = window.setTimeout(() => {
      void saveChangedSectionsToFirestore(
        data,
        lastSyncedHashesRef.current,
        databaseIdRef.current
      )
        .then(({ savedKeys, nextHashes }) => {
          lastSyncedHashesRef.current = nextHashes;
          if (savedKeys.length > 0) {
            setLastSyncedAt(new Date().toISOString());
          }
        })
        .catch(() => {
          firestoreConnectedRef.current = false;
        });
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [data]);

  const handleChangeDatabaseId = (nextId: string) => {
    setDatabaseId(nextId);
    setStoredDatabaseId(nextId);
    firestoreConnectedRef.current = false;
    lastSyncedHashesRef.current = null;
  };

  const handleRunDatabaseSync = async (action: SyncActionType) => {
    const activeDbId = setStoredDatabaseId(databaseIdRef.current);
    setDatabaseId(activeDbId);
    setSyncingAction(action);
    setSyncFeedback(null);
    try {
      if (action === 'push') {
        const res = await pushWorkspaceToFirestore(latestDataRef.current, activeDbId);
        lastSyncedHashesRef.current = res.hashes;
        firestoreConnectedRef.current = true;
        setLastSyncedAt(new Date().toISOString());
        const msg = `Berhasil menyimpan seluruh ${res.sectionsWritten} modul kertas kerja ke Cloud Firestore (ninjarr-521f9 / ${activeDbId}).`;
        setSyncFeedback({ type: 'success', message: msg });
        notify(msg);
      } else if (action === 'pull') {
        const pulled = await pullWorkspaceFromFirestore(latestDataRef.current, activeDbId);
        firestoreConnectedRef.current = true;
        if (!pulled.existed) {
          const msg =
            'Belum ada data tersimpan di Cloud Firestore. Gunakan tombol "Simpan ke Firebase (Push)" untuk mengunggah data saat ini.';
          setSyncFeedback({ type: 'error', message: msg });
          notify(msg, true);
        } else {
          lastSyncedHashesRef.current = pulled.hashes;
          saveAppData(pulled.data);
          setData(pulled.data);
          setLastSyncedAt(new Date().toISOString());
          const msg = `Berhasil memuat ${pulled.sectionsFound} modul kertas kerja terbaru dari Cloud Firestore.`;
          setSyncFeedback({ type: 'success', message: msg });
          notify(msg);
        }
      } else {
        // Smart sync: save pending changes or full workspace if not synced yet, otherwise confirm latest cloud data
        const { savedKeys, nextHashes } = await saveChangedSectionsToFirestore(
          latestDataRef.current,
          lastSyncedHashesRef.current,
          activeDbId
        );
        firestoreConnectedRef.current = true;
        lastSyncedHashesRef.current = nextHashes;
        setLastSyncedAt(new Date().toISOString());

        if (savedKeys.length > 0) {
          const msg = `Sinkronisasi berhasil: ${savedKeys.length} modul kertas kerja telah diperbarui ke Cloud Firestore.`;
          setSyncFeedback({ type: 'success', message: msg });
          notify(msg);
        } else {
          const pulled = await pullWorkspaceFromFirestore(latestDataRef.current, activeDbId);
          if (pulled.existed) {
            lastSyncedHashesRef.current = pulled.hashes;
            saveAppData(pulled.data);
            setData(pulled.data);
          }
          const msg = 'Data lokal dan database Firebase Firestore sudah sinkron sepenuhnya.';
          setSyncFeedback({ type: 'success', message: msg });
          notify(msg);
        }
      }
    } catch (err) {
      firestoreConnectedRef.current = false;
      const details = parseFirestoreErrorDetails(err);
      setSyncFeedback({
        type: 'error',
        message: details.message,
        technicalDetail: details.technicalDetail,
        needsConsoleSetup: details.needsConsoleSetup,
      });
      notify(details.message, true);
    } finally {
      setSyncingAction(null);
    }
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const breadcrumb = useMemo(() => SHEET_BREADCRUMB[activeSheet], [activeSheet]);

  const navigateToSheet = (sheet: SheetId, direction: NavDirection = 'fade') => {
    if (sheet === activeSheet) return;
    setNavDirection(direction);
    setActiveSheet(sheet);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const viewAnimClass =
    navDirection === 'next'
      ? 'anim-view-next'
      : navDirection === 'prev'
        ? 'anim-view-prev'
        : 'anim-view-fade';

  const updatePolicy = (patch: Partial<RiskPolicyConfig>) => {
    setData((prev) => ({ ...prev, policy: { ...prev.policy, ...patch } }));
  };

  const handleAttachLegalFile = (legalBasisId: string, meta: UploadedDocumentMeta) => {
    setData((prev) => ({
      ...prev,
      legalBases: prev.legalBases.map((lb) =>
        lb.id === legalBasisId ? { ...lb, uploaded_file: meta } : lb
      ),
    }));
  };

  const handleExportExcel = async () => {
    try {
      setExportingXlsx(true);
      await exportWorkbookToXlsx(data);
      notify('File Excel (.xlsx) 12 sheet berhasil diunduh.');
    } catch (err) {
      notify(
        err instanceof Error
          ? `Gagal membuat file Excel: ${err.message}`
          : 'Gagal membuat file Excel.',
        true
      );
    } finally {
      setExportingXlsx(false);
    }
  };

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = validateImportedJson(String(reader.result ?? ''));
      if (result.ok) {
        setData(result.data);
        notify(`Berhasil mengimpor data dari ${file.name}.`);
      } else {
        notify(result.error, true);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const defaultYear2Digit = (data.policy.tahunPenilaian || '2027').slice(-2);

  return (
    <div className="flex min-h-screen flex-col text-slate-900">
      {/* Hidden JSON File Import Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportJsonFile}
      />

      {/* Top Glassmorphism Creative Mega Menu Navbar */}
      <TopMegaNavbar
        data={data}
        activeSheet={activeSheet}
        exportingXlsx={exportingXlsx}
        onNavigate={navigateToSheet}
        onExportExcel={handleExportExcel}
        onExportJson={() => {
          exportDataToJson(data);
          notify('Backup JSON berhasil diunduh.');
        }}
        onTriggerImport={() => fileInputRef.current?.click()}
        onOpenDatabaseSync={() => {
          setSyncFeedback(null);
          setSyncModalOpen(true);
        }}
        onRequestReset={() => setResetConfirmOpen(true)}
      />

      {/* Main Glassmorphism Viewport */}
      <main className="glass-viewport flex-1 px-4 pt-3 pb-10 lg:px-6">
        <div className="mx-auto max-w-[1440px] space-y-4">
          {/* Sequential Workflow Prev/Next Bar placed at top above page title */}
          <WorkflowStepNavigator
            activeSheet={activeSheet}
            onNavigate={navigateToSheet}
          />

          {/* Quiet Contextual Breadcrumb Line */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => navigateToSheet('kebijakan')}
                className="font-medium text-slate-600 transition-colors hover:text-indigo-700"
              >
                Dinsos PPPA Kab. Blora
              </button>
              <span aria-hidden="true">/</span>
              <span>{breadcrumb.group}</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900">{breadcrumb.title}</span>
            </div>
            <div className="hidden items-center gap-2 font-mono text-[11px] tabular-nums text-slate-500 sm:flex">
              <span>TA {data.policy.tahunPenilaian}</span>
              <span aria-hidden="true">·</span>
              <span>Matriks {data.policy.matrixMode}</span>
              <span aria-hidden="true">·</span>
              <span>Appetite ≥ {data.policy.riskAppetite}</span>
            </div>
          </div>

          {/* Animated Active Sheet Viewport */}
          <div key={activeSheet} className={viewAnimClass}>
          {activeSheet === 'kebijakan' && (
            <DashboardPolicyView
              data={data}
              onUpdatePolicy={updatePolicy}
              onNavigate={navigateToSheet}
            />
          )}

          {activeSheet === 'dasar-hukum' && (
            <LegalBasisView
              items={data.legalBases}
              onChange={(legalBases) => setData((prev) => ({ ...prev, legalBases }))}
              onNavigate={navigateToSheet}
              onNotify={notify}
            />
          )}

          {activeSheet === 'ruang-lingkup' && (
            <ScopeView
              items={data.scopeItems}
              legalBases={data.legalBases}
              onChange={(scopeItems) => setData((prev) => ({ ...prev, scopeItems }))}
              onAttachLegalFile={handleAttachLegalFile}
              onNavigate={navigateToSheet}
              onNotify={notify}
            />
          )}

          {activeSheet === 'konteks-pemda' && (
            <PemdaContextView
              items={data.pemdaContexts}
              legalBases={data.legalBases}
              opdName={data.policy.namaOpd}
              onChange={(pemdaContexts) => setData((prev) => ({ ...prev, pemdaContexts }))}
              onAttachLegalFile={handleAttachLegalFile}
              onNavigate={navigateToSheet}
              onNotify={notify}
            />
          )}

          {activeSheet === 'konteks-strategis' && (
            <StrategicContextView
              items={data.strategicContexts}
              renstraCatalog={data.renstraCatalog ?? []}
              legalBases={data.legalBases}
              opdName={data.policy.namaOpd}
              tahunPenilaian={data.policy.tahunPenilaian}
              onChange={(nextContexts) =>
                setData((prev) => {
                  const norm = (s: string) => s.trim().toLowerCase();
                  const syncedRisks = prev.strategicRisks
                    .map((risk) => {
                      const matchedIdx = nextContexts.findIndex(
                        (c) =>
                          (risk.context_id && c.id === risk.context_id) ||
                          norm(c.iku) === norm(risk.iku)
                      );
                      if (matchedIdx === -1) return null;
                      const ctx = nextContexts[matchedIdx];
                      return {
                        ...risk,
                        context_id: ctx.id,
                        no_tujuan: matchedIdx + 1,
                        tujuan_strategis: ctx.tujuan_strategis,
                        no_sasaran: matchedIdx + 1,
                        sasaran_strategis: ctx.sasaran_strategis,
                        iku: ctx.iku,
                      };
                    })
                    .filter((r): r is NonNullable<typeof r> => r !== null);

                  return {
                    ...prev,
                    strategicContexts: nextContexts,
                    strategicRisks: syncedRisks,
                  };
                })
              }
              onChangeCatalog={(renstraCatalog) =>
                setData((prev) => ({ ...prev, renstraCatalog }))
              }
              onAttachLegalFile={handleAttachLegalFile}
              onNavigate={navigateToSheet}
              onNotify={notify}
            />
          )}

          {activeSheet === 'identifikasi-strategis' && (
            <StrategicRiskView
              risks={data.strategicRisks}
              contexts={data.strategicContexts}
              mode={data.policy.matrixMode}
              riskAppetite={data.policy.riskAppetite}
              tahunPenilaian={data.policy.tahunPenilaian}
              opdName={data.policy.namaOpd}
              onChange={(strategicRisks) =>
                setData((prev) => ({ ...prev, strategicRisks }))
              }
              onNotify={notify}
            />
          )}

          {activeSheet === 'rtp-strategis' && (
            <RtpPriorityView
              levelLabel="Strategis"
              sheetCode="1.3"
              sourceSheetCode="1.2"
              risks={data.strategicRisks}
              rtpMap={data.strategicRtp}
              mode={data.policy.matrixMode}
              riskAppetite={data.policy.riskAppetite}
              opdName={data.policy.namaOpd}
              onSaveRtp={(record: RtpRecord) =>
                setData((prev) => ({
                  ...prev,
                  strategicRtp: { ...prev.strategicRtp, [record.risk_id]: record },
                }))
              }
              onNotify={notify}
            />
          )}

          {activeSheet === 'infokom-strategis' && (
            <InfokomMonitoringView
              levelLabel="Strategis"
              sheetCode="1.4"
              sourceRtpCode="1.3"
              risks={data.strategicRisks}
              rtpMap={data.strategicRtp}
              infokomMap={data.strategicInfokom}
              mode={data.policy.matrixMode}
              riskAppetite={data.policy.riskAppetite}
              onSaveInfokom={(record: InfokomMonitoringRecord) =>
                setData((prev) => ({
                  ...prev,
                  strategicInfokom: { ...prev.strategicInfokom, [record.risk_id]: record },
                }))
              }
              onNotify={notify}
            />
          )}

          {activeSheet === 'konteks-operasional' && (
            <OperationalContextView
              programBudgets={data.programBudgets}
              activities={data.activitySubActivities}
              onChangeProgramBudgets={(programBudgets) =>
                setData((prev) => ({ ...prev, programBudgets }))
              }
              onChangeActivities={(activitySubActivities) =>
                setData((prev) => ({ ...prev, activitySubActivities }))
              }
              onNotify={notify}
            />
          )}

          {activeSheet === 'identifikasi-operasional' && (
            <OperationalRiskView
              risks={data.operationalRisks}
              programBudgets={data.programBudgets}
              activities={data.activitySubActivities}
              mode={data.policy.matrixMode}
              riskAppetite={data.policy.riskAppetite}
              defaultYear2Digit={defaultYear2Digit}
              onChange={(operationalRisks) =>
                setData((prev) => ({ ...prev, operationalRisks }))
              }
              onNotify={notify}
            />
          )}

          {activeSheet === 'rtp-operasional' && (
            <RtpPriorityView
              levelLabel="Operasional"
              sheetCode="2.3"
              sourceSheetCode="2.2"
              risks={data.operationalRisks}
              rtpMap={data.operationalRtp}
              mode={data.policy.matrixMode}
              riskAppetite={data.policy.riskAppetite}
              opdName={data.policy.namaOpd}
              onSaveRtp={(record: RtpRecord) =>
                setData((prev) => ({
                  ...prev,
                  operationalRtp: { ...prev.operationalRtp, [record.risk_id]: record },
                }))
              }
              onNotify={notify}
            />
          )}

          {activeSheet === 'infokom-operasional' && (
            <InfokomMonitoringView
              levelLabel="Operasional"
              sheetCode="2.4"
              sourceRtpCode="2.3"
              risks={data.operationalRisks}
              rtpMap={data.operationalRtp}
              infokomMap={data.operationalInfokom}
              mode={data.policy.matrixMode}
              riskAppetite={data.policy.riskAppetite}
              onSaveInfokom={(record: InfokomMonitoringRecord) =>
                setData((prev) => ({
                  ...prev,
                  operationalInfokom: {
                    ...prev.operationalInfokom,
                    [record.risk_id]: record,
                  },
                }))
              }
              onNotify={notify}
            />
          )}

          {activeSheet === 'helper-prioritas' && (
            <HelperPriorityView
              data={data}
              onUpdateAppetite={(riskAppetite) => updatePolicy({ riskAppetite })}
              onNavigate={navigateToSheet}
            />
          )}
          </div>
        </div>
      </main>

      {/* Excel Export Loading Overlay */}
      <ProcessingOverlay
        open={exportingXlsx}
        kind="export"
        title="Menyusun Workbook Excel (.xlsx)"
        subtitle="Menghasilkan 12 lembar kerja lengkap beserta rumus dan pewarnaan matriks risiko."
        steps={[
          'Menyiapkan sheet Kebijakan Risiko & Ruang Lingkup',
          'Memasukkan register risiko strategis (1.1–1.4) & operasional (2.1–2.4)',
          'Menerapkan pewarnaan skor matriks & mengunduh berkas',
        ]}
      />

      {/* Firebase Database Sync Modal (Kelola Data > Sinkronisasi Database) */}
      <DatabaseSyncModal
        open={syncModalOpen}
        data={data}
        databaseId={databaseId}
        syncingAction={syncingAction}
        lastSyncedAt={lastSyncedAt}
        feedback={syncFeedback}
        onChangeDatabaseId={handleChangeDatabaseId}
        onClose={() => setSyncModalOpen(false)}
        onRunSync={(action) => {
          void handleRunDatabaseSync(action);
        }}
      />

      {/* Reset Seed Confirmation */}
      <ConfirmDialog
        open={resetConfirmOpen}
        title="Reset Data ke Template Awal?"
        message="Seluruh perubahan yang tersimpan di browser akan dikembalikan ke data awal Dinas Sosial PPPA Kabupaten Blora."
        confirmLabel="Reset Data"
        onCancel={() => setResetConfirmOpen(false)}
        onConfirm={() => {
          const fresh = resetAppDataToSeed();
          setData(fresh);
          setResetConfirmOpen(false);
          notify('Data berhasil dikembalikan ke data awal Dinsos PPPA Kabupaten Blora.');
        }}
      />

      {/* Frosted Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`anim-toast-enter fixed right-5 bottom-5 z-50 flex items-center gap-3 rounded-2xl border px-4 py-3 text-xs font-medium backdrop-blur-xl shadow-xl ${
            toast.isError
              ? 'border-red-300/90 bg-red-50/90 text-red-900'
              : 'border-white/20 bg-slate-950/90 text-white'
          }`}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-75 hover:opacity-100"
            aria-label="Tutup notifikasi"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
