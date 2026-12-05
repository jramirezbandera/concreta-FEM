// Una viga de acero calculada como la calcula el módulo: cargas → esfuerzos
// (deriveFromLoads) → motor, con la Lcr automática del esquema salvo que se dé.
import { steelBeamDefaults, type SteelBeamInputs } from '../../data/defaults.ts';
import { BEAM_CASES } from '../../lib/calculations/beamCases.ts';
import { deriveFromLoads } from '../../lib/calculations/loadGen.ts';
import { calcSteelBeam } from '../../lib/calculations/steelBeams.ts';

export function vigaAcero(cambios: Partial<SteelBeamInputs> = {}) {
  const s: SteelBeamInputs = { ...steelBeamDefaults, ...cambios };
  const Lcr = cambios.Lcr ?? Math.round(BEAM_CASES[s.beamType].Lcr_factor * s.L);
  const lg = deriveFromLoads(s);
  const inp: SteelBeamInputs = { ...s, MEd: lg.MEd, VEd: lg.VEd, VEd_interaction: lg.VEd_interaction, Mser: lg.Mser, Lcr };
  return { inp, lg, result: calcSteelBeam(inp) };
}
