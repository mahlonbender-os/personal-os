'use client';

import { useState, useEffect, useRef } from 'react';
import { MapPin, X } from 'lucide-react';

interface Prediction {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
}

interface Coords {
  lat: number;
  lng: number;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export default function LocationAutocomplete({ value, onChange, placeholder = 'Location' }: Props) {
  const [input, setInput] = useState(value);
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [loading, setLoading] = useState(false);
  const [coords, setCoords] = useState<Coords | null>(null);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Get user's location once on mount
  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        // Permission denied or unavailable — fall back to no bias
        // Hardcode Reading, PA as fallback since that's where you are
        setCoords({ lat: 40.3356, lng: -75.9269 });
      },
      { timeout: 5000 }
    );
  }, []);

  // Sync external value changes
  useEffect(() => {
    setInput(value);
  }, [value]);

  // Debounced search
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (!input || input.trim().length < 2) {
      setPredictions([]);
      setShowDropdown(false);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ input: input.trim() });
        if (coords) {
          params.set('lat', String(coords.lat));
          params.set('lng', String(coords.lng));
        }

        const res = await fetch(`/api/places?${params}`);
        const data = await res.json();

        if (data.predictions && data.predictions.length > 0) {
          setPredictions(data.predictions);
          setShowDropdown(true);
        } else {
          setPredictions([]);
          setShowDropdown(false);
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }, 350);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [input, coords]);

  // Close dropdown when tapping outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelect = (prediction: Prediction) => {
    setInput(prediction.description);
    onChange(prediction.description);
    setPredictions([]);
    setShowDropdown(false);
  };

  const handleClear = () => {
    setInput('');
    onChange('');
    setPredictions([]);
    setShowDropdown(false);
  };

  const handleInputChange = (val: string) => {
    setInput(val);
    if (!val) onChange('');
  };

  return (
    <div ref={containerRef}>
      <div className="flex items-center px-4 py-3.5">
        <input
          type="text"
          value={input}
          onChange={(e) => handleInputChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 bg-transparent text-base text-white placeholder-[#555] outline-none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />
        {loading && (
          <div className="w-4 h-4 border-2 border-[#333] border-t-[#f0a050] rounded-full animate-spin ml-2 shrink-0" />
        )}
        {input && !loading && (
          <button type="button" onClick={handleClear} className="ml-2 shrink-0 text-[#888]">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* In-flow so a modal's overflow clipping cannot hide suggestions */}
      {showDropdown && predictions.length > 0 && (
        <div className="border-t border-[#1a1a1a] bg-[#111]">
          {predictions.map((prediction, index) => (
            <button
              type="button"
              key={prediction.placeId}
              onClick={() => handleSelect(prediction)}
              className={`w-full flex items-start gap-3 px-4 py-3 text-left active:bg-[#1a1a1a] ${
                index < predictions.length - 1 ? 'border-b border-[#1a1a1a]' : ''
              }`}
            >
              <div className="w-7 h-7 rounded-full bg-[#1c1c1e] flex items-center justify-center shrink-0 mt-0.5">
                <MapPin className="w-3.5 h-3.5 text-[#f0a050]" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white truncate">{prediction.mainText}</p>
                {prediction.secondaryText && (
                  <p className="text-xs text-[#888] truncate mt-0.5">{prediction.secondaryText}</p>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}