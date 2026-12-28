import React, { useMemo, useRef, useState } from 'react';
import { LegalBasisCategory, LegalBasisItem, SheetId } from '../../types/risk';
import { generateId } from '../../utils/riskLogic';
import { exportRowsToCsv } from '../../utils/storageAndCsv';
import {
  deleteDocumentFile,
  formatFileSize,
  getDocumentFile,
  saveDocumentFile,
  triggerDownloadStoredDocument,
} from '../../utils/documentStore';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ProcessingOverlay } from '../ui/ProcessingOverlay';
import {
  Download,
  FileText,
  FileUp,
  Pencil,
  Plus,
  Scale,
  Search,
  Trash2,
  X,
} from 'lucide-react';

export const LEGAL_CATEGORY_LABELS: Record<LegalBasisCategory, string> = {
  kebijakan_risiko: 'Kebijakan Manajemen Risiko',
  rpjmd: 'RPJMD (Strategis Pemda)',
  renstra: 'Renstra OPD',
  rkpd_renja: 'RKPD / Renja',
  dpa: 'DPA SKPD / Anggaran',
  lainnya: 'Regulasi / Acuan Lainnya',
};

const TARGET_MODULE_OPTIONS: { id: SheetId; label: string }[] = [
  { id: 'kebijakan', label: 'Dashboard & Kebijakan Risiko' },
  { id: 'ruang-lingkup', label: '0. Ruang Lingkup' },
  { id: 'konteks-pemda', label: '0. Konteks Strategis Pemda' },
  { id: 'konteks-strategis', label: '1.1 Konteks Strategis' },
  { id: 'identifikasi-strategis', label: '1.2 Identifikasi Strategis' },
  { id: 'rtp-strategis', label: '1.3 RTP Strategis' },
  { id: 'infokom-strategis', label: '1.4 Infokom & Monitoring Str' },
  { id: 'konteks-operasional', label: '2.1 Konteks Operasional' },
  { id: 'identifikasi-operasional', label: '2.2 Identifikasi Operasional' },
  { id: 'rtp-operasional', label: '2.3 RTP Operasional' },
  { id: 'infokom-operasional', label: '2.4 Infokom & Monitoring Ops' },
  { id: 'helper-prioritas', label: 'Helper: Risiko Prioritas' },
];

const DEFAULT_MODULES_BY_CATEGORY: Record<LegalBasisCategory, { ruangLingkup: boolean; modules: SheetId[] }> = {
  kebijakan_risiko: {
    ruangLingkup: false,
    modules: ['kebijakan', 'identifikasi-strategis', 'identifikasi-operasional'],
  },
  rpjmd: {
    ruangLingkup: true,
    modules: ['ruang-lingkup', 'konteks-pemda'],
  },
  renstra: {
    ruangLingkup: true,
    modules: ['ruang-lingkup', 'konteks-strategis', 'identifikasi-strategis'],
  },
  rkpd_renja: {
    ruangLingkup: true,
    modules: ['ruang-lingkup', 'konteks-operasional', 'identifikasi-operasional'],
  },
  dpa: {
    ruangLingkup: true,
    modules: ['ruang-lingkup', 'konteks-operasional'],
  },
  lainnya: {
    ruangLingkup: true,
    modules: ['ruang-lingkup'],
  },
};

interface LegalBasisViewProps {
  items: LegalBasisItem[];
  onChange: (next: LegalBasisItem[]) => void;
  onNavigate: (sheet: SheetId) => void;
  onNotify: (msg: string) => void;
}

