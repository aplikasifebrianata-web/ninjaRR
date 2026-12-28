import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RiskAppData, SheetId } from '../../types/risk';
import { computeRiskScore } from '../../utils/riskLogic';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Compass,
  Database,
  Download,
  FileSpreadsheet,
  FolderKanban,
  Landmark,
  Layers,
  LayoutDashboard,
  Loader2,
  Menu,
  Radio,
  RotateCcw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Target,
  Upload,
  X,
} from 'lucide-react';

interface MegaItem {
  id: SheetId;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  count?: number | null;
}

interface TopMegaNavbarProps {
  data: RiskAppData;
  activeSheet: SheetId;
  exportingXlsx: boolean;
  onNavigate: (sheet: SheetId) => void;
  onExportExcel: () => void;
  onExportJson: () => void;
  onTriggerImport: () => void;
  onOpenDatabaseSync: () => void;
  onRequestReset: () => void;
}

export const TopMegaNavbar: React.FC<TopMegaNavbarProps> = ({
  data,
  activeSheet,
  exportingXlsx,
  onNavigate,
  onExportExcel,
  onExportJson,
  onTriggerImport,
  onOpenDatabaseSync,
  onRequestReset,
}) => {
  const [megaOpen, setMegaOpen] = useState(false);
  const [dataMenuOpen, setDataMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const navContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const priorityCounts = useMemo(() => {
    const mode = data.policy.matrixMode;
    const app = data.policy.riskAppetite;
    const strat = data.strategicRisks.filter(
      (r) => computeRiskScore(r.skala_dampak, r.skala_kemungkinan, mode) >= app
    ).length;
    const ops = data.operationalRisks.filter(
      (r) => computeRiskScore(r.skala_dampak, r.skala_kemungkinan, mode) >= app
    ).length;
    return { strat, ops, total: strat + ops };
  }, [data.strategicRisks, data.operationalRisks, data.policy.matrixMode, data.policy.riskAppetite]);

  const columns: { heading: string; items: MegaItem[] }[] = useMemo(
    () => [
      {
        heading: 'A. Konteks Awal',
        items: [
          {
            id: 'ruang-lingkup',
            title: '0. Ruang Lingkup',
            description: 'Sumber data otomatis dari Dasar Hukum',
            icon: Compass,
          },
          {
            id: 'konteks-pemda',
            title: '0. Konteks Pemda',
            description: 'Referensi RPJMD Kab. Blora',
            icon: Landmark,
            count: data.pemdaContexts.length,
          },
        ],
      },
      {
        heading: 'B. Strategis (Lv. 1)',
        items: [
          {
            id: 'konteks-strategis',
            title: '1.1 Konteks Strategis',
            description: 'Tujuan, sasaran & target IKU',
            icon: Target,
            count: data.strategicContexts.length,
          },
          {
            id: 'identifikasi-strategis',
            title: '1.2 Identifikasi Risiko',
            description: 'Register & skor risiko strategis',
            icon: ShieldAlert,
            count: data.strategicRisks.length,
          },
          {
            id: 'rtp-strategis',
            title: '1.3 Prioritas & RTP',
            description: 'Celah kontrol, RTP & residual',
            icon: ClipboardCheck,
            count: priorityCounts.strat,
          },
          {
            id: 'infokom-strategis',
            title: '1.4 Infokom & Monitoring',
            description: 'Komunikasi & pantauan triwulan',
            icon: Radio,
            count: priorityCounts.strat,
          },
        ],
      },
      {
        heading: 'C. Operasional (Lv. 2)',
        items: [
          {
            id: 'konteks-operasional',
            title: '2.1 Konteks Operasional',
            description: 'Program, pagu DPA & sub kegiatan',
            icon: FolderKanban,
            count: data.activitySubActivities.length,
          },
          {
            id: 'identifikasi-operasional',
            title: '2.2 Identifikasi Ops',
            description: 'Risiko proses bisnis operasional',
            icon: AlertTriangle,
            count: data.operationalRisks.length,
          },
          {
            id: 'rtp-operasional',
            title: '2.3 Prioritas & RTP Ops',
            description: 'Pengendalian & residual ops',
            icon: CheckCircle2,
            count: priorityCounts.ops,
          },
          {
            id: 'infokom-operasional',
            title: '2.4 Infokom & Mon Ops',
            description: 'Pantauan tindak lanjut operasional',
            icon: Activity,
            count: priorityCounts.ops,
          },
        ],
      },
    ],
    [
      data.pemdaContexts.length,
      data.strategicContexts.length,
      data.strategicRisks.length,
      data.activitySubActivities.length,
      data.operationalRisks.length,
      priorityCounts.strat,
      priorityCounts.ops,
    ]
  );

  // Close menus on outside click or ESC
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (navContainerRef.current && !navContainerRef.current.contains(e.target as Node)) {
        setMegaOpen(false);
        setDataMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMegaOpen(false);
        setDataMenuOpen(false);
        setSearchOpen(false);
        setMobileOpen(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 40);
    } else {
      setSearchQuery('');
    }
  }, [searchOpen]);

  const handleSelectSheet = (sheet: SheetId) => {
    onNavigate(sheet);
    setMegaOpen(false);
    setDataMenuOpen(false);
    setMobileOpen(false);
    setSearchOpen(false);
  };

  const isKertasKerjaActive =
    megaOpen ||
    (activeSheet !== 'kebijakan' &&
      activeSheet !== 'helper-prioritas' &&
      activeSheet !== 'dasar-hukum');

  // Quick search results across all sheets + risks + legal bases
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const allModules = [
      {
        id: 'kebijakan' as SheetId,
        title: 'Dashboard & Kebijakan',
        description: 'Peta risiko 4×4 / 5×5 & KPI',
        icon: LayoutDashboard,
        group: 'Utama',
      },
      ...columns.flatMap((c) => c.items.map((item) => ({ ...item, group: c.heading }))),
      {
        id: 'helper-prioritas' as SheetId,
        title: 'Helper: Risiko Prioritas',
        description: `Rekap real-time skor ≥ ${data.policy.riskAppetite}`,
        icon: Layers,
        group: 'D. Otomatisasi',
        count: priorityCounts.total,
      },
      {
        id: 'dasar-hukum' as SheetId,
        title: 'Dasar Hukum',
        description: 'Master regulasi & dokumen acuan',
        icon: Scale,
        group: 'Regulasi',
        count: data.legalBases.length,
      },
    ];
    const matchedModules = allModules.filter(
      (m) =>
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.group.toLowerCase().includes(q)
    );
    const matchedRisks = q
      ? [
          ...data.strategicRisks.map((r) => ({
            id: r.id,
            code: `${r.kode}.${r.tahun}.${r.no_risiko}`,
            title: r.uraian_risiko,
            sheet: 'identifikasi-strategis' as SheetId,
            label: 'Risiko Strategis (1.2)',
          })),
          ...data.operationalRisks.map((r) => ({
            id: r.id,
            code: `${r.kode}.${r.tahun}.${r.no_risiko}`,
            title: r.uraian_risiko,
            sheet: 'identifikasi-operasional' as SheetId,
            label: 'Risiko Operasional (2.2)',
          })),
        ]
          .filter(
            (r) =>
              r.code.toLowerCase().includes(q) || r.title.toLowerCase().includes(q)
          )
          .slice(0, 6)
      : [];

    const matchedLegal = q
      ? data.legalBases
          .filter(
            (lb) =>
              lb.nomor.toLowerCase().includes(q) || lb.judul.toLowerCase().includes(q)
          )
          .slice(0, 4)
      : [];

    return { matchedModules, matchedRisks, matchedLegal };
  }, [searchQuery, columns, data.policy.riskAppetite, data.strategicRisks, data.operationalRisks, data.legalBases, priorityCounts.total]);

  return (
    <>
      <div
        ref={navContainerRef}
        className="sticky top-0 z-40 px-4 pt-3 pb-2 lg:px-6"
      >
        <div className="relative mx-auto max-w-[1440px]">
          {/* Floating Glass Top Navigation Bar */}
          <header className="glass-bar flex h-16 items-center justify-between gap-4 rounded-2xl px-4 lg:px-6">
            {/* Left: Luminous Brand Orb + Wordmark */}
            <button
              type="button"
              onClick={() => handleSelectSheet('kebijakan')}
              className="flex shrink-0 items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-indigo-600 rounded-lg"
            >
              <span
                className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 via-indigo-500 to-violet-600 shadow-[0_6px_18px_rgba(99,102,241,0.38)]"
                aria-hidden="true"
              >
                <span className="h-3.5 w-3.5 rounded-full bg-white/90 blur-[0.5px]" />
                <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-cyan-300/85 mix-blend-screen" />
              </span>
              <span
                className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                SIMRIS
              </span>
            </button>

            {/* Center: Single-line Creative Mega Menu Navigation */}
            <nav
              className="hidden lg:flex items-center gap-1.5"
              aria-label="Navigasi Utama"
            >
              <button
                type="button"
                onClick={() => handleSelectSheet('kebijakan')}
                className={`rounded-xl px-3.5 py-2 text-sm font-medium transition-all whitespace-nowrap shrink-0 ${
                  activeSheet === 'kebijakan' && !megaOpen
                    ? 'bg-indigo-50/90 text-indigo-700 font-semibold'
                    : 'text-slate-700 hover:bg-slate-900/5 hover:text-slate-950'
                }`}
              >
                Dashboard
              </button>

              {/* Creative Mega Menu Trigger */}
              <button
                type="button"
                aria-expanded={megaOpen}
                onClick={() => {
                  setMegaOpen((v) => !v);
                  setDataMenuOpen(false);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-all whitespace-nowrap shrink-0 ${
                  isKertasKerjaActive
                    ? 'bg-indigo-50/95 text-indigo-700 font-semibold shadow-[inset_0_0_0_1px_rgba(99,102,241,0.16)]'
                    : 'text-slate-700 hover:bg-slate-900/5 hover:text-slate-950'
                }`}
              >
                <span>Kertas Kerja</span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-200 ${
                    megaOpen ? 'rotate-180 text-indigo-600' : 'text-slate-500'
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={() => handleSelectSheet('helper-prioritas')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-all whitespace-nowrap shrink-0 ${
                  activeSheet === 'helper-prioritas' && !megaOpen
                    ? 'bg-indigo-50/90 text-indigo-700 font-semibold'
                    : 'text-slate-700 hover:bg-slate-900/5 hover:text-slate-950'
                }`}
              >
                <span>Prioritas</span>
                <span className="font-mono text-xs tabular-nums text-indigo-600/80">
                  {priorityCounts.total}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectSheet('dasar-hukum')}
                className={`rounded-xl px-3.5 py-2 text-sm font-medium transition-all whitespace-nowrap shrink-0 ${
                  activeSheet === 'dasar-hukum' && !megaOpen
                    ? 'bg-indigo-50/90 text-indigo-700 font-semibold'
                    : 'text-slate-700 hover:bg-slate-900/5 hover:text-slate-950'
                }`}
              >
                Dasar Hukum
              </button>

              {/* Compact Data Utility Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  aria-expanded={dataMenuOpen}
                  onClick={() => {
                    setDataMenuOpen((v) => !v);
                    setMegaOpen(false);
                  }}
                  className={`inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-sm font-medium transition-all whitespace-nowrap shrink-0 ${
                    dataMenuOpen
                      ? 'bg-indigo-50/90 text-indigo-700 font-semibold'
                      : 'text-slate-700 hover:bg-slate-900/5 hover:text-slate-950'
                  }`}
                >
                  <span>Kelola Data</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-150 ${
                      dataMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {dataMenuOpen && (
                  <div className="glass-mega anim-mega-enter absolute left-0 mt-3 w-60 rounded-2xl p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDataMenuOpen(false);
                        onOpenDatabaseSync();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-indigo-800 transition-colors hover:bg-indigo-50/80"
                    >
                      <Database className="h-4 w-4 text-blue-600" />
                      Sinkronisasi Database
                    </button>
                    <div className="my-1 border-t border-slate-200/70" />
                    <button
                      type="button"
                      onClick={() => {
                        onExportJson();
                        setDataMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-indigo-50/70 hover:text-indigo-900"
                    >
                      <Download className="h-4 w-4 text-indigo-600" />
                      Simpan / Export JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDataMenuOpen(false);
                        onTriggerImport();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-indigo-50/70 hover:text-indigo-900"
                    >
                      <Upload className="h-4 w-4 text-indigo-600" />
                      Import Data JSON
                    </button>
                    <div className="my-1 border-t border-slate-200/70" />
                    <button
                      type="button"
                      onClick={() => {
                        setDataMenuOpen(false);
                        onRequestReset();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-red-700 transition-colors hover:bg-red-50/80"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Reset Data Awal Blora
                    </button>
                  </div>
                )}
              </div>
            </nav>

            {/* Right: Search Icon Button + Dark Primary CTA (matching reference) */}
            <div className="flex shrink-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMegaOpen(false);
                  setDataMenuOpen(false);
                  setSearchOpen(true);
                }}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100/80 text-slate-700 transition-colors hover:bg-indigo-50 hover:text-indigo-700"
                title="Cari modul, risiko, atau dasar hukum (Ctrl+K)"
                aria-label="Cari cepat"
              >
                <Search className="h-4 w-4" />
              </button>

              <button
                type="button"
                disabled={exportingXlsx}
                onClick={onExportExcel}
                className={`btn-glow group inline-flex h-10 items-center gap-2 px-5 text-xs whitespace-nowrap shrink-0 ${
                  exportingXlsx ? 'btn-loading-shimmer' : ''
                }`}
              >
                {exportingXlsx && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span className="hidden sm:inline">
                  {exportingXlsx ? 'Menyusun Excel...' : 'Export Excel'}
                </span>
                <span className="sm:hidden">Excel</span>
                {!exportingXlsx && (
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setMobileOpen((v) => !v)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100/80 text-slate-700 hover:bg-slate-200/70 lg:hidden"
                aria-label="Buka menu navigasi"
              >
                {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
            </div>
          </header>

          {/* CREATIVE MEGA MENU PANEL (Desktop) */}
          {megaOpen && (
            <div className="anim-mega-enter relative mt-3 hidden lg:block">
              {/* Upward glass caret pointer */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-2 left-[37%] h-4 w-4 rotate-45 border-t border-l border-white/95 bg-white/92"
              />
              <div className="glass-mega rounded-3xl p-6">
                <div className="grid grid-cols-12 gap-6">
                  {/* Columns 1 - 3: Modules A, B, C */}
                  {columns.map((col, colIdx) => (
                    <div
                      key={col.heading}
                      className={`col-span-3 ${
                        colIdx > 0 ? 'border-l border-slate-200/70 pl-5' : ''
                      }`}
                    >
                      <div
                        className="mb-3.5 px-2 text-sm font-bold text-slate-900"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {col.heading}
                      </div>
                      <ul className="space-y-1">
                        {col.items.map((item) => {
                          const Icon = item.icon;
                          const isActive = activeSheet === item.id;
                          return (
                            <li key={item.id}>
                              <button
                                type="button"
                                onClick={() => handleSelectSheet(item.id)}
                                className={`group flex w-full items-start gap-3 rounded-2xl p-2.5 text-left transition-all duration-200 hover:translate-x-0.5 ${
                                  isActive
                                    ? 'bg-indigo-50/90 shadow-[inset_0_0_0_1px_rgba(99,102,241,0.18)]'
                                    : 'hover:bg-slate-100/75'
                                }`}
                              >
                                <span
                                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-all duration-200 group-hover:scale-105 ${
                                    isActive
                                      ? 'border-indigo-200 bg-white text-indigo-600 shadow-xs'
                                      : 'border-slate-200/80 bg-white/90 text-slate-700 group-hover:border-indigo-200 group-hover:text-indigo-600'
                                  }`}
                                >
                                  <Icon className="h-4 w-4" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="flex items-center justify-between gap-2">
                                    <span
                                      className={`truncate text-[13px] font-semibold ${
                                        isActive ? 'text-indigo-800' : 'text-slate-900'
                                      }`}
                                    >
                                      {item.title}
                                    </span>
                                    {item.count !== undefined && item.count !== null && (
                                      <span className="font-mono text-[11px] font-medium tabular-nums text-slate-400">
                                        {item.count}
                                      </span>
                                    )}
                                  </span>
                                  <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                                    {item.description}
                                  </span>
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}

                  {/* Column 4: Featured Iridescent Frosted Glass Card (matching reference photo!) */}
                  <div className="col-span-3 flex flex-col justify-between overflow-hidden rounded-2xl border border-indigo-100/90 bg-gradient-to-br from-indigo-100/80 via-sky-50/85 to-violet-100/90 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]">
                    {/* Bespoke Translucent Glass Cubes SVG Art */}
                    <div className="relative mb-3 flex h-32 items-center justify-center">
                      <svg
                        viewBox="0 0 220 120"
                        className="h-full w-full drop-shadow-[0_12px_20px_rgba(79,70,229,0.22)]"
                        aria-hidden="true"
                      >
                        <defs>
                          <linearGradient id="cubeTop1" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
                            <stop offset="100%" stopColor="#c7d2fe" stopOpacity="0.85" />
                          </linearGradient>
                          <linearGradient id="cubeLeft1" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#a5b4fc" stopOpacity="0.82" />
                            <stop offset="100%" stopColor="#818cf8" stopOpacity="0.72" />
                          </linearGradient>
                          <linearGradient id="cubeRight1" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.85" />
                            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.88" />
                          </linearGradient>
                          <linearGradient id="cubeRight2" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0%" stopColor="#a855f7" stopOpacity="0.88" />
                            <stop offset="100%" stopColor="#6366f1" stopOpacity="0.82" />
                          </linearGradient>
                        </defs>
                        {/* Back-left cube */}
                        <g className="anim-float-delayed">
                          <g transform="translate(36,24)">
                            <polygon points="32,0 64,16 32,32 0,16" fill="url(#cubeTop1)" />
                            <polygon points="0,16 32,32 32,68 0,52" fill="url(#cubeLeft1)" />
                            <polygon points="64,16 32,32 32,68 64,52" fill="url(#cubeRight1)" />
                          </g>
                        </g>
                        {/* Top-right cube */}
                        <g className="anim-float-slow">
                          <g transform="translate(116,4)">
                            <polygon points="32,0 64,16 32,32 0,16" fill="url(#cubeTop1)" />
                            <polygon points="0,16 32,32 32,68 0,52" fill="url(#cubeLeft1)" />
                            <polygon points="64,16 32,32 32,68 64,52" fill="url(#cubeRight1)" />
                          </g>
                        </g>
                        {/* Front-center violet cube */}
                        <g className="anim-float-delayed">
                          <g transform="translate(82,42)">
                            <polygon points="32,0 64,16 32,32 0,16" fill="url(#cubeTop1)" />
                            <polygon points="0,16 32,32 32,68 0,52" fill="url(#cubeLeft1)" />
                            <polygon points="64,16 32,32 32,68 64,52" fill="url(#cubeRight2)" />
                          </g>
                        </g>
                      </svg>
                    </div>

                    <div>
                      <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-indigo-700">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>DINSOS PPPA BLORA · TA {data.policy.tahunPenilaian}</span>
                      </div>
                      <h3
                        className="mt-1.5 text-lg leading-tight font-bold text-slate-950"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        Kertas Kerja 12 Sheet Terpadu
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                        <strong className="font-mono text-slate-900">{priorityCounts.total}</strong> risiko prioritas aktif pada skala{' '}
                        <strong className="text-slate-800">{data.policy.matrixMode}</strong> (Appetite ≥{' '}
                        <span className="font-mono">{data.policy.riskAppetite}</span>).
                      </p>

                      <div className="mt-4 flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelectSheet('helper-prioritas')}
                          className="btn-glow inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-xs"
                        >
                          <span>Buka Rekap Prioritas</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMegaOpen(false);
                            onExportExcel();
                          }}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-indigo-200/90 bg-white/75 px-4 py-2 text-xs font-semibold text-indigo-900 transition-colors hover:bg-white"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                          <span>Unduh Workbook (.xlsx)</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* MOBILE DRAWER MENU */}
          {mobileOpen && (
            <div className="glass-mega anim-mega-enter mt-2 max-h-[78vh] overflow-y-auto rounded-2xl p-4 lg:hidden">
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2 border-b border-slate-200/70 pb-3">
                  <button
                    type="button"
                    onClick={() => handleSelectSheet('kebijakan')}
                    className={`flex items-center gap-2 rounded-xl p-2.5 text-left text-xs font-semibold ${
                      activeSheet === 'kebijakan'
                        ? 'bg-indigo-50 text-indigo-800'
                        : 'text-slate-700 hover:bg-slate-100/80'
                    }`}
                  >
                    <LayoutDashboard className="h-4 w-4 shrink-0 text-indigo-600" />
                    <span>Dashboard</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectSheet('dasar-hukum')}
                    className={`flex items-center gap-2 rounded-xl p-2.5 text-left text-xs font-semibold ${
                      activeSheet === 'dasar-hukum'
                        ? 'bg-indigo-50 text-indigo-800'
                        : 'text-slate-700 hover:bg-slate-100/80'
                    }`}
                  >
                    <Scale className="h-4 w-4 shrink-0 text-indigo-600" />
                    <span>Dasar Hukum</span>
                  </button>
                </div>

                {columns.map((col) => (
                  <div key={col.heading}>
                    <div className="mb-1.5 px-2 text-xs font-bold text-indigo-800">
                      {col.heading}
                    </div>
                    <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                      {col.items.map((item) => {
                        const Icon = item.icon;
                        const isActive = activeSheet === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectSheet(item.id)}
                            className={`flex items-center gap-2.5 rounded-xl p-2.5 text-left text-xs transition-colors ${
                              isActive
                                ? 'bg-indigo-50 font-semibold text-indigo-800'
                                : 'text-slate-700 hover:bg-slate-100/80'
                            }`}
                          >
                            <Icon className="h-4 w-4 shrink-0 text-indigo-600" />
                            <span className="truncate">{item.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <div className="border-t border-slate-200/70 pt-3">
                  <button
                    type="button"
                    onClick={() => handleSelectSheet('helper-prioritas')}
                    className={`flex w-full items-center justify-between rounded-xl p-2.5 text-left text-xs font-semibold ${
                      activeSheet === 'helper-prioritas'
                        ? 'bg-indigo-50 text-indigo-800'
                        : 'text-slate-800 hover:bg-slate-100/80'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Layers className="h-4 w-4 text-indigo-600" />
                      Helper: Risiko Prioritas
                    </span>
                    <span className="font-mono">{priorityCounts.total}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      onOpenDatabaseSync();
                    }}
                    className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/80 py-2 text-xs font-semibold text-indigo-800"
                  >
                    <Database className="h-3.5 w-3.5" />
                    Sinkronisasi Database Firebase
                  </button>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onExportJson();
                        setMobileOpen(false);
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white/80 py-2 text-xs font-medium text-slate-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        onTriggerImport();
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white/80 py-2 text-xs font-medium text-slate-700"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Import JSON
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* QUICK SEARCH COMMAND MODAL (Ctrl+K or Search icon click) */}
      {searchOpen && (
        <div
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-start justify-center bg-slate-950/35 px-4 pt-20 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Pencarian Cepat Modul dan Risiko"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSearchOpen(false);
          }}
        >
          <div className="glass-mega anim-modal-enter w-full max-w-xl overflow-hidden rounded-2xl">
            <div className="flex items-center gap-3 border-b border-slate-200/70 px-4 py-3.5">
              <Search className="h-4 w-4 shrink-0 text-indigo-600" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari modul kertas kerja, kode risiko (RSO/ROO), atau dasar hukum..."
                className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                aria-label="Tutup pencarian"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4">
              {searchResults.matchedModules.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold text-slate-500">
                    Modul Kertas Kerja
                  </div>
                  <div className="space-y-0.5">
                    {searchResults.matchedModules.map((mod) => {
                      const Icon = mod.icon;
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => handleSelectSheet(mod.id)}
                          className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-indigo-50/80"
                        >
                          <span className="flex min-w-0 items-center gap-3">
                            <Icon className="h-4 w-4 shrink-0 text-indigo-600" />
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-semibold text-slate-900">
                                {mod.title}
                              </span>
                              <span className="block truncate text-[11px] text-slate-500">
                                {mod.description}
                              </span>
                            </span>
                          </span>
                          <span className="shrink-0 text-[11px] text-slate-400">{mod.group}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {searchResults.matchedRisks.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold text-slate-500">
                    Register Risiko Teridentifikasi
                  </div>
                  <div className="space-y-0.5">
                    {searchResults.matchedRisks.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => handleSelectSheet(r.sheet)}
                        className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-indigo-50/80"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Briefcase className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="font-mono text-xs font-semibold text-indigo-700">
                            {r.code}
                          </span>
                          <span className="truncate text-xs text-slate-800">{r.title}</span>
                        </span>
                        <span className="shrink-0 text-[11px] text-slate-400">{r.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searchResults.matchedLegal.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold text-slate-500">
                    Dasar Hukum & Dokumen Perencanaan
                  </div>
                  <div className="space-y-0.5">
                    {searchResults.matchedLegal.map((lb) => (
                      <button
                        key={lb.id}
                        type="button"
                        onClick={() => handleSelectSheet('dasar-hukum')}
                        className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-indigo-50/80"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <BookOpen className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                          <span className="truncate text-xs font-semibold text-slate-900">
                            {lb.nomor}
                          </span>
                          <span className="truncate text-xs text-slate-500">{lb.judul}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searchResults.matchedModules.length === 0 &&
                searchResults.matchedRisks.length === 0 &&
                searchResults.matchedLegal.length === 0 && (
                  <div className="py-8 text-center text-xs text-slate-500">
                    Tidak ditemukan modul, risiko, atau dasar hukum untuk "{searchQuery}".
                  </div>
                )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
