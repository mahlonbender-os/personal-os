'use client';

import { useRef, useState } from 'react';

type Prediction = { place_id: string; description: string };

/** Station / shop search. Auto-Locate sits inside the value so the field matches the other rows. */
export default function PlacesInput({
  label,
  value,
  onChange,
  placeholder = 'Search location...',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [open, setOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function onInput(val: string) {
    onChange(val);
    if (timer.current) clearTimeout(timer.current);
    if (val.length < 2) {
      setPredictions([]);
      setOpen(false);
      return;
    }
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/places?input=${encodeURIComponent(val)}`);
        const data = await res.json();
        const list = (data.predictions || []).map((p: { placeId?: string; place_id?: string; description: string }) => ({
          place_id: p.placeId || p.place_id || '',
          description: p.description,
        }));
        setPredictions(list);
        setOpen(list.length > 0);
      } catch {
        setPredictions([]);
        setOpen(false);
      }
    }, 350);
  }

  function triggerGPS() {
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your mobile PWA envelope wrapper.');
      return;
    }
    if (navigator.vibrate) navigator.vibrate(12);
    setLocating(true);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const { latitude, longitude } = position.coords;
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}`,
          );
          if (res.ok) {
            const data = await res.json();
            const addr = data.address;
            const poi = data.name || addr.amenity || addr.shop || addr.fuel || addr.industrial || '';
            const road = addr.road || '';
            const town = addr.city || addr.town || addr.village || addr.suburb || 'Reading';
            const state = addr.state_code || addr.state || 'PA';
            let scaffoldedText = '';
            if (poi) scaffoldedText = `${poi}, ${town}, ${state}`;
            else if (road) scaffoldedText = `${road}, ${town}, ${state}`;
            else scaffoldedText = `${town}, ${state}`;
            onChange(scaffoldedText);
          }
        } catch (err) {
          console.error('Reverse geocoding pipeline drop:', err);
        } finally {
          setLocating(false);
        }
      },
      (error) => {
        setLocating(false);
        alert(`GPS hardware timed out: ${error.message}`);
      },
      { enableHighAccuracy: true, timeout: 7000 },
    );
  }

  return (
    <div className="min-w-0 border-b border-white/10 last:border-b-0">
      <div className="flex min-w-0 items-center gap-3 px-4 py-3">
        <span className="w-28 shrink-0 text-sm leading-tight text-[#888]">{label}</span>
        <div className="relative min-w-0 flex-1">
          <input
            type="text"
            value={value}
            onChange={(e) => onInput(e.target.value)}
            onFocus={() => predictions.length > 0 && setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 200)}
            placeholder={placeholder}
            className="min-w-0 w-full max-w-full bg-transparent pr-7 text-right text-base text-white outline-none placeholder-[#444]"
          />
          <button
            type="button"
            onClick={triggerGPS}
            disabled={locating}
            aria-label={locating ? 'Locating' : 'Auto-Locate'}
            className="absolute right-0 top-1/2 -translate-y-1/2 text-[#f0a050] disabled:opacity-40"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
            </svg>
          </button>
        </div>
      </div>
      {open && (
        <div className="max-h-44 overflow-y-auto overscroll-contain border-t border-white/10">
          {predictions.map((p, i) => (
            <button
              type="button"
              key={p.place_id || i}
              onMouseDown={() => {
                onChange(p.description);
                setPredictions([]);
                setOpen(false);
              }}
              className="w-full min-w-0 border-b border-white/10 px-4 py-2.5 text-left text-base last:border-0 active:bg-white/5"
            >
              <span className="mr-2 text-[#f0a050]">📍</span>
              <span className="text-[#ccc]">{p.description}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
