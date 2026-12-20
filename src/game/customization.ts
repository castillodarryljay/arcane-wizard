import type { ClassDefinition, CustomizationState, MageClassId } from './types';

export const CLASSES: Record<MageClassId, ClassDefinition> = {
  Pyromancer: {
    id: 'Pyromancer',
    color: 0xff6b3d,
    hex: '#ff6b3d',
    accentHex: '#ffd166',
    fx: 'burn',
    tagline: 'Ignites foes with lingering burn damage.',
  },
  Cryomancer: {
    id: 'Cryomancer',
    color: 0x66ccff,
    hex: '#66ccff',
    accentHex: '#c8f1ff',
    fx: 'slow',
    tagline: 'Chills and slows enemy movement and casting.',
  },
  Stormcaller: {
    id: 'Stormcaller',
    color: 0xf5e663,
    hex: '#f5e663',
    accentHex: '#fff5b0',
    fx: 'chain',
    tagline: 'Overcharged arcs deal 25% bonus hit damage.',
  },
};

export const CLASS_LIST: ClassDefinition[] = [
  CLASSES.Pyromancer,
  CLASSES.Cryomancer,
  CLASSES.Stormcaller,
];

const CLASS_STORAGE_KEY = 'ag_class';

export function isMageClassId(value: string | null): value is MageClassId {
  return value === 'Pyromancer' || value === 'Cryomancer' || value === 'Stormcaller';
}

export function loadSelectedClass(): MageClassId {
  try {
    const saved = localStorage.getItem(CLASS_STORAGE_KEY);
    return isMageClassId(saved) ? saved : 'Pyromancer';
  } catch {
    return 'Pyromancer';
  }
}

export function saveSelectedClass(mageClass: MageClassId): void {
  try {
    localStorage.setItem(CLASS_STORAGE_KEY, mageClass);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Step 1 customization state — keeps existing 3 classes and default hand colors.
 * Step 3 will expand this with live 3D preview, presets, skill trees, and cosmetics.
 */
export function createCustomizationState(initialClass?: MageClassId): CustomizationState {
  const mageClass = initialClass ?? loadSelectedClass();
  return {
    mageClass,
    handColors: {
      move: 0xe9c46a,
      cast: 0x9ad1ff,
    },
  };
}

export function setCustomizationClass(
  state: CustomizationState,
  mageClass: MageClassId,
): CustomizationState {
  saveSelectedClass(mageClass);
  return { ...state, mageClass };
}
