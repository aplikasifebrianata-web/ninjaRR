import React, { useMemo, useState } from 'react';
import {
  ActivitySubActivity,
  MatrixMode,
  OperationalRisk,
  ProgramBudget,
  RiskCategory,
} from '../../types/risk';
import {
  CAUSE_SOURCES,
  CAUSE_TYPES,
  clampScale,
  computeRiskScore,
  CONTROLABILITY_OPTIONS,
  formatNumber,
  formatRupiah,
  generateId,
  getMaxScale,
  IMPACT_TYPES,
  RISK_CATEGORIES,
} from '../../utils/riskLogic';
import { exportRowsToCsv } from '../../utils/storageAndCsv';
import { RiskBadge } from '../ui/RiskBadge';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { PaginationBar } from '../ui/PaginationBar';
import { Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';

interface OperationalContextViewProps {
  programBudgets: ProgramBudget[];
  activities: ActivitySubActivity[];
  onChangeProgramBudgets: (next: ProgramBudget[]) => void;
  onChangeActivities: (next: ActivitySubActivity[]) => void;
  onNotify: (msg: string) => void;
}

export const OperationalContextView: React.FC<OperationalContextViewProps> = ({
  programBudgets,
  activities,
  onChangeProgramBudgets,
  onChangeActivities,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'program' | 'kegiatan'>('program');
  const [search, setSearch] = useState('');

  // Program Budget modal state
  const [editingProg, setEditingProg] = useState<ProgramBudget | null>(null);
  const [progModalOpen, setProgModalOpen] = useState(false);
  const [deleteProg, setDeleteProg] = useState<ProgramBudget | null>(null);
  const [progForm, setProgForm] = useState<Omit<ProgramBudget, 'id'>>({
    program: '',
    indikator_program: '',
    target_program: 100,
    satuan_target_program: '%',
    anggaran_program: 0,
    total_anggaran_belanja: 0,
    anggaran_program_perubahan: null,
    total_anggaran_belanja_perubahan: null,
  });

  // Activity modal state
  const [editingAct, setEditingAct] = useState<ActivitySubActivity | null>(null);
  const [actModalOpen, setActModalOpen] = useState(false);
  const [deleteAct, setDeleteAct] = useState<ActivitySubActivity | null>(null);
  const [actForm, setActForm] = useState<Omit<ActivitySubActivity, 'id'>>({
    program: programBudgets[0]?.program ?? '',
    kegiatan: '',
    sub_kegiatan: '',
    indikator: '',
    target: 100,
    satuan: '%',
  });

  const filteredPrograms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return programBudgets.filter(
      (p) =>
        !q ||
        p.program.toLowerCase().includes(q) ||
        p.indikator_program.toLowerCase().includes(q)
    );
  }, [programBudgets, search]);

  const filteredActivities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities.filter(
      (a) =>
        !q ||
        a.program.toLowerCase().includes(q) ||
        a.kegiatan.toLowerCase().includes(q) ||
        a.sub_kegiatan.toLowerCase().includes(q) ||
        a.indikator.toLowerCase().includes(q)
    );
  }, [activities, search]);

  const openCreateProg = () => {
    setEditingProg(null);
    const defaultTotal = programBudgets[0]?.total_anggaran_belanja ?? 11850000000;
    setProgForm({
      program: '',
      indikator_program: '',
      target_program: 100,
      satuan_target_program: '%',
      anggaran_program: 0,
      total_anggaran_belanja: defaultTotal,
      anggaran_program_perubahan: null,
      total_anggaran_belanja_perubahan: null,
    });
    setProgModalOpen(true);
  };

  const openEditProg = (item: ProgramBudget) => {
    setEditingProg(item);
    setProgForm({
      program: item.program,
      indikator_program: item.indikator_program,
      target_program: item.target_program,
      satuan_target_program: item.satuan_target_program,
      anggaran_program: item.anggaran_program,
      total_anggaran_belanja: item.total_anggaran_belanja,
      anggaran_program_perubahan: item.anggaran_program_perubahan,
      total_anggaran_belanja_perubahan: item.total_anggaran_belanja_perubahan,
    });
    setProgModalOpen(true);
  };

  const saveProg = (e: React.FormEvent) => {
    e.preventDefault();
    if (!progForm.program.trim()) return;
    if (editingProg) {
      onChangeProgramBudgets(
        programBudgets.map((p) => (p.id === editingProg.id ? { ...progForm, id: editingProg.id } : p))
      );
      onNotify('Data Program & Anggaran diperbarui.');
    } else {
      onChangeProgramBudgets([...programBudgets, { ...progForm, id: generateId('pb') }]);
      onNotify('Program & Anggaran baru ditambahkan.');
    }
    setProgModalOpen(false);
  };

  const openCreateAct = () => {
    setEditingAct(null);
    setActForm({
      program: programBudgets[0]?.program ?? '',
      kegiatan: '',
      sub_kegiatan: '',
      indikator: '',
      target: 100,
      satuan: '%',
    });
    setActModalOpen(true);
  };

  const openEditAct = (item: ActivitySubActivity) => {
    setEditingAct(item);
    setActForm({
      program: item.program,
      kegiatan: item.kegiatan,
      sub_kegiatan: item.sub_kegiatan,
      indikator: item.indikator,
      target: item.target,
      satuan: item.satuan,
    });
    setActModalOpen(true);
  };

  const saveAct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!actForm.program.trim() || !actForm.kegiatan.trim() || !actForm.sub_kegiatan.trim()) return;
    if (editingAct) {
      onChangeActivities(
        activities.map((a) => (a.id === editingAct.id ? { ...actForm, id: editingAct.id } : a))
      );
      onNotify('Data Kegiatan & Sub Kegiatan diperbarui.');
    } else {
      onChangeActivities([...activities, { ...actForm, id: generateId('act') }]);
      onNotify('Kegiatan & Sub Kegiatan baru ditambahkan (tersedia di dropdown berjenjang 2.2).');
    }
    setActModalOpen(false);
  };

  const totalPaguProgram = programBudgets.reduce((sum, p) => sum + (p.anggaran_program || 0), 0);

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900">2.1 Penetapan Konteks Operasional</h1>
            <p className="text-xs text-slate-500">
              Struktur Program, Anggaran DPA, Kegiatan, dan Sub Kegiatan sebagai sumber dropdown berjenjang pada modul 2.2.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab('program')}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'program' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tab A · Program & Anggaran ({programBudgets.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('kegiatan')}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'kegiatan' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tab B · Kegiatan & Sub Kegiatan ({activities.length})
              </button>
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={activeTab === 'program' ? 'Cari program / indikator...' : 'Cari program, kegiatan, sub kegiatan...'}
                className="w-64 rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-800 focus:border-[#0F2942] focus:outline-none"
              />
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              Akumulasi Anggaran Program: <strong className="font-mono text-slate-800">{formatRupiah(totalPaguProgram)}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (activeTab === 'program') {
                  exportRowsToCsv(
                    [
                      'Program',
                      'Indikator Program',
                      'Target',
                      'Satuan Target Program',
                      'Anggaran Program',
                      'Total Anggaran Belanja',
                      'Anggaran Program Perubahan',
                      'Total Anggaran Belanja Perubahan',
                    ],
                    filteredPrograms.map((p) => [
                      p.program,
                      p.indikator_program,
                      p.target_program,
                      p.satuan_target_program,
                      p.anggaran_program,
                      p.total_anggaran_belanja,
                      p.anggaran_program_perubahan ?? '',
                      p.total_anggaran_belanja_perubahan ?? '',
                    ]),
                    '2_1_Program_Anggaran.csv'
                  );
                } else {
                  exportRowsToCsv(
                    ['Program', 'Kegiatan', 'Sub Kegiatan', 'Indikator', 'Target', 'Satuan'],
                    filteredActivities.map((a) => [
                      a.program,
                      a.kegiatan,
                      a.sub_kegiatan,
                      a.indikator,
                      a.target,
                      a.satuan,
                    ]),
                    '2_1_Kegiatan_SubKegiatan.csv'
                  );
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={activeTab === 'program' ? openCreateProg : openCreateAct}
              className="btn-glow inline-flex items-center gap-1.5 px-4 py-2 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              {activeTab === 'program' ? 'Tambah Program' : 'Tambah Sub Kegiatan'}
            </button>
          </div>
        </div>
      </div>

      {activeTab === 'program' ? (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1160px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                  <th className="w-10 px-3 py-3 text-center">No</th>
                  <th className="px-3 py-3">Program</th>
                  <th className="px-3 py-3">Indikator Program</th>
                  <th className="w-24 px-3 py-3 text-right">Target</th>
                  <th className="w-24 px-3 py-3">Satuan</th>
                  <th className="w-36 px-3 py-3 text-right">Anggaran Program</th>
                  <th className="w-36 px-3 py-3 text-right">Total Belanja OPD</th>
                  <th className="w-36 px-3 py-3 text-right">Anggaran Perubahan</th>
                  <th className="w-24 px-3 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPrograms.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                      Belum ada data program & anggaran.
                    </td>
                  </tr>
                ) : (
                  filteredPrograms.map((p, idx) => (
                    <tr key={p.id} className="align-top hover:bg-slate-50/70">
                      <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-500">{idx + 1}</td>
                      <td className="px-3 py-3 font-semibold text-slate-900">{p.program}</td>
                      <td className="px-3 py-3 text-slate-700">{p.indikator_program}</td>
                      <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatNumber(p.target_program)}
                      </td>
                      <td className="px-3 py-3 text-slate-600">{p.satuan_target_program}</td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-900">
                        {formatRupiah(p.anggaran_program)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600">
                        {formatRupiah(p.total_anggaran_belanja)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                        {formatRupiah(p.anggaran_program_perubahan)}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditProg(p)}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            title="Edit"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteProg(p)}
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
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                  <th className="w-10 px-3 py-3 text-center">No</th>
                  <th className="px-3 py-3">Program</th>
                  <th className="px-3 py-3">Kegiatan</th>
                  <th className="px-3 py-3">Sub Kegiatan</th>
                  <th className="px-3 py-3">Indikator</th>
                  <th className="w-24 px-3 py-3 text-right">Target</th>
                  <th className="w-24 px-3 py-3">Satuan</th>
                  <th className="w-24 px-3 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredActivities.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                      Belum ada data kegiatan & sub kegiatan.
                    </td>
                  </tr>
                ) : (
                  filteredActivities.map((a, idx) => (
                    <tr key={a.id} className="align-top hover:bg-slate-50/70">
                      <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-500">{idx + 1}</td>
                      <td className="px-3 py-3 font-medium text-slate-900">{a.program}</td>
                      <td className="px-3 py-3 text-slate-800">{a.kegiatan}</td>
                      <td className="px-3 py-3 text-slate-800">{a.sub_kegiatan}</td>
                      <td className="px-3 py-3 text-slate-600">{a.indikator}</td>
                      <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatNumber(a.target)}
                      </td>
                      <td className="px-3 py-3 text-slate-600">{a.satuan}</td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditAct(a)}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            title="Edit"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteAct(a)}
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
        </div>
      )}

      {/* Modal Program & Anggaran */}
      <Modal
        open={progModalOpen}
        title={editingProg ? 'Edit Program & Anggaran (2.1 Tab A)' : 'Tambah Program & Anggaran (2.1 Tab A)'}
        onClose={() => setProgModalOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={saveProg} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Nama Program *</label>
            <input
              type="text"
              required
              value={progForm.program}
              onChange={(e) => setProgForm({ ...progForm, program: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Indikator Program *</label>
            <textarea
              rows={2}
              required
              value={progForm.indikator_program}
              onChange={(e) => setProgForm({ ...progForm, indikator_program: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Target Program</label>
              <input
                type="number"
                step="any"
                required
                value={progForm.target_program}
                onChange={(e) => setProgForm({ ...progForm, target_program: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Satuan Target</label>
              <input
                type="text"
                required
                value={progForm.satuan_target_program}
                onChange={(e) => setProgForm({ ...progForm, satuan_target_program: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Anggaran Program (Rp)</label>
              <input
                type="number"
                min={0}
                required
                value={progForm.anggaran_program}
                onChange={(e) => setProgForm({ ...progForm, anggaran_program: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Total Anggaran Belanja OPD (Rp)</label>
              <input
                type="number"
                min={0}
                required
                value={progForm.total_anggaran_belanja}
                onChange={(e) => setProgForm({ ...progForm, total_anggaran_belanja: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Anggaran Program Perubahan (Opsional)</label>
              <input
                type="number"
                min={0}
                value={progForm.anggaran_program_perubahan ?? ''}
                onChange={(e) =>
                  setProgForm({
                    ...progForm,
                    anggaran_program_perubahan: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Total Belanja Perubahan (Opsional)</label>
              <input
                type="number"
                min={0}
                value={progForm.total_anggaran_belanja_perubahan ?? ''}
                onChange={(e) =>
                  setProgForm({
                    ...progForm,
                    total_anggaran_belanja_perubahan: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setProgModalOpen(false)}
              className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="btn-glow px-5 py-2 text-xs"
            >
              Simpan Program
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Kegiatan & Sub Kegiatan */}
      <Modal
        open={actModalOpen}
        title={editingAct ? 'Edit Kegiatan & Sub Kegiatan (2.1 Tab B)' : 'Tambah Kegiatan & Sub Kegiatan (2.1 Tab B)'}
        onClose={() => setActModalOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={saveAct} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Program *</label>
            <select
              required
              value={actForm.program}
              onChange={(e) => setActForm({ ...actForm, program: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">-- Pilih Program --</option>
              {programBudgets.map((p) => (
                <option key={p.id} value={p.program}>
                  {p.program}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Kegiatan *</label>
            <textarea
              rows={2}
              required
              value={actForm.kegiatan}
              onChange={(e) => setActForm({ ...actForm, kegiatan: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Sub Kegiatan *</label>
            <textarea
              rows={2}
              required
              value={actForm.sub_kegiatan}
              onChange={(e) => setActForm({ ...actForm, sub_kegiatan: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Indikator Sub Kegiatan *</label>
            <textarea
              rows={2}
              required
              value={actForm.indikator}
              onChange={(e) => setActForm({ ...actForm, indikator: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Target</label>
              <input
                type="number"
                step="any"
                required
                value={actForm.target}
                onChange={(e) => setActForm({ ...actForm, target: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Satuan</label>
              <input
                type="text"
                required
                value={actForm.satuan}
                onChange={(e) => setActForm({ ...actForm, satuan: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setActModalOpen(false)}
              className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="btn-glow px-5 py-2 text-xs"
            >
              Simpan Sub Kegiatan
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteProg)}
        title="Hapus Program?"
        message={`Program "${deleteProg?.program ?? ''}" akan dihapus dari konteks operasional.`}
        onCancel={() => setDeleteProg(null)}
        onConfirm={() => {
          if (deleteProg) {
            onChangeProgramBudgets(programBudgets.filter((p) => p.id !== deleteProg.id));
            onNotify('Program dihapus.');
          }
          setDeleteProg(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteAct)}
        title="Hapus Sub Kegiatan?"
        message={`Sub kegiatan "${deleteAct?.sub_kegiatan ?? ''}" akan dihapus.`}
        onCancel={() => setDeleteAct(null)}
        onConfirm={() => {
          if (deleteAct) {
            onChangeActivities(activities.filter((a) => a.id !== deleteAct.id));
            onNotify('Sub kegiatan dihapus.');
          }
          setDeleteAct(null);
        }}
      />
    </div>
  );
};

interface OperationalRiskViewProps {
  risks: OperationalRisk[];
  programBudgets: ProgramBudget[];
  activities: ActivitySubActivity[];
  mode: MatrixMode;
  riskAppetite: number;
  defaultYear2Digit: string;
  onChange: (next: OperationalRisk[]) => void;
  onNotify: (msg: string) => void;
}

export const OperationalRiskView: React.FC<OperationalRiskViewProps> = ({
  risks,
  programBudgets,
  activities,
  mode,
  riskAppetite,
  defaultYear2Digit,
  onChange,
  onNotify,
}) => {
  const maxScale = getMaxScale(mode);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | 'PRIORITY' | 'NON'>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [editing, setEditing] = useState<OperationalRisk | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<OperationalRisk | null>(null);
  const [formError, setFormError] = useState('');

  const createEmptyForm = (): Omit<OperationalRisk, 'id'> => {
    const firstAct = activities[0];
    const nextNo = String(risks.length + 1).padStart(2, '0');
    return {
      no_program: 1,
      program: firstAct?.program ?? programBudgets[0]?.program ?? '',
      no_kegiatan: 1,
      kegiatan: firstAct?.kegiatan ?? '',
      no_sub_kegiatan: 1,
      sub_kegiatan: firstAct?.sub_kegiatan ?? '',
      indikator: firstAct?.indikator ?? '',
      tahapan_proses_bisnis: '',
      kode: 'ROO',
      tahun: defaultYear2Digit,
      no_risiko: nextNo,
      jenis_risiko: 'Operasional',
      uraian_risiko: '',
      pemilik_risiko: 'Kepala Bidang',
      uraian_sebab: '',
      sumber_sebab: 'Internal',
      jenis_sebab: 'Method',
      c_uc: 'Controlable',
      uraian_dampak: '',
      pihak_terkena: '',
      jenis_dampak: 'Pelayanan Publik',
      skala_dampak: 3,
      ket_dampak: '',
      skala_kemungkinan: 2,
      ket_kemungkinan: '',
    };
  };

  const [form, setForm] = useState<Omit<OperationalRisk, 'id'>>(createEmptyForm);

  // Cascading options from 2.1
  const programOptions = useMemo(() => {
    const set = new Set<string>();
    programBudgets.forEach((p) => set.add(p.program));
    activities.forEach((a) => set.add(a.program));
    return Array.from(set);
  }, [programBudgets, activities]);

  const kegiatanOptions = useMemo(() => {
    const set = new Set<string>();
    activities
      .filter((a) => !form.program || a.program === form.program)
      .forEach((a) => set.add(a.kegiatan));
    return Array.from(set);
  }, [activities, form.program]);

  const subKegiatanOptions = useMemo(() => {
    return activities.filter(
      (a) =>
        (!form.program || a.program === form.program) &&
        (!form.kegiatan || a.kegiatan === form.kegiatan)
    );
  }, [activities, form.program, form.kegiatan]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return risks.filter((r) => {
      const score = computeRiskScore(r.skala_dampak, r.skala_kemungkinan, mode);
      const isPrio = score >= riskAppetite;
      if (priorityFilter === 'PRIORITY' && !isPrio) return false;
      if (priorityFilter === 'NON' && isPrio) return false;
      if (categoryFilter !== 'ALL' && r.jenis_risiko !== categoryFilter) return false;
      if (!q) return true;
      return (
        `${r.kode}.${r.tahun}.${r.no_risiko}`.toLowerCase().includes(q) ||
        r.program.toLowerCase().includes(q) ||
        r.sub_kegiatan.toLowerCase().includes(q) ||
        r.uraian_risiko.toLowerCase().includes(q) ||
        r.pemilik_risiko.toLowerCase().includes(q)
      );
    });
  }, [risks, search, categoryFilter, priorityFilter, mode, riskAppetite]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const openCreate = () => {
    setEditing(null);
    setFormError('');
    setForm(createEmptyForm());
    setIsModalOpen(true);
  };

  const openEdit = (item: OperationalRisk) => {
    setEditing(item);
    setFormError('');
    setForm({
      no_program: item.no_program,
      program: item.program,
      no_kegiatan: item.no_kegiatan,
      kegiatan: item.kegiatan,
      no_sub_kegiatan: item.no_sub_kegiatan,
      sub_kegiatan: item.sub_kegiatan,
      indikator: item.indikator,
      tahapan_proses_bisnis: item.tahapan_proses_bisnis,
      kode: item.kode,
      tahun: item.tahun,
      no_risiko: item.no_risiko,
      jenis_risiko: item.jenis_risiko,
      uraian_risiko: item.uraian_risiko,
      pemilik_risiko: item.pemilik_risiko,
      uraian_sebab: item.uraian_sebab,
      sumber_sebab: item.sumber_sebab,
      jenis_sebab: item.jenis_sebab,
      c_uc: item.c_uc,
      uraian_dampak: item.uraian_dampak,
      pihak_terkena: item.pihak_terkena,
      jenis_dampak: item.jenis_dampak,
      skala_dampak: clampScale(item.skala_dampak, mode),
      ket_dampak: item.ket_dampak,
      skala_kemungkinan: clampScale(item.skala_kemungkinan, mode),
      ket_kemungkinan: item.ket_kemungkinan,
    });
    setIsModalOpen(true);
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
    if (editing) {
      onChange(risks.map((r) => (r.id === editing.id ? { ...form, id: editing.id } : r)));
      onNotify('Risiko operasional diperbarui dan disinkronkan.');
    } else {
      onChange([...risks, { ...form, id: generateId('or') }]);
      onNotify('Risiko operasional baru ditambahkan.');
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
              2.2 Identifikasi dan Analisis Risiko Operasional
            </h1>
            <p className="text-xs text-slate-500">
              Dropdown berjenjang Program → Kegiatan → Sub Kegiatan → Indikator terhubung otomatis dari Sheet 2.1 · Ambang Prioritas ≥ {riskAppetite}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  [
                    'No Program',
                    'Program',
                    'No Kegiatan',
                    'Kegiatan',
                    'No Sub Kegiatan',
                    'Sub Kegiatan',
                    'Indikator',
                    'Tahapan Proses Bisnis',
                    'Kode',
                    'Tahun',
                    'No Risiko',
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
                  filtered.map((r) => {
                    const d = clampScale(r.skala_dampak, mode);
                    const k = clampScale(r.skala_kemungkinan, mode);
                    return [
                      r.no_program,
                      r.program,
                      r.no_kegiatan,
                      r.kegiatan,
                      r.no_sub_kegiatan,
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
                      d * k,
                    ];
                  }),
                  '2_2_Identifikasi_Risiko_Operasional.csv'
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
              Tambah Risiko Operasional
            </button>
          </div>
        </div>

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
              placeholder="Cari kode, program, sub kegiatan, risiko..."
              className="w-64 rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-800 focus:border-[#0F2942] focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter jenis risiko operasional"
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-[#0F2942] focus:outline-none"
          >
            <option value="ALL">Semua Jenis Risiko</option>
            {RISK_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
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

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1840px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                <th colSpan={3} className="border-r border-slate-200 px-3 py-2 text-center font-semibold">
                  Identitas Operasional (Program / Kegiatan / Sub Kegiatan)
                </th>
                <th colSpan={5} className="border-r border-slate-200 bg-slate-200/50 px-3 py-2 text-center font-semibold">
                  Risiko Operasional
                </th>
                <th colSpan={3} className="border-r border-slate-200 px-3 py-2 text-center font-semibold">
                  Sebab & Kontrol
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
                <th className="w-40 border-r border-slate-200 px-3 py-2">Program</th>
                <th className="w-44 border-r border-slate-200 px-3 py-2">Kegiatan & Sub Kegiatan</th>
                <th className="w-36 border-r border-slate-200 px-3 py-2">Indikator</th>
                <th className="w-40 border-r border-slate-200 px-3 py-2">Tahapan Proses Bisnis</th>
                <th className="w-28 border-r border-slate-200 px-3 py-2">Kode Risiko</th>
                <th className="w-24 border-r border-slate-200 px-3 py-2">Jenis</th>
                <th className="w-56 border-r border-slate-200 px-3 py-2">Uraian Risiko</th>
                <th className="w-36 border-r border-slate-200 px-3 py-2">Pemilik</th>
                <th className="w-48 border-r border-slate-200 px-3 py-2">Uraian Sebab</th>
                <th className="w-28 border-r border-slate-200 px-3 py-2">Sumber / Jenis</th>
                <th className="w-24 border-r border-slate-200 px-3 py-2">C / UC</th>
                <th className="w-48 border-r border-slate-200 px-3 py-2">Uraian Dampak</th>
                <th className="w-36 border-r border-slate-200 px-3 py-2">Pihak & Jenis</th>
                <th className="w-24 border-r border-slate-200 px-3 py-2 text-center">Dampak (D)</th>
                <th className="w-24 border-r border-slate-200 px-3 py-2 text-center">Kemungkinan (K)</th>
                <th className="w-36 border-r border-slate-200 px-3 py-2 text-center">Skala Risiko</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={17} className="px-4 py-10 text-center text-slate-500">
                    Tidak ada data risiko operasional yang cocok.
                  </td>
                </tr>
              ) : (
                paginated.map((r) => {
                  const d = clampScale(r.skala_dampak, mode);
                  const k = clampScale(r.skala_kemungkinan, mode);
                  const score = d * k;
                  const isPrio = score >= riskAppetite;
                  return (
                    <tr key={r.id} className="align-top hover:bg-slate-50/70">
                      <td className="border-r border-slate-100 px-3 py-3 font-medium text-slate-800">
                        <span className="font-mono text-[11px] text-slate-500">#{r.no_program} </span>
                        {r.program}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-700">
                        <div className="font-medium text-slate-800">{r.kegiatan}</div>
                        <div className="mt-1 text-[11px] text-slate-500">Sub: {r.sub_kegiatan}</div>
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-600">{r.indikator}</td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-700">{r.tahapan_proses_bisnis}</td>
                      <td className="border-r border-slate-100 px-3 py-3">
                        <div className="font-mono font-semibold text-slate-900">
                          {r.kode}.{r.tahun}.{r.no_risiko}
                        </div>
                        {isPrio && (
                          <div className="mt-1 text-[11px] font-semibold text-red-700">Prioritas RTP</div>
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
                      <td className="border-r border-slate-100 px-3 py-3 text-center font-mono text-sm font-bold tabular-nums text-slate-900">
                        {d}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-center font-mono text-sm font-bold tabular-nums text-slate-900">
                        {k}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-center">
                        <RiskBadge score={score} mode={mode} isPriority={isPrio} />
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(r)}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            title="Edit"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(r)}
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

      {/* Add / Edit Modal with Cascading Dropdowns */}
      <Modal
        open={isModalOpen}
        title={editing ? 'Edit Risiko Operasional (2.2)' : 'Tambah Risiko Operasional (2.2)'}
        subtitle={`Pilihan Program → Kegiatan → Sub Kegiatan → Indikator terhubung otomatis dari Sheet 2.1 · Skala ${mode}`}
        onClose={() => setIsModalOpen(false)}
        maxWidthClass="max-w-4xl"
      >
        <form onSubmit={handleSave} className="space-y-6">
          {formError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
              {formError}
            </div>
          )}

          {/* Group 1: Identitas Operasional (Cascading Dropdowns) */}
          <fieldset className="space-y-3 border-b border-slate-200 pb-5">
            <legend className="text-xs font-bold text-[#0F2942]">1. Identitas Operasional (Dropdown Berjenjang 2.1)</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
              <div>
                <label className="block text-xs font-semibold text-slate-700">No Prog</label>
                <input
                  type="number"
                  min={1}
                  value={form.no_program}
                  onChange={(e) => setForm({ ...form, no_program: Number(e.target.value) || 1 })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-700">Program</label>
                <select
                  required
                  value={form.program}
                  onChange={(e) => {
                    const nextProg = e.target.value;
                    const firstMatch = activities.find((a) => a.program === nextProg);
                    const progIdx = programOptions.indexOf(nextProg);
                    setForm({
                      ...form,
                      no_program: progIdx >= 0 ? progIdx + 1 : form.no_program,
                      program: nextProg,
                      kegiatan: firstMatch?.kegiatan ?? '',
                      sub_kegiatan: firstMatch?.sub_kegiatan ?? '',
                      indikator: firstMatch?.indikator ?? '',
                    });
                  }}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="">-- Pilih Program --</option>
                  {programOptions.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">No Keg</label>
                <input
                  type="number"
                  min={1}
                  value={form.no_kegiatan}
                  onChange={(e) => setForm({ ...form, no_kegiatan: Number(e.target.value) || 1 })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-700">Kegiatan</label>
                <select
                  required
                  value={form.kegiatan}
                  onChange={(e) => {
                    const nextKeg = e.target.value;
                    const firstMatch = activities.find(
                      (a) => a.program === form.program && a.kegiatan === nextKeg
                    );
                    setForm({
                      ...form,
                      kegiatan: nextKeg,
                      sub_kegiatan: firstMatch?.sub_kegiatan ?? '',
                      indikator: firstMatch?.indikator ?? '',
                    });
                  }}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="">-- Pilih Kegiatan --</option>
                  {kegiatanOptions.map((k) => (
                    <option key={k} value={k}>{k}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">No Sub</label>
                <input
                  type="number"
                  min={1}
                  value={form.no_sub_kegiatan}
                  onChange={(e) => setForm({ ...form, no_sub_kegiatan: Number(e.target.value) || 1 })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-700">Sub Kegiatan</label>
                <select
                  required
                  value={form.sub_kegiatan}
                  onChange={(e) => {
                    const nextSub = e.target.value;
                    const match = subKegiatanOptions.find((a) => a.sub_kegiatan === nextSub);
                    setForm({
                      ...form,
                      sub_kegiatan: nextSub,
                      indikator: match?.indikator ?? form.indikator,
                    });
                  }}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="">-- Pilih Sub Kegiatan --</option>
                  {subKegiatanOptions.map((a) => (
                    <option key={a.id} value={a.sub_kegiatan}>{a.sub_kegiatan}</option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-6">
                <label className="block text-xs font-semibold text-slate-700">Indikator Sub Kegiatan</label>
                <input
                  type="text"
                  required
                  value={form.indikator}
                  onChange={(e) => setForm({ ...form, indikator: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            </div>
          </fieldset>

          {/* Group 2: Risiko & Proses Bisnis */}
          <fieldset className="space-y-3 border-b border-slate-200 pb-5">
            <legend className="text-xs font-bold text-[#0F2942]">2. Identifikasi Risiko Operasional</legend>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Tahapan Proses Bisnis *</label>
              <input
                type="text"
                required
                value={form.tahapan_proses_bisnis}
                onChange={(e) => setForm({ ...form, tahapan_proses_bisnis: e.target.value })}
                placeholder="Contoh: Verifikasi lapangan & input berita acara musdes pada SIKS-NG"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>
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
                  maxLength={2}
                  required
                  value={form.tahun}
                  onChange={(e) => setForm({ ...form, tahun: e.target.value.replace(/[^0-9]/g, '').slice(0, 2) })}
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
                <label className="block text-xs font-semibold text-slate-700">Jenis Risiko</label>
                <select
                  value={form.jenis_risiko}
                  onChange={(e) => setForm({ ...form, jenis_risiko: e.target.value as RiskCategory })}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  {RISK_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 sm:col-span-4">
                <label className="block text-xs font-semibold text-slate-700">Uraian Risiko *</label>
                <textarea
                  required
                  rows={2}
                  value={form.uraian_risiko}
                  onChange={(e) => setForm({ ...form, uraian_risiko: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div className="col-span-2 sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">Pemilik Risiko</label>
                <input
                  type="text"
                  required
                  value={form.pemilik_risiko}
                  onChange={(e) => setForm({ ...form, pemilik_risiko: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            </div>
          </fieldset>

          {/* Group 3: Sebab & Kontrol */}
          <fieldset className="space-y-3 border-b border-slate-200 pb-5">
            <legend className="text-xs font-bold text-[#0F2942]">3. Sebab & Kontrol (C/UC)</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700">Uraian Sebab</label>
                <textarea
                  rows={2}
                  required
                  value={form.uraian_sebab}
                  onChange={(e) => setForm({ ...form, uraian_sebab: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Sumber Sebab</label>
                <select
                  value={form.sumber_sebab}
                  onChange={(e) => setForm({ ...form, sumber_sebab: e.target.value as OperationalRisk['sumber_sebab'] })}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  {CAUSE_SOURCES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Jenis Sebab</label>
                <select
                  value={form.jenis_sebab}
                  onChange={(e) => setForm({ ...form, jenis_sebab: e.target.value as OperationalRisk['jenis_sebab'] })}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  {CAUSE_TYPES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">C / UC</label>
                <select
                  value={form.c_uc}
                  onChange={(e) => setForm({ ...form, c_uc: e.target.value as OperationalRisk['c_uc'] })}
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
            <legend className="text-xs font-bold text-[#0F2942]">4. Dampak Risiko</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">Uraian Dampak</label>
                <textarea
                  rows={2}
                  required
                  value={form.uraian_dampak}
                  onChange={(e) => setForm({ ...form, uraian_dampak: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Pihak yang Terkena</label>
                <input
                  type="text"
                  required
                  value={form.pihak_terkena}
                  onChange={(e) => setForm({ ...form, pihak_terkena: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Jenis Dampak</label>
                <select
                  value={form.jenis_dampak}
                  onChange={(e) => setForm({ ...form, jenis_dampak: e.target.value as OperationalRisk['jenis_dampak'] })}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  {IMPACT_TYPES.map((i) => (
                    <option key={i} value={i}>{i}</option>
                  ))}
                </select>
              </div>
            </div>
          </fieldset>

          {/* Group 5: Analisis */}
          <fieldset className="space-y-3">
            <legend className="text-xs font-bold text-[#0F2942]">
              5. Analisis Risiko (Mode {mode}: Skala 1–{maxScale})
            </legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">Skala Dampak (1–{maxScale})</label>
                <input
                  type="number"
                  min={1}
                  max={maxScale}
                  required
                  value={form.skala_dampak}
                  onChange={(e) => setForm({ ...form, skala_dampak: Number(e.target.value) })}
                  className="w-28 rounded-md border border-slate-300 px-3 py-1.5 font-mono text-sm font-semibold"
                />
                <textarea
                  rows={2}
                  placeholder="Keterangan / bukti pendukung dampak..."
                  value={form.ket_dampak}
                  onChange={(e) => setForm({ ...form, ket_dampak: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">Skala Kemungkinan (1–{maxScale})</label>
                <input
                  type="number"
                  min={1}
                  max={maxScale}
                  required
                  value={form.skala_kemungkinan}
                  onChange={(e) => setForm({ ...form, skala_kemungkinan: Number(e.target.value) })}
                  className="w-28 rounded-md border border-slate-300 px-3 py-1.5 font-mono text-sm font-semibold"
                />
                <textarea
                  rows={2}
                  placeholder="Keterangan / data pendukung kemungkinan..."
                  value={form.ket_kemungkinan}
                  onChange={(e) => setForm({ ...form, ket_kemungkinan: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 px-4 py-3">
              <span className="text-xs text-slate-600">Skor Risiko Otomatis:</span>
              <div className="flex items-center gap-3">
                <RiskBadge score={liveScore} mode={mode} isPriority={liveScore >= riskAppetite} />
                <span className="text-xs font-medium text-slate-700">
                  {liveScore >= riskAppetite ? 'Masuk Risiko Prioritas (Sheet 2.3 & Helper)' : 'Di bawah Risk Appetite'}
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
              Simpan Risiko Operasional
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Risiko Operasional?"
        message={`Risiko ${deleteTarget ? `${deleteTarget.kode}.${deleteTarget.tahun}.${deleteTarget.no_risiko}` : ''} akan dihapus.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onChange(risks.filter((r) => r.id !== deleteTarget.id));
            onNotify('Risiko operasional dihapus.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
