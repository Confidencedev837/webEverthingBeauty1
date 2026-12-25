import React, { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import { Coordinates, reverseGeocodeAreaLabel } from '../services/locationDistance';

interface NearMeLocationNoteProps {
  coords: Coordinates;
  radiusKm: number;
  resultCount: number;
  noun: 'services' | 'specialists';
}

/**
 * Quiet one-line proof that Near Me is working: shows the place the results are centred on.
 * Uses the app sans font only.
 */
const NearMeLocationNote: React.FC<NearMeLocationNoteProps> = ({
  coords,
  radiusKm,
  resultCount,
  noun,
}) => {
  const [areaLabel, setAreaLabel] = useState<string | null>(null);
  const [resolving, setResolving] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setResolving(true);
    void reverseGeocodeAreaLabel(coords, controller.signal).then((label) => {
      if (controller.signal.aborted) return;
      setAreaLabel(label);
      setResolving(false);
    });
    return () => controller.abort();
  }, [coords.lat, coords.lng]);

  const singular = noun === 'services' ? 'service' : 'beauty agent';
  const plural = noun === 'services' ? 'services' : 'beauty agents';
  const countText = `${resultCount} ${resultCount === 1 ? singular : plural} within ${radiusKm} km`;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-start gap-2.5 text-sm font-sans text-[#5E586B] dark:text-[#A09BAE]"
    >
      <MapPin className="w-4 h-4 mt-0.5 shrink-0 text-brand-interactive" aria-hidden="true" />
      <p className="leading-snug">
        {resolving ? (
          <span className="inline-block h-3.5 w-40 rounded-full bg-brand-interactive/10 animate-pulse align-middle" />
        ) : areaLabel ? (
          <>
            You are in{' '}
            <span className="font-bold text-[#191521] dark:text-white">{areaLabel}</span>
          </>
        ) : (
          <span className="font-bold text-[#191521] dark:text-white">Your current location</span>
        )}
        <span className="text-[#8C859B] dark:text-[#7F7A8E]"> · {countText}</span>
      </p>
    </div>
  );
};

export default NearMeLocationNote;
