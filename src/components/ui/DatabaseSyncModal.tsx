import React, { useState } from 'react';
import { RiskAppData } from '../../types/risk';
import { firebaseConfig } from '../../utils/firebase';
import {
  SECTION_KEYS,
  WORKSPACE_COLLECTION,
  WORKSPACE_DOC_ID,
} from '../../utils/firestoreSync';
import { Modal } from './Modal';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  ExternalLink,
  Loader2,
  RefreshCw,
} from 'lucide-react';

export type SyncActionType = 'sync' | 'push' | 'pull';

export interface SyncFeedback {
  type: 'success' | 'error';
  message: string;
  technicalDetail?: string;
  needsConsoleSetup?: boolean;
}

interface DatabaseSyncModalProps {
  open: boolean;
  data: RiskAppData;
  databaseId: string;
  syncingAction: SyncActionType | null;
  lastSyncedAt: string | null;
  feedback: SyncFeedback | null;
  onChangeDatabaseId: (nextId: string) => void;
  onClose: () => void;
  onRunSync: (action: SyncActionType) => void;
}

const SAMPLE_FIRESTORE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /simris_workspaces/{workspaceId}/{document=**} {
      allow read, write: if true;
    }
  }
}`;

export const DatabaseSyncModal: React.FC<DatabaseSyncModalProps> = ({
  open,
  data,
  databaseId,
  syncingAction,
  lastSyncedAt,
  feedback,
  onChangeDatabaseId,
  onClose,
  onRunSync,
}) => {
  const [copiedRules, setCopiedRules] = useState(false);

  const isBusy = syncingAction !== null;

  const formattedLastSync = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Belum disinkronkan pada sesi ini';

  const handleCopyRules = async () => {
    try {
      await navigator.clipboard.writeText(SAMPLE_FIRESTORE_RULES);
      setCopiedRules(true);
      window.setTimeout(() => setCopiedRules(false), 2000);
    } catch {
      // Clipboard blocked in some iframe contexts
    }
  };

  const firestoreConsoleUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore`;

  return (
    <Modal
      open={open}
      onClose={isBusy ? () => {} : onClose}
      title="Sinkronisasi Database Firebase"
      subtitle="Kelola sinkronisasi dua arah antara data kertas kerja SIMRIS di browser dan Cloud Firestore."
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        {/* Database Target Summary */}
        <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50/75 via-white to-sky-50/70 p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-[#1b65ff] to-[#0038d8] text-white shadow-sm">
              <Database className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1 space-y-1 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-900">
                  Firebase Project:{' '}
                  <span className="font-mono text-indigo-700">{firebaseConfig.projectId}</span>
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  {SECTION_KEYS.length} modul kertas kerja
                </span>
              </div>
              <div className="font-mono text-[11px] text-slate-600">
                Path: {WORKSPACE_COLLECTION}/{WORKSPACE_DOC_ID}/sections
              </div>
              <div className="pt-1 text-[11px] text-slate-500">
                Terakhir tersinkronisasi:{' '}
                <strong className="font-medium text-slate-800">{formattedLastSync}</strong>
              </div>
            </div>
          </div>

          {/* Configurable Firestore Database ID (defaults to "(default)") */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-indigo-100/80 pt-3">
            <label
              htmlFor="firestore-db-id-input"
              className="text-[11px] font-semibold text-slate-700"
            >
              Firestore Database ID
            </label>
            <div className="flex items-center gap-2">
              <input
                id="firestore-db-id-input"
                type="text"
                disabled={isBusy}
                value={databaseId}
                onChange={(e) => onChangeDatabaseId(e.target.value)}
                placeholder="(default)"
                className="w-44 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none disabled:opacity-60"
              />
              {databaseId !== '(default)' && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onChangeDatabaseId('(default)')}
                  className="text-[11px] font-medium text-indigo-700 hover:underline"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-indigo-100/80 pt-3 sm:grid-cols-4">
            <div className="rounded-xl bg-white/85 px-3 py-2 text-center">
              <div className="font-mono text-sm font-bold text-slate-900">
                {data.strategicContexts.length}
              </div>
              <div className="text-[10px] text-slate-500">IKU Strategis</div>
            </div>
            <div className="rounded-xl bg-white/85 px-3 py-2 text-center">
              <div className="font-mono text-sm font-bold text-slate-900">
                {data.strategicRisks.length}
              </div>
              <div className="text-[10px] text-slate-500">Risiko Strategis</div>
            </div>
            <div className="rounded-xl bg-white/85 px-3 py-2 text-center">
              <div className="font-mono text-sm font-bold text-slate-900">
                {data.operationalRisks.length}
              </div>
              <div className="text-[10px] text-slate-500">Risiko Operasional</div>
            </div>
            <div className="rounded-xl bg-white/85 px-3 py-2 text-center">
              <div className="font-mono text-sm font-bold text-slate-900">
                {data.legalBases.length}
              </div>
              <div className="text-[10px] text-slate-500">Dasar Hukum</div>
            </div>
          </div>
        </div>

        {/* Sync Action Buttons */}
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onRunSync('sync')}
            className={`btn-glow flex w-full items-center justify-center gap-2 px-5 py-2.5 text-xs ${
              syncingAction === 'sync' ? 'btn-loading-shimmer' : ''
            }`}
          >
            {syncingAction === 'sync' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            <span>
              {syncingAction === 'sync'
                ? 'Menyinkronkan Database Firebase...'
                : 'Sinkronkan Database Sekarang'}
            </span>
          </button>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onRunSync('push')}
              className="flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-xs font-semibold text-indigo-800 transition-colors hover:bg-indigo-50 disabled:opacity-50"
            >
              {syncingAction === 'push' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CloudUpload className="h-4 w-4" />
              )}
              <span>
                {syncingAction === 'push' ? 'Mengunggah...' : 'Simpan ke Firebase (Push)'}
              </span>
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => onRunSync('pull')}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              {syncingAction === 'pull' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CloudDownload className="h-4 w-4" />
              )}
              <span>
                {syncingAction === 'pull' ? 'Mengunduh...' : 'Muat dari Firebase (Pull)'}
              </span>
            </button>
          </div>
        </div>

        {/* Inline Feedback & Console Setup Guidance if Firestore is blocked */}
        {feedback && (
          <div
            className={`rounded-2xl border p-3.5 text-xs ${
              feedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
                : 'border-amber-200 bg-amber-50/85 text-amber-950'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              )}
              <div className="min-w-0 flex-1 space-y-2">
                <p className="leading-relaxed font-medium">{feedback.message}</p>

                {feedback.technicalDetail && (
                  <div className="rounded-lg border border-amber-200/80 bg-white/80 px-2.5 py-1.5 font-mono text-[10px] break-all text-slate-600">
                    Detail Firebase: {feedback.technicalDetail}
                  </div>
                )}

                {feedback.needsConsoleSetup && (
                  <div className="space-y-2 rounded-xl border border-amber-200/90 bg-white/90 p-3 text-[11px] text-slate-700">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        Periksa Pengaturan Cloud Firestore ({firebaseConfig.projectId}):
                      </span>
                      <a
                        href={firestoreConsoleUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                      >
                        Buka Firebase Console
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <ol className="list-decimal space-y-1 pl-4 text-slate-600">
                      <li>
                        Buka <strong>Build &gt; Firestore Database</strong> di proyek{' '}
                        <strong>{firebaseConfig.projectId}</strong>. Jika belum ada, klik{' '}
                        <strong>Create database</strong> (ID default:{' '}
                        <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px]">
                          (default)
                        </code>
                        ). Jika Anda memakai nama database khusus, masukkan di kolom{' '}
                        <strong>Firestore Database ID</strong> di atas.
                      </li>
                      <li>
                        Buka tab <strong>Rules</strong>, tempel aturan berikut, lalu klik{' '}
                        <strong>Publish</strong>:
                      </li>
                    </ol>
                    <div className="relative mt-2">
                      <pre className="overflow-x-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[10px] leading-relaxed text-slate-100">
                        {SAMPLE_FIRESTORE_RULES}
                      </pre>
                      <button
                        type="button"
                        onClick={handleCopyRules}
                        className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-slate-700"
                      >
                        {copiedRules ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" />
                            Tersalin
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Salin Rules
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end border-t border-slate-200/80 pt-3">
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Tutup
          </button>
        </div>
      </div>
    </Modal>
  );
};
