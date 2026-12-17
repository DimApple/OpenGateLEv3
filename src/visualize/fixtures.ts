import type { PlanElement } from '../model/types';
import { kelvinColor } from './plan';

export type LightGroup = 'COB / Monolight' | 'Panels' | 'Tubes' | 'Fresnel & HMI' | 'Practical & Specialty';
export type LightSymbol = 'cob' | 'panel' | 'mat' | 'tube' | 'fresnel' | 'hmi' | 'practical' | 'bounce';

export interface LightFixture {
  id: string;
  name: string;
  group: LightGroup;
  defaultKelvin: number;
  biColor?: boolean;
  rgb?: boolean;
  baseSpread: number;
  baseRange: number;
  wattage: number;
  symbol: LightSymbol;
  defaultModifier: string;
  defaultStand: string;
}

export const LIGHT_GROUPS: LightGroup[] = [
  'COB / Monolight',
  'Panels',
  'Tubes',
  'Fresnel & HMI',
  'Practical & Specialty',
];

export const LIGHT_FIXTURES: LightFixture[] = [
  // COB / Monolight
  {
    id: 'cob-60',
    name: 'Mini COB 60W',
    group: 'COB / Monolight',
    defaultKelvin: 5600,
    biColor: true,
    baseSpread: 55,
    baseRange: 9,
    wattage: 60,
    symbol: 'cob',
    defaultModifier: 'None',
    defaultStand: 'C-Stand',
  },
  {
    id: 'cob-300',
    name: 'COB 300X',
    group: 'COB / Monolight',
    defaultKelvin: 5600,
    biColor: true,
    baseSpread: 55,
    baseRange: 13,
    wattage: 350,
    symbol: 'cob',
    defaultModifier: 'None',
    defaultStand: 'C-Stand',
  },
  {
    id: 'cob-600',
    name: 'COB 600D',
    group: 'COB / Monolight',
    defaultKelvin: 5600,
    baseSpread: 55,
    baseRange: 17,
    wattage: 600,
    symbol: 'cob',
    defaultModifier: 'None',
    defaultStand: 'Combo Stand',
  },
  {
    id: 'cob-1200',
    name: 'COB 1200D',
    group: 'COB / Monolight',
    defaultKelvin: 5600,
    baseSpread: 50,
    baseRange: 22,
    wattage: 1200,
    symbol: 'cob',
    defaultModifier: 'None',
    defaultStand: 'Junior Stand',
  },
  // Panels & Mats
  {
    id: 'panel-1x1',
    name: 'LED Panel 1x1',
    group: 'Panels',
    defaultKelvin: 5600,
    biColor: true,
    rgb: true,
    baseSpread: 78,
    baseRange: 10,
    wattage: 120,
    symbol: 'panel',
    defaultModifier: 'None',
    defaultStand: 'C-Stand',
  },
  {
    id: 'panel-2x1',
    name: 'LED Panel 2x1',
    group: 'Panels',
    defaultKelvin: 5600,
    biColor: true,
    rgb: true,
    baseSpread: 82,
    baseRange: 14,
    wattage: 400,
    symbol: 'panel',
    defaultModifier: 'None',
    defaultStand: 'Combo Stand',
  },
  {
    id: 'mat-2x2',
    name: 'LED Mat 2x2',
    group: 'Panels',
    defaultKelvin: 5600,
    biColor: true,
    rgb: true,
    baseSpread: 90,
    baseRange: 13,
    wattage: 200,
    symbol: 'mat',
    defaultModifier: 'Dome / Softbox',
    defaultStand: 'C-Stand',
  },
  {
    id: 'mat-4x4',
    name: 'LED Mat 4x4',
    group: 'Panels',
    defaultKelvin: 5600,
    biColor: true,
    rgb: true,
    baseSpread: 95,
    baseRange: 17,
    wattage: 600,
    symbol: 'mat',
    defaultModifier: 'Dome / Softbox',
    defaultStand: 'Combo Stand',
  },
  // Tubes
  {
    id: 'tube-2ft',
    name: 'RGB Tube 2ft',
    group: 'Tubes',
    defaultKelvin: 4500,
    biColor: true,
    rgb: true,
    baseSpread: 135,
    baseRange: 7,
    wattage: 25,
    symbol: 'tube',
    defaultModifier: 'None',
    defaultStand: 'C-Stand',
  },
  {
    id: 'tube-4ft',
    name: 'RGB Tube 4ft',
    group: 'Tubes',
    defaultKelvin: 4500,
    biColor: true,
    rgb: true,
    baseSpread: 145,
    baseRange: 9,
    wattage: 50,
    symbol: 'tube',
    defaultModifier: 'None',
    defaultStand: 'C-Stand',
  },
  {
    id: 'tube-8ft',
    name: 'Pixel Tube 8ft',
    group: 'Tubes',
    defaultKelvin: 5600,
    biColor: true,
    rgb: true,
    baseSpread: 150,
    baseRange: 12,
    wattage: 100,
    symbol: 'tube',
    defaultModifier: 'None',
    defaultStand: 'Cardellini / Clamp',
  },
  // Fresnel & HMI
  {
    id: 'fresnel-650',
    name: 'Tungsten 650W',
    group: 'Fresnel & HMI',
    defaultKelvin: 3200,
    baseSpread: 42,
    baseRange: 12,
    wattage: 650,
    symbol: 'fresnel',
    defaultModifier: 'Barndoors',
    defaultStand: 'Baby Stand',
  },
  {
    id: 'fresnel-2k',
    name: 'Tungsten 2K',
    group: 'Fresnel & HMI',
    defaultKelvin: 3200,
    baseSpread: 44,
    baseRange: 17,
    wattage: 2000,
    symbol: 'fresnel',
    defaultModifier: 'Barndoors',
    defaultStand: 'Junior Stand',
  },
  {
    id: 'hmi-1200',
    name: 'HMI 1.2K PAR',
    group: 'Fresnel & HMI',
    defaultKelvin: 5600,
    baseSpread: 38,
    baseRange: 21,
    wattage: 1200,
    symbol: 'hmi',
    defaultModifier: 'Barndoors',
    defaultStand: 'Combo Stand',
  },
  {
    id: 'hmi-m18',
    name: 'HMI M18',
    group: 'Fresnel & HMI',
    defaultKelvin: 5600,
    baseSpread: 42,
    baseRange: 24,
    wattage: 1800,
    symbol: 'hmi',
    defaultModifier: 'Barndoors',
    defaultStand: 'Combo Stand',
  },
  {
    id: 'hmi-4k',
    name: 'HMI 4K PAR',
    group: 'Fresnel & HMI',
    defaultKelvin: 5600,
    baseSpread: 36,
    baseRange: 30,
    wattage: 4000,
    symbol: 'hmi',
    defaultModifier: 'Barndoors',
    defaultStand: 'Senior Stand',
  },
  // Practical & Specialty
  {
    id: 'practical-bulb',
    name: 'Practical Bulb',
    group: 'Practical & Specialty',
    defaultKelvin: 2700,
    biColor: true,
    rgb: true,
    baseSpread: 360,
    baseRange: 6,
    wattage: 40,
    symbol: 'practical',
    defaultModifier: 'None',
    defaultStand: 'Floor Plate',
  },
  {
    id: 'china-ball',
    name: 'China Ball',
    group: 'Practical & Specialty',
    defaultKelvin: 3200,
    biColor: true,
    baseSpread: 360,
    baseRange: 9,
    wattage: 250,
    symbol: 'practical',
    defaultModifier: 'Lantern',
    defaultStand: 'Boom Arm',
  },
  {
    id: 'par-can',
    name: 'Par Can / Beam',
    group: 'Practical & Specialty',
    defaultKelvin: 3200,
    baseSpread: 28,
    baseRange: 16,
    wattage: 1000,
    symbol: 'fresnel',
    defaultModifier: 'Snoot',
    defaultStand: 'Baby Stand',
  },
  {
    id: 'bounce-source',
    name: 'Bounce Source',
    group: 'Practical & Specialty',
    defaultKelvin: 5600,
    biColor: true,
    baseSpread: 95,
    baseRange: 10,
    wattage: 0,
    symbol: 'bounce',
    defaultModifier: 'None',
    defaultStand: 'C-Stand',
  },
];

