import React, { useMemo, useRef, useState } from 'react';
import {
  CauseSource,
  CauseType,
  Controlability,
  ImpactType,
  LegalBasisItem,
  MatrixMode,
  RiskCategory,
  SheetId,
  StrategicContext,
  StrategicRisk,
  UploadedDocumentMeta,
} from '../../types/risk';
import {
  CAUSE_SOURCES,
  clampScale,
  computeRiskScore,
  CONTROLABILITY_OPTIONS,
  formatNumber,
  generateId,
  getMaxScale,
  SCALE_LABELS_4X4,
  SCALE_LABELS_5X5,
  STRATEGIC_CAUSE_TYPES,
  STRATEGIC_IMPACT_TYPES,
  STRATEGIC_RISK_CATEGORIES,
} from '../../utils/riskLogic';
import { exportRowsToCsv } from '../../utils/storageAndCsv';
import {
  formatFileSize,
  getDocumentFile,
  saveDocumentFile,
} from '../../utils/documentStore';
import {
  extractRenstraFromDocument,
  generateStrategicRiskWithAi,
  generateStrategicRisksBatchWithAi,
  GeneratedStrategicRiskFields,
} from '../../utils/aiClient';
import { RiskBadge } from '../ui/RiskBadge';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { PaginationBar } from '../ui/PaginationBar';
import { ProcessingOverlay } from '../ui/ProcessingOverlay';
import {
  Bot,
  Check,
  CheckCircle2,
  Download,
  FileSearch,
  FileUp,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';

interface StrategicContextViewProps {
  items: StrategicContext[];
  renstraCatalog: StrategicContext[];
  legalBases: LegalBasisItem[];
  opdName: string;
  tahunPenilaian: string;
  onChange: (next: StrategicContext[]) => void;
  onChangeCatalog: (next: StrategicContext[]) => void;
  onAttachLegalFile: (legalBasisId: string, meta: UploadedDocumentMeta) => void;
  onNavigate: (sheet: SheetId) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const StrategicContextView: React.FC<StrategicContextViewProps> = ({
  items,
  renstraCatalog,
  legalBases,
  opdName,
  tahunPenilaian,
  onChange,
  onChangeCatalog,
  onAttachLegalFile,
  onNavigate,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [editing, setEditing] = useState<StrategicContext | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StrategicContext | null>(null);

  // RENSTRA AI Reader & Tujuan Strategis key selector
  const [selectedRenstraDocId, setSelectedRenstraDocId] = useState<string>('');
  const [extracting, setExtracting] = useState(false);
  const [selectedTujuanKey, setSelectedTujuanKey] = useState<string>('');
  const directUploadRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState<Omit<StrategicContext, 'id'>>({
    tujuan_strategis: '',
    sasaran_strategis: '',
    iku: '',
    target_iku: 100,
    satuan_iku: '%',
  });

  const renstraDocs = useMemo(
    () =>
      legalBases.filter(
        (lb) => lb.kategori === 'renstra' || lb.target_modul.includes('konteks-strategis')
      ),
    [legalBases]
  );

  const activeRenstraDoc = useMemo(() => {
    if (selectedRenstraDocId) {
      const found = renstraDocs.find((d) => d.id === selectedRenstraDocId);
      if (found) return found;
    }
    return renstraDocs.find((d) => Boolean(d.uploaded_file)) ?? renstraDocs[0];
  }, [renstraDocs, selectedRenstraDocId]);

  // Unique Tujuan Strategis from parsed RENSTRA catalog (or current items if catalog empty)
  const effectiveCatalog = renstraCatalog.length > 0 ? renstraCatalog : items;

  const tujuanOptions = useMemo(() => {
    const map = new Map<string, StrategicContext[]>();
    for (const row of effectiveCatalog) {
      const key = row.tujuan_strategis.trim();
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(row);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([tujuan, rows]) => ({ tujuan, rows }));
  }, [effectiveCatalog]);

  const activeTujuanRows = useMemo(() => {
    if (!selectedTujuanKey) return [];
    return tujuanOptions.find((t) => t.tujuan === selectedTujuanKey)?.rows ?? [];
  }, [tujuanOptions, selectedTujuanKey]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(
      (i) =>
        !q ||
        i.tujuan_strategis.toLowerCase().includes(q) ||
        i.sasaran_strategis.toLowerCase().includes(q) ||
        i.iku.toLowerCase().includes(q)
    );
  }, [items, search]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const runRenstraExtraction = async (doc: {
    fileName: string;
    mimeType: string;
    base64Data: string;
  }) => {
    try {
      setExtracting(true);
      const rows = await extractRenstraFromDocument({
        ...doc,
        opdName,
        tahunPenilaian,
      });
      if (rows.length === 0) {
        onNotify(
          'AI tidak menemukan daftar Tujuan Strategis / Sasaran / IKU pada dokumen RENSTRA tersebut.',
          true
        );
        return;
      }
      const catalogRows: StrategicContext[] = rows.map((r) => ({
        id: generateId('renstra'),
        ...r,
      }));
      onChangeCatalog(catalogRows);
      setSelectedTujuanKey(catalogRows[0].tujuan_strategis);
      onNotify(
        `Berhasil membaca ${catalogRows.length} IKU dari dokumen RENSTRA. Pilih Tujuan Strategis untuk mengisi tabel otomatis.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal membaca dokumen RENSTRA dengan AI.',
        true
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleReadUploadedRenstra = async () => {
    if (!activeRenstraDoc) {
      onNotify('Belum ada dokumen RENSTRA di menu Dasar Hukum.', true);
      return;
    }
    const stored = await getDocumentFile(activeRenstraDoc.id);
    if (!stored) {
      directUploadRef.current?.click();
      return;
    }
    await runRenstraExtraction({
      fileName: stored.name,
      mimeType: stored.mimeType,
      base64Data: stored.base64,
    });
  };

  const handleDirectRenstraUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const targetId = activeRenstraDoc?.id ?? 'lb-renstra';
      const meta = await saveDocumentFile(targetId, file);
      if (activeRenstraDoc) {
        onAttachLegalFile(activeRenstraDoc.id, meta);
      }
      const stored = await getDocumentFile(targetId);
      if (!stored) {
        onNotify('Berkas RENSTRA gagal dibaca setelah diunggah.', true);
        return;
      }
      onNotify(`Berkas RENSTRA "${file.name}" diunggah. AI sedang mengekstrak Tujuan & IKU...`);
      await runRenstraExtraction({
        fileName: stored.name,
        mimeType: stored.mimeType,
        base64Data: stored.base64,
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunggah dokumen RENSTRA.', true);
    }
  };

  const applySelectedTujuanRows = (mode: 'append' | 'replace') => {
    const sourceRows = activeTujuanRows.length > 0 ? activeTujuanRows : renstraCatalog;
    if (sourceRows.length === 0) return;
    const nowIso = new Date().toISOString();

    const freshRows: StrategicContext[] = sourceRows.map((r) => ({
      id: generateId('sc'),
      tujuan_strategis: r.tujuan_strategis,
      sasaran_strategis: r.sasaran_strategis,
      iku: r.iku,
      target_iku: r.target_iku,
      satuan_iku: r.satuan_iku,
      ai_generated: true,
      ai_generated_at: nowIso,
    }));

    if (mode === 'replace') {
      onChange(freshRows);
      setPage(1);
      onNotify(`Tabel 1.1 diisi otomatis (${freshRows.length} baris IKU) berdasarkan Tujuan Strategis terpilih.`);
    } else {
      // Avoid exact duplicates by tujuan + iku
      const existingKeys = new Set(
        items.map((x) => `${x.tujuan_strategis.toLowerCase()}||${x.iku.toLowerCase()}`)
      );
      const uniqueToAdd = freshRows.filter(
        (x) => !existingKeys.has(`${x.tujuan_strategis.toLowerCase()}||${x.iku.toLowerCase()}`)
      );
      if (uniqueToAdd.length === 0) {
        onNotify('Seluruh Sasaran & IKU pada Tujuan Strategis tersebut sudah ada di tabel 1.1.');
        return;
      }
      onChange([...items, ...uniqueToAdd]);
      onNotify(`${uniqueToAdd.length} baris Sasaran & IKU ditambahkan otomatis dari Tujuan Strategis terpilih.`);
    }
  };

  const applyAllRenstraCatalog = () => {
    if (renstraCatalog.length === 0) return;
    const nowIso = new Date().toISOString();
    const mapped = renstraCatalog.map((r) => ({
      ...r,
      id: generateId('sc'),
      ai_generated: true,
      ai_generated_at: nowIso,
    }));
    onChange(mapped);
    setPage(1);
    onNotify(`Seluruh ${mapped.length} baris Tujuan, Sasaran & IKU dari RENSTRA diisi otomatis ke tabel 1.1.`);
  };

  const aiGeneratedCount = useMemo(
    () => items.filter((item) => item.ai_generated).length,
    [items]
  );

  const openCreate = () => {
    setEditing(null);
    setForm({
      tujuan_strategis: '',
      sasaran_strategis: '',
      iku: '',
      target_iku: 100,
      satuan_iku: '%',
    });
    setIsModalOpen(true);
  };

  const openEdit = (item: StrategicContext) => {
    setEditing(item);
    setForm({
      tujuan_strategis: item.tujuan_strategis,
      sasaran_strategis: item.sasaran_strategis,
      iku: item.iku,
      target_iku: item.target_iku,
      satuan_iku: item.satuan_iku,
    });
    setIsModalOpen(true);
  };

  const handleModalSelectTujuanFromRenstra = (tujuanText: string) => {
    if (!tujuanText) return;
    const matching = effectiveCatalog.filter((r) => r.tujuan_strategis === tujuanText);
    const first = matching[0];
    if (first) {
      setForm({
        tujuan_strategis: first.tujuan_strategis,
        sasaran_strategis: first.sasaran_strategis,
        iku: first.iku,
        target_iku: first.target_iku,
        satuan_iku: first.satuan_iku,
      });
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.tujuan_strategis.trim() || !form.sasaran_strategis.trim() || !form.iku.trim()) return;
    const payload = {
      tujuan_strategis: form.tujuan_strategis.trim(),
      sasaran_strategis: form.sasaran_strategis.trim(),
      iku: form.iku.trim(),
      target_iku: Number(form.target_iku) || 0,
      satuan_iku: form.satuan_iku.trim() || '%',
    };
    if (editing) {
      onChange(items.map((i) => (i.id === editing.id ? { ...payload, id: editing.id } : i)));
      onNotify('Konteks strategis diperbarui.');
    } else {
      onChange([...items, { ...payload, id: generateId('sc') }]);
      onNotify('Konteks strategis baru ditambahkan (otomatis tersedia pada modul 1.2).');
    }
    setIsModalOpen(false);
  };

  return (
    <div className="space-y-4">
      <input
        ref={directUploadRef}
        type="file"
        accept=".pdf,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg"
        className="hidden"
        onChange={handleDirectRenstraUpload}
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900">1.1 Penetapan Konteks Strategis</h1>
          <p className="text-xs text-slate-500">
            Tujuan Strategis, Sasaran Strategis, IKU, Target, dan Satuan dari RENSTRA OPD. Data di sini otomatis mengisi kolom pada modul 1.2.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari tujuan, sasaran, IKU..."
              className="w-56 rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-800 focus:border-[#0F2942] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                ['Tujuan Strategis', 'Sasaran Strategis', 'IKU', 'Target IKU', 'Satuan IKU'],
                filtered.map((i) => [
                  i.tujuan_strategis,
                  i.sasaran_strategis,
                  i.iku,
                  i.target_iku,
                  i.satuan_iku,
                ]),
                '1_1_Penetapan_Konteks_Strategis.csv'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="btn-glow inline-flex items-center gap-1.5 px-4 py-2 text-xs whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Manual
          </button>
        </div>
      </div>

      {/* Dedicated 1-Access RENSTRA Reader + Tujuan Strategis Key Auto-Fill Panel */}
      <div className="glass-surface space-y-4 rounded-2xl border border-indigo-200/70 bg-gradient-to-r from-indigo-50/80 via-white/80 to-sky-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <FileSearch className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  Baca Dokumen RENSTRA & Pilih Tujuan Strategis (AI)
                </h2>
                {aiGeneratedCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Tergenerate AI ({aiGeneratedCount} baris)
                  </span>
                )}
                {renstraDocs.length > 1 && (
                  <select
                    value={activeRenstraDoc?.id ?? ''}
                    onChange={(e) => setSelectedRenstraDocId(e.target.value)}
                    aria-label="Pilih dokumen RENSTRA"
                    className="rounded-lg border border-indigo-200 bg-white/90 px-2 py-1 text-[11px] font-medium text-slate-800"
                  >
                    {renstraDocs.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nomor} {d.uploaded_file ? `(${d.uploaded_file.name})` : '(Belum ada file)'}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                {activeRenstraDoc?.uploaded_file ? (
                  <>
                    Berkas RENSTRA dari Dasar Hukum:{' '}
                    <strong className="font-semibold text-indigo-800">
                      {activeRenstraDoc.uploaded_file.name}
                    </strong>{' '}
                    <span className="font-mono text-[11px] text-slate-500">
                      ({formatFileSize(activeRenstraDoc.uploaded_file.size)})
                    </span>
                  </>
                ) : (
                  <>
                    Unggah file RENSTRA (PDF/Excel/TXT) di sini atau lewat menu{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate('dasar-hukum')}
                      className="font-semibold text-indigo-700 underline"
                    >
                      Dasar Hukum
                    </button>{' '}
                    agar Sasaran Strategis, IKU, Target, dan Satuan terisi otomatis.
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={extracting}
              onClick={() => directUploadRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white/90 px-3.5 py-2 text-xs font-semibold text-indigo-800 hover:bg-white whitespace-nowrap disabled:opacity-50"
            >
              <FileUp className="h-3.5 w-3.5" />
              {activeRenstraDoc?.uploaded_file ? 'Ganti File RENSTRA' : 'Unggah & Baca RENSTRA'}
            </button>
            {activeRenstraDoc?.uploaded_file && (
              <button
                type="button"
                disabled={extracting}
                onClick={handleReadUploadedRenstra}
                className={`btn-glow inline-flex items-center gap-2 px-5 py-2 text-xs whitespace-nowrap ${
                  extracting ? 'btn-loading-shimmer' : ''
                }`}
              >
                {extracting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Membaca RENSTRA...
                  </>
                ) : (
                  <>
                    <Bot className="h-3.5 w-3.5" />
                    Baca Isi RENSTRA
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        <ProcessingOverlay
          open={extracting}
          kind="document"
          title="Membaca Dokumen RENSTRA dengan AI"
          subtitle={
            activeRenstraDoc?.uploaded_file
              ? `Menganalisis berkas "${activeRenstraDoc.uploaded_file.name}" untuk mengekstrak Tujuan, Sasaran Strategis, IKU, Target & Satuan.`
              : 'Menganalisis dokumen RENSTRA OPD untuk mengekstrak struktur Tujuan dan IKU.'
          }
          steps={[
            'Memindai isi dokumen Dasar Hukum RENSTRA OPD',
            'Mengekstrak Tujuan Strategis, Sasaran, IKU, Target & Satuan',
            'Menyiapkan pemilih kunci Tujuan Strategis otomatis',
          ]}
        />

        {/* Tujuan Strategis Key Selector -> Auto-fills Sasaran, IKU, Target, Satuan */}
        {tujuanOptions.length > 0 && (
          <div className="rounded-xl border border-indigo-100 bg-white/85 p-3.5">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[260px] flex-1">
                <label className="block text-xs font-semibold text-slate-800">
                  Pilih Tujuan Strategis sebagai Kunci {renstraCatalog.length > 0 ? `(Hasil Ekstraksi RENSTRA: ${renstraCatalog.length} IKU)` : '(Katalog Aktif)'}
                </label>
                <select
                  value={selectedTujuanKey}
                  onChange={(e) => setSelectedTujuanKey(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">-- Pilih Tujuan Strategis untuk menampilkan Sasaran, IKU, Target & Satuan otomatis --</option>
                  {tujuanOptions.map((opt, idx) => (
                    <option key={opt.tujuan} value={opt.tujuan}>
                      Tujuan #{idx + 1}: {opt.tujuan} ({opt.rows.length} IKU)
                    </option>
                  ))}
                </select>
              </div>
              {renstraCatalog.length > 0 && (
                <button
                  type="button"
                  onClick={applyAllRenstraCatalog}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 whitespace-nowrap"
                >
                  <Check className="h-3.5 w-3.5" />
                  Isi Semua ({renstraCatalog.length} IKU)
                </button>
              )}
            </div>

            {selectedTujuanKey && activeTujuanRows.length > 0 && (
              <div className="mt-3 space-y-2.5 border-t border-slate-200/80 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-indigo-900">
                    Pratinjau Otomatis ({activeTujuanRows.length} Sasaran & IKU untuk Tujuan terpilih):
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => applySelectedTujuanRows('append')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambahkan ke Tabel 1.1
                    </button>
                    <button
                      type="button"
                      onClick={() => applySelectedTujuanRows('replace')}
                      className="btn-glow inline-flex items-center gap-1.5 px-4 py-1.5 text-xs whitespace-nowrap"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Isi Tabel Sesuai Tujuan Ini
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                  <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                        <th className="px-3 py-2">Sasaran Strategis</th>
                        <th className="px-3 py-2">Indikator Kinerja Utama (IKU)</th>
                        <th className="w-24 px-3 py-2 text-right">Target</th>
                        <th className="w-24 px-3 py-2">Satuan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeTujuanRows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          <td className="px-3 py-2 text-slate-800">{row.sasaran_strategis}</td>
                          <td className="px-3 py-2 text-slate-700">{row.iku}</td>
                          <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900">
                            {formatNumber(row.target_iku)}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{row.satuan_iku}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Table 1.1 */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                <th className="w-12 px-3 py-3 text-center">No</th>
                <th className="px-3 py-3">Tujuan Strategis</th>
                <th className="px-3 py-3">Sasaran Strategis</th>
                <th className="px-3 py-3">Indikator Kinerja Utama (IKU)</th>
                <th className="w-28 px-3 py-3 text-right">Target IKU</th>
                <th className="w-24 px-3 py-3">Satuan IKU</th>
                <th className="w-24 px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    Belum ada data konteks strategis.
                  </td>
                </tr>
              ) : (
                paginated.map((item, idx) => (
                  <tr key={item.id} className="align-top hover:bg-slate-50/70">
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-500">
                      {(page - 1) * pageSize + idx + 1}
                    </td>
                    <td className="px-3 py-3 font-medium text-slate-900">
                      <div>{item.tujuan_strategis}</div>
                      {item.ai_generated && (
                        <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          Tergenerate AI
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-slate-700">{item.sasaran_strategis}</td>
                    <td className="px-3 py-3 text-slate-700">{item.iku}</td>
                    <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {formatNumber(item.target_iku)}
                    </td>
                    <td className="px-3 py-3 text-slate-600">{item.satuan_iku}</td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          title="Edit"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                          title="Hapus"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar
          totalItems={filtered.length}
          currentPage={page}
          pageSize={pageSize}
          onPageChange={setPage}
        />
      </div>

      {/* Add/Edit Modal 1.1 */}
      <Modal
        open={isModalOpen}
        title={editing ? 'Edit Konteks Strategis' : 'Tambah Konteks Strategis (1.1)'}
        onClose={() => setIsModalOpen(false)}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {!editing && tujuanOptions.length > 0 && (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
              <label className="block text-xs font-semibold text-indigo-900">
                Isi Otomatis dari Tujuan Strategis (RENSTRA)
              </label>
              <select
                defaultValue=""
                onChange={(e) => handleModalSelectTujuanFromRenstra(e.target.value)}
                className="mt-1 w-full rounded-md border border-indigo-200 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="">-- Pilih Tujuan Strategis untuk auto-fill Sasaran, IKU, Target & Satuan --</option>
                {tujuanOptions.map((opt, idx) => (
                  <option key={opt.tujuan} value={opt.tujuan}>
                    #{idx + 1} · {opt.tujuan}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Tujuan Strategis <span className="text-red-600">*</span>
            </label>
            <textarea
              required
              rows={2}
              value={form.tujuan_strategis}
              onChange={(e) => setForm({ ...form, tujuan_strategis: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2942] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Sasaran Strategis <span className="text-red-600">*</span>
            </label>
            <textarea
              required
              rows={2}
              value={form.sasaran_strategis}
              onChange={(e) => setForm({ ...form, sasaran_strategis: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2942] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Indikator Kinerja Utama (IKU) <span className="text-red-600">*</span>
            </label>
            <textarea
              required
              rows={2}
              value={form.iku}
              onChange={(e) => setForm({ ...form, iku: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2942] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Target IKU (Angka) <span className="text-red-600">*</span>
              </label>
              <input
                type="number"
                step="any"
                required
                value={form.target_iku}
                onChange={(e) => setForm({ ...form, target_iku: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-[#0F2942] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Satuan IKU <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                value={form.satuan_iku}
                onChange={(e) => setForm({ ...form, satuan_iku: e.target.value })}
                placeholder="%, Poin, Indeks, Orang"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2942] focus:outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="btn-glow px-5 py-2 text-xs"
            >
              Simpan Data
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Konteks Strategis?"
        message={`IKU "${deleteTarget?.iku ?? ''}" akan dihapus dari penetapan konteks strategis.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onChange(items.filter((i) => i.id !== deleteTarget.id));
            onNotify('Konteks strategis dihapus.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};

interface StrategicRiskViewProps {
  risks: StrategicRisk[];
  contexts: StrategicContext[];
  mode: MatrixMode;
  riskAppetite: number;
  tahunPenilaian: string;
  opdName: string;
  onChange: (next: StrategicRisk[]) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const StrategicRiskView: React.FC<StrategicRiskViewProps> = ({
  risks,
  contexts,
  mode,
  riskAppetite,
  tahunPenilaian,
  opdName,
  onChange,
  onNotify,
}) => {
  const maxScale = getMaxScale(mode);
  const scaleMeta = mode === '4x4' ? SCALE_LABELS_4X4 : SCALE_LABELS_5X5;

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | 'PRIORITY' | 'NON'>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [editing, setEditing] = useState<StrategicRisk | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StrategicRisk | null>(null);
  const [formError, setFormError] = useState<string>('');
  const [aiGeneratingForm, setAiGeneratingForm] = useState(false);
  const [aiRowGeneratingKey, setAiRowGeneratingKey] = useState<string | null>(null);
  const [aiBatchLoading, setAiBatchLoading] = useState(false);
  const [cancellingBatch, setCancellingBatch] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
  const [selectedContextId, setSelectedContextId] = useState<string>('');
  const [selectedBatchCtxIds, setSelectedBatchCtxIds] = useState<string[]>([]);
  const cancelBatchRef = useRef(false);

  const defaultYear = tahunPenilaian || '2027';

  const createEmptyForm = (ctx?: StrategicContext, ctxIdx = 0): Omit<StrategicRisk, 'id'> => {
    const chosen = ctx ?? contexts[0];
    const nextNo = String(risks.length + 1).padStart(2, '0');
    return {
      context_id: chosen?.id,
      no_tujuan: ctxIdx + 1,
      tujuan_strategis: chosen?.tujuan_strategis ?? '',
      no_sasaran: ctxIdx + 1,
      sasaran_strategis: chosen?.sasaran_strategis ?? '',
      iku: chosen?.iku ?? '',
      kode: 'RSO',
      tahun: defaultYear,
      no_risiko: nextNo,
      jenis_risiko: 'Operasional',
      uraian_risiko: '',
      pemilik_risiko: 'Kepala Dinas Sosial P3A',
      uraian_sebab: '',
      sumber_sebab: 'Internal',
      jenis_sebab: 'Method',
      c_uc: 'Controlable',
      uraian_dampak: '',
      pihak_terkena: '',
      jenis_dampak: 'Kinerja',
      skala_dampak: 3,
      ket_dampak: '',
      skala_kemungkinan: 3,
      ket_kemungkinan: '',
    };
  };

  const [form, setForm] = useState<Omit<StrategicRisk, 'id'>>(() => createEmptyForm());

  type StrategicRowEntry =
    | { kind: 'risk'; key: string; risk: StrategicRisk; ctx?: StrategicContext; ctxIdx: number; seqNo: number }
    | { kind: 'pending'; key: string; ctx: StrategicContext; ctxIdx: number; previewNoRisiko: string; seqNo: number };

  const normText = (s: string) => s.trim().toLowerCase();

  // Build rows directly synchronized with Sheet 1.1 (contexts) so 1.2 always pulls IKUs from 1.1
  const syncedEntries = useMemo<StrategicRowEntry[]>(() => {
    const entries: StrategicRowEntry[] = [];
    const matchedRiskIds = new Set<string>();
    let seq = 1;

    contexts.forEach((ctx, ctxIdx) => {
      const linked = risks.filter(
        (r) =>
          !matchedRiskIds.has(r.id) &&
          (r.context_id ? r.context_id === ctx.id : normText(r.iku) === normText(ctx.iku))
      );

      if (linked.length > 0) {
        linked.forEach((r) => {
          matchedRiskIds.add(r.id);
          entries.push({
            kind: 'risk',
            key: r.id,
            risk: {
              ...r,
              context_id: ctx.id,
              no_tujuan: ctxIdx + 1,
              tujuan_strategis: ctx.tujuan_strategis,
              no_sasaran: ctxIdx + 1,
              sasaran_strategis: ctx.sasaran_strategis,
              iku: ctx.iku,
            },
            ctx,
            ctxIdx,
            seqNo: seq++,
          });
        });
      } else {
        entries.push({
          kind: 'pending',
          key: `pending-${ctx.id}`,
          ctx,
          ctxIdx,
          previewNoRisiko: String(seq).padStart(2, '0'),
          seqNo: seq++,
        });
      }
    });

    // Fallback only if 1.1 is completely empty
    if (contexts.length === 0) {
      risks.forEach((r) => {
        entries.push({
          kind: 'risk',
          key: r.id,
          risk: r,
          ctxIdx: 0,
          seqNo: seq++,
        });
      });
    }

    return entries;
  }, [contexts, risks]);

  const syncedStats = useMemo(() => {
    const generatedAi = syncedEntries.filter((e) => e.kind === 'risk' && e.risk.ai_generated).length;
    const pending = syncedEntries.filter((e) => e.kind === 'pending').length;
    const filled = syncedEntries.filter((e) => e.kind === 'risk').length;
    return { generatedAi, pending, filled, totalIku: contexts.length };
  }, [syncedEntries, contexts.length]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return syncedEntries.filter((entry) => {
      if (entry.kind === 'pending') {
        if (priorityFilter !== 'ALL' || categoryFilter !== 'ALL') return false;
        if (!q) return true;
        return (
          entry.ctx.tujuan_strategis.toLowerCase().includes(q) ||
          entry.ctx.sasaran_strategis.toLowerCase().includes(q) ||
          entry.ctx.iku.toLowerCase().includes(q)
        );
      }
      const r = entry.risk;
      const score = computeRiskScore(r.skala_dampak, r.skala_kemungkinan, mode);
      const isPrio = score >= riskAppetite;
      if (priorityFilter === 'PRIORITY' && !isPrio) return false;
      if (priorityFilter === 'NON' && isPrio) return false;
      if (categoryFilter !== 'ALL' && r.jenis_risiko !== categoryFilter) return false;
      if (!q) return true;
      return (
        `${r.kode}.${r.tahun}.${r.no_risiko}`.toLowerCase().includes(q) ||
        r.uraian_risiko.toLowerCase().includes(q) ||
        r.uraian_sebab.toLowerCase().includes(q) ||
        r.uraian_dampak.toLowerCase().includes(q) ||
        r.pemilik_risiko.toLowerCase().includes(q) ||
        r.tujuan_strategis.toLowerCase().includes(q) ||
        r.sasaran_strategis.toLowerCase().includes(q) ||
        r.iku.toLowerCase().includes(q)
      );
    });
  }, [syncedEntries, search, categoryFilter, priorityFilter, mode, riskAppetite]);

  const paginated = filteredEntries.slice((page - 1) * pageSize, page * pageSize);

  // Helper to keep only risks that belong to active 1.1 contexts when updating
  const getActiveLinkedRisks = (): StrategicRisk[] => {
    if (contexts.length === 0) return risks;
    return risks.filter((r) =>
      contexts.some((c) =>
        r.context_id ? r.context_id === c.id : normText(c.iku) === normText(r.iku)
      )
    );
  };

  const validSelectedBatchCtxIds = useMemo(
    () => selectedBatchCtxIds.filter((id) => contexts.some((c) => c.id === id)),
    [selectedBatchCtxIds, contexts]
  );

  const toggleSelectBatchCtx = (ctxId: string) => {
    setSelectedBatchCtxIds((prev) =>
      prev.includes(ctxId) ? prev.filter((id) => id !== ctxId) : [...prev, ctxId]
    );
  };

  const visibleCtxIds = useMemo(() => {
    const ids: string[] = [];
    for (const entry of paginated) {
      const cid = entry.kind === 'pending' ? entry.ctx.id : entry.ctx?.id;
      if (cid && !ids.includes(cid)) ids.push(cid);
    }
    return ids;
  }, [paginated]);

  const allVisibleSelected =
    visibleCtxIds.length > 0 &&
    visibleCtxIds.every((id) => validSelectedBatchCtxIds.includes(id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedBatchCtxIds((prev) => prev.filter((id) => !visibleCtxIds.includes(id)));
    } else {
      setSelectedBatchCtxIds((prev) => Array.from(new Set([...prev, ...visibleCtxIds])));
    }
  };

  const openCreate = (presetCtx?: StrategicContext, presetIdx = 0) => {
    const targetCtx = presetCtx ?? contexts[0];
    const targetIdx = presetCtx ? presetIdx : 0;
    setEditing(null);
    setFormError('');
    setSelectedContextId(targetCtx?.id ?? '');
    const activeCount = getActiveLinkedRisks().length;
    setForm({
      ...createEmptyForm(targetCtx, targetIdx),
      no_risiko: String(activeCount + 1).padStart(2, '0'),
    });
    setIsModalOpen(true);
  };

  const openEdit = (item: StrategicRisk) => {
    setEditing(item);
    setFormError('');
    const matchedCtx = contexts.find(
      (c) => (item.context_id && c.id === item.context_id) || normText(c.iku) === normText(item.iku)
    );
    setSelectedContextId(matchedCtx?.id ?? '');
    setForm({
      context_id: matchedCtx?.id ?? item.context_id,
      no_tujuan: item.no_tujuan,
      tujuan_strategis: matchedCtx?.tujuan_strategis ?? item.tujuan_strategis,
      no_sasaran: item.no_sasaran,
      sasaran_strategis: matchedCtx?.sasaran_strategis ?? item.sasaran_strategis,
      iku: matchedCtx?.iku ?? item.iku,
      kode: item.kode || 'RSO',
      tahun: item.tahun.length === 2 ? `20${item.tahun}` : item.tahun || defaultYear,
      no_risiko: item.no_risiko,
      jenis_risiko: STRATEGIC_RISK_CATEGORIES.includes(
        item.jenis_risiko as (typeof STRATEGIC_RISK_CATEGORIES)[number]
      )
        ? item.jenis_risiko
        : 'Operasional',
      uraian_risiko: item.uraian_risiko,
      pemilik_risiko: item.pemilik_risiko,
      uraian_sebab: item.uraian_sebab,
      sumber_sebab: item.sumber_sebab,
      jenis_sebab: STRATEGIC_CAUSE_TYPES.includes(
        item.jenis_sebab as (typeof STRATEGIC_CAUSE_TYPES)[number]
      )
        ? item.jenis_sebab
        : 'Method',
      c_uc: item.c_uc,
      uraian_dampak: item.uraian_dampak,
      pihak_terkena: item.pihak_terkena,
      jenis_dampak: STRATEGIC_IMPACT_TYPES.includes(
        item.jenis_dampak as (typeof STRATEGIC_IMPACT_TYPES)[number]
      )
        ? item.jenis_dampak
        : 'Kinerja',
      skala_dampak: clampScale(item.skala_dampak, mode),
      ket_dampak: item.ket_dampak,
      skala_kemungkinan: clampScale(item.skala_kemungkinan, mode),
      ket_kemungkinan: item.ket_kemungkinan,
      ai_generated: item.ai_generated,
      ai_generated_at: item.ai_generated_at,
    });
    setIsModalOpen(true);
  };

  const handleSelectContext = (ctxId: string) => {
    setSelectedContextId(ctxId);
    const idx = contexts.findIndex((c) => c.id === ctxId);
    if (idx === -1) return;
    const ctx = contexts[idx];
    setForm((prev) => ({
      ...prev,
      context_id: ctx.id,
      no_tujuan: idx + 1,
      tujuan_strategis: ctx.tujuan_strategis,
      no_sasaran: idx + 1,
      sasaran_strategis: ctx.sasaran_strategis,
      iku: ctx.iku,
    }));
  };

  const handleAiFillForm = async (lockCurrentScales = false) => {
    if (!form.iku.trim() && !form.sasaran_strategis.trim()) {
      setFormError('Pilih Tujuan Strategis / Sasaran / IKU dari 1.1 terlebih dahulu.');
      return;
    }
    try {
      setAiGeneratingForm(true);
      setFormError('');
      const matchedCtx = contexts.find((c) => c.id === selectedContextId);
      const generated = await generateStrategicRiskWithAi({
        tujuan_strategis: form.tujuan_strategis,
        sasaran_strategis: form.sasaran_strategis,
        iku: form.iku,
        target_iku: matchedCtx?.target_iku,
        satuan_iku: matchedCtx?.satuan_iku,
        nama_opd: opdName,
        matrix_mode: mode,
        skala_dampak: lockCurrentScales ? form.skala_dampak : undefined,
        skala_kemungkinan: lockCurrentScales ? form.skala_kemungkinan : undefined,
        existing_risks: risks
          .filter((r) => normText(r.iku) === normText(form.iku) && r.id !== editing?.id)
          .map((r) => r.uraian_risiko),
      });

      setForm((prev) => ({
        ...prev,
        jenis_risiko: generated.jenis_risiko,
        uraian_risiko: generated.uraian_risiko,
        pemilik_risiko: generated.pemilik_risiko,
        uraian_sebab: generated.uraian_sebab,
        sumber_sebab: generated.sumber_sebab,
        jenis_sebab: generated.jenis_sebab,
        c_uc: generated.c_uc,
        uraian_dampak: generated.uraian_dampak,
        pihak_terkena: generated.pihak_terkena,
        jenis_dampak: generated.jenis_dampak,
        skala_dampak: clampScale(generated.skala_dampak, mode),
        ket_dampak: generated.ket_dampak,
        skala_kemungkinan: clampScale(generated.skala_kemungkinan, mode),
        ket_kemungkinan: generated.ket_kemungkinan,
        ai_generated: true,
        ai_generated_at: new Date().toISOString(),
      }));
      onNotify(
        lockCurrentScales
          ? 'Keterangan Dampak & Kemungkinan serta uraian risiko diselaraskan otomatis oleh AI.'
          : 'Seluruh isian Identifikasi & Analisis Risiko diisi otomatis oleh AI.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghasilkan analisis risiko AI.';
      setFormError(msg);
      onNotify(msg, true);
    } finally {
      setAiGeneratingForm(false);
    }
  };

  // Single-row AI Generate for a pending IKU from 1.1 OR regenerate an existing risk row
  const handleAiGenerateSingleRow = async (
    ctx: StrategicContext,
    ctxIdx: number,
    existingRisk?: StrategicRisk
  ) => {
    const key = existingRisk ? existingRisk.id : `pending-${ctx.id}`;
    try {
      setAiRowGeneratingKey(key);
      const activeRisks = getActiveLinkedRisks();
      const gen = await generateStrategicRiskWithAi({
        tujuan_strategis: ctx.tujuan_strategis,
        sasaran_strategis: ctx.sasaran_strategis,
        iku: ctx.iku,
        target_iku: ctx.target_iku,
        satuan_iku: ctx.satuan_iku,
        nama_opd: opdName,
        matrix_mode: mode,
        existing_risks: activeRisks
          .filter((r) => normText(r.iku) === normText(ctx.iku) && r.id !== existingRisk?.id)
          .map((r) => r.uraian_risiko),
      });

      const nowIso = new Date().toISOString();
      if (existingRisk) {
        const updated: StrategicRisk = {
          ...existingRisk,
          context_id: ctx.id,
          no_tujuan: ctxIdx + 1,
          tujuan_strategis: ctx.tujuan_strategis,
          no_sasaran: ctxIdx + 1,
          sasaran_strategis: ctx.sasaran_strategis,
          iku: ctx.iku,
          tahun: defaultYear,
          jenis_risiko: gen.jenis_risiko,
          uraian_risiko: gen.uraian_risiko,
          pemilik_risiko: gen.pemilik_risiko,
          uraian_sebab: gen.uraian_sebab,
          sumber_sebab: gen.sumber_sebab,
          jenis_sebab: gen.jenis_sebab,
          c_uc: gen.c_uc,
          uraian_dampak: gen.uraian_dampak,
          pihak_terkena: gen.pihak_terkena,
          jenis_dampak: gen.jenis_dampak,
          skala_dampak: clampScale(gen.skala_dampak, mode),
          ket_dampak: gen.ket_dampak,
          skala_kemungkinan: clampScale(gen.skala_kemungkinan, mode),
          ket_kemungkinan: gen.ket_kemungkinan,
          ai_generated: true,
          ai_generated_at: nowIso,
        };
        onChange(activeRisks.map((r) => (r.id === existingRisk.id ? updated : r)));
        onNotify(`Risiko ${updated.kode}.${updated.tahun}.${updated.no_risiko} berhasil di-generate ulang oleh AI.`);
      } else {
        const nextNo = String(activeRisks.length + 1).padStart(2, '0');
        const created: StrategicRisk = {
          id: generateId('sr'),
          context_id: ctx.id,
          no_tujuan: ctxIdx + 1,
          tujuan_strategis: ctx.tujuan_strategis,
          no_sasaran: ctxIdx + 1,
          sasaran_strategis: ctx.sasaran_strategis,
          iku: ctx.iku,
          kode: 'RSO',
          tahun: defaultYear,
          no_risiko: nextNo,
          jenis_risiko: gen.jenis_risiko,
          uraian_risiko: gen.uraian_risiko,
          pemilik_risiko: gen.pemilik_risiko,
          uraian_sebab: gen.uraian_sebab,
          sumber_sebab: gen.sumber_sebab,
          jenis_sebab: gen.jenis_sebab,
          c_uc: gen.c_uc,
          uraian_dampak: gen.uraian_dampak,
          pihak_terkena: gen.pihak_terkena,
          jenis_dampak: gen.jenis_dampak,
          skala_dampak: clampScale(gen.skala_dampak, mode),
          ket_dampak: gen.ket_dampak,
          skala_kemungkinan: clampScale(gen.skala_kemungkinan, mode),
          ket_kemungkinan: gen.ket_kemungkinan,
          ai_generated: true,
          ai_generated_at: nowIso,
        };
        onChange([...activeRisks, created]);
        onNotify(`Risiko untuk IKU #${ctxIdx + 1} berhasil di-generate otomatis oleh AI.`);
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal menghasilkan risiko otomatis dengan AI.',
        true
      );
    } finally {
      setAiRowGeneratingKey(null);
    }
  };

  // Chunked batch AI generator: processes multiple IKUs per Gemini call with incremental saving & auto-fallback
  const handleAiGenerateMissingFrom11 = async () => {
    if (contexts.length === 0) {
      onNotify('Belum ada data pada 1.1 Penetapan Konteks Strategis.', true);
      return;
    }

    let workingRisks = [...getActiveLinkedRisks()];
    const findLinkedRisk = (ctx: StrategicContext, list: StrategicRisk[]) =>
      list.find((r) =>
        r.context_id ? r.context_id === ctx.id : normText(r.iku) === normText(ctx.iku)
      );

    const hasExplicitSelection = validSelectedBatchCtxIds.length > 0;
    const pendingContexts = contexts.filter((c) => !findLinkedRisk(c, workingRisks));

    const toProcess: Array<{ ctx: StrategicContext; replaceRiskId?: string }> = hasExplicitSelection
      ? contexts
          .filter((c) => validSelectedBatchCtxIds.includes(c.id))
          .map((ctx) => ({
            ctx,
            replaceRiskId: findLinkedRisk(ctx, workingRisks)?.id,
          }))
      : pendingContexts.length > 0
        ? pendingContexts.map((ctx) => ({ ctx }))
        : contexts.map((ctx) => ({ ctx }));

    if (toProcess.length === 0) {
      onNotify('Tidak ada IKU yang perlu diproses.', true);
      return;
    }

    const computeNextSeq = (list: StrategicRisk[]): number => {
      let maxNum = list.length;
      for (const r of list) {
        const parsed = parseInt(r.no_risiko, 10);
        if (Number.isFinite(parsed) && parsed > maxNum) maxNum = parsed;
      }
      return maxNum + 1;
    };

    const applyGeneratedResult = (
      target: { ctx: StrategicContext; replaceRiskId?: string },
      gen: GeneratedStrategicRiskFields
    ) => {
      const ctxIdx = contexts.findIndex((c) => c.id === target.ctx.id);
      const nowIso = new Date().toISOString();

      if (target.replaceRiskId) {
        workingRisks = workingRisks.map((r) =>
          r.id === target.replaceRiskId
            ? {
                ...r,
                context_id: target.ctx.id,
                no_tujuan: ctxIdx + 1,
                tujuan_strategis: target.ctx.tujuan_strategis,
                no_sasaran: ctxIdx + 1,
                sasaran_strategis: target.ctx.sasaran_strategis,
                iku: target.ctx.iku,
                tahun: defaultYear,
                jenis_risiko: gen.jenis_risiko,
                uraian_risiko: gen.uraian_risiko,
                pemilik_risiko: gen.pemilik_risiko,
                uraian_sebab: gen.uraian_sebab,
                sumber_sebab: gen.sumber_sebab,
                jenis_sebab: gen.jenis_sebab,
                c_uc: gen.c_uc,
                uraian_dampak: gen.uraian_dampak,
                pihak_terkena: gen.pihak_terkena,
                jenis_dampak: gen.jenis_dampak,
                skala_dampak: clampScale(gen.skala_dampak, mode),
                ket_dampak: gen.ket_dampak,
                skala_kemungkinan: clampScale(gen.skala_kemungkinan, mode),
                ket_kemungkinan: gen.ket_kemungkinan,
                ai_generated: true,
                ai_generated_at: nowIso,
              }
            : r
        );
      } else {
        const nextNo = String(computeNextSeq(workingRisks)).padStart(2, '0');
        workingRisks = [
          ...workingRisks,
          {
            id: generateId('sr'),
            context_id: target.ctx.id,
            no_tujuan: ctxIdx + 1,
            tujuan_strategis: target.ctx.tujuan_strategis,
            no_sasaran: ctxIdx + 1,
            sasaran_strategis: target.ctx.sasaran_strategis,
            iku: target.ctx.iku,
            kode: 'RSO',
            tahun: defaultYear,
            no_risiko: nextNo,
            jenis_risiko: gen.jenis_risiko,
            uraian_risiko: gen.uraian_risiko,
            pemilik_risiko: gen.pemilik_risiko,
            uraian_sebab: gen.uraian_sebab,
            sumber_sebab: gen.sumber_sebab,
            jenis_sebab: gen.jenis_sebab,
            c_uc: gen.c_uc,
            uraian_dampak: gen.uraian_dampak,
            pihak_terkena: gen.pihak_terkena,
            jenis_dampak: gen.jenis_dampak,
            skala_dampak: clampScale(gen.skala_dampak, mode),
            ket_dampak: gen.ket_dampak,
            skala_kemungkinan: clampScale(gen.skala_kemungkinan, mode),
            ket_kemungkinan: gen.ket_kemungkinan,
            ai_generated: true,
            ai_generated_at: nowIso,
          },
        ];
      }
    };

    const CHUNK_SIZE = 4;
    let succeededCount = 0;
    let failedCount = 0;
    let fatalErrorMsg = '';
    const succeededCtxIds = new Set<string>();

    cancelBatchRef.current = false;
    setCancellingBatch(false);
    setAiBatchLoading(true);
    setBatchProgress({ current: 0, total: toProcess.length });

    try {
      for (let start = 0; start < toProcess.length; start += CHUNK_SIZE) {
        if (cancelBatchRef.current) break;

        const chunk = toProcess.slice(start, start + CHUNK_SIZE);
        const handledLocalIndices = new Set<number>();

        try {
          if (chunk.length === 1) {
            const single = chunk[0];
            const gen = await generateStrategicRiskWithAi({
              tujuan_strategis: single.ctx.tujuan_strategis,
              sasaran_strategis: single.ctx.sasaran_strategis,
              iku: single.ctx.iku,
              target_iku: single.ctx.target_iku,
              satuan_iku: single.ctx.satuan_iku,
              nama_opd: opdName,
              matrix_mode: mode,
              existing_risks: workingRisks
                .filter(
                  (r) =>
                    normText(r.iku) === normText(single.ctx.iku) &&
                    r.id !== single.replaceRiskId
                )
                .map((r) => r.uraian_risiko),
            });
            applyGeneratedResult(single, gen);
            handledLocalIndices.add(0);
            succeededCount += 1;
            succeededCtxIds.add(single.ctx.id);
          } else {
            const batchResults = await generateStrategicRisksBatchWithAi({
              nama_opd: opdName,
              matrix_mode: mode,
              items: chunk.map((item, localIdx) => ({
                item_index: localIdx,
                tujuan_strategis: item.ctx.tujuan_strategis,
                sasaran_strategis: item.ctx.sasaran_strategis,
                iku: item.ctx.iku,
                target_iku: item.ctx.target_iku,
                satuan_iku: item.ctx.satuan_iku,
                existing_risks: workingRisks
                  .filter(
                    (r) =>
                      normText(r.iku) === normText(item.ctx.iku) &&
                      r.id !== item.replaceRiskId
                  )
                  .map((r) => r.uraian_risiko),
              })),
            });

            for (const entry of batchResults) {
              const target = chunk[entry.item_index];
              if (!target || handledLocalIndices.has(entry.item_index)) continue;
              applyGeneratedResult(target, entry.result);
              handledLocalIndices.add(entry.item_index);
              succeededCount += 1;
              succeededCtxIds.add(target.ctx.id);
            }
          }

          if (handledLocalIndices.size > 0) {
            onChange([...workingRisks]);
            setBatchProgress({
              current: Math.min(toProcess.length, succeededCount + failedCount),
              total: toProcess.length,
            });
          }
        } catch (chunkErr) {
          const msg = chunkErr instanceof Error ? chunkErr.message : String(chunkErr);
          if (/API_KEY_INVALID|PERMISSION_DENIED|tidak valid|belum terpasang/i.test(msg)) {
            fatalErrorMsg = msg;
            break;
          }
          // Otherwise fall through to per-item fallback for unhandled items in this chunk
        }

        // Fallback: process any item missed or failed in the chunk individually so nothing is skipped
        for (let localIdx = 0; localIdx < chunk.length; localIdx++) {
          if (cancelBatchRef.current || fatalErrorMsg) break;
          if (handledLocalIndices.has(localIdx)) continue;

          const item = chunk[localIdx];
          try {
            const gen = await generateStrategicRiskWithAi({
              tujuan_strategis: item.ctx.tujuan_strategis,
              sasaran_strategis: item.ctx.sasaran_strategis,
              iku: item.ctx.iku,
              target_iku: item.ctx.target_iku,
              satuan_iku: item.ctx.satuan_iku,
              nama_opd: opdName,
              matrix_mode: mode,
              existing_risks: workingRisks
                .filter(
                  (r) =>
                    normText(r.iku) === normText(item.ctx.iku) &&
                    r.id !== item.replaceRiskId
                )
                .map((r) => r.uraian_risiko),
            });
            applyGeneratedResult(item, gen);
            succeededCount += 1;
            succeededCtxIds.add(item.ctx.id);
            onChange([...workingRisks]);
          } catch (itemErr) {
            const msg = itemErr instanceof Error ? itemErr.message : String(itemErr);
            if (/API_KEY_INVALID|PERMISSION_DENIED|tidak valid|belum terpasang/i.test(msg)) {
              fatalErrorMsg = msg;
              break;
            }
            failedCount += 1;
          }

          setBatchProgress({
            current: Math.min(toProcess.length, succeededCount + failedCount),
            total: toProcess.length,
          });

          if (!cancelBatchRef.current && localIdx < chunk.length - 1) {
            await new Promise((resolve) => setTimeout(resolve, 450));
          }
        }

        if (fatalErrorMsg) break;

        if (!cancelBatchRef.current && start + CHUNK_SIZE < toProcess.length) {
          await new Promise((resolve) => setTimeout(resolve, 350));
        }
      }

      if (succeededCtxIds.size > 0) {
        setSelectedBatchCtxIds((prev) => prev.filter((id) => !succeededCtxIds.has(id)));
      }

      if (fatalErrorMsg) {
        onNotify(fatalErrorMsg, true);
      } else if (cancelBatchRef.current) {
        onNotify(
          succeededCount > 0
            ? `Proses dihentikan. ${succeededCount} risiko strategis yang sudah selesai tetap tersimpan.`
            : 'Proses generate massal dihentikan.'
        );
      } else if (failedCount > 0 && succeededCount > 0) {
        onNotify(
          `Berhasil menyusun ${succeededCount} dari ${toProcess.length} IKU. ${failedCount} IKU gagal diproses — klik tombol Generate lagi untuk melanjutkan sisanya.`,
          true
        );
      } else if (succeededCount === 0) {
        onNotify(
          'Gagal menyusun risiko strategis massal dari AI. Silakan coba beberapa saat lagi.',
          true
        );
      } else {
        onNotify(
          `AI berhasil menyusun ${succeededCount} risiko strategis secara massal dari IKU Sheet 1.1.`
        );
      }
    } finally {
      setAiBatchLoading(false);
      setCancellingBatch(false);
      setBatchProgress(null);
      cancelBatchRef.current = false;
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      form.skala_dampak < 1 ||
      form.skala_dampak > maxScale ||
      form.skala_kemungkinan < 1 ||
      form.skala_kemungkinan > maxScale
    ) {
      setFormError(`Skala Dampak dan Kemungkinan harus bernilai antara 1 hingga ${maxScale} pada mode ${mode}.`);
      return;
    }
    if (!form.uraian_risiko.trim()) {
      setFormError('Uraian risiko wajib diisi.');
      return;
    }
    setFormError('');
    const activeRisks = getActiveLinkedRisks();
    if (editing) {
      onChange(activeRisks.map((r) => (r.id === editing.id ? { ...form, id: editing.id } : r)));
      onNotify('Risiko strategis diperbarui dan disinkronkan ke modul 1.3.');
    } else {
      onChange([...activeRisks, { ...form, id: generateId('sr') }]);
      onNotify('Risiko strategis baru ditambahkan.');
    }
    setIsModalOpen(false);
  };

  const liveScore = computeRiskScore(form.skala_dampak, form.skala_kemungkinan, mode);

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              1.2 Identifikasi dan Analisis Risiko Strategis
            </h1>
            <p className="text-xs text-slate-500">
              Otomatis menarik <strong className="font-semibold text-slate-800">{syncedStats.totalIku} IKU</strong> dari 1.1 ·{' '}
              <span className="font-semibold text-emerald-700">
                {syncedStats.generatedAi} Tergenerate AI
              </span>
              {syncedStats.pending > 0 && (
                <>
                  {' · '}
                  <span className="font-semibold text-amber-700">
                    {syncedStats.pending} Belum Tergenerate
                  </span>
                </>
              )}{' '}
              · Skala {mode} (1–{maxScale})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {validSelectedBatchCtxIds.length > 0 && !aiBatchLoading && (
              <button
                type="button"
                onClick={() => setSelectedBatchCtxIds([])}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
              >
                Batal Pilih ({validSelectedBatchCtxIds.length})
              </button>
            )}
            <button
              type="button"
              disabled={aiBatchLoading || contexts.length === 0}
              onClick={handleAiGenerateMissingFrom11}
              className={`btn-glow inline-flex items-center gap-1.5 px-4 py-2 text-xs whitespace-nowrap ${
                aiBatchLoading ? 'btn-loading-shimmer' : ''
              }`}
            >
              {aiBatchLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Menyusun Risiko AI...
                </>
              ) : (
                <>
                  <Bot className="h-3.5 w-3.5" />
                  {validSelectedBatchCtxIds.length > 0
                    ? `Generate ${validSelectedBatchCtxIds.length} IKU Terpilih (AI)`
                    : syncedStats.pending > 0
                      ? `Generate Semua (${syncedStats.pending} IKU) — AI`
                      : `Generate Tambahan (${contexts.length} IKU) — AI`}
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  [
                    'No',
                    'Tujuan Strategis',
                    'Sasaran Strategis',
                    'IKU',
                    'Kode',
                    'Tahun',
                    'No Risiko',
                    'Status AI',
                    'Jenis Risiko',
                    'Uraian Risiko',
                    'Pemilik Risiko',
                    'Uraian Sebab',
                    'Sumber Sebab',
                    'Jenis Sebab',
                    'C/UC',
                    'Uraian Dampak',
                    'Pihak Terkena',
                    'Jenis Dampak',
                    'Skala Dampak',
                    'Ket. Dampak',
                    'Skala Kemungkinan',
                    'Ket. Kemungkinan',
                    'Skala Risiko',
                  ],
                  filteredEntries
                    .filter((e): e is Extract<StrategicRowEntry, { kind: 'risk' }> => e.kind === 'risk')
                    .map((entry, idx) => {
                      const r = entry.risk;
                      const d = clampScale(r.skala_dampak, mode);
                      const k = clampScale(r.skala_kemungkinan, mode);
                      return [
                        idx + 1,
                        r.tujuan_strategis,
                        r.sasaran_strategis,
                        r.iku,
                        r.kode,
                        r.tahun.length === 2 ? `20${r.tahun}` : r.tahun,
                        r.no_risiko,
                        r.ai_generated ? 'Tergenerate AI' : 'Manual',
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
                        d * k,
                      ];
                    }),
                  '1_2_Identifikasi_Risiko_Strategis.csv'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => openCreate()}
              className="btn-glow inline-flex items-center gap-1.5 px-4 py-2 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Risiko Strategis
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari kode, IKU, uraian risiko, sebab, dampak..."
              className="w-64 rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-800 focus:border-[#0F2942] focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter jenis risiko"
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-[#0F2942] focus:outline-none"
          >
            <option value="ALL">Semua Jenis Risiko</option>
            {STRATEGIC_RISK_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5">
            {(
              [
                { id: 'ALL', label: 'Semua' },
                { id: 'PRIORITY', label: `Prioritas (≥${riskAppetite})` },
                { id: 'NON', label: 'Non-Prioritas' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setPriorityFilter(opt.id);
                  setPage(1);
                }}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  priorityFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Multi-level Spreadsheet Table matching exact column order */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                <th rowSpan={2} className="w-10 border-r border-slate-200 px-2 py-2 text-center">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    disabled={visibleCtxIds.length === 0 || aiBatchLoading}
                    onChange={toggleSelectAllVisible}
                    aria-label="Pilih semua IKU di halaman ini"
                    title="Pilih semua IKU di halaman ini untuk generate massal AI"
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                </th>
                <th colSpan={4} className="border-r border-slate-200 px-3 py-2 text-center font-semibold">
                  Konteks Strategis (Otomatis dari 1.1)
                </th>
                <th colSpan={4} className="border-r border-slate-200 bg-slate-200/50 px-3 py-2 text-center font-semibold">
                  Risiko
                </th>
                <th colSpan={3} className="border-r border-slate-200 px-3 py-2 text-center font-semibold">
                  Sebab & C/UC
                </th>
                <th colSpan={2} className="border-r border-slate-200 bg-slate-200/50 px-3 py-2 text-center font-semibold">
                  Dampak
                </th>
                <th colSpan={3} className="border-r border-slate-200 px-3 py-2 text-center font-semibold">
                  Analisis Risiko ({mode})
                </th>
                <th rowSpan={2} className="w-24 px-3 py-2 text-right font-semibold">
                  Aksi
                </th>
              </tr>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
                <th className="w-44 border-r border-slate-200 px-3 py-2">Tujuan Strategis</th>
                <th className="w-12 border-r border-slate-200 px-2 py-2 text-center">No</th>
                <th className="w-44 border-r border-slate-200 px-3 py-2">Sasaran Strategis</th>
                <th className="w-40 border-r border-slate-200 px-3 py-2">IKU</th>
                <th className="w-28 border-r border-slate-200 px-3 py-2">Kode / Thn / No</th>
                <th className="w-28 border-r border-slate-200 px-3 py-2">Jenis</th>
                <th className="w-56 border-r border-slate-200 px-3 py-2">Uraian Risiko</th>
                <th className="w-32 border-r border-slate-200 px-3 py-2">Pemilik</th>
                <th className="w-48 border-r border-slate-200 px-3 py-2">Uraian Sebab</th>
                <th className="w-32 border-r border-slate-200 px-3 py-2">Sumber / Jenis</th>
                <th className="w-24 border-r border-slate-200 px-3 py-2">C / UC</th>
                <th className="w-48 border-r border-slate-200 px-3 py-2">Uraian Dampak</th>
                <th className="w-36 border-r border-slate-200 px-3 py-2">Pihak & Jenis</th>
                <th className="w-32 border-r border-slate-200 px-3 py-2 text-center">Dampak & Ket.</th>
                <th className="w-32 border-r border-slate-200 px-3 py-2 text-center">Kemungkinan & Ket.</th>
                <th className="w-36 border-r border-slate-200 px-3 py-2 text-center">Skala Risiko</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={18} className="px-4 py-10 text-center text-slate-500">
                    Tidak ada data IKU atau risiko strategis yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                paginated.map((entry) => {
                  if (entry.kind === 'pending') {
                    const isRowLoading = aiRowGeneratingKey === entry.key;
                    const isSelected = validSelectedBatchCtxIds.includes(entry.ctx.id);
                    return (
                      <tr
                        key={entry.key}
                        className={`align-top ${
                          isSelected ? 'bg-blue-50/70' : 'bg-amber-50/35 hover:bg-amber-50/60'
                        }`}
                      >
                        <td className="border-r border-slate-100 px-2 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={aiBatchLoading}
                            onChange={() => toggleSelectBatchCtx(entry.ctx.id)}
                            aria-label={`Pilih IKU ${entry.seqNo}`}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                        </td>
                        <td className="border-r border-slate-100 px-3 py-3 text-slate-800 font-medium">
                          {entry.ctx.tujuan_strategis}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-3 text-center font-mono font-semibold tabular-nums text-slate-600">
                          {entry.seqNo}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-3 text-slate-800">
                          {entry.ctx.sasaran_strategis}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-3 font-medium text-slate-900">
                          <div>{entry.ctx.iku}</div>
                          <div className="mt-1 font-mono text-[10px] text-slate-500">
                            Target 1.1: {formatNumber(entry.ctx.target_iku)} {entry.ctx.satuan_iku}
                          </div>
                        </td>
                        <td className="border-r border-slate-100 px-3 py-3">
                          <div className="font-mono font-semibold text-slate-700">
                            RSO.{defaultYear}.{entry.previewNoRisiko}
                          </div>
                          <div className="mt-1 text-[11px] font-semibold text-amber-700">
                            Belum Tergenerate
                          </div>
                        </td>
                        <td colSpan={11} className="border-r border-slate-100 px-4 py-3 align-middle">
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-blue-200 bg-white/80 px-4 py-2.5">
                            <div className="text-xs text-slate-600">
                              IKU ditarik otomatis dari <strong className="text-slate-800">1.1 Penetapan Konteks Strategis</strong>. Klik tombol di samping untuk menyusun risiko, sebab, C/UC, dampak, dan analisis skala secara otomatis dengan AI.
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isRowLoading || aiBatchLoading}
                                onClick={() => handleAiGenerateSingleRow(entry.ctx, entry.ctxIdx)}
                                className={`btn-glow inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs whitespace-nowrap ${
                                  isRowLoading ? 'btn-loading-shimmer' : ''
                                }`}
                              >
                                {isRowLoading ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Bot className="h-3.5 w-3.5" />
                                )}
                                {isRowLoading ? 'Menyusun...' : 'Generate AI'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openCreate(entry.ctx, entry.ctxIdx)}
                                className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                              >
                                Isi Manual
                              </button>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right align-middle text-[11px] text-slate-400">
                          Siap diisi
                        </td>
                      </tr>
                    );
                  }

                  const r = entry.risk;
                  const d = clampScale(r.skala_dampak, mode);
                  const k = clampScale(r.skala_kemungkinan, mode);
                  const score = d * k;
                  const isHighPrio = mode === '4x4' ? score >= 12 : score >= riskAppetite;
                  const displayYear = r.tahun.length === 2 ? `20${r.tahun}` : r.tahun;
                  const isRowLoading = aiRowGeneratingKey === r.id;
                  const isSelected = Boolean(entry.ctx && validSelectedBatchCtxIds.includes(entry.ctx.id));

                  return (
                    <tr
                      key={r.id}
                      className={`align-top ${
                        isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="border-r border-slate-100 px-2 py-3 text-center">
                        {entry.ctx && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={aiBatchLoading}
                            onChange={() => toggleSelectBatchCtx(entry.ctx!.id)}
                            aria-label={`Pilih IKU ${entry.seqNo}`}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                        )}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-700">
                        {r.tujuan_strategis}
                      </td>
                      <td className="border-r border-slate-100 px-2 py-3 text-center font-mono font-semibold tabular-nums text-slate-500">
                        {entry.seqNo}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-700">
                        {r.sasaran_strategis}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-600">{r.iku}</td>
                      <td className="border-r border-slate-100 px-3 py-3">
                        <div className="font-mono font-semibold text-slate-900">
                          {r.kode}.{displayYear}.{r.no_risiko}
                        </div>
                        {r.ai_generated ? (
                          <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                            <span>Tergenerate AI</span>
                          </div>
                        ) : (
                          <div className="mt-1 text-[11px] text-slate-400">Input Manual</div>
                        )}
                        {isHighPrio && (
                          <div className="mt-0.5 text-[11px] font-semibold text-red-700">
                            Masuk 1.3 RTP
                          </div>
                        )}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-700">{r.jenis_risiko}</td>
                      <td className="border-r border-slate-100 px-3 py-3 font-medium text-slate-900">
                        {r.uraian_risiko}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-600">{r.pemilik_risiko}</td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-700">{r.uraian_sebab}</td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-600">
                        {r.sumber_sebab} · {r.jenis_sebab}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-700">{r.c_uc}</td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-700">{r.uraian_dampak}</td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-600">
                        <div className="font-medium text-slate-800">{r.jenis_dampak}</div>
                        <div className="mt-0.5 text-[11px]">{r.pihak_terkena}</div>
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-center">
                        <div className="font-mono text-sm font-bold tabular-nums text-slate-900">{d}</div>
                        {r.ket_dampak && (
                          <div className="mt-1 text-left text-[11px] text-slate-500 line-clamp-3" title={r.ket_dampak}>
                            {r.ket_dampak}
                          </div>
                        )}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-center">
                        <div className="font-mono text-sm font-bold tabular-nums text-slate-900">{k}</div>
                        {r.ket_kemungkinan && (
                          <div className="mt-1 text-left text-[11px] text-slate-500 line-clamp-3" title={r.ket_kemungkinan}>
                            {r.ket_kemungkinan}
                          </div>
                        )}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-center">
                        <RiskBadge score={score} mode={mode} isPriority={isHighPrio} />
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex flex-col items-end gap-1">
                          {entry.ctx && (
                            <button
                              type="button"
                              disabled={isRowLoading || aiBatchLoading}
                              onClick={() => handleAiGenerateSingleRow(entry.ctx!, entry.ctxIdx, r)}
                              className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100 whitespace-nowrap disabled:opacity-50"
                              title="Susun ulang isi risiko ini dengan AI"
                            >
                              {isRowLoading ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Bot className="h-3 w-3" />
                              )}
                              {r.ai_generated ? 'Ulang AI' : 'Isi AI'}
                            </button>
                          )}
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(r)}
                              className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              title="Edit Risiko"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                              title="Hapus Risiko"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar
          totalItems={filteredEntries.length}
          currentPage={page}
          pageSize={pageSize}
          onPageChange={setPage}
        />
      </div>

      {/* Add / Edit Modal 1.2 with AI Auto-Fill */}
      <Modal
        open={isModalOpen}
        title={editing ? 'Edit Risiko Strategis (1.2)' : 'Tambah Risiko Strategis (1.2)'}
        subtitle={`Pilih IKU dari Sheet 1.1 lalu gunakan tombol AI untuk mengisi otomatis seluruh kolom Risiko, Sebab, C/UC, Dampak, dan Analisis (${mode}).`}
        onClose={() => setIsModalOpen(false)}
        maxWidthClass="max-w-4xl"
      >
        <form onSubmit={handleSave} className="space-y-6">
          {formError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
              {formError}
            </div>
          )}

          {/* Group 1: Konteks Strategis dari 1.1 + AI Auto-Fill Trigger */}
          <fieldset className="space-y-3 border-b border-slate-200 pb-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-xs font-bold text-[#0F2942]">
                1. Konteks Strategis (Otomatis dari 1.1)
              </legend>
              <button
                type="button"
                disabled={aiGeneratingForm}
                onClick={() => handleAiFillForm(false)}
                className={`btn-glow inline-flex items-center gap-1.5 px-4 py-2 text-xs ${
                  aiGeneratingForm ? 'btn-loading-shimmer' : ''
                }`}
              >
                {aiGeneratingForm ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    AI sedang menganalisis IKU...
                  </>
                ) : (
                  <>
                    <Bot className="h-3.5 w-3.5" />
                    Isi Otomatis dengan AI
                  </>
                )}
              </button>
            </div>

            {contexts.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Pilih IKU / Tujuan / Sasaran dari Sheet 1.1
                </label>
                <select
                  value={selectedContextId}
                  onChange={(e) => handleSelectContext(e.target.value)}
                  className="mt-1 w-full rounded-md border border-indigo-200 bg-indigo-50/40 px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">-- Pilih Tujuan / Sasaran / IKU dari 1.1 --</option>
                  {contexts.map((ctx, i) => (
                    <option key={ctx.id} value={ctx.id}>
                      #{i + 1} · {ctx.tujuan_strategis.slice(0, 55)} — IKU: {ctx.iku.slice(0, 65)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
              <div>
                <label className="block text-xs font-semibold text-slate-700">No</label>
                <input
                  type="number"
                  min={1}
                  readOnly
                  value={form.no_tujuan}
                  className="mt-1 w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-600"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-700">Tujuan Strategis</label>
                <input
                  type="text"
                  required
                  value={form.tujuan_strategis}
                  onChange={(e) => setForm({ ...form, tujuan_strategis: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-slate-50/60 px-3 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-6">
                <label className="block text-xs font-semibold text-slate-700">Sasaran Strategis</label>
                <input
                  type="text"
                  required
                  value={form.sasaran_strategis}
                  onChange={(e) => setForm({ ...form, sasaran_strategis: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-slate-50/60 px-3 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-6">
                <label className="block text-xs font-semibold text-slate-700">Indikator Kinerja Utama (IKU)</label>
                <input
                  type="text"
                  required
                  value={form.iku}
                  onChange={(e) => setForm({ ...form, iku: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-slate-50/60 px-3 py-1.5 text-xs"
                />
              </div>
            </div>
          </fieldset>

          {/* Group 2: Risiko */}
          <fieldset className="space-y-3 border-b border-slate-200 pb-5">
            <legend className="text-xs font-bold text-[#0F2942]">2. Risiko</legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Kode</label>
                <input
                  type="text"
                  required
                  value={form.kode}
                  onChange={(e) => setForm({ ...form, kode: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Tahun</label>
                <input
                  type="text"
                  maxLength={4}
                  required
                  value={form.tahun}
                  onChange={(e) => setForm({ ...form, tahun: e.target.value.replace(/[^0-9]/g, '').slice(0, 4) })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">No Risiko</label>
                <input
                  type="text"
                  required
                  value={form.no_risiko}
                  onChange={(e) => setForm({ ...form, no_risiko: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Jenis Risiko <span className="font-normal text-indigo-600">(AI)</span>
                </label>
                <select
                  value={form.jenis_risiko}
                  onChange={(e) => setForm({ ...form, jenis_risiko: e.target.value as RiskCategory })}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  {STRATEGIC_RISK_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 sm:col-span-4">
                <label className="block text-xs font-semibold text-slate-700">
                  Uraian Risiko pada IKU <span className="text-red-600">*</span>{' '}
                  <span className="font-normal text-indigo-600">(AI)</span>
                </label>
                <textarea
                  required
                  rows={2}
                  value={form.uraian_risiko}
                  onChange={(e) => setForm({ ...form, uraian_risiko: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div className="col-span-2 sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Pemilik Risiko <span className="font-normal text-indigo-600">(AI)</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.pemilik_risiko}
                  onChange={(e) => setForm({ ...form, pemilik_risiko: e.target.value })}
                  placeholder="Kepala Dinas / Kepala Bidang..."
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            </div>
          </fieldset>

          {/* Group 3: Sebab & C/UC */}
          <fieldset className="space-y-3 border-b border-slate-200 pb-5">
            <legend className="text-xs font-bold text-[#0F2942]">3. Sebab & C/UC</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Uraian Sebab <span className="font-normal text-indigo-600">(AI)</span>
                </label>
                <textarea
                  rows={2}
                  required
                  value={form.uraian_sebab}
                  onChange={(e) => setForm({ ...form, uraian_sebab: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Sumber Sebab <span className="font-normal text-indigo-600">(AI)</span>
                </label>
                <select
                  value={form.sumber_sebab}
                  onChange={(e) => setForm({ ...form, sumber_sebab: e.target.value as CauseSource })}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  {CAUSE_SOURCES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Jenis Sebab <span className="font-normal text-indigo-600">(AI)</span>
                </label>
                <select
                  value={form.jenis_sebab}
                  onChange={(e) => setForm({ ...form, jenis_sebab: e.target.value as CauseType })}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  {STRATEGIC_CAUSE_TYPES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  C / UC <span className="font-normal text-indigo-600">(AI)</span>
                </label>
                <select
                  value={form.c_uc}
                  onChange={(e) => setForm({ ...form, c_uc: e.target.value as Controlability })}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  {CONTROLABILITY_OPTIONS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
          </fieldset>

          {/* Group 4: Dampak */}
          <fieldset className="space-y-3 border-b border-slate-200 pb-5">
            <legend className="text-xs font-bold text-[#0F2942]">4. Dampak</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Uraian Dampak <span className="font-normal text-indigo-600">(AI)</span>
                </label>
                <textarea
                  rows={2}
                  required
                  value={form.uraian_dampak}
                  onChange={(e) => setForm({ ...form, uraian_dampak: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Pihak yang Terkena <span className="font-normal text-indigo-600">(AI)</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.pihak_terkena}
                  onChange={(e) => setForm({ ...form, pihak_terkena: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Jenis Dampak <span className="font-normal text-indigo-600">(AI)</span>
                </label>
                <select
                  value={form.jenis_dampak}
                  onChange={(e) => setForm({ ...form, jenis_dampak: e.target.value as ImpactType })}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  {STRATEGIC_IMPACT_TYPES.map((i) => (
                    <option key={i} value={i}>{i}</option>
                  ))}
                </select>
              </div>
            </div>
          </fieldset>

          {/* Group 5: Analisis Risiko (Dropdown 1..4 / 1..5 + AI Keterangan) */}
          <fieldset className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-xs font-bold text-[#0F2942]">
                5. Analisis Risiko (Mode {mode}: Skala 1–{maxScale})
              </legend>
              <button
                type="button"
                disabled={aiGeneratingForm}
                onClick={() => handleAiFillForm(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              >
                <Bot className="h-3 w-3" />
                Sesuaikan Keterangan AI dengan Skala
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Skala Dampak (semakin besar semakin berdampak)
                </label>
                <select
                  value={form.skala_dampak}
                  onChange={(e) => setForm({ ...form, skala_dampak: Number(e.target.value) })}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                >
                  {scaleMeta.dampak.map((s) => (
                    <option key={s.nilai} value={s.nilai}>
                      {s.nilai} — {s.label}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  placeholder="Keterangan penjabaran skala dampak (otomatis oleh AI)..."
                  value={form.ket_dampak}
                  onChange={(e) => setForm({ ...form, ket_dampak: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Skala Kemungkinan (semakin besar semakin mungkin terjadi)
                </label>
                <select
                  value={form.skala_kemungkinan}
                  onChange={(e) => setForm({ ...form, skala_kemungkinan: Number(e.target.value) })}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                >
                  {scaleMeta.kemungkinan.map((s) => (
                    <option key={s.nilai} value={s.nilai}>
                      {s.nilai} — {s.label}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  placeholder="Keterangan penjabaran skala kemungkinan (otomatis oleh AI)..."
                  value={form.ket_kemungkinan}
                  onChange={(e) => setForm({ ...form, ket_kemungkinan: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="text-xs text-slate-600">
                Skala Risiko (<span className="font-mono font-semibold">{form.skala_dampak} × {form.skala_kemungkinan}</span>) — warna selaras Kebijakan Risiko:
              </div>
              <div className="flex items-center gap-3">
                <RiskBadge
                  score={liveScore}
                  mode={mode}
                  isPriority={mode === '4x4' ? liveScore >= 12 : liveScore >= riskAppetite}
                />
                <span className="text-xs font-medium text-slate-700">
                  {mode === '4x4'
                    ? liveScore >= 12
                      ? 'Masuk 1.3 Prioritas & RTP (Skor 12–16)'
                      : 'Di bawah ambang 12–16'
                    : liveScore >= riskAppetite
                      ? 'Masuk Risiko Prioritas (1.3)'
                      : 'Di bawah Risk Appetite'}
                </span>
              </div>
            </div>
          </fieldset>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="btn-glow px-5 py-2 text-xs"
            >
              Simpan Risiko Strategis
            </button>
          </div>
        </form>
      </Modal>

      <ProcessingOverlay
        open={aiBatchLoading || aiGeneratingForm || Boolean(aiRowGeneratingKey)}
        kind="ai"
        title={
          aiBatchLoading
            ? 'AI Sedang Menyusun Risiko Strategis Massal (1.2)'
            : 'AI Sedang Menganalisis IKU & Skala Risiko'
        }
        subtitle={
          aiBatchLoading
            ? 'Memproses beberapa IKU sekaligus secara bertahap dan menyimpan otomatis setiap kelompok yang selesai.'
            : 'Menyusun uraian risiko, sebab, pihak terkena, serta penjabaran keterangan skala dampak dan kemungkinan.'
        }
        currentCount={batchProgress?.current}
        totalCount={batchProgress?.total}
        onCancel={
          aiBatchLoading
            ? () => {
                cancelBatchRef.current = true;
                setCancellingBatch(true);
              }
            : undefined
        }
        cancelling={cancellingBatch}
        steps={[
          'Mengelompokkan IKU dari 1.1 untuk diproses serentak per batch',
          'Menyusun risiko, sebab, C/UC, dampak & skala analisis',
          'Menyimpan hasil otomatis ke tabel 1.2 & menyinkronkan ke 1.3',
        ]}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Risiko Strategis?"
        message={`Risiko ${deleteTarget ? `${deleteTarget.kode}.${deleteTarget.tahun}.${deleteTarget.no_risiko}` : ''} akan dihapus dari daftar identifikasi.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onChange(risks.filter((r) => r.id !== deleteTarget.id));
            onNotify('Risiko strategis dihapus.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
