import type { Centavos } from "./dinero";

/** La propina sugerida del demo. No se cobra sola: se elige en pantalla. */
export const PROPINA_SUGERIDA = 0.15;

/**
 * Redondea al centavo mas cercano, nunca hacia abajo por truncamiento:
 * un `Math.floor` aqui le quita centavos al mesero en cada cuenta.
 */
export function propina(consumo: Centavos, porcentaje: number): Centavos {
  return Math.round(consumo * porcentaje);
}