export interface LightModifier {
  id: string;
  label: string;
  shortLabel: string;
  spreadDelta: number;
  rangeMult: number;
  softBias: number;
  omni?: boolean;
}

export const LIGHT_MODIFIERS: LightModifier[] = [
  { id: 'None', label: 'None (Bare)', shortLabel: '', spreadDelta: 0, rangeMult: 1, softBias: 0 },
  { id: 'Dome / Softbox', label: 'Dome / Softbox', shortLabel: 'Dome', spreadDelta: 34, rangeMult: 0.78, softBias: 0.5 },
  { id: 'Octabox', label: 'Octabox', shortLabel: 'Octa', spreadDelta: 38, rangeMult: 0.8, softBias: 0.48 },
  { id: 'Lantern', label: 'Lantern (360°)', shortLabel: 'Lantern', spreadDelta: 360, rangeMult: 0.65, softBias: 0.65, omni: true },
  { id: 'Fresnel Lens', label: 'Fresnel Lens', shortLabel: 'Fresnel', spreadDelta: -20, rangeMult: 1.3, softBias: -0.25 },
  { id: 'Strip Bank', label: 'Strip Bank', shortLabel: 'Strip', spreadDelta: 22, rangeMult: 0.85, softBias: 0.35 },
  { id: 'Barndoors', label: 'Barndoors', shortLabel: 'Doors', spreadDelta: -16, rangeMult: 1.05, softBias: -0.1 },
  { id: 'Snoot', label: 'Snoot', shortLabel: 'Snoot', spreadDelta: -30, rangeMult: 1.18, softBias: -0.35 },
  { id: 'Parabolic', label: 'Parabolic Reflector', shortLabel: 'Para', spreadDelta: 12, rangeMult: 1.15, softBias: 0.15 },
];

