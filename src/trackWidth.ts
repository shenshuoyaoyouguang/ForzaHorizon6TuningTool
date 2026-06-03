import type { TrackWidthUpgrade } from './types';

export const trackWidthUpgradeOptions: TrackWidthUpgrade[] = [
  'stock',
  'plus10',
  'plus20',
  'plus30',
];

export function normalizeTrackWidthUpgrade(value?: string): TrackWidthUpgrade {
  return trackWidthUpgradeOptions.includes(value as TrackWidthUpgrade)
    ? (value as TrackWidthUpgrade)
    : 'stock';
}
