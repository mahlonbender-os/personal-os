'use client';

import { useState, useEffect } from 'react';
import PullToRefresh from '@/components/PullToRefresh';
import Modal from '@/components/Modal';
import { FormSection } from '@/components/form/FormSection';
import { FormRow, FormToggle } from '@/components/form/FormRow';
import { clearStorageKeys, freshFetch } from '@/lib/freshFetch';

// ─── Types ────────────────────────────────────────────────────────────────────

interface HomeProfile {
  id?: string;
  address?: string;
  purchase_date?: string;
  purchase_price?: number | string;
  // HELOC terms
  heloc_lender?: string;
  heloc_credit_limit?: number | string;
  heloc_interest_rate?: number | string;
  heloc_draw_period_end?: string;
  // Mortgage terms
  mortgage_lender?: string;
  mortgage_original_balance?: number | string;
  mortgage_interest_rate?: number | string;
  mortgage_payoff_date?: string;
  notes?: string;
}

interface HomeBalances {
  home_value: number;
  heloc_balance: number;
  mortgage_balance: number;
  equity: number;
}

interface Maintenance {
  id: string;
  title: string;
  category?: string;
  description?: string;
  completed_date?: string;
  due_date?: string;
  cost?: number | string;
  contractor?: string;
  is_complete?: boolean;
  is_recurring?: boolean;
  recurrence_months?: number;
  notes?: string;
}