export interface DiffusionLevel {
  id: string;
  label: string;
  spreadDelta: number;
  rangeMult: number;
  softBias: number;
}

export const DIFFUSION_LEVELS: DiffusionLevel[] = [
  { id: 'None', label: 'None', spreadDelta: 0, rangeMult: 1, softBias: 0 },
  { id: '1/4', label: '1/4 Grid / Opal', spreadDelta: 10, rangeMult: 0.92, softBias: 0.2 },
  { id: '1/2', label: '1/2 Grid / Frost', spreadDelta: 18, rangeMult: 0.84, softBias: 0.35 },
  { id: 'Full', label: 'Full Diffusion', spreadDelta: 28, rangeMult: 0.74, softBias: 0.5 },
  { id: 'Heavy', label: 'Heavy (Bleached / Muslin)', spreadDelta: 36, rangeMult: 0.62, softBias: 0.68 },
];

export const STAND_TYPES = [
  'C-Stand',
  'Combo Stand',
  'Baby Stand',
  'Senior Stand',
  'Junior Stand',
  'Floor Plate',
  'Cardellini / Clamp',
  'Boom Arm',
  'Menace / Rig',
] as const;

export const WINDOW_DIFFUSIONS = [
  'Clear',
  'Sheer',
  '1/2 Frost',
  'Full Frost',
  'Blackout',
] as const;

const LEGACY_MAP: Record<string, { symbol: LightSymbol; spread: number; range: number; kelvin: number; watt: number }> = {
  'fresnel': { symbol: 'fresnel', spread: 42, range: 14, kelvin: 3200, watt: 650 },
  'led panel': { symbol: 'panel', spread: 75, range: 11, kelvin: 5600, watt: 150 },
  'tube': { symbol: 'tube', spread: 140, range: 8, kelvin: 5600, watt: 50 },
  'open face': { symbol: 'cob', spread: 68, range: 15, kelvin: 3200, watt: 1000 },
  'hmi': { symbol: 'hmi', spread: 40, range: 22, kelvin: 5600, watt: 1200 },
  'practical': { symbol: 'practical', spread: 360, range: 7, kelvin: 2700, watt: 40 },
  'softbox': { symbol: 'mat', spread: 95, range: 10, kelvin: 5600, watt: 300 },
  'bounce': { symbol: 'bounce', spread: 100, range: 9, kelvin: 5600, watt: 0 },
};

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

