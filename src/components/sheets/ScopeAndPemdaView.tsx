import React, { useMemo, useRef, useState } from 'react';
import {
  LegalBasisItem,
  PemdaStrategicContext,
  ScopeItem,
  SheetId,
  UploadedDocumentMeta,
} from '../../types/risk';
import { generateId } from '../../utils/riskLogic';
import { exportRowsToCsv } from '../../utils/storageAndCsv';
import {
  formatFileSize,
  getDocumentFile,
  saveDocumentFile,
  triggerDownloadStoredDocument,
} from '../../utils/documentStore';
import { ExtractedRpjmdRow, extractRpjmdFromDocument } from '../../utils/aiClient';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { PaginationBar } from '../ui/PaginationBar';
import { ProcessingOverlay } from '../ui/ProcessingOverlay';
import { LEGAL_CATEGORY_LABELS } from './LegalBasisView';
import {
  ArrowUpRight,
  Bot,
  Check,
  CheckCircle2,
  Download,
  FileSearch,
  FileText,
  FileUp,
  Loader2,
  Pencil,
  Plus,
  Scale,
  Search,
  Trash2,
} from 'lucide-react';

interface ScopeViewProps {
  items: ScopeItem[];
  legalBases: LegalBasisItem[];
  onChange: (next: ScopeItem[]) => void;
  onAttachLegalFile: (legalBasisId: string, meta: UploadedDocumentMeta) => void;
  onNavigate: (sheet: SheetId) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

interface UnifiedScopeRow {
  key: string;
  nomor: number;
  sumber_data: string;
  keterangan: string;
  sourceType: 'dasar-hukum' | 'manual';
  kategoriLabel?: string;
  legalItem?: LegalBasisItem;
  manualItem?: ScopeItem;
}

export const ScopeView: React.FC<ScopeViewProps> = ({
  items,
  legalBases,
  onChange,
  onAttachLegalFile,
  onNavigate,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<ScopeItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ScopeItem | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetRef = useRef<LegalBasisItem | null>(null);

  const [formNomor, setFormNomor] = useState(1);
  const [formSumber, setFormSumber] = useState('');
  const [formKet, setFormKet] = useState('');

  // Auto-pull from Dasar Hukum (masuk_ruang_lingkup === true or targeting ruang-lingkup) + optional manual items
  const unifiedRows = useMemo<UnifiedScopeRow[]>(() => {
    const fromLegal: UnifiedScopeRow[] = legalBases
      .filter((lb) => lb.masuk_ruang_lingkup || lb.target_modul.includes('ruang-lingkup'))
      .map((lb, idx) => ({
        key: `lb-${lb.id}`,
        nomor: idx + 1,
        sumber_data: lb.judul.toLowerCase().includes(lb.nomor.toLowerCase())
          ? lb.judul
          : `${lb.nomor} — ${lb.judul}`,
        keterangan: lb.ringkasan,
        sourceType: 'dasar-hukum',
        kategoriLabel: LEGAL_CATEGORY_LABELS[lb.kategori],
        legalItem: lb,
      }));

    const baseNo = fromLegal.length;
    const manualRows: UnifiedScopeRow[] = [...items]
      .sort((a, b) => a.nomor - b.nomor)
      .map((item, idx) => ({
        key: `manual-${item.id}`,
        nomor: baseNo + idx + 1,
        sumber_data: item.sumber_data,
        keterangan: item.keterangan,
        sourceType: 'manual',
        manualItem: item,
      }));

    return [...fromLegal, ...manualRows];
  }, [legalBases, items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedRows.filter(
      (i) =>
        !q ||
        i.sumber_data.toLowerCase().includes(q) ||
        i.keterangan.toLowerCase().includes(q) ||
        (i.kategoriLabel ?? '').toLowerCase().includes(q) ||
        (i.legalItem?.uploaded_file?.name ?? '').toLowerCase().includes(q)
    );
  }, [unifiedRows, search]);

  const handleTriggerUpload = (lb: LegalBasisItem) => {
    uploadTargetRef.current = lb;
    uploadInputRef.current?.click();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const lb = uploadTargetRef.current;
    e.target.value = '';
    if (!file || !lb) return;
    try {
      setUploadingId(lb.id);
      const meta = await saveDocumentFile(lb.id, file);
      onAttachLegalFile(lb.id, meta);
      onNotify(`Berkas "${file.name}" diunggah dan tersinkron ke Dasar Hukum.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunggah dokumen.', true);
    } finally {
      setUploadingId(null);
      uploadTargetRef.current = null;
    }
  };

  const handleDownloadFile = async (lb: LegalBasisItem) => {
    const doc = await getDocumentFile(lb.id);
    if (!doc) {
      onNotify('Berkas belum tersedia di browser. Silakan unggah ulang dokumen.', true);
      return;
    }
    triggerDownloadStoredDocument(doc);
  };

  const openCreate = () => {
    setEditing(null);
    setFormNomor(unifiedRows.length + 1);
    setFormSumber('');
    setFormKet('');
    setIsModalOpen(true);
  };

  const openEdit = (item: ScopeItem) => {
    setEditing(item);
    setFormNomor(item.nomor);
    setFormSumber(item.sumber_data);
    setFormKet(item.keterangan);
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formSumber.trim()) return;
    if (editing) {
      onChange(
        items.map((i) =>
          i.id === editing.id
            ? {
                ...i,
                nomor: Number(formNomor) || 1,
                sumber_data: formSumber.trim(),
                keterangan: formKet.trim(),
              }
            : i
        )
      );
      onNotify('Sumber data tambahan diperbarui.');
    } else {
      onChange([
        ...items,
        {
          id: generateId('scope'),
          nomor: Number(formNomor) || items.length + 1,
          sumber_data: formSumber.trim(),
          keterangan: formKet.trim(),
        },
      ]);
      onNotify('Sumber data tambahan dimasukkan ke Ruang Lingkup.');
    }
    setIsModalOpen(false);
  };

  const autoRows = unifiedRows.filter((r) => r.sourceType === 'dasar-hukum');
  const uploadedCount = autoRows.filter((r) => Boolean(r.legalItem?.uploaded_file)).length;

  return (
    <div className="space-y-4">
      <input
        ref={uploadInputRef}
        type="file"
        accept=".pdf,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg"
        className="hidden"
        onChange={handleFileSelected}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900">0. Ruang Lingkup Identifikasi Risiko</h1>
          <p className="text-xs text-slate-500">
            Menarik <strong className="font-semibold text-slate-800">{autoRows.length} dokumen acuan</strong> dari menu Dasar Hukum ({uploadedCount} berkas sudah diunggah).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari dokumen acuan..."
              className="w-52 rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-800 focus:border-[#0F2942] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => onNavigate('dasar-hukum')}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#0F2942]/30 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-100 whitespace-nowrap"
          >
            <Scale className="h-3.5 w-3.5" />
            Kelola di Dasar Hukum
          </button>
          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                ['No', 'Sumber Data', 'Asal Data', 'Berkas Terunggah', 'Keterangan'],
                filtered.map((i) => [
                  i.nomor,
                  i.sumber_data,
                  i.sourceType === 'dasar-hukum' ? 'Otomatis dari Dasar Hukum' : 'Input Manual',
                  i.legalItem?.uploaded_file?.name ?? 'Belum diunggah',
                  i.keterangan,
                ]),
                '0_Ruang_Lingkup.csv'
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
            Tambah Dokumen Tambahan
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                <th className="w-14 px-4 py-3 text-center">No</th>
                <th className="px-4 py-3">Sumber Data Acuan</th>
                <th className="w-44 px-4 py-3">Asal Referensi</th>
                <th className="w-56 px-4 py-3">File Unggahan (Dasar Hukum)</th>
                <th className="px-4 py-3">Keterangan / Ruang Lingkup Penggunaan</th>
                <th className="w-32 px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    Belum ada dokumen sumber data yang sesuai pencarian.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr key={row.key} className="align-top hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-center font-mono font-semibold tabular-nums text-slate-700">
                      {row.nomor}
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-slate-900">{row.sumber_data}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {row.sourceType === 'dasar-hukum' ? (
                        <div>
                          <div className="font-semibold text-[#0F2942]">Otomatis · Dasar Hukum</div>
                          {row.kategoriLabel && (
                            <div className="mt-0.5 text-[11px] text-slate-500">{row.kategoriLabel}</div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-600">Tambahan Manual</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {row.legalItem ? (
                        row.legalItem.uploaded_file ? (
                          <div className="space-y-1">
                            <button
                              type="button"
                              onClick={() => handleDownloadFile(row.legalItem!)}
                              className="inline-flex max-w-[205px] items-center gap-1.5 text-left font-medium text-indigo-700 hover:underline"
                              title={`Unduh ${row.legalItem.uploaded_file.name}`}
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{row.legalItem.uploaded_file.name}</span>
                            </button>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                              <span className="font-mono">
                                {formatFileSize(row.legalItem.uploaded_file.size)}
                              </span>
                              <span>·</span>
                              <button
                                type="button"
                                onClick={() => handleTriggerUpload(row.legalItem!)}
                                className="font-medium text-slate-700 hover:text-indigo-700 hover:underline"
                              >
                                Ganti
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={uploadingId === row.legalItem.id}
                            onClick={() => handleTriggerUpload(row.legalItem!)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 whitespace-nowrap disabled:opacity-50"
                          >
                            <FileUp className="h-3.5 w-3.5" />
                            {uploadingId === row.legalItem.id ? 'Mengunggah...' : 'Unggah Berkas'}
                          </button>
                        )
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{row.keterangan || '—'}</td>
                    <td className="px-4 py-3 text-right">
                      {row.sourceType === 'dasar-hukum' ? (
                        <button
                          type="button"
                          onClick={() => onNavigate('dasar-hukum')}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F2942] hover:underline whitespace-nowrap"
                        >
                          Ubah Sumber
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        row.manualItem && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(row.manualItem!)}
                              className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              title="Edit"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(row.manualItem!)}
                              className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                              title="Hapus"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={isModalOpen}
        title={editing ? 'Edit Sumber Data Tambahan' : 'Tambah Sumber Data Tambahan'}
        subtitle="Untuk regulasi utama (RPJMD, Renstra, RKPD, Renja, DPA), disarankan mengunggah berkasnya pada menu Dasar Hukum agar dapat dibaca otomatis oleh AI."
        onClose={() => setIsModalOpen(false)}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Nomor Urut</label>
            <input
              type="number"
              min={1}
              required
              value={formNomor}
              onChange={(e) => setFormNomor(Number(e.target.value))}
              className="mt-1 w-28 rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-[#0F2942] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Nama Dokumen / Sumber Data <span className="text-red-600">*</span>
            </label>
            <textarea
              required
              rows={3}
              value={formSumber}
              onChange={(e) => setFormSumber(e.target.value)}
              placeholder="Contoh: Laporan Hasil Evaluasi SAKIP / Data DTKS Semester I"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2942] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Keterangan</label>
            <textarea
              rows={2}
              value={formKet}
              onChange={(e) => setFormKet(e.target.value)}
              placeholder="Fungsi dokumen sebagai rujukan identifikasi risiko..."
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2942] focus:outline-none"
            />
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

      <ProcessingOverlay
        open={Boolean(uploadingId)}
        kind="upload"
        title="Mengunggah Dokumen Sumber Data"
        subtitle="Menyimpan berkas ke Dasar Hukum dan memperbarui daftar acuan 0. Ruang Lingkup."
        steps={[
          'Memvalidasi jenis & ukuran dokumen',
          'Menyimpan berkas dokumen secara aman',
          'Menautkan dokumen ke Ruang Lingkup & pembaca AI',
        ]}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Sumber Data Tambahan?"
        message={`Dokumen "${deleteTarget?.sumber_data ?? ''}" akan dihapus dari Ruang Lingkup.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onChange(items.filter((i) => i.id !== deleteTarget.id));
            onNotify('Sumber data tambahan dihapus.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};

interface PemdaContextViewProps {
  items: PemdaStrategicContext[];
  legalBases: LegalBasisItem[];
  opdName: string;
  onChange: (next: PemdaStrategicContext[]) => void;
  onAttachLegalFile: (legalBasisId: string, meta: UploadedDocumentMeta) => void;
  onNavigate: (sheet: SheetId) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const PemdaContextView: React.FC<PemdaContextViewProps> = ({
  items,
  legalBases,
  opdName,
  onChange,
  onAttachLegalFile,
  onNavigate,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [editing, setEditing] = useState<PemdaStrategicContext | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PemdaStrategicContext | null>(null);

  // AI RPJMD Extraction State
  const [selectedRpjmdId, setSelectedRpjmdId] = useState<string>('');
  const [extracting, setExtracting] = useState(false);
  const [previewRows, setPreviewRows] = useState<ExtractedRpjmdRow[] | null>(null);
  const directUploadRef = useRef<HTMLInputElement | null>(null);

  const rpjmdLegalDocs = useMemo(
    () =>
      legalBases.filter(
        (lb) => lb.kategori === 'rpjmd' || lb.target_modul.includes('konteks-pemda')
      ),
    [legalBases]
  );

  const activeRpjmdDoc = useMemo(() => {
    if (selectedRpjmdId) {
      const found = rpjmdLegalDocs.find((d) => d.id === selectedRpjmdId);
      if (found) return found;
    }
    return rpjmdLegalDocs.find((d) => Boolean(d.uploaded_file)) ?? rpjmdLegalDocs[0];
  }, [rpjmdLegalDocs, selectedRpjmdId]);

  const defaultRpjmdId = activeRpjmdDoc?.id ?? '';

  const [form, setForm] = useState<Omit<PemdaStrategicContext, 'id'>>({
    no: 1,
    dasar_hukum_id: defaultRpjmdId,
    misi_tujuan_rpjmd: '',
    indikator_tujuan: '',
    sasaran_rpjmd: '',
    indikator_sasaran: '',
    program_rpjmd: '',
    indikator_program: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((i) => {
        if (!q) return true;
        return (
          i.misi_tujuan_rpjmd.toLowerCase().includes(q) ||
          i.sasaran_rpjmd.toLowerCase().includes(q) ||
          i.program_rpjmd.toLowerCase().includes(q) ||
          i.indikator_program.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.no - b.no);
  }, [items, search]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const runRpjmdExtraction = async (docMeta: {
    fileName: string;
    mimeType: string;
    base64Data: string;
  }) => {
    try {
      setExtracting(true);
      const rows = await extractRpjmdFromDocument({
        ...docMeta,
        opdName,
      });
      if (rows.length === 0) {
        onNotify(
          'AI tidak menemukan tabel Misi/Tujuan/Sasaran/Program pada berkas tersebut. Pastikan dokumen RPJMD terbaca jelas.',
          true
        );
        return;
      }
      setPreviewRows(rows);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal membaca dokumen RPJMD dengan AI.',
        true
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleReadUploadedRpjmd = async () => {
    if (!activeRpjmdDoc) {
      onNotify('Belum ada dokumen RPJMD di menu Dasar Hukum. Silakan unggah terlebih dahulu.', true);
      return;
    }
    const stored = await getDocumentFile(activeRpjmdDoc.id);
    if (!stored) {
      directUploadRef.current?.click();
      return;
    }
    await runRpjmdExtraction({
      fileName: stored.name,
      mimeType: stored.mimeType,
      base64Data: stored.base64,
    });
  };

  const handleDirectRpjmdUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const targetId = activeRpjmdDoc?.id ?? 'lb-rpjmd';
      const meta = await saveDocumentFile(targetId, file);
      if (activeRpjmdDoc) {
        onAttachLegalFile(activeRpjmdDoc.id, meta);
      }
      const stored = await getDocumentFile(targetId);
      if (!stored) {
        onNotify('Berkas gagal dibaca setelah diunggah.', true);
        return;
      }
      onNotify(`Berkas RPJMD "${file.name}" diunggah. AI sedang mengekstrak isi tabel...`);
      await runRpjmdExtraction({
        fileName: stored.name,
        mimeType: stored.mimeType,
        base64Data: stored.base64,
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunggah dokumen RPJMD.', true);
    }
  };

  const applyExtractedRpjmd = (mode: 'replace' | 'append') => {
    if (!previewRows) return;
    const nowIso = new Date().toISOString();
    const startNo = mode === 'append' && items.length > 0 ? Math.max(...items.map((i) => i.no)) + 1 : 1;
    const mapped: PemdaStrategicContext[] = previewRows.map((r, idx) => ({
      id: generateId('pemda'),
      no: startNo + idx,
      dasar_hukum_id: activeRpjmdDoc?.id,
      ...r,
      ai_generated: true,
      ai_generated_at: nowIso,
    }));
    onChange(mode === 'replace' ? mapped : [...items, ...mapped]);
    setPreviewRows(null);
    setPage(1);
    onNotify(
      mode === 'replace'
        ? `Tabel 0. Konteks Strategis Pemda diisi otomatis dengan ${mapped.length} baris dari RPJMD.`
        : `${mapped.length} baris hasil pembacaan RPJMD ditambahkan ke tabel.`
    );
  };

  const aiGeneratedCount = useMemo(
    () => items.filter((item) => item.ai_generated).length,
    [items]
  );

  const openCreate = () => {
    setEditing(null);
    setForm({
      no: items.length > 0 ? Math.max(...items.map((i) => i.no)) + 1 : 1,
      dasar_hukum_id: defaultRpjmdId,
      misi_tujuan_rpjmd: '',
      indikator_tujuan: '',
      sasaran_rpjmd: '',
      indikator_sasaran: '',
      program_rpjmd: '',
      indikator_program: '',
    });
    setIsModalOpen(true);
  };

  const openEdit = (item: PemdaStrategicContext) => {
    setEditing(item);
    setForm({
      no: item.no,
      dasar_hukum_id: item.dasar_hukum_id ?? defaultRpjmdId,
      misi_tujuan_rpjmd: item.misi_tujuan_rpjmd,
      indikator_tujuan: item.indikator_tujuan,
      sasaran_rpjmd: item.sasaran_rpjmd,
      indikator_sasaran: item.indikator_sasaran,
      program_rpjmd: item.program_rpjmd,
      indikator_program: item.indikator_program,
    });
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.misi_tujuan_rpjmd.trim()) return;
    if (editing) {
      onChange(items.map((i) => (i.id === editing.id ? { ...form, id: editing.id } : i)));
      onNotify('Data Konteks Strategis Pemda diperbarui.');
    } else {
      onChange([...items, { ...form, id: generateId('pemda') }]);
      onNotify('Referensi RPJMD baru berhasil ditambahkan.');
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
        onChange={handleDirectRpjmdUpload}
      />

      {/* Header + Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900">0. Konteks Strategis Pemda (RPJMD)</h1>
          <p className="text-xs text-slate-500">
            Acuan RPJMD dari Dasar Hukum:{' '}
            {activeRpjmdDoc ? (
              <strong className="font-semibold text-slate-800">
                {activeRpjmdDoc.nomor} ({activeRpjmdDoc.judul})
              </strong>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('dasar-hukum')}
                className="font-semibold text-[#0F2942] underline"
              >
                Tambahkan dokumen RPJMD di menu Dasar Hukum
              </button>
            )}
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
              placeholder="Cari misi, sasaran, program..."
              className="w-56 rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-800 focus:border-[#0F2942] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                [
                  'No',
                  'Misi/Tujuan RPJMD',
                  'Indikator Tujuan',
                  'Sasaran RPJMD',
                  'Indikator Sasaran',
                  'Program RPJMD',
                  'Indikator Program',
                ],
                filtered.map((i) => [
                  i.no,
                  i.misi_tujuan_rpjmd,
                  i.indikator_tujuan,
                  i.sasaran_rpjmd,
                  i.indikator_sasaran,
                  i.program_rpjmd,
                  i.indikator_program,
                ]),
                '0_Konteks_Strategis_Pemda.csv'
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
            Tambah Referensi RPJMD
          </button>
        </div>
      </div>

      {/* Dedicated 1-Access RPJMD AI Document Reader & Auto-Fill Panel */}
      <div className="glass-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-200/70 bg-gradient-to-r from-indigo-50/80 via-white/80 to-sky-50/70 p-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <FileSearch className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Baca Dokumen RPJMD & Isi Tabel Otomatis (AI)
              </h2>
              {aiGeneratedCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Tergenerate AI ({aiGeneratedCount} baris)
                </span>
              )}
              {rpjmdLegalDocs.length > 1 && (
                <select
                  value={activeRpjmdDoc?.id ?? ''}
                  onChange={(e) => setSelectedRpjmdId(e.target.value)}
                  aria-label="Pilih dokumen RPJMD"
                  className="rounded-lg border border-indigo-200 bg-white/90 px-2 py-1 text-[11px] font-medium text-slate-800"
                >
                  {rpjmdLegalDocs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nomor} {d.uploaded_file ? `(${d.uploaded_file.name})` : '(Belum ada file)'}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              {activeRpjmdDoc?.uploaded_file ? (
                <>
                  Berkas terdeteksi dari Dasar Hukum:{' '}
                  <strong className="font-semibold text-indigo-800">
                    {activeRpjmdDoc.uploaded_file.name}
                  </strong>{' '}
                  <span className="font-mono text-[11px] text-slate-500">
                    ({formatFileSize(activeRpjmdDoc.uploaded_file.size)})
                  </span>
                </>
              ) : (
                'Belum ada file RPJMD yang diunggah di menu Dasar Hukum. Unggah file PDF/Excel/TXT RPJMD untuk dibaca otomatis.'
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
            {activeRpjmdDoc?.uploaded_file ? 'Ganti File RPJMD' : 'Unggah & Baca RPJMD'}
          </button>
          {activeRpjmdDoc?.uploaded_file && (
            <button
              type="button"
              disabled={extracting}
              onClick={handleReadUploadedRpjmd}
              className={`btn-glow inline-flex items-center gap-2 px-5 py-2 text-xs whitespace-nowrap ${
                extracting ? 'btn-loading-shimmer' : ''
              }`}
            >
              {extracting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Membaca RPJMD...
                </>
              ) : (
                <>
                  <Bot className="h-3.5 w-3.5" />
                  Baca RPJMD & Isi Tabel
                </>
              )}
            </button>
          )}
        </div>
      </div>

      <ProcessingOverlay
        open={extracting}
        kind="document"
        title="Membaca Dokumen RPJMD dengan AI"
        subtitle={
          activeRpjmdDoc?.uploaded_file
            ? `Menganalisis berkas "${activeRpjmdDoc.uploaded_file.name}" untuk mengisi tabel 0. Konteks Strategis Pemda.`
            : 'Menganalisis dokumen RPJMD untuk mengekstrak Misi, Tujuan, Sasaran, dan Program.'
        }
        steps={[
          'Memindai isi dokumen Dasar Hukum RPJMD',
          'Mengekstrak Misi/Tujuan, Indikator, Sasaran & Program terkait OPD',
          'Menyusun pratinjau baris tabel siap pakai',
        ]}
      />

      {/* Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100/80 text-slate-700">
                <th rowSpan={2} className="w-12 border-r border-slate-200 px-3 py-2 text-center font-semibold">
                  No
                </th>
                <th colSpan={6} className="border-b border-r border-slate-200 px-3 py-2 text-center font-semibold">
                  RPJMD {activeRpjmdDoc ? `— ${activeRpjmdDoc.nomor}` : 'Kabupaten Blora'}
                </th>
                <th rowSpan={2} className="w-24 px-3 py-2 text-right font-semibold">
                  Aksi
                </th>
              </tr>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                <th className="border-r border-slate-200 px-3 py-2 font-semibold">Misi / Tujuan RPJMD</th>
                <th className="border-r border-slate-200 px-3 py-2 font-semibold">Indikator Tujuan</th>
                <th className="border-r border-slate-200 px-3 py-2 font-semibold">Sasaran RPJMD</th>
                <th className="border-r border-slate-200 px-3 py-2 font-semibold">Indikator Sasaran</th>
                <th className="border-r border-slate-200 px-3 py-2 font-semibold">Program RPJMD</th>
                <th className="border-r border-slate-200 px-3 py-2 font-semibold">Indikator Program</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Tidak ada data referensi RPJMD.
                  </td>
                </tr>
              ) : (
                paginated.map((item) => {
                  const linkedDoc =
                    legalBases.find((lb) => lb.id === item.dasar_hukum_id) ?? activeRpjmdDoc;
                  return (
                    <tr key={item.id} className="align-top hover:bg-slate-50/70">
                      <td className="border-r border-slate-100 px-3 py-3 text-center font-mono font-semibold tabular-nums text-slate-700">
                        {item.no}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 font-medium text-slate-900">
                        <div>{item.misi_tujuan_rpjmd}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px]">
                          {linkedDoc && (
                            <span className="font-mono font-medium text-[#0F2942]/80">
                              Acuan: {linkedDoc.nomor}
                            </span>
                          )}
                          {item.ai_generated && (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              Tergenerate AI
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-600">{item.indikator_tujuan}</td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-800">{item.sasaran_rpjmd}</td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-600">{item.indikator_sasaran}</td>
                      <td className="border-r border-slate-100 px-3 py-3 font-medium text-slate-800">
                        {item.program_rpjmd}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-600">{item.indikator_program}</td>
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
                  );
                })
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

      {/* Preview Modal for AI Extracted RPJMD Rows */}
      <Modal
        open={Boolean(previewRows)}
        title="Hasil Pembacaan Dokumen RPJMD (AI)"
        subtitle={`Ditemukan ${previewRows?.length ?? 0} baris Misi/Tujuan, Sasaran, dan Program RPJMD. Pilih cara pengisian ke tabel.`}
        onClose={() => setPreviewRows(null)}
        maxWidthClass="max-w-5xl"
      >
        {previewRows && (
          <div className="space-y-4">
            <div className="max-h-[50vh] overflow-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[900px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                    <th className="w-10 px-3 py-2 text-center">No</th>
                    <th className="px-3 py-2">Misi / Tujuan RPJMD</th>
                    <th className="px-3 py-2">Indikator Tujuan</th>
                    <th className="px-3 py-2">Sasaran RPJMD</th>
                    <th className="px-3 py-2">Indikator Sasaran</th>
                    <th className="px-3 py-2">Program RPJMD</th>
                    <th className="px-3 py-2">Indikator Program</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewRows.map((row, idx) => (
                    <tr key={idx} className="align-top">
                      <td className="px-3 py-2 text-center font-mono">{idx + 1}</td>
                      <td className="px-3 py-2 font-medium text-slate-900">{row.misi_tujuan_rpjmd}</td>
                      <td className="px-3 py-2 text-slate-600">{row.indikator_tujuan}</td>
                      <td className="px-3 py-2 text-slate-800">{row.sasaran_rpjmd}</td>
                      <td className="px-3 py-2 text-slate-600">{row.indikator_sasaran}</td>
                      <td className="px-3 py-2 font-medium text-slate-800">{row.program_rpjmd}</td>
                      <td className="px-3 py-2 text-slate-600">{row.indikator_program}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setPreviewRows(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => applyExtractedRpjmd('append')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambahkan ke Tabel
              </button>
              <button
                type="button"
                onClick={() => applyExtractedRpjmd('replace')}
                className="btn-glow inline-flex items-center gap-1.5 px-5 py-2 text-xs"
              >
                <Check className="h-3.5 w-3.5" />
                Ganti Seluruh Tabel
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Manual Add/Edit Modal */}
      <Modal
        open={isModalOpen}
        title={editing ? 'Edit Konteks Strategis Pemda' : 'Tambah Konteks Strategis Pemda (RPJMD)'}
        onClose={() => setIsModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {rpjmdLegalDocs.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Dokumen RPJMD Acuan (Otomatis dari Dasar Hukum)
              </label>
              <select
                value={form.dasar_hukum_id ?? ''}
                onChange={(e) => setForm({ ...form, dasar_hukum_id: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#0F2942] focus:outline-none"
              >
                {rpjmdLegalDocs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.nomor} — {doc.judul}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">No</label>
              <input
                type="number"
                min={1}
                required
                value={form.no}
                onChange={(e) => setForm({ ...form, no: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-[#0F2942] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700">
                Misi / Tujuan RPJMD <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                value={form.misi_tujuan_rpjmd}
                onChange={(e) => setForm({ ...form, misi_tujuan_rpjmd: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2942] focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Indikator Tujuan</label>
              <textarea
                rows={2}
                value={form.indikator_tujuan}
                onChange={(e) => setForm({ ...form, indikator_tujuan: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2942] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Sasaran RPJMD</label>
              <textarea
                rows={2}
                value={form.sasaran_rpjmd}
                onChange={(e) => setForm({ ...form, sasaran_rpjmd: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2942] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Indikator Sasaran</label>
              <textarea
                rows={2}
                value={form.indikator_sasaran}
                onChange={(e) => setForm({ ...form, indikator_sasaran: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2942] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Program RPJMD</label>
              <textarea
                rows={2}
                value={form.program_rpjmd}
                onChange={(e) => setForm({ ...form, program_rpjmd: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2942] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Indikator Program</label>
            <textarea
              rows={2}
              value={form.indikator_program}
              onChange={(e) => setForm({ ...form, indikator_program: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2942] focus:outline-none"
            />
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
        title="Hapus Referensi RPJMD?"
        message={`Baris nomor ${deleteTarget?.no ?? ''} akan dihapus dari Konteks Strategis Pemda.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onChange(items.filter((i) => i.id !== deleteTarget.id));
            onNotify('Data Konteks Strategis Pemda dihapus.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
