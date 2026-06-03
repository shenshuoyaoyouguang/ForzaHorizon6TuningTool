export const STOCK_BODY_KIT = 'stock';

export const bodyKitOptions = [
  STOCK_BODY_KIT,
  'ADRO',
  'APR Performance',
  'Battle Aero',
  'Chargespeed',
  'Do-Luck',
  'Duke Dynamics',
  'Factory Fender Flares & Conversions',
  'Forza Designed',
  'Forza Off-Road/Rally',
  'HKS',
  'Innovate Composites',
  'KRC Japan',
  'Liberty Walk',
  'MUGEN',
  'Origin Lab',
  'Pickup Design',
  'Robot Craftsman',
  'Rocket Bunny',
  'RWB',
  'Sigala Designs',
  'SSWORXS',
  'StreetHunters',
  'Streetfighters L.A',
  'Tony Star Performance',
  'Triple Seven',
  'Varis',
  'Lynk & Co TCR',
  'TCP Magic',
] as const;

export function normalizeBodyKit(value?: string) {
  const safeValue = typeof value === 'string' ? value.trim() : '';

  if (
    safeValue === '' ||
    safeValue === 'Stock' ||
    safeValue === 'No body kit' ||
    safeValue === 'Kein Bodykit' ||
    safeValue === 'Aucun kit carrosserie' ||
    safeValue === 'Nessun body kit'
  ) {
    return STOCK_BODY_KIT;
  }

  return bodyKitOptions.includes(safeValue as (typeof bodyKitOptions)[number])
    ? safeValue
    : STOCK_BODY_KIT;
}
