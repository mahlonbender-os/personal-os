'use client';

import { useState } from 'react';
import Modal from '@/components/Modal';
import PlacesInput from '@/components/PlacesInput';
import { FormError, FormSection } from '@/components/form/FormSection';
import { FormRow } from '@/components/form/FormRow';
import { easternToday } from '@/lib/dates';
import { clearStorageKeys } from '@/lib/freshFetch';

export type FuelDraft = {
  date: string;
  gallons: string;
  price_per_gallon: string;
  total_cost: string;
  odometer: string;
  station: string;
  notes: string;
};

function blankFuel(date = easternToday()): FuelDraft {
  return {
    date,
    gallons: '',
    price_per_gallon: '',
    total_cost: '',
    odometer: '',
    station: '',
    notes: '',
  };
}

/** Empty stays null. A real 0 is kept — do not use `|| null`. */
function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = parseFloat(trimmed);
  return Number.isFinite(n) ? n : null;
}

function parseOptionalInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = parseInt(trimmed, 10);
  return Number.isFinite(n) ? n : null;
}

export default function FuelLogForm({
  title,
  entryId = null,
  initial,
  onClose,
  onSaved,
}: {
  title: string;
  entryId?: string | null;
  initial?: Partial<FuelDraft>;
  onClose: () => void;
  onSaved?: () => void | Promise<void>;
}) {
  const [form, setForm] = useState<FuelDraft>({ ...blankFuel(), ...initial });
  const [autoCalc, setAutoCalc] = useState(!entryId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function setField(field: keyof FuelDraft, value: string) {
    setForm((current) => {
      const next = { ...current, [field]: value };
      if (autoCalc && (field === 'gallons' || field === 'price_per_gallon')) {
        const gallons = parseFloat(field === 'gallons' ? value : current.gallons);
        const price = parseFloat(field === 'price_per_gallon' ? value : current.price_per_gallon);
        if (!Number.isNaN(gallons) && !Number.isNaN(price)) next.total_cost = (gallons * price).toFixed(2);
      }
      return next;
    });
  }

  function resetAutoCalc() {
    setForm((current) => {
      const gallons = parseFloat(current.gallons);
      const price = parseFloat(current.price_per_gallon);
      if (Number.isNaN(gallons) || Number.isNaN(price)) return current;
      return { ...current, total_cost: (gallons * price).toFixed(2) };
    });
    setAutoCalc(true);
  }

  async function handleSave() {
    setError('');
    if (!form.gallons.trim() || !form.total_cost.trim()) {
      setError('Gallons and total are required');
      return;
    }
    if (!form.date) {
      setError('Date is required');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        date: form.date,
        gallons: parseOptionalNumber(form.gallons),
        price_per_gallon: parseOptionalNumber(form.price_per_gallon),
        total_cost: parseOptionalNumber(form.total_cost),
        odometer: parseOptionalInt(form.odometer),
        station: form.station.trim() || null,
        notes: form.notes.trim() || null,
      };
      const url = entryId ? `/api/vehicle/fuel?id=${encodeURIComponent(entryId)}` : '/api/vehicle/fuel';
      const res = await fetch(url, {
        method: entryId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed');
      }
      clearStorageKeys(['vehicle-fuel']);
      await onSaved?.();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={title}
      onClose={onClose}
      headerRight={
        <button type="button" onClick={handleSave} disabled={saving} className="text-base font-semibold text-[#f0a050] disabled:opacity-40">
          {saving ? 'Saving…' : 'Save'}
        </button>
      }
    >
      <div className="space-y-3">
        <FormSection>
          <FormRow label="Date" type="date" value={form.date} onChange={(value) => setField('date', value)} />
          <FormRow
            label="Gallons"
            type="number"
            inputMode="decimal"
            step="0.001"
            value={form.gallons}
            onChange={(value) => setField('gallons', value)}
            placeholder="0.000"
          />
          <FormRow
            label="Price/gal ($)"
            type="number"
            inputMode="decimal"
            step="0.001"
            value={form.price_per_gallon}
            onChange={(value) => setField('price_per_gallon', value)}
            placeholder="3.499"
          />
          <div className="flex min-w-0 items-center gap-3 border-b border-white/10 px-4 py-3 last:border-b-0">
            <div className="w-28 shrink-0">
              <span className="text-sm leading-tight text-[#888]">Total ($)</span>
              {autoCalc ? (
                <p className="text-[10px] text-[#555]">Calculated</p>
              ) : (
                <button type="button" onClick={resetAutoCalc} className="text-[10px] font-semibold text-[#f0a050]">
                  Reset auto-calc
                </button>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                value={form.total_cost}
                placeholder="Auto-calc"
                onChange={(event) => {
                  setAutoCalc(false);
                  setField('total_cost', event.target.value);
                }}
                className="min-w-0 w-full max-w-full bg-transparent text-right text-base text-white outline-none placeholder-[#444]"
              />
            </div>
          </div>
          <FormRow
            label="Odometer"
            type="number"
            inputMode="numeric"
            value={form.odometer}
            onChange={(value) => setField('odometer', value)}
            placeholder="Optional"
          />
          <PlacesInput
            label="Station"
            value={form.station}
            onChange={(value) => setField('station', value)}
            placeholder="Search gas stations..."
          />
          <FormRow label="Notes" value={form.notes} onChange={(value) => setField('notes', value)} placeholder="Optional" />
        </FormSection>
        <FormError>{error}</FormError>
      </div>
    </Modal>
  );
}