export function findFixture(e: Pick<PlanElement, 'fixtureId' | 'lightType'>): LightFixture | undefined {
  if (e.fixtureId) {
    const byId = LIGHT_FIXTURES.find((f) => f.id === e.fixtureId);
    if (byId) return byId;
  }
  if (e.lightType) {
    const q = e.lightType.trim().toLowerCase();
    return LIGHT_FIXTURES.find((f) => f.name.toLowerCase() === q);
  }
  return undefined;
}

export interface EffectiveLight {
  fixture?: LightFixture;
  symbol: LightSymbol;
  spread: number;
  range: number;
  intensity: number;
  softness: number;
  color: string;
  kelvin: number;
  wattage: number;
  modifier: LightModifier;
  diffusion: DiffusionLevel;
  stand: string;
  isOmni: boolean;
  specLine: string;
}

/** Resolve photometric/visual beam properties from fixture preset + modifier + diffusion + eggcrate + intensity. */
export function effectiveLight(
  e: Pick<
    PlanElement,
    | 'lightType'
    | 'fixtureId'
    | 'kelvin'
    | 'modifier'
    | 'diffusion'
    | 'eggcrate'
    | 'intensity'
    | 'beamSpread'
    | 'beamRange'
    | 'color'
    | 'wattage'
    | 'stand'
  >,
): EffectiveLight {
  const fixture = findFixture(e);
  const legacy = LEGACY_MAP[(e.lightType ?? '').trim().toLowerCase()];
  const modifier = LIGHT_MODIFIERS.find((m) => m.id === (e.modifier ?? 'None')) ?? LIGHT_MODIFIERS[0];
  const diffusion = DIFFUSION_LEVELS.find((d) => d.id === (e.diffusion ?? 'None')) ?? DIFFUSION_LEVELS[0];

  const symbol: LightSymbol = fixture?.symbol ?? legacy?.symbol ?? 'panel';
  const kelvin = e.kelvin ?? fixture?.defaultKelvin ?? legacy?.kelvin ?? 5600;
  const intensity = clamp(e.intensity ?? 100, 5, 100);
  const wattage = e.wattage ?? fixture?.wattage ?? legacy?.watt ?? 150;
  const stand = e.stand ?? fixture?.defaultStand ?? 'C-Stand';
  const color = e.color ?? kelvinColor(kelvin);

  const baseSpread = fixture?.baseSpread ?? legacy?.spread ?? 60;
  const baseRange = fixture?.baseRange ?? legacy?.range ?? 10;

  let spread: number;
  if (typeof e.beamSpread === 'number' && Number.isFinite(e.beamSpread) && e.beamSpread > 0) {
    spread = clamp(e.beamSpread, 10, 360);
  } else if (modifier.omni) {
    spread = 360;
  } else {
    let raw = baseSpread + modifier.spreadDelta + diffusion.spreadDelta;
    if (baseSpread >= 300 && !e.eggcrate) raw = 360;
    else if (e.eggcrate) {
      raw = baseSpread >= 300 ? 110 : raw * 0.65;
    }
    spread = raw >= 300 ? 360 : clamp(Math.round(raw), 10, 170);
  }

  const isOmni = spread >= 300;

  const intensityScale = 0.45 + 0.55 * (intensity / 100);
  let range: number;
  if (typeof e.beamRange === 'number' && Number.isFinite(e.beamRange) && e.beamRange > 0) {
    range = Math.max(2, Number((e.beamRange * intensityScale).toFixed(1)));
  } else {
    const rawRange = baseRange * modifier.rangeMult * diffusion.rangeMult * (e.eggcrate ? 0.92 : 1) * intensityScale;
    range = clamp(Number(rawRange.toFixed(1)), 2, 48);
  }

  const baseSoft = symbol === 'mat' || symbol === 'bounce' ? 0.4 : symbol === 'practical' ? 0.35 : symbol === 'tube' ? 0.3 : symbol === 'fresnel' || symbol === 'hmi' ? 0.08 : 0.15;
  const eggcratePenalty = e.eggcrate ? -0.18 : 0;
  const softness = clamp(baseSoft + modifier.softBias + diffusion.softBias + eggcratePenalty, 0.02, 1);

  const specParts: string[] = [];
  if (modifier.shortLabel) specParts.push(modifier.shortLabel);
  if (diffusion.id !== 'None') specParts.push(`${diffusion.id} Diff`);
  if (e.eggcrate) specParts.push('Grid');
  if (intensity < 100 || specParts.length > 0) specParts.push(`${Math.round(intensity)}%`);
  specParts.push(`${Math.round(kelvin)}K`);

  return {
    fixture,
    symbol,
    spread,
    range,
    intensity,
    softness,
    color,
    kelvin,
    wattage,
    modifier,
    diffusion,
    stand,
    isOmni,
    specLine: specParts.join(' · '),
  };
}