export const LegalBasisView: React.FC<LegalBasisViewProps> = ({
  items,
  onChange,
  onNavigate,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'ALL' | LegalBasisCategory>('ALL');
  const [editing, setEditing] = useState<LegalBasisItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LegalBasisItem | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [removeExistingFile, setRemoveExistingFile] = useState(false);
  const [uploadingRowId, setUploadingRowId] = useState<string | null>(null);
  const rowFileInputRef = useRef<HTMLInputElement | null>(null);
  const targetUploadItemRef = useRef<LegalBasisItem | null>(null);

  const [form, setForm] = useState<Omit<LegalBasisItem, 'id'>>({
    nomor: '',
    judul: '',
    kategori: 'rpjmd',
    tahun: '2027',
    ringkasan: '',
    masuk_ruang_lingkup: true,
    target_modul: ['ruang-lingkup', 'konteks-pemda'],
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (catFilter !== 'ALL' && item.kategori !== catFilter) return false;
      if (!q) return true;
      return (
        item.nomor.toLowerCase().includes(q) ||
        item.judul.toLowerCase().includes(q) ||
        item.ringkasan.toLowerCase().includes(q) ||
        item.tahun.includes(q)
      );
    });
  }, [items, search, catFilter]);

  const stats = useMemo(() => {
    const kebijakanCount = items.filter(
      (i) => i.kategori === 'kebijakan_risiko' || i.target_modul.includes('kebijakan')
    ).length;
    const scopeCount = items.filter((i) => i.masuk_ruang_lingkup).length;
    const rpjmdCount = items.filter((i) => i.kategori === 'rpjmd').length;
    return { total: items.length, kebijakanCount, scopeCount, rpjmdCount };
  }, [items]);

  const openCreate = () => {
    setEditing(null);
    setPendingFile(null);
    setRemoveExistingFile(false);
    setForm({
      nomor: '',
      judul: '',
      kategori: 'rpjmd',
      tahun: '2027',
      ringkasan: '',
      masuk_ruang_lingkup: true,
      target_modul: ['ruang-lingkup', 'konteks-pemda'],
    });
    setIsModalOpen(true);
  };

  const openEdit = (item: LegalBasisItem) => {
    setEditing(item);
    setPendingFile(null);
    setRemoveExistingFile(false);
    setForm({
      nomor: item.nomor,
      judul: item.judul,
      kategori: item.kategori,
      tahun: item.tahun,
      ringkasan: item.ringkasan,
      masuk_ruang_lingkup: item.masuk_ruang_lingkup,
      target_modul: [...item.target_modul],
      uploaded_file: item.uploaded_file,
    });
    setIsModalOpen(true);
  };

  const handleQuickRowUploadTrigger = (item: LegalBasisItem) => {
    targetUploadItemRef.current = item;
    rowFileInputRef.current?.click();
  };

  const handleQuickRowFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetItem = targetUploadItemRef.current;
    e.target.value = '';
    if (!file || !targetItem) return;
    try {
      setUploadingRowId(targetItem.id);
      const meta = await saveDocumentFile(targetItem.id, file);
      onChange(
        items.map((i) =>
          i.id === targetItem.id ? { ...i, uploaded_file: meta } : i
        )
      );
      onNotify(`Dokumen "${file.name}" berhasil diunggah untuk ${targetItem.nomor}.`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal mengunggah berkas dokumen.'
      );
    } finally {
      setUploadingRowId(null);
      targetUploadItemRef.current = null;
    }
  };

  const handleDownloadAttached = async (item: LegalBasisItem) => {
    const doc = await getDocumentFile(item.id);
    if (!doc) {
      onNotify('Berkas dokumen tidak ditemukan di penyimpanan browser. Silakan unggah ulang.');
      return;
    }
    triggerDownloadStoredDocument(doc);
  };

  const handleCategoryChange = (nextCat: LegalBasisCategory) => {
    const preset = DEFAULT_MODULES_BY_CATEGORY[nextCat];
    setForm((prev) => ({
      ...prev,
      kategori: nextCat,
      masuk_ruang_lingkup: preset.ruangLingkup,
      target_modul: [...preset.modules],
    }));
  };

  const toggleTargetModule = (sheetId: SheetId) => {
    setForm((prev) => {
      const exists = prev.target_modul.includes(sheetId);
      const nextModules = exists
        ? prev.target_modul.filter((m) => m !== sheetId)
        : [...prev.target_modul, sheetId];
      return {
        ...prev,
        target_modul: nextModules,
        masuk_ruang_lingkup:
          sheetId === 'ruang-lingkup' ? !exists : prev.masuk_ruang_lingkup,
      };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nomor.trim() || !form.judul.trim()) return;

    const syncedTargets = form.masuk_ruang_lingkup
      ? Array.from(new Set<SheetId>([...form.target_modul, 'ruang-lingkup']))
      : form.target_modul.filter((m) => m !== 'ruang-lingkup');

    const recordId = editing ? editing.id : generateId('lb');
    let nextUploadedFile = editing?.uploaded_file;

    try {
      if (pendingFile) {
        setUploadingRowId(recordId);
        nextUploadedFile = await saveDocumentFile(recordId, pendingFile);
      } else if (removeExistingFile && editing) {
        await deleteDocumentFile(recordId);
        nextUploadedFile = undefined;
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan berkas unggahan.');
      return;
    } finally {
      setUploadingRowId(null);
    }

    const payload: Omit<LegalBasisItem, 'id'> = {
      ...form,
      nomor: form.nomor.trim(),
      judul: form.judul.trim(),
      tahun: form.tahun.trim(),
      ringkasan: form.ringkasan.trim(),
      target_modul: syncedTargets,
      uploaded_file: nextUploadedFile,
    };

    if (editing) {
      onChange(items.map((i) => (i.id === editing.id ? { ...payload, id: editing.id } : i)));
      onNotify('Dasar Hukum diperbarui dan otomatis tersinkron ke seluruh modul terkait.');
    } else {
      onChange([...items, { ...payload, id: recordId }]);
      onNotify('Dasar Hukum baru ditambahkan dan otomatis terhubung ke modul terkait.');
    }
    setPendingFile(null);
    setRemoveExistingFile(false);
    setIsModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Hidden quick row file upload input */}
      <input
        ref={rowFileInputRef}
        type="file"
        accept=".pdf,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg"
        className="hidden"
        onChange={handleQuickRowFileSelected}
      />

      {/* Header & Summary */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0F2942]">
              <Scale className="h-4 w-4" />
              <span>Master Referensi Regulasi & Dokumen Perencanaan</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900">Dasar Hukum</h1>
            <p className="max-w-3xl text-xs leading-relaxed text-slate-600">
              Pusat data regulasi dan dokumen perencanaan OPD. Perubahan di sini otomatis memperbarui sumber data pada{' '}
              <button
                type="button"
                onClick={() => onNavigate('ruang-lingkup')}
                className="font-semibold text-[#0F2942] hover:underline"
              >
                0. Ruang Lingkup
              </button>
              , acuan RPJMD pada{' '}
              <button
                type="button"
                onClick={() => onNavigate('konteks-pemda')}
                className="font-semibold text-[#0F2942] hover:underline"
              >
                0. Konteks Strategis Pemda
              </button>
              , panel kebijakan di Dashboard, serta rujukan Renstra/Renja/DPA pada modul 1.1–2.4.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  ['Nomor Dokumen', 'Judul', 'Kategori', 'Tahun', 'Masuk Ruang Lingkup', 'Modul Terkait', 'Ringkasan'],
                  filtered.map((i) => [
                    i.nomor,
                    i.judul,
                    LEGAL_CATEGORY_LABELS[i.kategori],
                    i.tahun,
                    i.masuk_ruang_lingkup ? 'Ya' : 'Tidak',
                    i.target_modul.join('; '),
                    i.ringkasan,
                  ]),
                  'Master_Dasar_Hukum_Dinsos_PPPA.csv'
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
              Tambah Dasar Hukum
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
          <div>
            <div className="text-[11px] text-slate-500">Total Dokumen</div>
            <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900">
              {stats.total}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Masuk 0. Ruang Lingkup</div>
            <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#0F2942]">
              {stats.scopeCount}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Acuan RPJMD (0. Pemda)</div>
            <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900">
              {stats.rpjmdCount}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Pedoman Kebijakan Risiko</div>
            <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900">
              {stats.kebijakanCount}
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor PERBUP, Perda, Renstra, DPA..."
              className="w-72 rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-800 focus:border-[#0F2942] focus:outline-none"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as 'ALL' | LegalBasisCategory)}
            aria-label="Filter kategori dasar hukum"
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-[#0F2942] focus:outline-none"
          >
            <option value="ALL">Semua Kategori Dokumen</option>
            {(Object.keys(LEGAL_CATEGORY_LABELS) as LegalBasisCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {LEGAL_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                <th className="w-10 px-3 py-3 text-center">No</th>
                <th className="w-52 px-3 py-3">Nomor & Tahun</th>
                <th className="w-72 px-3 py-3">Judul & Ringkasan Dokumen</th>
                <th className="w-40 px-3 py-3">Kategori</th>
                <th className="w-52 px-3 py-3">Berkas Dokumen</th>
                <th className="w-28 px-3 py-3 text-center">0. Ruang Lingkup</th>
                <th className="px-3 py-3">Modul yang Otomatis Merujuk</th>
                <th className="w-24 px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Tidak ada dokumen dasar hukum yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filtered.map((item, idx) => (
                  <tr key={item.id} className="align-top hover:bg-slate-50/70">
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-mono font-semibold text-[#0F2942]">{item.nomor}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">Tahun {item.tahun || '—'}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-slate-900">{item.judul}</div>
                      {item.ringkasan && (
                        <p className="mt-1 leading-relaxed text-slate-600">{item.ringkasan}</p>
                      )}
                    </td>
                    <td className="px-3 py-3 font-medium text-slate-700">
                      {LEGAL_CATEGORY_LABELS[item.kategori]}
                    </td>
                    <td className="px-3 py-3">
                      {item.uploaded_file ? (
                        <div className="space-y-1">
                          <button
                            type="button"
                            onClick={() => handleDownloadAttached(item)}
                            className="inline-flex max-w-[190px] items-center gap-1.5 text-left font-medium text-indigo-700 hover:underline"
                            title={`Unduh ${item.uploaded_file.name}`}
                          >
                            <FileText className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{item.uploaded_file.name}</span>
                          </button>
                          <div className="flex items-center gap-2 text-[11px] text-slate-500">
                            <span className="font-mono">{formatFileSize(item.uploaded_file.size)}</span>
                            <span>·</span>
                            <button
                              type="button"
                              onClick={() => handleQuickRowUploadTrigger(item)}
                              className="font-medium text-slate-700 hover:text-indigo-700 hover:underline"
                            >
                              Ganti
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={uploadingRowId === item.id}
                          onClick={() => handleQuickRowUploadTrigger(item)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 whitespace-nowrap disabled:opacity-50"
                        >
                          <FileUp className="h-3.5 w-3.5" />
                          {uploadingRowId === item.id ? 'Mengunggah...' : 'Unggah File'}
                        </button>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center">
                      {item.masuk_ruang_lingkup ? (
                        <span className="font-semibold text-emerald-700">Otomatis Masuk</span>
                      ) : (
                        <span className="text-slate-400">Tidak</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-slate-600">
                      {item.target_modul.length === 0 ? (
                        <span className="italic text-slate-400">Belum ditautkan</span>
                      ) : (
                        <div className="flex flex-wrap gap-x-2 gap-y-1">
                          {item.target_modul.map((modId, mIdx) => {
                            const meta = TARGET_MODULE_OPTIONS.find((m) => m.id === modId);
                            return (
                              <React.Fragment key={modId}>
                                {mIdx > 0 && <span className="text-slate-300">/</span>}
                                <button
                                  type="button"
                                  onClick={() => onNavigate(modId)}
                                  className="text-left font-medium text-[#0F2942] hover:underline"
                                >
                                  {meta?.label ?? modId}
                                </button>
                              </React.Fragment>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          title="Edit Dasar Hukum"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                          title="Hapus Dasar Hukum"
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
      </div>

      {/* Add / Edit Modal */}
      <Modal
        open={isModalOpen}
        title={editing ? 'Edit Dokumen Dasar Hukum' : 'Tambah Dokumen Dasar Hukum'}
        subtitle="Pilih kategori dan modul tujuan agar dokumen otomatis dirujuk pada menu terkait."
        onClose={() => setIsModalOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Nomor / Nama Singkat Dokumen <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                value={form.nomor}
                onChange={(e) => setForm({ ...form, nomor: e.target.value })}
                placeholder="Contoh: Perda Kab. Blora No. 3 Tahun 2025"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Tahun</label>
              <input
                type="text"
                maxLength={9}
                value={form.tahun}
                onChange={(e) => setForm({ ...form, tahun: e.target.value })}
                placeholder="2025"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Judul Lengkap Regulasi / Dokumen <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              value={form.judul}
              onChange={(e) => setForm({ ...form, judul: e.target.value })}
              placeholder="Contoh: RPJMD Kabupaten Blora Tahun 2025–2029"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Kategori Dokumen</label>
              <select
                value={form.kategori}
                onChange={(e) => handleCategoryChange(e.target.value as LegalBasisCategory)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                {(Object.keys(LEGAL_CATEGORY_LABELS) as LegalBasisCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {LEGAL_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end pb-1.5">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.masuk_ruang_lingkup}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setForm((prev) => ({
                      ...prev,
                      masuk_ruang_lingkup: checked,
                      target_modul: checked
                        ? Array.from(new Set<SheetId>([...prev.target_modul, 'ruang-lingkup']))
                        : prev.target_modul.filter((m) => m !== 'ruang-lingkup'),
                    }));
                  }}
                  className="h-4 w-4 rounded border-slate-300 accent-[#0F2942]"
                />
                Otomatis tampil di 0. Ruang Lingkup
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Ringkasan / Ruang Lingkup Acuan</label>
            <textarea
              rows={2}
              value={form.ringkasan}
              onChange={(e) => setForm({ ...form, ringkasan: e.target.value })}
              placeholder="Ringkasan fungsi regulasi/dokumen pada manajemen risiko..."
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Unggah Berkas Dokumen (PDF, Excel .xlsx, CSV, TXT, atau Gambar — maks. 15 MB)
            </label>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Dokumen RPJMD atau RENSTRA yang diunggah di sini dapat langsung dibaca otomatis oleh AI pada halaman 0. Konteks Pemda dan 1.1 Penetapan Konteks Strategis.
            </p>
            <div className="mt-2 rounded-xl border border-dashed border-indigo-200 bg-indigo-50/40 p-3">
              {pendingFile ? (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2 font-medium text-indigo-800">
                    <FileText className="h-4 w-4 shrink-0" />
                    <span className="truncate">{pendingFile.name}</span>
                    <span className="shrink-0 font-mono text-[11px] text-slate-500">
                      ({formatFileSize(pendingFile.size)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingFile(null)}
                    className="rounded p-1 text-slate-500 hover:bg-white hover:text-red-700"
                    aria-label="Batalkan pilihan file"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : editing?.uploaded_file && !removeExistingFile ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2 font-medium text-slate-800">
                    <FileText className="h-4 w-4 shrink-0 text-indigo-600" />
                    <span className="truncate">{editing.uploaded_file.name}</span>
                    <span className="shrink-0 font-mono text-[11px] text-slate-500">
                      ({formatFileSize(editing.uploaded_file.size)})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="cursor-pointer font-semibold text-indigo-700 hover:underline">
                      Ganti File
                      <input
                        type="file"
                        accept=".pdf,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            setPendingFile(f);
                            setRemoveExistingFile(false);
                          }
                        }}
                      />
                    </label>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setRemoveExistingFile(true)}
                      className="font-medium text-red-600 hover:underline"
                    >
                      Hapus File
                    </button>
                  </div>
                </div>
              ) : (
                <label className="flex cursor-pointer items-center justify-center gap-2 py-2 text-xs font-semibold text-indigo-700 hover:text-indigo-900">
                  <FileUp className="h-4 w-4" />
                  <span>Pilih Berkas Dokumen untuk Diunggah</span>
                  <input
                    type="file"
                    accept=".pdf,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setPendingFile(f);
                        setRemoveExistingFile(false);
                      }
                    }}
                  />
                </label>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Modul yang Otomatis Merujuk Dokumen Ini
            </label>
            <div className="mt-2 grid grid-cols-1 gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
              {TARGET_MODULE_OPTIONS.map((mod) => {
                const checked = form.target_modul.includes(mod.id);
                return (
                  <label
                    key={mod.id}
                    className="flex cursor-pointer items-center gap-2 text-xs text-slate-700"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTargetModule(mod.id)}
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-[#0F2942]"
                    />
                    <span>{mod.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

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
              disabled={Boolean(uploadingRowId)}
              className={`btn-glow px-5 py-2 text-xs ${uploadingRowId ? 'btn-loading-shimmer' : ''}`}
            >
              Simpan Dasar Hukum
            </button>
          </div>
        </form>
      </Modal>

      <ProcessingOverlay
        open={Boolean(uploadingRowId)}
        kind="upload"
        title="Mengunggah & Menyimpan Dokumen Dasar Hukum"
        subtitle="Memvalidasi format berkas dan menyimpan dokumen agar siap dibaca oleh AI pada modul terkait."
        steps={[
          'Memeriksa format & batas ukuran berkas dokumen',
          'Menyimpan berkas ke penyimpanan lokal aman browser',
          'Menyinkronkan rujukan otomatis ke 0. Ruang Lingkup, RPJMD & RENSTRA',
        ]}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Dokumen Dasar Hukum?"
        message={`Dokumen "${deleteTarget?.nomor ?? ''} — ${deleteTarget?.judul ?? ''}" akan dihapus dari Master Dasar Hukum dan rujukan otomatis pada modul terkait.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            void deleteDocumentFile(deleteTarget.id);
            onChange(items.filter((i) => i.id !== deleteTarget.id));
            onNotify('Dokumen Dasar Hukum dihapus.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
