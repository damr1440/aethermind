import { ElementType, ELEMENT_COLORS } from '../engine/types';
import { Vec3 } from '../math/vec3';

export interface MagicWeaponDef {
  id: ElementType;
  key: string;
  name: string;
  subtitle: string;
  elementName: string;
  accentHex: string;
  color: Vec3;
  fireInterval: number;
  baseDamage: number;
  maxCharge: number;
  chargeCost: number;
  rechargeRate: number;
  specialName: string;
  specialDesc: string;
  specialCooldown: number;
  recoilKick: number;
  adsFov: number;
}

export const MAGIC_WEAPONS: MagicWeaponDef[] = [
  {
    id: 0,
    key: '1',
    name: 'HELIOS LANCE',
    subtitle: 'Solar Rail-Carbine',
    elementName: 'SOLAR',
    accentHex: '#e6b14a',
    color: ELEMENT_COLORS[0],
    fireInterval: 0.27,
    baseDamage: 42,
    maxCharge: 100,
    chargeCost: 11,
    rechargeRate: 24,
    specialName: 'PRISM OVERDRIVE',
    specialDesc: 'Refracting triple solar beam that shatters shields and chains across constructs',
    specialCooldown: 8.5,
    recoilKick: 0.55,
    adsFov: 48,
  },
  {
    id: 1,
    key: '2',
    name: 'BOREALIS SHARDCASTER',
    subtitle: 'Cryo Prism Scattergun',
    elementName: 'CRYO',
    accentHex: '#4fd1e8',
    color: ELEMENT_COLORS[1],
    fireInterval: 0.58,
    baseDamage: 16, // x7 crystal shards = 112 max close burst
    maxCharge: 100,
    chargeCost: 18,
    rechargeRate: 22,
    specialName: 'MIRROR AEGIS',
    specialDesc: 'Conjures a ray-traced refractive crystal wall that blocks fire & ricochets Solar beams',
    specialCooldown: 10.0,
    recoilKick: 0.92,
    adsFov: 58,
  },
  {
    id: 2,
    key: '3',
    name: 'AEON-VI REVOLVER',
    subtitle: 'Chrono Hand-Cannon',
    elementName: 'CHRONO',
    accentHex: '#4be3a8',
    color: ELEMENT_COLORS[2],
    fireInterval: 0.44,
    baseDamage: 66,
    maxCharge: 100,
    chargeCost: 16,
    rechargeRate: 25,
    specialName: 'CHRONO STASIS',
    specialDesc: 'Dilates Sanctum time to 22% speed for 4.5s — decode ciphers & dodge mid-air salvos',
    specialCooldown: 12.0,
    recoilKick: 1.0,
    adsFov: 46,
  },
  {
    id: 3,
    key: '4',
    name: 'AETHER VORTEX',
    subtitle: 'Singularity Grimoire',
    elementName: 'VORTEX',
    accentHex: '#ef7b45',
    color: ELEMENT_COLORS[3],
    fireInterval: 0.72,
    baseDamage: 74,
    maxCharge: 100,
    chargeCost: 22,
    rechargeRate: 21,
    specialName: 'SINGULARITY',
    specialDesc: 'Pulls all nearby constructs into a convergence well and breaks frontal shields',
    specialCooldown: 11.0,
    recoilKick: 0.85,
    adsFov: 56,
  },
];

/**
 * Returns the opposite element used during Polarity Inversion brain trials:
 * Solar (0) <-> Cryo (1), Chrono (2) <-> Vortex (3).
 */
export function getOppositeElement(elem: ElementType): ElementType {
  if (elem === 0) return 1;
  if (elem === 1) return 0;
  if (elem === 2) return 3;
  return 2;
}

/**
 * Evaluates cognitive elemental resonance damage multiplier.
 * In Normal mode: matching weapon element deals 2.4x Resonant Crit.
 * In Inversion mode: OPPOSING weapon element deals 2.8x Inversion Crit, while same element resists (0.55x)!
 */
export function evalElementalResonance(
  weaponElem: ElementType,
  targetElem: ElementType,
  inversionActive: boolean
): { multiplier: number; label: 'RESONANT' | 'INVERTED' | 'RESIST' | 'NORMAL' } {
  if (inversionActive) {
    if (weaponElem === getOppositeElement(targetElem)) {
      return { multiplier: 2.8, label: 'INVERTED' };
    }
    if (weaponElem === targetElem) {
      return { multiplier: 0.55, label: 'RESIST' };
    }
    return { multiplier: 1.0, label: 'NORMAL' };
  }
  if (weaponElem === targetElem) {
    return { multiplier: 2.4, label: 'RESONANT' };
  }
  return { multiplier: 1.0, label: 'NORMAL' };
}