interface Project {
  id: string;
  title: string;
  description?: string;
  status?: string;
  estimated_cost?: number | string;
  actual_cost?: number | string;
  start_date?: string;
  completion_date?: string;
  funded_by?: string;
  notes?: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TABS = ['Profile', 'Maintenance', 'Projects'];
const CACHE_PROFILE = 'home-profile-v2';
const CACHE_BALANCES = 'home-balances-v2';
const CACHE_MAINTENANCE = 'home-maintenance-v1';
const CACHE_PROJECTS = 'home-projects-v1';

const MAINTENANCE_CATEGORIES = [
  'HVAC', 'Plumbing', 'Electrical', 'Roofing', 'Landscaping',
  'Appliances', 'Painting', 'Flooring', 'Windows & Doors', 'Pest Control',
  'Cleaning', 'Other',
];

const PROJECT_STATUSES = ['planned', 'in-progress', 'complete'];

const STATUS_COLORS: Record<string, string> = {
  planned: 'var(--transfer)',
  'in-progress': 'var(--amber)',
  complete: 'var(--green)',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmt = (n: number | string | undefined) => {
  if (n === undefined || n === null || n === '') return '—';
  const v = parseFloat(String(n));
  if (isNaN(v)) return '—';
  return `$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const fmtPct = (n: number | string | undefined) => {
  if (n === undefined || n === null || n === '') return '—';
  const v = parseFloat(String(n));
  if (isNaN(v)) return '—';
  return `${v.toFixed(2)}%`;
};

const fmtDate = (d?: string) => {
  if (!d) return '—';
  const [y, m, day] = d.split('-');
  return `${parseInt(m)}/${parseInt(day)}/${y}`;
};

const today = () =>
  new Date().toLocaleDateString('sv-SE', { timeZone: 'America/New_York' });

// ─── Main Component ──────────────────────────────────────────────────────────

export default function HomePage() {
  const [activeTab, setActiveTab] = useState(0);

  // Profile
  const [profile, setProfile] = useState<HomeProfile | null>(null);
  const [balances, setBalances] = useState<HomeBalances | null>(null);
  const [balancesLoading, setBalancesLoading] = useState(true);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [editProfileForm, setEditProfileForm] = useState<HomeProfile>({});

  // Maintenance
  const [maintenance, setMaintenance] = useState<Maintenance[]>([]);
  const [showMaintenanceFilter, setShowMaintenanceFilter] = useState<'all' | 'upcoming' | 'complete'>('all');
  const [showAddMaintenance, setShowAddMaintenance] = useState(false);
  const [editMaintenance, setEditMaintenance] = useState<Maintenance | null>(null);
  const [deleteMaintenanceId, setDeleteMaintenanceId] = useState<string | null>(null);
  const [maintenanceForm, setMaintenanceForm] = useState<Partial<Maintenance>>({});

  // Projects
  const [projects, setProjects] = useState<Project[]>([]);
  const [showAddProject, setShowAddProject] = useState(false);
  const [editProject, setEditProject] = useState<Project | null>(null);
  const [deleteProjectId, setDeleteProjectId] = useState<string | null>(null);
  const [projectForm, setProjectForm] = useState<Partial<Project>>({});

  const [saving, setSaving] = useState(false);

  // ── Fetch ──────────────────────────────────────────────────────────────────

  useEffect(() => {
    try {
      const cp = localStorage.getItem(CACHE_PROFILE);
      if (cp) setProfile(JSON.parse(cp));
      const cb = localStorage.getItem(CACHE_BALANCES);
      if (cb) { setBalances(JSON.parse(cb)); setBalancesLoading(false); }
      const cm = localStorage.getItem(CACHE_MAINTENANCE);
      if (cm) setMaintenance(JSON.parse(cm));
      const cpr = localStorage.getItem(CACHE_PROJECTS);
      if (cpr) setProjects(JSON.parse(cpr));
    } catch {}
    fetchAll(false);
  }, []);

  async function fetchAll(fresh = false) {
    if (fresh) clearStorageKeys([CACHE_PROFILE, CACHE_BALANCES, CACHE_MAINTENANCE, CACHE_PROJECTS]);
    await Promise.all([fetchProfile(fresh), fetchBalances(fresh), fetchMaintenance(fresh), fetchProjects(fresh)]);
  }

  async function fetchProfile(fresh = false) {
    try {
      const res = await freshFetch('/api/home/profile', { fresh });
      const data = await res.json();
      if (data && !data.error) {
        setProfile(data);
        localStorage.setItem(CACHE_PROFILE, JSON.stringify(data));
      }
    } catch {}
  }

  async function fetchBalances(fresh = false) {
    setBalancesLoading(true);
    try {
      const res = await freshFetch('/api/home/balances', { fresh });
      const data = await res.json();
      if (data && !data.error) {
        setBalances(data);
        localStorage.setItem(CACHE_BALANCES, JSON.stringify(data));
      }
    } catch {}
    setBalancesLoading(false);
  }

  async function fetchMaintenance(fresh = false) {
    try {
      const res = await freshFetch('/api/home/maintenance', { fresh });
      const data = await res.json();
      if (Array.isArray(data)) {
        setMaintenance(data);
        localStorage.setItem(CACHE_MAINTENANCE, JSON.stringify(data));
      }
    } catch {}
  }

  async function fetchProjects(fresh = false) {
    try {
      const res = await freshFetch('/api/home/projects', { fresh });
      const data = await res.json();
      if (Array.isArray(data)) {
        setProjects(data);
        localStorage.setItem(CACHE_PROJECTS, JSON.stringify(data));
      }
    } catch {}
  }

  // ── Profile actions ────────────────────────────────────────────────────────

  function openEditProfile() {
    setEditProfileForm(profile ?? {});
    setShowEditProfile(true);
  }

  async function saveProfile() {
    setSaving(true);
    try {
      await fetch('/api/home/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editProfileForm),
      });
      await fetchProfile();
      setShowEditProfile(false);
    } finally {
      setSaving(false);
    }
  }

  // ── Maintenance actions ────────────────────────────────────────────────────

  function openAddMaintenance() {
    setMaintenanceForm({ due_date: today(), is_complete: false, is_recurring: false });
    setEditMaintenance(null);
    setShowAddMaintenance(true);
  }

  function openEditMaintenance(item: Maintenance) {
    setMaintenanceForm({ ...item });
    setEditMaintenance(item);
    setShowAddMaintenance(true);
  }

  async function saveMaintenance() {
    setSaving(true);
    try {
      const method = editMaintenance ? 'PUT' : 'POST';
      const body = editMaintenance
        ? { id: editMaintenance.id, ...maintenanceForm }
        : maintenanceForm;
      await fetch('/api/home/maintenance', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      await fetchMaintenance();
      setShowAddMaintenance(false);
    } finally {
      setSaving(false);
    }
  }

  async function toggleMaintenanceComplete(item: Maintenance) {
    const nowComplete = !item.is_complete;
    await fetch('/api/home/maintenance', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: item.id,
        is_complete: nowComplete,
        completed_date: nowComplete ? today() : null,
      }),
    });
    await fetchMaintenance();
  }

  async function deleteMaintenance() {
    if (!deleteMaintenanceId) return;
    setSaving(true);
    try {
      await fetch('/api/home/maintenance', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: deleteMaintenanceId }),
      });
      await fetchMaintenance();
      setDeleteMaintenanceId(null);
    } finally {
      setSaving(false);
    }
  }

  // ── Projects actions ───────────────────────────────────────────────────────

  function openAddProject() {
    setProjectForm({ status: 'planned' });
    setEditProject(null);
    setShowAddProject(true);
  }

  function openEditProject(p: Project) {
    setProjectForm({ ...p });
    setEditProject(p);
    setShowAddProject(true);
  }

  async function saveProject() {
    setSaving(true);
    try {
      const method = editProject ? 'PUT' : 'POST';
      const body = editProject
        ? { id: editProject.id, ...projectForm }
        : projectForm;
      await fetch('/api/home/projects', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      await fetchProjects();
      setShowAddProject(false);
    } finally {
      setSaving(false);
    }
  }

  async function deleteProject() {
    if (!deleteProjectId) return;
    setSaving(true);
    try {
      await fetch('/api/home/projects', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: deleteProjectId }),
      });
      await fetchProjects();
      setDeleteProjectId(null);
    } finally {
      setSaving(false);
    }
  }

  // ── Derived ───────────────────────────────────────────────────────────────

  const filteredMaintenance = maintenance.filter((m) => {
    if (showMaintenanceFilter === 'upcoming') return !m.is_complete;
    if (showMaintenanceFilter === 'complete') return m.is_complete;
    return true;
  });

  function maintenanceOverdue(item: Maintenance): boolean {
    if (item.is_complete) return false;
    const due = String(item.due_date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return false;
    return due < today();
  }

  const overdueCount = maintenance.filter(maintenanceOverdue).length;

  const totalProjectEstimated = projects.reduce(
    (s, p) => s + (parseFloat(String(p.estimated_cost)) || 0), 0
  );
  const totalProjectActual = projects.reduce(
    (s, p) => s + (parseFloat(String(p.actual_cost)) || 0), 0
  );

  // HELOC utilization
  const helocUtil =
    balances && profile?.heloc_credit_limit
      ? Math.min((balances.heloc_balance / parseFloat(String(profile.heloc_credit_limit))) * 100, 100)
      : null;

  // Mortgage payoff progress — how much has been paid off
  const mortgageOriginal = profile?.mortgage_original_balance
    ? parseFloat(String(profile.mortgage_original_balance))
    : null;
  const mortgageCurrent = balances?.mortgage_balance ?? null;
  const mortgagePaidPct =
    mortgageOriginal && mortgageCurrent !== null && mortgageOriginal > 0
      ? Math.min(((mortgageOriginal - mortgageCurrent) / mortgageOriginal) * 100, 100)
      : null;

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────────────────

  return (
    <>
      <div className="min-h-screen bg-black">
        <PullToRefresh onRefresh={() => fetchAll(true)}>
          <div className="pb-24">

            {/* Header */}
            <div className="page-top px-4 pb-4">
              <h1
                className="text-2xl font-bold text-white"
                style={{ fontFamily: 'Syne, system-ui, sans-serif' }}
              >
                Home
              </h1>
              <p className="text-muted text-sm mt-0.5">
                {profile?.address ?? 'Property overview'}
              </p>
            </div>

            {/* Live equity summary bar */}
            <div className="mx-4 mb-4 bg-surface-2 border border-hairline rounded-2xl px-4 py-3">
              {balancesLoading && !balances ? (
                <p className="text-muted text-xs text-center py-1">Loading balances…</p>
              ) : balances ? (
                <>
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <p className="text-muted text-xs mb-0.5">Est. Equity</p>
                      <p
                        className="font-mono text-xl font-bold"
                        style={{ color: balances.equity >= 0 ? 'var(--green)' : 'var(--red)' }}
                      >
                        {fmt(balances.equity)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-muted text-xs mb-0.5">Home Value</p>
                      <p className="text-amber font-mono text-sm font-semibold">
                        {fmt(balances.home_value)}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <div className="flex-1 bg-surface-3 rounded-xl px-3 py-2">
                      <p className="text-muted text-xs mb-0.5">HELOC</p>
                      <p className="text-debt font-mono text-sm">{fmt(balances.heloc_balance)}</p>
                    </div>
                    <div className="flex-1 bg-surface-3 rounded-xl px-3 py-2">
                      <p className="text-muted text-xs mb-0.5">Mortgage</p>
                      <p className="text-debt font-mono text-sm">{fmt(balances.mortgage_balance)}</p>
                    </div>
                  </div>
                  <p className="text-muted text-xs text-center mt-2">Live from Finance · pulls on refresh</p>
                </>
              ) : (
                <p className="text-muted text-xs text-center py-1">Could not load balances</p>
              )}
            </div>

            {/* Tab bar */}
            <div className="sticky top-0 z-30 flex border-b border-hairline bg-black">
              {TABS.map((tab, i) => (
                <button
                  key={tab}
                  onClick={() => {
                    setActiveTab(i);
                    window.scrollTo(0, 0);
                    if (navigator.vibrate) navigator.vibrate(8);
                  }}
                  className={`flex-1 py-3 text-xs font-semibold transition-colors ${
                    activeTab === i
                      ? 'text-amber border-b-2 border-amber'
                      : 'text-muted'
                  }`}
                >
                  {tab === 'Maintenance' && overdueCount > 0 ? `Maintenance (${overdueCount})` : tab}
                </button>
              ))}
            </div>

            {/* ── TAB 0: Profile ── */}
            {activeTab === 0 && (
              <div className="px-4 pt-4 space-y-3">
                <div className="flex justify-between items-center">
                  <p className="text-muted text-xs font-semibold uppercase tracking-wider">Property Info</p>
                  <button onClick={openEditProfile} className="text-amber text-sm font-semibold">Edit</button>
                </div>

                {/* Property card */}
                <div className="bg-surface-2 border border-hairline rounded-2xl overflow-hidden">
                  {[
                    { label: 'Address', value: profile?.address },
                    { label: 'Purchase Date', value: fmtDate(profile?.purchase_date) },
                    { label: 'Purchase Price', value: fmt(profile?.purchase_price) },
                  ].map((row, i, arr) => (
                    <div
                      key={row.label}
                      className={`flex justify-between items-center px-4 py-3.5 ${i < arr.length - 1 ? 'border-b border-hairline' : ''}`}
                    >
                      <span className="text-transfer text-sm">{row.label}</span>
                      <span className="text-white text-sm font-medium text-right max-w-[60%]">{row.value ?? '—'}</span>
                    </div>
                  ))}
                </div>

                {/* ── HELOC section ── */}
                <p className="text-muted text-xs font-semibold uppercase tracking-wider pt-2">HELOC</p>
                <div className="bg-surface-2 border border-hairline rounded-2xl overflow-hidden">
                  {[
                    { label: 'Lender', value: profile?.heloc_lender, mono: false, live: false },
                    { label: 'Credit Limit', value: fmt(profile?.heloc_credit_limit), mono: true, live: false },
                    { label: 'Current Balance', value: balances ? fmt(balances.heloc_balance) : '—', mono: true, live: true },
                    { label: 'Interest Rate', value: fmtPct(profile?.heloc_interest_rate), mono: true, live: false },
                    { label: 'Draw Period Ends', value: fmtDate(profile?.heloc_draw_period_end), mono: false, live: false },
                  ].map((row, i, arr) => (
                    <div
                      key={row.label}
                      className={`flex justify-between items-center px-4 py-3.5 ${i < arr.length - 1 ? 'border-b border-hairline' : ''}`}
                    >
                      <span className="text-transfer text-sm">{row.label}</span>
                      <div className="flex items-center gap-1.5">
                        {row.live && <span className="text-money text-xs">live</span>}
                        <span className={`text-white text-sm font-medium ${row.mono ? 'font-mono' : ''}`}>
                          {row.value ?? '—'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* HELOC utilization bar */}
                {helocUtil !== null && (
                  <div className="bg-surface-2 border border-hairline rounded-2xl px-4 py-3">
                    <div className="flex justify-between mb-2">
                      <span className="text-transfer text-xs">HELOC Utilization</span>
                      <span className="text-white text-xs font-mono">{helocUtil.toFixed(1)}%</span>
                    </div>
                    <div className="h-2 bg-[#222] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${helocUtil}%`,
                          backgroundColor: helocUtil > 80 ? 'var(--red)' : helocUtil > 50 ? 'var(--amber)' : 'var(--green)',
                        }}
                      />
                    </div>
                    <div className="flex justify-between mt-1.5">
                      <span className="text-muted text-xs font-mono">
                        {balances ? fmt(balances.heloc_balance) : '—'} used
                      </span>
                      <span className="text-muted text-xs font-mono">
                        {balances && profile?.heloc_credit_limit
                          ? fmt(parseFloat(String(profile.heloc_credit_limit)) - balances.heloc_balance)
                          : '—'} available
                      </span>
                    </div>
                  </div>
                )}

                {/* ── Mortgage section ── */}
                <p className="text-muted text-xs font-semibold uppercase tracking-wider pt-2">Mortgage</p>
                <div className="bg-surface-2 border border-hairline rounded-2xl overflow-hidden">
                  {[
                    { label: 'Lender', value: profile?.mortgage_lender ?? 'Wells Fargo', mono: false, live: false },
                    { label: 'Starting Balance', value: fmt(profile?.mortgage_original_balance), mono: true, live: false },
                    { label: 'Current Balance', value: balances ? fmt(balances.mortgage_balance) : '—', mono: true, live: true },
                    { label: 'Interest Rate', value: fmtPct(profile?.mortgage_interest_rate), mono: true, live: false },
                    { label: 'Est. Payoff Date', value: fmtDate(profile?.mortgage_payoff_date), mono: false, live: false },
                  ].map((row, i, arr) => (
                    <div
                      key={row.label}
                      className={`flex justify-between items-center px-4 py-3.5 ${i < arr.length - 1 ? 'border-b border-hairline' : ''}`}
                    >
                      <span className="text-transfer text-sm">{row.label}</span>
                      <div className="flex items-center gap-1.5">
                        {row.live && <span className="text-money text-xs">live</span>}
                        <span className={`text-white text-sm font-medium ${row.mono ? 'font-mono' : ''}`}>
                          {row.value ?? '—'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Mortgage payoff progress bar */}
                {mortgagePaidPct !== null && (
                  <div className="bg-surface-2 border border-hairline rounded-2xl px-4 py-3">
                    <div className="flex justify-between mb-2">
                      <span className="text-transfer text-xs">Mortgage Paid Off</span>
                      <span className="text-white text-xs font-mono">{mortgagePaidPct.toFixed(1)}%</span>
                    </div>
                    <div className="h-2 bg-[#222] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full bg-money transition-all"
                        style={{ width: `${mortgagePaidPct}%` }}
                      />
                    </div>
                    <div className="flex justify-between mt-1.5">
                      <span className="text-muted text-xs font-mono">
                        {mortgageOriginal && mortgageCurrent !== null
                          ? fmt(mortgageOriginal - mortgageCurrent)
                          : '—'} paid
                      </span>
                      <span className="text-muted text-xs font-mono">
                        {mortgageCurrent !== null ? fmt(mortgageCurrent) : '—'} remaining
                      </span>
                    </div>
                  </div>
                )}

                {profile?.notes && (
                  <div className="bg-surface-2 border border-hairline rounded-2xl px-4 py-3">
                    <p className="text-muted text-xs mb-1">Notes</p>
                    <p className="text-secondary text-sm">{profile.notes}</p>
                  </div>
                )}

                {!profile && (
                  <div className="text-center py-10">
                    <p className="text-muted text-sm">No profile data yet.</p>
                    <button onClick={openEditProfile} className="mt-3 text-amber text-sm font-semibold">Add Profile Info</button>
                  </div>
                )}
              </div>
            )}

            {/* ── TAB 1: Maintenance ── */}
            {activeTab === 1 && (
              <div className="px-4 pt-4 space-y-3">
                <div className="flex justify-between items-center">
                  <div className="flex gap-2">
                    {(['all', 'upcoming', 'complete'] as const).map((f) => (
                      <button
                        key={f}
                        onClick={() => setShowMaintenanceFilter(f)}
                        className={`text-xs px-3 py-1.5 rounded-full font-semibold transition-colors ${
                          showMaintenanceFilter === f ? 'bg-amber text-black' : 'bg-surface-3 text-transfer'
                        }`}
                      >
                        {f.charAt(0).toUpperCase() + f.slice(1)}
                      </button>
                    ))}
                  </div>
                  <button onClick={openAddMaintenance} className="text-amber text-sm font-semibold">+ Add</button>
                </div>

                {filteredMaintenance.length === 0 ? (
                  <div className="text-center py-10">
                    <p className="text-muted text-sm">No maintenance records.</p>
                  </div>
                ) : (
                  <div className="bg-surface-2 border border-hairline rounded-2xl overflow-hidden">
                    {filteredMaintenance.map((item, i) => (
                      <div
                        key={item.id}
                        className={`px-4 py-3.5 ${i < filteredMaintenance.length - 1 ? 'border-b border-hairline' : ''}`}
                      >
                        <div className="flex items-start gap-3">
                          <button
                            onClick={() => toggleMaintenanceComplete(item)}
                            className={`mt-0.5 w-5 h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center transition-colors ${
                              item.is_complete ? 'border-[#22c55e] bg-money' : 'border-[#333]'
                            }`}
                          >
                            {item.is_complete && (
                              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="black" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                            )}
                          </button>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-baseline justify-between gap-2">
                              <p className={`text-sm font-medium ${item.is_complete ? 'text-muted line-through' : 'text-white'}`}>
                                {item.title}
                              </p>
                              {item.cost && <span className="text-transfer text-xs font-mono flex-shrink-0">{fmt(item.cost)}</span>}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                              {item.category && <span className="text-amber text-xs">{item.category}</span>}
                              {item.due_date && !item.is_complete && <span className="text-muted text-xs">Due {fmtDate(item.due_date)}</span>}
                              {maintenanceOverdue(item) && <span className="text-[11px] font-semibold text-amber">Overdue</span>}
                              {item.completed_date && item.is_complete && <span className="text-money text-xs">Done {fmtDate(item.completed_date)}</span>}
                              {item.contractor && <span className="text-muted text-xs">· {item.contractor}</span>}
                              {item.is_recurring && <span className="text-transfer text-xs">↻ {item.recurrence_months}mo</span>}
                            </div>
                          </div>
                          <div className="flex gap-3 flex-shrink-0">
                            <button onClick={() => openEditMaintenance(item)} className="text-muted text-xs">Edit</button>
                            <button onClick={() => setDeleteMaintenanceId(item.id)} className="text-debt text-xs">Del</button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── TAB 2: Projects ── */}
            {activeTab === 2 && (
              <div className="px-4 pt-4 space-y-3">
                <div className="flex justify-between items-center">
                  <p className="text-muted text-xs font-semibold uppercase tracking-wider">
                    {projects.length} project{projects.length !== 1 ? 's' : ''}
                  </p>
                  <button onClick={openAddProject} className="text-amber text-sm font-semibold">+ Add</button>
                </div>

                {projects.length > 0 && (
                  <div className="bg-surface-2 border border-hairline rounded-2xl px-4 py-3 flex justify-between">
                    <div>
                      <p className="text-muted text-xs">Total Estimated</p>
                      <p className="text-white font-mono text-sm">{fmt(totalProjectEstimated)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-muted text-xs">Total Actual</p>
                      <p className="text-white font-mono text-sm">{fmt(totalProjectActual)}</p>
                    </div>
                  </div>
                )}

                {projects.length === 0 ? (
                  <div className="text-center py-10">
                    <p className="text-muted text-sm">No projects yet.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {projects.map((p) => (
                      <div key={p.id} className="bg-surface-2 border border-hairline rounded-2xl px-4 py-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <span
                                className="text-xs font-semibold px-2 py-0.5 rounded-full"
                                style={{
                                  color: STATUS_COLORS[p.status ?? 'planned'],
                                  backgroundColor: STATUS_COLORS[p.status ?? 'planned'] + '22',
                                }}
                              >
                                {p.status ?? 'planned'}
                              </span>
                              {p.funded_by && <span className="text-muted text-xs">{p.funded_by}</span>}
                            </div>
                            <p className="text-white text-sm font-medium">{p.title}</p>
                            {p.description && <p className="text-muted text-xs mt-0.5">{p.description}</p>}
                            <div className="flex gap-3 mt-1.5 flex-wrap">
                              {p.estimated_cost && <span className="text-transfer text-xs font-mono">Est: {fmt(p.estimated_cost)}</span>}
                              {p.actual_cost && <span className="text-amber text-xs font-mono">Actual: {fmt(p.actual_cost)}</span>}
                              {p.start_date && <span className="text-muted text-xs">Start: {fmtDate(p.start_date)}</span>}
                              {p.completion_date && <span className="text-muted text-xs">Done: {fmtDate(p.completion_date)}</span>}
                            </div>
                          </div>
                          <div className="flex gap-3 flex-shrink-0">
                            <button onClick={() => openEditProject(p)} className="text-muted text-xs">Edit</button>
                            <button onClick={() => setDeleteProjectId(p.id)} className="text-debt text-xs">Del</button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

          </div>
        </PullToRefresh>

      </div>

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* MODALS — outside PullToRefresh                                      */}
      {/* ════════════════════════════════════════════════════════════════════ */}

      {/* Edit Profile Modal */}
      {showEditProfile && (
        <Modal
          title="Edit Home Profile"
          onClose={() => setShowEditProfile(false)}
          align="center"
          footer={
            <button
              type="button"
              onClick={saveProfile}
              disabled={saving}
              className="w-full py-3 rounded-xl bg-amber text-black text-base font-semibold disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
          }
        >
          <div className="space-y-3">
              <FormSection title="Property">
                <FormRow label="Address" value={editProfileForm.address ?? ''} onChange={(value) => setEditProfileForm({ ...editProfileForm, address: value })} />
                <FormRow label="Purchased" type="date" value={editProfileForm.purchase_date ?? ''} onChange={(value) => setEditProfileForm({ ...editProfileForm, purchase_date: value })} />
                <FormRow label="Price" type="number" inputMode="decimal" value={editProfileForm.purchase_price ?? ''} onChange={(value) => setEditProfileForm({ ...editProfileForm, purchase_price: value })} />
              </FormSection>
              <FormSection title="HELOC">
                <FormRow label="Lender" value={editProfileForm.heloc_lender ?? ''} onChange={(value) => setEditProfileForm({ ...editProfileForm, heloc_lender: value })} />
                <FormRow label="Limit" type="number" inputMode="decimal" value={editProfileForm.heloc_credit_limit ?? ''} onChange={(value) => setEditProfileForm({ ...editProfileForm, heloc_credit_limit: value })} />
                <FormRow label="Rate (%)" type="number" inputMode="decimal" value={editProfileForm.heloc_interest_rate ?? ''} onChange={(value) => setEditProfileForm({ ...editProfileForm, heloc_interest_rate: value })} />
                <FormRow label="Draw ends" type="date" value={editProfileForm.heloc_draw_period_end ?? ''} onChange={(value) => setEditProfileForm({ ...editProfileForm, heloc_draw_period_end: value })} />
              </FormSection>
              <FormSection title="Mortgage">
                <FormRow label="Lender" value={editProfileForm.mortgage_lender ?? ''} onChange={(value) => setEditProfileForm({ ...editProfileForm, mortgage_lender: value })} />
                <FormRow label="Start bal." type="number" inputMode="decimal" value={editProfileForm.mortgage_original_balance ?? ''} onChange={(value) => setEditProfileForm({ ...editProfileForm, mortgage_original_balance: value })} />
                <FormRow label="Rate (%)" type="number" inputMode="decimal" value={editProfileForm.mortgage_interest_rate ?? ''} onChange={(value) => setEditProfileForm({ ...editProfileForm, mortgage_interest_rate: value })} />
                <FormRow label="Payoff" type="date" value={editProfileForm.mortgage_payoff_date ?? ''} onChange={(value) => setEditProfileForm({ ...editProfileForm, mortgage_payoff_date: value })} />
              </FormSection>
              <p className="text-muted text-xs px-1">Current balances and home value pull live from Finance.</p>
              <FormSection>
                <FormRow label="Notes" type="textarea" rows={3} value={editProfileForm.notes ?? ''} onChange={(value) => setEditProfileForm({ ...editProfileForm, notes: value })} />
              </FormSection>
            </div>
        </Modal>
      )}

      {/* Add / Edit Maintenance Modal */}
      {showAddMaintenance && (
        <Modal
          title={editMaintenance ? 'Edit Maintenance' : 'Add Maintenance'}
          onClose={() => setShowAddMaintenance(false)}
          align="center"
          footer={
            <button
              type="button"
              onClick={saveMaintenance}
              disabled={saving || !maintenanceForm.title}
              className="w-full py-3 rounded-xl bg-amber text-black text-base font-semibold disabled:opacity-50"
            >
              {saving ? 'Saving…' : editMaintenance ? 'Update' : 'Add'}
            </button>
          }
        >
          <div className="space-y-3">
              <FormSection>
                <FormRow label="Title" value={maintenanceForm.title ?? ''} placeholder="e.g. Replace HVAC filter" onChange={(value) => setMaintenanceForm({ ...maintenanceForm, title: value })} />
                <FormRow label="Category" type="select" value={maintenanceForm.category ?? ''} placeholder="Select category" onChange={(value) => setMaintenanceForm({ ...maintenanceForm, category: value })} options={MAINTENANCE_CATEGORIES} />
                <FormRow label="Due" type="date" value={maintenanceForm.due_date ?? ''} onChange={(value) => setMaintenanceForm({ ...maintenanceForm, due_date: value })} />
                <FormRow label="Completed" type="date" value={maintenanceForm.completed_date ?? ''} onChange={(value) => setMaintenanceForm({ ...maintenanceForm, completed_date: value })} />
                <FormRow label="Cost" type="number" inputMode="decimal" value={maintenanceForm.cost ?? ''} onChange={(value) => setMaintenanceForm({ ...maintenanceForm, cost: value })} />
                <FormRow label="Contractor" value={maintenanceForm.contractor ?? ''} onChange={(value) => setMaintenanceForm({ ...maintenanceForm, contractor: value })} />
                <FormToggle label="Complete" tone="green" on={!!maintenanceForm.is_complete} onToggle={() => setMaintenanceForm({ ...maintenanceForm, is_complete: !maintenanceForm.is_complete })} />
                <FormToggle label="Recurring" on={!!maintenanceForm.is_recurring} onToggle={() => setMaintenanceForm({ ...maintenanceForm, is_recurring: !maintenanceForm.is_recurring })} />
                {maintenanceForm.is_recurring && (
                  <FormRow label="Every (mo)" type="number" inputMode="numeric" value={maintenanceForm.recurrence_months ?? ''} onChange={(value) => setMaintenanceForm({ ...maintenanceForm, recurrence_months: parseInt(value) })} />
                )}
              </FormSection>
              <FormSection>
                <FormRow label="Notes" type="textarea" rows={2} value={maintenanceForm.notes ?? ''} onChange={(value) => setMaintenanceForm({ ...maintenanceForm, notes: value })} />
              </FormSection>
            </div>
        </Modal>
      )}

      {/* Add / Edit Project Modal */}
      {showAddProject && (
        <Modal
          title={editProject ? 'Edit Project' : 'Add Project'}
          onClose={() => setShowAddProject(false)}
          align="center"
          footer={
            <button
              type="button"
              onClick={saveProject}
              disabled={saving || !projectForm.title}
              className="w-full py-3 rounded-xl bg-amber text-black text-base font-semibold disabled:opacity-50"
            >
              {saving ? 'Saving…' : editProject ? 'Update' : 'Add'}
            </button>
          }
        >
          <div className="space-y-3">
              <FormSection>
                <FormRow label="Title" value={projectForm.title ?? ''} placeholder="e.g. Kitchen remodel" onChange={(value) => setProjectForm({ ...projectForm, title: value })} />
                <FormRow label="Status" type="select" value={projectForm.status ?? 'planned'} onChange={(value) => setProjectForm({ ...projectForm, status: value })} options={PROJECT_STATUSES} />
                <FormRow label="Est. cost" type="number" inputMode="decimal" value={projectForm.estimated_cost ?? ''} onChange={(value) => setProjectForm({ ...projectForm, estimated_cost: value })} />
                <FormRow label="Actual" type="number" inputMode="decimal" value={projectForm.actual_cost ?? ''} onChange={(value) => setProjectForm({ ...projectForm, actual_cost: value })} />
                <FormRow label="Start" type="date" value={projectForm.start_date ?? ''} onChange={(value) => setProjectForm({ ...projectForm, start_date: value })} />
                <FormRow label="Done" type="date" value={projectForm.completion_date ?? ''} onChange={(value) => setProjectForm({ ...projectForm, completion_date: value })} />
                <FormRow label="Funded by" value={projectForm.funded_by ?? ''} placeholder="HELOC, Cash" onChange={(value) => setProjectForm({ ...projectForm, funded_by: value })} />
              </FormSection>
              <FormSection>
                <FormRow label="Description" type="textarea" rows={2} value={projectForm.description ?? ''} onChange={(value) => setProjectForm({ ...projectForm, description: value })} />
                <FormRow label="Notes" type="textarea" rows={2} value={projectForm.notes ?? ''} onChange={(value) => setProjectForm({ ...projectForm, notes: value })} />
              </FormSection>
            </div>
        </Modal>
      )}

      {/* Delete Maintenance Confirm */}
      {deleteMaintenanceId && (
        <Modal
          title="Delete Entry?"
          onClose={() => setDeleteMaintenanceId(null)}
          align="sheet"
          footer={
            <div className="flex gap-3">
              <button type="button" onClick={() => setDeleteMaintenanceId(null)} className="flex-1 py-3 rounded-xl bg-surface-3 text-white text-base font-semibold">Cancel</button>
              <button type="button" onClick={deleteMaintenance} disabled={saving} className="flex-1 py-3 rounded-xl bg-debt text-white text-base font-semibold disabled:opacity-50">Delete</button>
            </div>
          }
        >
          <p className="text-center text-sm text-transfer">This cannot be undone.</p>
        </Modal>
      )}

      {/* Delete Project Confirm */}
      {deleteProjectId && (
        <Modal
          title="Delete Project?"
          onClose={() => setDeleteProjectId(null)}
          align="sheet"
          footer={
            <div className="flex gap-3">
              <button type="button" onClick={() => setDeleteProjectId(null)} className="flex-1 py-3 rounded-xl bg-surface-3 text-white text-base font-semibold">Cancel</button>
              <button type="button" onClick={deleteProject} disabled={saving} className="flex-1 py-3 rounded-xl bg-debt text-white text-base font-semibold disabled:opacity-50">Delete</button>
            </div>
          }
        >
          <p className="text-center text-sm text-transfer">This cannot be undone.</p>
        </Modal>
      )}
    </>
  );
}