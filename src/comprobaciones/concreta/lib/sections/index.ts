// Public barrel for the polymorphic cross-section layer.

export type {
  SectionKind,
  SectionGeometry,
  ColumnBeamSection,
  CrossSectionPrimitives,
  Shape,
  ReducedMoments,
} from './types.ts';

export { ISectionAdapter, makeISectionBySize } from './iSection.ts';
export { UPNBoxAdapter, makeUPNBoxBySize } from './upnBox.ts';
export {
  CHSAdapter,
  makeCHS,
  CHS_COMMERCIAL_DIAMETERS,
  CHS_COMMERCIAL_THICKNESSES,
} from './chs.ts';
export type { CHSProcess, CHSInputs } from './chs.ts';
export { RHSAdapter, makeRHS } from './rhs.ts';
export type { RHSProcess, RHSInputs } from './rhs.ts';
export { sectionOutline, outlinePathD } from './outline.ts';
export type { SectionOutline, OutlineContour, OutlineSegment, OutlineGeometry } from './outline.ts';
export {
  STEEL_FAMILIES,
  STEEL_SECTION_ENTRIES,
  getSteelEntry,
  steelEntriesByFamily,
  descriptorForKey,
  familyOfKey,
  nearestInFamily,
} from './catalog.ts';
export type { SteelFamily, SteelCatalogEntry } from './catalog.ts';

import { makeISectionBySize } from './iSection.ts';
import { makeUPNBoxBySize } from './upnBox.ts';
import { makeCHS, type CHSProcess } from './chs.ts';
import { makeRHS, type RHSProcess } from './rhs.ts';
import type { ColumnBeamSection } from './types.ts';

/** Discriminated descriptor used as a single-entry factory input. */
export type SectionDescriptor =
  | { kind: 'I'; tipo: 'IPE' | 'HEA' | 'HEB' | 'IPN'; size: number }
  | { kind: '2UPN'; size: number }
  | { kind: 'CHS'; D: number; t: number; process: CHSProcess }
  // `square`: designación declarada (true = SHS). Omitida → se deriva de h === b.
  | { kind: 'RHS'; h: number; b: number; t: number; process: RHSProcess; square?: boolean };

/**
 * Factory — returns the right ColumnBeamSection adapter or `undefined` when
 * the descriptor refers to an unknown catalog entry.
 */
export function createSection(d: SectionDescriptor): ColumnBeamSection | undefined {
  switch (d.kind) {
    case 'I':    return makeISectionBySize(d.tipo, d.size);
    case '2UPN': return makeUPNBoxBySize(d.size);
    case 'CHS':  return makeCHS(d.D, d.t, d.process);
    case 'RHS':  return makeRHS(d.h, d.b, d.t, d.process, d.square);
  }
}
