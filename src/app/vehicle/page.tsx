'use client';

import { useMemo, useState, useEffect } from 'react';
import PullToRefresh from '@/components/PullToRefresh';
import Modal from '@/components/Modal';
import FuelLogForm from '@/components/FuelLogForm';
import PlacesInput from '@/components/PlacesInput';
import { FormSection } from '@/components/form/FormSection';
import { FormRow } from '@/components/form/FormRow';
import { clearStorageKeys, freshFetch } from '@/lib/freshFetch';
import { analyzeFuel } from '@/lib/fuelStats';
import { formatEasternMonthDay } from '@/lib/dates';
import FuelInsights from '@/components/vehicle/FuelInsights';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { Fuel } from 'lucide-react';

const TABS = ['Overview', 'Fuel', 'Maintenance'];
const SERVICE_TYPES = [
  'Oil Change', 'Tire Rotation', 'Tire Replacement', 'Brake Service',
  'Air Filter', 'Cabin Filter', 'Battery Replacement', 'Transmission Service',
  'Coolant Flush', 'Inspection', 'Registration / Tags', 'Wiper Blades',
  'Detailing', 'Alignment', 'Spark Plugs', 'Other',
];
const OIL_INTERVALS = [3000, 5000, 7500, 10000];

// ─── Helpers ─────────────────────────────────────────────────────────────────
const fmt = (n: number | null | undefined) =>
  n == null ? '—' : `$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function fmtDate(d: string) {
  if (!d) return '';
  const parts = d.split('-');
  if (parts.length !== 3) return d;
  return `${parseInt(parts[1])}/${parseInt(parts[2])}/${parts[0]}`;
}

function renewalColor(d: string) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(d + 'T00:00:00').getTime() - today.getTime()) / 86400000);
  return days < 0 ? 'var(--red)' : days < 30 ? 'var(--amber)' : 'var(--green)';
}

function easternDay(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/New_York' });
}

function isPastDue(value: unknown): boolean {
  const day = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  return day < easternDay();
}

function reading(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

const OIL_INTERVAL_MILES = 10000;

function latestFuelOdometer(entries: { date?: string; odometer?: unknown }[]): number | null {
  const ranked = entries
    .map((entry) => ({ date: String(entry.date || ''), odometer: reading(entry.odometer) }))
    .filter((entry): entry is { date: string; odometer: number } => entry.odometer != null && entry.date.length > 0)
    .sort((a, b) => b.date.localeCompare(a.date) || b.odometer - a.odometer);
  return ranked[0]?.odometer ?? null;
}

function newestOilMileage(entries: { date?: string; service_type?: string; mileage?: unknown }[]): number | null {
  const ranked = entries
    .filter((entry) => entry.service_type === 'Oil Change')
    .map((entry) => ({ date: String(entry.date || ''), mileage: reading(entry.mileage) }))
    .filter((entry): entry is { date: string; mileage: number } => entry.mileage != null)
    .sort((a, b) => b.date.localeCompare(a.date) || b.mileage - a.mileage);
  return ranked[0]?.mileage ?? null;
}

function mapsUrl(q: string) {
  return `https://maps.google.com/?q=${encodeURIComponent(q)}`;
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function VehiclePage() {
  const [activeTab, setActiveTab] = useState(0);
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (tab === 'fuel') setActiveTab(1);
  }, []);

  // Data
  const [vehicleInfo, setVehicleInfo] = useState<any>(null);
  const [fuelEntries, setFuelEntries] = useState<any[]>([]);
  const [maintEntries, setMaintEntries] = useState<any[]>([]);
  const [booted, setBooted] = useState(false);

  // Setup modal
  const [showSetup, setShowSetup] = useState(false);
  const [setupForm, setSetupForm] = useState<any>({
    year: new Date().getFullYear(), make: '', model: '', trim_level: '', color: '',
    vin: '', license_plate: '', purchase_date: '', purchase_price: undefined,
    oil_change_interval: 5000, registration_expires: '', inspection_expires: '',
  });
  const [setupSaving, setSetupSaving] = useState(false);

  // Add fuel modal
  const [showAddFuel, setShowAddFuel] = useState(false);
  const [deleteFuelId, setDeleteFuelId] = useState<string | null>(null);
  const [expandedFuel, setExpandedFuel] = useState<Set<string>>(new Set());

  // Add maintenance modal
  const [showAddMaint, setShowAddMaint] = useState(false);
  const [addMaint, setAddMaint] = useState({ date: '', service_type: 'Oil Change', mileage: '', cost: '', shop: '', notes: '' });
  const [maintSaving, setMaintSaving] = useState(false);
  const [deleteMaintId, setDeleteMaintId] = useState<string | null>(null);
  const [expandedMaint, setExpandedMaint] = useState<Set<string>>(new Set());

  // Edit fuel modal
  const [editFuelEntry, setEditFuelEntry] = useState<any | null>(null);

  // Edit maintenance modal
  const [editMaintEntry, setEditMaintEntry] = useState<any | null>(null);
  const [editMaint, setEditMaint] = useState({ date: '', service_type: 'Oil Change', mileage: '', cost: '', shop: '', notes: '' });
  const [editMaintSaving, setEditMaintSaving] = useState(false);

  // ─── Data fetching ─────────────────────────────────────────────────────────
  async function fetchAll(fresh = false) {
    if (fresh) clearStorageKeys(['vehicle-info', 'vehicle-fuel-v2', 'vehicle-fuel', 'vehicle-maint']);
    try {
      const [ri, rf, rm] = await Promise.all([
        freshFetch('/api/vehicle/info', { fresh }),
        freshFetch('/api/vehicle/fuel', { fresh }),
        freshFetch('/api/vehicle/maintenance', { fresh }),
      ]);
      if (ri.ok) { const d = await ri.json(); setVehicleInfo(d); localStorage.setItem('vehicle-info', JSON.stringify(d)); }
      if (rf.ok) {
        const d = await rf.json();
        setFuelEntries(d);
        try { localStorage.removeItem('vehicle-fuel'); localStorage.setItem('vehicle-fuel-v2', JSON.stringify(d)); } catch {}
      }
      if (rm.ok) { const d = await rm.json(); setMaintEntries(d); localStorage.setItem('vehicle-maint', JSON.stringify(d)); }
    } catch {}
  }

  useEffect(() => {
    try {
      const i = localStorage.getItem('vehicle-info'); if (i) setVehicleInfo(JSON.parse(i));
      const f = localStorage.getItem('vehicle-fuel-v2'); if (f) setFuelEntries(JSON.parse(f));
      const m = localStorage.getItem('vehicle-maint'); if (m) setMaintEntries(JSON.parse(m));
    } catch {}
    fetchAll(false).finally(() => setBooted(true));
  }, []);

  // ─── Derived calculations ──────────────────────────────────────────────────
  const allOdos = [...fuelEntries.map(e => e.odometer), ...maintEntries.map(e => e.mileage)].filter(Boolean);
  const currentMileage = allOdos.length > 0 ? Math.max(...allOdos) : null;

  const lastOilChange = [...maintEntries]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .find(e => e.service_type === 'Oil Change');
  const nextOilChangeMiles = lastOilChange && vehicleInfo?.oil_change_interval
    ? (lastOilChange.mileage || 0) + (vehicleInfo.oil_change_interval || 5000)
    : null;
  const milesUntilOil = nextOilChangeMiles != null && currentMileage != null
    ? nextOilChangeMiles - currentMileage
    : null;
  const fuelOdometer = latestFuelOdometer(fuelEntries);
  const oilMileage = newestOilMileage(maintEntries);
  const milesSinceOil = fuelOdometer != null && oilMileage != null ? fuelOdometer - oilMileage : null;
  const oilAmber = milesSinceOil != null && milesSinceOil * 10 >= OIL_INTERVAL_MILES * 9;

  const fuelYear = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/New_York' }).slice(0, 4);
  const yr = fuelYear;
  const fuelStats = useMemo(() => analyzeFuel(fuelEntries, fuelYear), [fuelEntries, fuelYear]);
  const lifetimeMPG = fuelStats.lifetimeMpg;
  const costPerMile = fuelStats.yearCostPerMile;
  const fuelEntriesWithMPG = useMemo(() => (
    [...fuelEntries]
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      .map((entry) => {
        const info = fuelStats.byId.get(String(entry.id));
        return {
          ...entry,
          mpg: info?.mpg ?? null,
          milesSinceLast: info?.milesSinceLast ?? null,
          costPerMile: info?.costPerMile ?? null,
          isFull: info ? info.isFull : true,
          suspect: info?.suspect ?? false,
        };
      })
  ), [fuelEntries, fuelStats]);
  const yrFuel = fuelEntries.filter(e => e.date?.startsWith(yr));
  const yrMaint = maintEntries.filter(e => e.date?.startsWith(yr));
  const yrFuelSpend = yrFuel.reduce((s, e) => s + (e.total_cost || 0), 0);
  const yrMaintSpend = yrMaint.reduce((s, e) => s + (e.cost || 0), 0);
  const yrTotal = yrFuelSpend + yrMaintSpend;

  const hasSetup = !!(vehicleInfo?.make);
  const editFuelStats = useMemo(
    () => (editFuelEntry ? analyzeFuel(fuelEntries.filter((entry) => entry.id !== editFuelEntry.id), fuelYear) : null),
    [editFuelEntry, fuelEntries, fuelYear],
  );
  const fuelByMonth = useMemo(() => {
    const groups = new Map<string, typeof fuelEntriesWithMPG>();
    fuelEntriesWithMPG.forEach((entry) => {
      const key = String(entry.date || '').slice(0, 7) || 'Undated';
      const list = groups.get(key) || [];
      list.push(entry);
      groups.set(key, list);
    });
    return Array.from(groups.entries());
  }, [fuelEntriesWithMPG]);

  // ─── Vehicle setup ─────────────────────────────────────────────────────────
  async function saveSetup() {
    setSetupSaving(true);
    try {
      await fetch('/api/vehicle/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(setupForm),
      });
      await fetchAll();
      setShowSetup(false);
    } catch {} finally { setSetupSaving(false); }
  }

  function openSetup() {
    setSetupForm(vehicleInfo ? {
      year: vehicleInfo.year, make: vehicleInfo.make || '', model: vehicleInfo.model || '',
      trim_level: vehicleInfo.trim_level || '', color: vehicleInfo.color || '',
      vin: vehicleInfo.vin || '', license_plate: vehicleInfo.license_plate || '',
      purchase_date: vehicleInfo.purchase_date || '', purchase_price: vehicleInfo.purchase_price,
      oil_change_interval: vehicleInfo.oil_change_interval || 5000,
      registration_expires: vehicleInfo.registration_expires || '',
      inspection_expires: vehicleInfo.inspection_expires || '',
    } : {
      year: new Date().getFullYear(), make: '', model: '', trim_level: '', color: '',
      vin: '', license_plate: '', purchase_date: '', purchase_price: undefined,
      oil_change_interval: 5000, registration_expires: '', inspection_expires: '',
    });
    setShowSetup(true);
  }

  // ─── Fuel CRUD ─────────────────────────────────────────────────────────────
  function openAddFuel() {
    setShowAddFuel(true);
  }

  async function deleteFuel(id: string) {
    try { await fetch(`/api/vehicle/fuel?id=${id}`, { method: 'DELETE' }); await fetchAll(); } catch {}
    setDeleteFuelId(null);
  }

  // ─── Maintenance CRUD ──────────────────────────────────────────────────────
  function openAddMaint() {
    setAddMaint({
      date: new Date().toLocaleDateString('sv-SE', { timeZone: 'America/New_York' }),
      service_type: 'Oil Change',
      mileage: currentMileage ? String(currentMileage) : '',
      cost: '', shop: '', notes: '',
    });
    setShowAddMaint(true);
  }

  async function saveAddMaint() {
    setMaintSaving(true);
    try {
      await fetch('/api/vehicle/maintenance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: addMaint.date, service_type: addMaint.service_type,
          mileage: parseInt(addMaint.mileage) || null,
          cost: parseFloat(addMaint.cost) || null,
          shop: addMaint.shop || null, notes: addMaint.notes || null,
        }),
      });
      await fetchAll();
      setShowAddMaint(false);
    } catch {} finally { setMaintSaving(false); }
  }

  async function deleteMaint(id: string) {
    try { await fetch(`/api/vehicle/maintenance?id=${id}`, { method: 'DELETE' }); await fetchAll(); } catch {}
    setDeleteMaintId(null);
  }

  async function saveEditMaint() {
    if (!editMaintEntry) return;
    setEditMaintSaving(true);
    try {
      await fetch(`/api/vehicle/maintenance?id=${editMaintEntry.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: editMaint.date, service_type: editMaint.service_type,
          mileage: parseInt(editMaint.mileage) || null,
          cost: parseFloat(editMaint.cost) || null,
          shop: editMaint.shop || null, notes: editMaint.notes || null,
        }),
      });
      await fetchAll();
      setEditMaintEntry(null);
    } catch {} finally { setEditMaintSaving(false); }
  }

  return (
    <>
      <PullToRefresh onRefresh={() => fetchAll(true)}>
        <div className="pb-24 min-h-screen bg-black text-white">

          {/* Sticky Tab Header Row Wrapper */}
          <div className="sticky top-0 z-30 bg-black border-b border-hairline">
            <div className="flex items-center justify-between page-top px-4 pb-3">
              <div>
                <h1 className="t-title text-white">
                  {hasSetup ? `${vehicleInfo.year} ${vehicleInfo.make}` : 'Vehicle'}
                </h1>
                <p className="t-caption mt-0.5 font-mono text-muted">
                  {hasSetup ? (vehicleInfo.license_plate || 'No plate set') : 'Set up vehicle metrics'}
                </p>
              </div>
            </div>

            {/* Tab switch mechanism layout wrapper */}
            <div className="flex border-t border-hairline">
              {TABS.map((tab, i) => (
                <button
                  key={tab}
                  onClick={() => { setActiveTab(i); window.scrollTo(0, 0); }}
                  className={`flex-1 py-3 text-xs font-semibold transition-colors ${
                    activeTab === i ? 'text-amber border-b-2 border-amber' : 'text-muted'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {/* ─── OVERVIEW TAB ─── */}
          {activeTab === 0 && (
            <div className="px-4 pt-4 space-y-3">
              <button type="button" onClick={openSetup} className="press w-full rounded-xl border border-hairline py-3 text-sm font-semibold text-amber">
                {hasSetup ? 'Edit vehicle info' : 'Set up vehicle'}
              </button>

              <div className="bg-surface-2 border border-hairline rounded-2xl p-4">
                <p className="text-amber text-xs font-semibold uppercase tracking-wider mb-2 font-mono">Specifications</p>
                {hasSetup ? (
                  <div className="grid grid-cols-2 gap-y-2 text-sm">
                    <div>
                      <p className="text-muted text-xs uppercase font-mono">Model</p>
                      <p className="text-white font-medium">{vehicleInfo.model} {vehicleInfo.trim_level && `(${vehicleInfo.trim_level})`}</p>
                    </div>
                    <div>
                      <p className="text-muted text-xs uppercase font-mono">Color</p>
                      <p className="text-white font-medium">{vehicleInfo.color || '—'}</p>
                    </div>
                    <div className="col-span-2 pt-1 border-t border-hairline/40 mt-1">
                      <p className="text-muted text-xs uppercase font-mono">VIN Identifier</p>
                      <p className="text-white font-mono text-xs mt-0.5 tracking-wider">{vehicleInfo.vin || '—'}</p>
                    </div>
                  </div>
                ) : (
                  <p className="text-muted text-sm py-2">Tap Set Up in the top header to configure details</p>
                )}
              </div>

              {/* Telemetry Grid */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-surface-2 border border-hairline rounded-2xl p-4">
                  <p className="text-muted text-xs uppercase tracking-wide mb-1.5 font-mono">Current Odometer</p>
                  <p className="text-white text-2xl font-mono font-bold">{currentMileage ? currentMileage.toLocaleString() : '—'}</p>
                  {currentMileage != null && <p className="text-muted text-xs mt-0.5">total miles</p>}
                </div>
                <div className="bg-surface-2 border border-hairline rounded-2xl p-4">
                  <p className="text-muted text-xs uppercase tracking-wide mb-1.5 font-mono">Next Oil Change</p>
                  {nextOilChangeMiles ? (
                    <>
                      <p className="text-white text-xl font-mono font-bold">{nextOilChangeMiles.toLocaleString()}</p>
                      {milesUntilOil != null && (
                        <p className="text-xs mt-0.5 font-mono font-bold" style={{ color: milesUntilOil < 0 ? 'var(--red)' : milesUntilOil < 500 ? 'var(--amber)' : 'var(--green)' }}>
                          {milesUntilOil > 0 ? `${milesUntilOil.toLocaleString()} mi left` : `${Math.abs(milesUntilOil).toLocaleString()} mi overdue`}
                        </p>
                      )}
                    </>
                  ) : <p className="text-muted text-sm mt-1">No log detected</p>}
                  {milesSinceOil != null && (
                    <div className="mt-3 border-t border-hairline pt-3">
                      <p className="text-muted text-xs uppercase tracking-wide font-mono">Miles since last oil change</p>
                      <p className={`text-xl font-mono font-bold ${oilAmber ? 'text-amber' : 'text-white'}`}>{milesSinceOil.toLocaleString()}</p>
                      <p className={`text-[11px] mt-0.5 font-mono ${oilAmber ? 'text-amber' : 'text-muted'}`}>of 10,000 mi</p>
                    </div>
                  )}
                </div>
                <div className="bg-surface-2 border border-hairline rounded-2xl p-4">
                  <p className="text-muted text-xs uppercase tracking-wide mb-1.5 font-mono">Fuel Efficiency</p>
                  {lifetimeMPG != null ? (
                    <>
                      <p className="text-white text-2xl font-mono font-bold">{lifetimeMPG.toFixed(1)}</p>
                      <p className="text-muted text-xs mt-0.5">Lifetime MPG</p>
                    </>
                  ) : <p className="text-muted text-sm mt-1">Requires 2+ logs</p>}
                </div>
                <div className="bg-surface-2 border border-hairline rounded-2xl p-4">
                  <p className="text-muted text-xs uppercase tracking-wide mb-1.5 font-mono">{yr} Cost Matrix</p>
                  {costPerMile != null ? (
                    <>
                      <p className="text-white text-2xl font-mono font-bold">${costPerMile.toFixed(2)}</p>
                      <p className="text-muted text-xs mt-0.5">per driving mile</p>
                    </>
                  ) : <p className="text-muted text-sm mt-1">No spend logged</p>}
                </div>
              </div>

              {/* Expirations alert container panel */}
              {(vehicleInfo?.registration_expires || vehicleInfo?.inspection_expires) && (
                <div className="bg-surface-2 border border-hairline rounded-2xl p-4">
                  <p className="text-white font-semibold mb-3">Regulatory Renewals</p>
                  <div className="space-y-2">
                    {vehicleInfo.registration_expires && (
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-secondary text-sm">Registration Expiry</p>
                          {isPastDue(vehicleInfo.registration_expires) ? (
                            <p className="text-[11px] font-semibold text-amber">Past due — check or update</p>
                          ) : null}
                        </div>
                        <p className="text-sm font-mono font-bold" style={{ color: renewalColor(vehicleInfo.registration_expires) }}>{fmtDate(vehicleInfo.registration_expires)}</p>
                      </div>
                    )}
                    {vehicleInfo.inspection_expires && (
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-secondary text-sm">Inspection Stickers</p>
                          {isPastDue(vehicleInfo.inspection_expires) ? (
                            <p className="text-[11px] font-semibold text-amber">Past due — check or update</p>
                          ) : null}
                        </div>
                        <p className="text-sm font-mono font-bold" style={{ color: renewalColor(vehicleInfo.inspection_expires) }}>{fmtDate(vehicleInfo.inspection_expires)}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Service lists display log summary layout panel wrapper */}
              <div className="bg-surface-2 border border-hairline rounded-2xl overflow-hidden">
                <div className="px-4 pt-4 pb-2 flex items-center justify-between">
                  <p className="text-white font-semibold">Recent Service Records</p>
                  {maintEntries.length > 5 && (
                    <button onClick={() => { setActiveTab(2); window.scrollTo(0, 0); }} className="text-amber text-xs font-semibold font-mono">See all</button>
                  )}
                </div>
                <div className="px-4 pb-4">
                  {maintEntries.length === 0 ? (
                    <>
                      <p className="text-muted text-sm italic">No maintenance logged yet</p>
                      <button
                        onClick={() => { setActiveTab(2); window.scrollTo(0, 0); setTimeout(openAddMaint, 50); }}
                        className="text-amber text-sm mt-1 font-semibold"
                      >
                        Log your first service →
                      </button>
                    </>
                  ) : (
                    <div className="space-y-2">
                      {maintEntries.slice(0, 5).map(e => (
                        <div key={e.id} className="flex items-center justify-between py-1.5 border-b border-hairline last:border-0">
                          <div>
                            <p className="text-white text-sm font-medium">{e.service_type}</p>
                            <p className="text-muted text-xs font-mono mt-0.5">{fmtDate(e.date)}{e.mileage ? ` · ${e.mileage.toLocaleString()} mi` : ''}</p>
                          </div>
                          <p className="text-secondary text-sm font-mono font-semibold">{e.cost ? fmt(e.cost) : '—'}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {yrTotal > 0 && (
                <div className="bg-surface-2 border border-hairline rounded-2xl p-4">
                  <p className="text-white font-semibold mb-3">{yr} Running Cost Summary</p>
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <p className="text-secondary text-sm">Fuel Spend</p>
                      <p className="text-secondary text-sm font-mono">{fmt(yrFuelSpend)}</p>
                    </div>
                    <div className="flex justify-between">
                      <p className="text-secondary text-sm">Maintenance</p>
                      <p className="text-secondary text-sm font-mono">{fmt(yrMaintSpend)}</p>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-hairline">
                      <p className="text-white text-sm font-semibold">Aggregate Cost Total</p>
                      <p className="text-white text-sm font-mono font-bold">{fmt(yrTotal)}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ─── FUEL TAB ─── */}
          {activeTab === 1 && (
            <div className="px-4 pt-4 space-y-3">
              {!booted ? (
                <div className="space-y-3">
                  <Skeleton className="h-40 w-full rounded-2xl" />
                  <Skeleton className="h-28 w-full rounded-2xl" />
                  <Skeleton className="h-16 w-full rounded-2xl" />
                </div>
              ) : (
                <>
                  <FuelInsights stats={fuelStats} />
                  <button type="button" onClick={openAddFuel} className="press w-full rounded-xl border border-hairline py-3 text-sm font-semibold text-amber">
                    Log fill-up
                  </button>
                </>
              )}

              {fuelEntriesWithMPG.length === 0 ? (
                booted ? null : <EmptyState icon={Fuel} sentence="No fill-ups logged yet." />
              ) : (
                fuelByMonth.map(([month, entries]) => (
                <div key={month} className="space-y-3">
                  <p className="t-label px-1 text-muted">{(() => {
                    const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
                    const [year, mon] = month.split('-');
                    const name = names[Number(mon) - 1];
                    return name ? `${name} ${year}` : month;
                  })()}</p>
                  {entries.map((e: any) => {
                  const expanded = expandedFuel.has(e.id);
                  return (
                    <div key={e.id} className="bg-surface-2 border border-hairline rounded-2xl overflow-hidden">
                      <div
                        className="p-4 flex items-center justify-between cursor-pointer active:bg-surface-3"
                        onClick={() => {
                          const next = new Set(expandedFuel);
                          expanded ? next.delete(e.id) : next.add(e.id);
                          setExpandedFuel(next);
                        }}
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-white font-bold font-mono">{fmt(e.total_cost)}</p>
                            {e.suspect ? (
                              <span className="rounded-md bg-amber/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber">Check</span>
                            ) : e.isFull === false ? (
                              <span className="rounded-md bg-surface-3 px-1.5 py-0.5 text-[11px] text-muted">Partial fill</span>
                            ) : e.mpg != null ? (
                              <span className="text-money text-xs font-mono bg-money/10 px-1.5 py-0.5 rounded-md font-bold">
                                {Number(e.mpg).toFixed(1)} MPG
                              </span>
                            ) : null}
                          </div>
                          <p className="text-muted text-xs mt-0.5 font-mono">
                            {fmtDate(e.date)}{e.odometer ? ` · ${e.odometer.toLocaleString()} mi` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 ml-2 shrink-0">
                          <p className="text-secondary text-sm font-mono font-medium">
                            {e.gallons ? `${Number(e.gallons).toFixed(2)} gal` : '—'}
                          </p>
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#555" strokeWidth="2"
                            style={{ transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
                            <path d="M6 9l6 6 6-6" />
                          </svg>
                        </div>
                      </div>

                      {expanded && (
                        <div className="px-4 pb-4 pt-3 border-t border-hairline space-y-2 bg-black/20">
                          <div className="grid grid-cols-2 gap-2 text-[11px] text-transfer font-mono">
                            <div>
                              <p className="text-muted uppercase tracking-wide">Miles since last</p>
                              <p className="text-white text-sm mt-0.5 font-bold">{e.milesSinceLast != null ? `${Number(e.milesSinceLast).toLocaleString('en-US')} mi` : '—'}</p>
                            </div>
                            <div>
                              <p className="text-muted uppercase tracking-wide">Cost per mile</p>
                              <p className="text-white text-sm mt-0.5 font-bold">{e.costPerMile != null ? `$${Number(e.costPerMile).toFixed(2)}` : '—'}</p>
                            </div>
                          </div>
                          {e.suspect ? (
                            <p className="text-[11px] text-amber">Check odometer or a missing fill-up before {formatEasternMonthDay(String(e.date || ''))}</p>
                          ) : null}
                          <div className="grid grid-cols-2 gap-2 text-xs text-transfer font-mono">
                            <div>
                              <p className="text-muted uppercase tracking-wide">Unit Pricing</p>
                              <p className="text-white text-sm mt-0.5 font-bold">{e.price_per_gallon ? `$${Number(e.price_per_gallon).toFixed(3)}/gal` : '—'}</p>
                            </div>
                            <div>
                              <p className="text-muted uppercase tracking-wide">Exact Fuel Volume</p>
                              <p className="text-white text-sm mt-0.5 font-bold">{e.gallons ? `${Number(e.gallons).toFixed(3)} gal` : '—'}</p>
                            </div>
                          </div>

                          {e.station && (
                            <div className="flex items-center justify-between pt-1 border-t border-hairline/40 mt-1">
                              <p className="text-secondary text-xs font-mono truncate max-w-[85%]">{e.station}</p>
                              <div onClick={(ev) => { ev.stopPropagation(); window.open(mapsUrl(e.station), '_blank'); }} className="cursor-pointer px-2 py-0.5 text-[12px] font-semibold text-amber">
                                Map
                              </div>
                            </div>
                          )}

                          {e.notes && <p className="text-secondary text-xs bg-black/40 p-2.5 rounded-xl whitespace-pre-wrap leading-relaxed">{e.notes}</p>}

                          <div className="flex items-center gap-4 pt-1">
                            <button
                              onClick={() => {
                                setEditFuelEntry(e);
                              }}
                              className="text-amber text-xs font-bold uppercase tracking-wider font-mono"
                            >
                              Edit record
                            </button>
                            <button onClick={() => setDeleteFuelId(e.id)} className="text-debt text-xs font-bold uppercase tracking-wider font-mono">
                              Delete record
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                  })}
                </div>
                ))
              )}
            </div>
          )}

          {/* ─── MAINTENANCE TAB ─── */}
          {activeTab === 2 && (
            <div className="px-4 pt-4 space-y-3">
              <button type="button" onClick={openAddMaint} className="press w-full rounded-xl border border-hairline py-3 text-sm font-semibold text-amber">
                Log service
              </button>

              {maintEntries.length === 0 ? (
                <div className="bg-surface-2 border border-hairline rounded-2xl p-6 text-center">
                  <p className="text-muted text-sm">No service records found</p>
                </div>
              ) : (
                maintEntries.map(e => {
                  const expanded = expandedMaint.has(e.id);
                  return (
                    <div key={e.id} className="bg-surface-2 border border-hairline rounded-2xl overflow-hidden">
                      <div
                        className="p-4 flex items-center justify-between cursor-pointer active:bg-surface-3"
                        onClick={() => {
                          const next = new Set(expandedMaint);
                          expanded ? next.delete(e.id) : next.add(e.id);
                          setExpandedMaint(next);
                        }}
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-white font-semibold text-sm">{e.service_type}</p>
                          <p className="text-muted text-xs font-mono mt-0.5">{fmtDate(e.date)}{e.mileage ? ` · ${e.mileage.toLocaleString()} mi` : ''}</p>
                        </div>
                        <div className="flex items-center gap-3 ml-2 shrink-0">
                          <p className="text-secondary text-sm font-mono font-semibold">{e.cost ? fmt(e.cost) : '—'}</p>
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#555" strokeWidth="2"
                            style={{ transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
                            <path d="M6 9l6 6 6-6" />
                          </svg>
                        </div>
                      </div>
                      {expanded && (
                        <div className="px-4 pb-4 pt-3 border-t border-hairline space-y-2 bg-black/20">
                          {e.shop ? (
                            <div className="flex items-center justify-between border-b border-hairline/40 pb-1 mb-1">
                              <p className="text-secondary text-xs font-mono truncate max-w-[85%]">{e.shop}</p>
                              <div onClick={(ev) => { ev.stopPropagation(); window.open(mapsUrl(e.shop), '_blank'); }} className="text-amber px-2 py-0.5 active:opacity-40 cursor-pointer" aria-label="View on Google Maps">
                                <span className="text-sm">📍</span>
                              </div>
                            </div>
                          ) : null}
                          {e.notes ? <p className="text-secondary text-xs bg-black/40 p-2.5 rounded-xl whitespace-pre-wrap leading-relaxed">{e.notes}</p> : null}
                          <div className="flex items-center gap-4 pt-1">
                            <button
                              onClick={() => {
                                setEditMaintEntry(e);
                                setEditMaint({ date: e.date || '', service_type: e.service_type || 'Oil Change', mileage: e.mileage != null ? String(e.mileage) : '', cost: e.cost != null ? String(e.cost) : '', shop: e.shop || '', notes: e.notes || '' });
                              }}
                              className="text-amber text-xs font-bold uppercase tracking-wider font-mono"
                            >
                              Edit record
                            </button>
                            <button onClick={() => setDeleteMaintId(e.id)} className="text-debt text-xs font-bold uppercase tracking-wider font-mono">Delete record</button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

        </div>
      </PullToRefresh>

      {/* ═══════════════════════════════════════════════════════════════
          VIEWPORT FIXED ELEMENT SPECIFICATION MODALS BOUNDED SIBLINGS
      ═══════════════════════════════════════════════════════════════ */}

      {/* Setup Attributes Modal */}
      {showSetup && (
        <Modal
          title="Vehicle Attributes"
          onClose={() => setShowSetup(false)}
          align="center"
          footer={
            <div className="flex gap-3">
              <button type="button" onClick={() => setShowSetup(false)} className="flex-1 py-3 rounded-xl bg-surface-3 text-white text-base font-semibold">Cancel</button>
              <button type="button" onClick={saveSetup} disabled={setupSaving} className="flex-1 py-3 rounded-xl bg-amber text-black text-base font-semibold disabled:opacity-50">
                {setupSaving ? 'Saving...' : 'Save Configuration'}
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            <FormSection title="Vehicle">
              <FormRow label="Year" type="number" inputMode="numeric" value={setupForm.year || ''} placeholder={String(new Date().getFullYear())} onChange={(value) => setSetupForm((f: any) => ({ ...f, year: value }))} />
              <FormRow label="Make" value={setupForm.make || ''} placeholder="e.g., Chevrolet" onChange={(value) => setSetupForm((f: any) => ({ ...f, make: value }))} />
              <FormRow label="Model" value={setupForm.model || ''} placeholder="e.g., Silverado" onChange={(value) => setSetupForm((f: any) => ({ ...f, model: value }))} />
              <FormRow label="Trim" value={setupForm.trim_level || ''} placeholder="e.g., LTZ" onChange={(value) => setSetupForm((f: any) => ({ ...f, trim_level: value }))} />
              <FormRow label="Color" value={setupForm.color || ''} placeholder="e.g., Black" onChange={(value) => setSetupForm((f: any) => ({ ...f, color: value }))} />
              <FormRow label="Plate" value={setupForm.license_plate || ''} placeholder="e.g., XXXXXXX" onChange={(value) => setSetupForm((f: any) => ({ ...f, license_plate: value }))} />
              <FormRow label="VIN" value={setupForm.vin || ''} placeholder="17-digit VIN" onChange={(value) => setSetupForm((f: any) => ({ ...f, vin: value }))} />
            </FormSection>
            <FormSection title="Purchase">
              <FormRow label="Date" type="date" value={setupForm.purchase_date || ''} onChange={(value) => setSetupForm((f: any) => ({ ...f, purchase_date: value }))} />
              <FormRow label="Price" type="number" inputMode="decimal" value={setupForm.purchase_price || ''} placeholder="e.g., 42000" onChange={(value) => setSetupForm((f: any) => ({ ...f, purchase_price: parseFloat(value) || undefined }))} />
            </FormSection>
            <FormSection title="Reminders">
              <FormRow label="Oil interval" type="select" value={String(setupForm.oil_change_interval || 5000)} onChange={(value) => setSetupForm((f: any) => ({ ...f, oil_change_interval: parseInt(value, 10) }))} options={OIL_INTERVALS.map((n) => ({ value: String(n), label: `${n.toLocaleString()} miles tracking` }))} />
              <FormRow label="Registration" type="date" value={setupForm.registration_expires || ''} onChange={(value) => setSetupForm((f: any) => ({ ...f, registration_expires: value }))} />
              <FormRow label="Inspection" type="date" value={setupForm.inspection_expires || ''} onChange={(value) => setSetupForm((f: any) => ({ ...f, inspection_expires: value }))} />
            </FormSection>
          </div>
        </Modal>
      )}

      {showAddFuel && (
        <FuelLogForm
          title="Log Fuel Fill-Up"
          previousOdometer={fuelStats.lastFillOdometer}
          sinceLastFull={fuelStats.sinceLastFull}
          onClose={() => setShowAddFuel(false)}
          onSaved={fetchAll}
        />
      )}

      {/* Log Maintenance Modal */}
      {showAddMaint && (
        <Modal
          title="Log Maintenance Service"
          onClose={() => setShowAddMaint(false)}
          align="center"
          footer={
            <div className="flex gap-3">
              <button type="button" onClick={() => setShowAddMaint(false)} className="flex-1 py-3 rounded-xl bg-surface-3 text-white text-base font-semibold">Cancel</button>
              <button type="button" onClick={saveAddMaint} disabled={maintSaving} className="flex-1 py-3 rounded-xl bg-amber text-black text-base font-semibold disabled:opacity-50">
                {maintSaving ? 'Saving...' : 'Log Service Record'}
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            <FormSection>
              <FormRow label="Date" type="date" value={addMaint.date} onChange={(value) => setAddMaint(f => ({ ...f, date: value }))} />
              <FormRow label="Service" type="select" value={addMaint.service_type} onChange={(value) => setAddMaint(f => ({ ...f, service_type: value }))} options={SERVICE_TYPES} />
              <FormRow label="Mileage" type="number" inputMode="numeric" value={addMaint.mileage} placeholder="Odometer" onChange={(value) => setAddMaint(f => ({ ...f, mileage: value }))} />
              <FormRow label="Cost ($)" type="number" inputMode="decimal" step="0.01" value={addMaint.cost} placeholder="Invoice total" onChange={(value) => setAddMaint(f => ({ ...f, cost: value }))} />
              <PlacesInput label="Shop" value={addMaint.shop} onChange={(value) => setAddMaint(f => ({ ...f, shop: value }))} placeholder="Search service facilities..." />
              <FormRow label="Notes" value={addMaint.notes} placeholder="Parts, details…" onChange={(value) => setAddMaint(f => ({ ...f, notes: value }))} />
            </FormSection>
          </div>
        </Modal>
      )}

      {editFuelEntry && (
        <FuelLogForm
          title="Modify Fuel Log Entry"
          entryId={editFuelEntry.id}
          filledToFull={editFuelEntry.isFull !== false}
          previousOdometer={editFuelStats?.lastFillOdometer ?? null}
          sinceLastFull={editFuelStats?.sinceLastFull ?? null}
          initial={{
            date: editFuelEntry.date || '',
            gallons: editFuelEntry.gallons != null ? String(editFuelEntry.gallons) : '',
            price_per_gallon: editFuelEntry.price_per_gallon != null ? String(editFuelEntry.price_per_gallon) : '',
            total_cost: editFuelEntry.total_cost != null ? String(editFuelEntry.total_cost) : '',
            odometer: editFuelEntry.odometer != null ? String(editFuelEntry.odometer) : '',
            station: editFuelEntry.station || '',
            notes: editFuelEntry.notes || '',
          }}
          onClose={() => setEditFuelEntry(null)}
          onSaved={fetchAll}
        />
      )}

      {/* Edit Maintenance Modal */}
      {editMaintEntry && (
        <Modal
          title="Modify Service Record"
          onClose={() => setEditMaintEntry(null)}
          align="center"
          footer={
            <div className="flex gap-3">
              <button type="button" onClick={() => setEditMaintEntry(null)} className="flex-1 py-3 rounded-xl bg-surface-3 text-white text-base font-semibold">Cancel</button>
              <button type="button" onClick={saveEditMaint} disabled={editMaintSaving} className="flex-1 py-3 rounded-xl bg-amber text-black text-base font-semibold disabled:opacity-50">
                {editMaintSaving ? 'Saving...' : 'Save Modifications'}
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            <FormSection>
              <FormRow label="Date" type="date" value={editMaint.date} onChange={(value) => setEditMaint(f => ({ ...f, date: value }))} />
              <FormRow label="Service" type="select" value={editMaint.service_type} onChange={(value) => setEditMaint(f => ({ ...f, service_type: value }))} options={SERVICE_TYPES} />
              <FormRow label="Mileage" type="number" inputMode="numeric" value={editMaint.mileage} onChange={(value) => setEditMaint(f => ({ ...f, mileage: value }))} />
              <FormRow label="Cost ($)" type="number" inputMode="decimal" step="0.01" value={editMaint.cost} onChange={(value) => setEditMaint(f => ({ ...f, cost: value }))} />
              <PlacesInput label="Shop" value={editMaint.shop} onChange={(value) => setEditMaint(f => ({ ...f, shop: value }))} placeholder="Search shops..." />
              <FormRow label="Notes" value={editMaint.notes} onChange={(value) => setEditMaint(f => ({ ...f, notes: value }))} />
            </FormSection>
          </div>
        </Modal>
      )}

      {/* Delete Fuel Confirmation Sheet */}
      {deleteFuelId && (
        <Modal
          title="Delete Fuel Log Entry?"
          onClose={() => setDeleteFuelId(null)}
          align="sheet"
          footer={
            <div className="flex gap-3">
              <button type="button" onClick={() => setDeleteFuelId(null)} className="flex-1 py-3 rounded-xl bg-surface-3 text-white text-base font-semibold">Keep</button>
              <button type="button" onClick={() => deleteFuel(deleteFuelId)} className="flex-1 py-3 rounded-xl bg-debt text-white text-base font-semibold">Delete record</button>
            </div>
          }
        >
          <p className="text-center text-sm text-transfer">This action resets the historical calculations basis</p>
        </Modal>
      )}

      {/* Delete Maintenance Confirmation Sheet */}
      {deleteMaintId && (
        <Modal
          title="Delete Service Record?"
          onClose={() => setDeleteMaintId(null)}
          align="sheet"
          footer={
            <div className="flex gap-3">
              <button type="button" onClick={() => setDeleteMaintId(null)} className="flex-1 py-3 rounded-xl bg-surface-3 text-white text-base font-semibold">Keep</button>
              <button type="button" onClick={() => deleteMaint(deleteMaintId)} className="flex-1 py-3 rounded-xl bg-debt text-white text-base font-semibold">Delete record</button>
            </div>
          }
        >
          <p className="text-center text-sm text-transfer">This permanent change resets your vehicle service timeline</p>
        </Modal>
      )}
    </>
  );
}