export interface GripPreset {
  id: string;
  name: string;
  shortLabel: string;
  w: number;
  h: number;
  gripRole: 'block' | 'diffuse' | 'bounce' | 'none';
  color: string;
}

export const GRIP_PRESETS: GripPreset[] = [
  { id: 'neg-fill', name: 'Neg Fill (4x4 Floppy)', shortLabel: '4x4 Neg', w: 4, h: 0.35, gripRole: 'block', color: '#18181b' },
  { id: 'flag', name: 'Solid Flag (2x3)', shortLabel: '2x3 Flag', w: 3, h: 0.25, gripRole: 'block', color: '#27272a' },
  { id: 'silk-frame', name: '4x4 Silk Frame', shortLabel: '4x4 Silk', w: 4, h: 0.3, gripRole: 'diffuse', color: '#f8fafc' },
  { id: 'frame-8x8', name: '8x8 Diffusion Frame', shortLabel: '8x8 Diff', w: 8, h: 0.45, gripRole: 'diffuse', color: '#e2e8f0' },
  { id: 'frame-12x12', name: '12x12 Solid / Rag', shortLabel: '12x12 Rag', w: 12, h: 0.55, gripRole: 'block', color: '#1f2937' },
  { id: 'bounce-board', name: '4x4 Bounce Board', shortLabel: 'Bounce', w: 4, h: 0.35, gripRole: 'bounce', color: '#fef9c3' },
  { id: 'net-single', name: 'Single Net (2x3)', shortLabel: '1x Net', w: 3, h: 0.25, gripRole: 'diffuse', color: '#64748b' },
  { id: 'c-stand', name: 'C-Stand', shortLabel: 'C-Stand', w: 2.2, h: 2.2, gripRole: 'none', color: '#94a3b8' },
  { id: 'apple-box', name: 'Apple Box Set', shortLabel: 'Apple Box', w: 1.7, h: 1, gripRole: 'none', color: '#b45309' },
  { id: 'sandbag', name: 'Sandbag', shortLabel: 'Sandbag', w: 1.2, h: 0.8, gripRole: 'none', color: '#78350f' },
  { id: 'hazer', name: 'Hazer / Fogger', shortLabel: 'Hazer', w: 1.8, h: 1.3, gripRole: 'none', color: '#67e8f9' },
];

export interface SupportPreset {
  id: string;
  name: string;
  shortLabel: string;
  w: number;
  h: number;
  color: string;
}

export const SUPPORT_PRESETS: SupportPreset[] = [
  { id: 'tripod', name: 'Tripod', shortLabel: 'Tripod', w: 2.4, h: 2.4, color: '#64748b' },
  { id: 'dolly', name: 'Doorway Dolly', shortLabel: 'Dolly', w: 4.5, h: 2.8, color: '#475569' },
  { id: 'dolly-track', name: 'Dolly + 12ft Track', shortLabel: '12ft Track', w: 12, h: 2.6, color: '#64748b' },
  { id: 'slider', name: '4ft Slider', shortLabel: 'Slider', w: 4.2, h: 1.1, color: '#64748b' },
  { id: 'jib', name: 'Jib / Crane', shortLabel: 'Jib', w: 8, h: 2.4, color: '#475569' },
  { id: 'steadicam', name: 'Steadicam Rig', shortLabel: 'Steadi', w: 2.2, h: 2.2, color: '#64748b' },
  { id: 'easyrig', name: 'Handheld / Easyrig', shortLabel: 'Handheld', w: 2, h: 2, color: '#64748b' },
  { id: 'car-mount', name: 'Car Rig / Hood Mount', shortLabel: 'Car Rig', w: 4, h: 2.4, color: '#475569' },
];

export type FurnitureGroup = 'Seating' | 'Tables & Desks' | 'Bed, Kitchen & Bath' | 'Set & Exterior';

export interface FurniturePreset {
  id: string;
  name: string;
  group: FurnitureGroup;
  w: number;
  h: number;
  shape: 'rect' | 'round' | 'l';
}

export const FURNITURE_GROUPS: FurnitureGroup[] = [
  'Seating',
  'Tables & Desks',
  'Bed, Kitchen & Bath',
  'Set & Exterior',
];

export const FURNITURE_PRESETS: FurniturePreset[] = [
  { id: 'sofa', name: 'Sofa', group: 'Seating', w: 7, h: 3, shape: 'rect' },
  { id: 'l-sofa', name: 'L-Sectional', group: 'Seating', w: 8, h: 5, shape: 'l' },
  { id: 'armchair', name: 'Armchair', group: 'Seating', w: 3, h: 3, shape: 'rect' },
  { id: 'chair', name: 'Chair', group: 'Seating', w: 2, h: 2, shape: 'rect' },
  { id: 'stool', name: 'Stool', group: 'Seating', w: 1.6, h: 1.6, shape: 'round' },
  { id: 'coffee-table', name: 'Coffee Table', group: 'Tables & Desks', w: 4, h: 2, shape: 'rect' },
  { id: 'dining-table', name: 'Dining Table', group: 'Tables & Desks', w: 6, h: 3.5, shape: 'rect' },
  { id: 'round-table', name: 'Round Table', group: 'Tables & Desks', w: 4, h: 4, shape: 'round' },
  { id: 'desk', name: 'Desk', group: 'Tables & Desks', w: 5, h: 2.5, shape: 'rect' },
  { id: 'bed-queen', name: 'Queen Bed', group: 'Bed, Kitchen & Bath', w: 5.5, h: 7, shape: 'rect' },
  { id: 'bed-twin', name: 'Twin Bed', group: 'Bed, Kitchen & Bath', w: 3.5, h: 6.5, shape: 'rect' },
  { id: 'nightstand', name: 'Nightstand', group: 'Bed, Kitchen & Bath', w: 1.8, h: 1.8, shape: 'rect' },
  { id: 'counter', name: 'Counter / Island', group: 'Bed, Kitchen & Bath', w: 7, h: 2.5, shape: 'rect' },
  { id: 'bathtub', name: 'Bathtub', group: 'Bed, Kitchen & Bath', w: 5, h: 2.5, shape: 'rect' },
  { id: 'plant', name: 'Plant', group: 'Set & Exterior', w: 2, h: 2, shape: 'round' },
  { id: 'rug', name: 'Area Rug', group: 'Set & Exterior', w: 8, h: 6, shape: 'rect' },
  { id: 'stairs', name: 'Stairs', group: 'Set & Exterior', w: 4, h: 8, shape: 'rect' },
  { id: 'car', name: 'Picture Car', group: 'Set & Exterior', w: 14, h: 6, shape: 'rect' },
];
