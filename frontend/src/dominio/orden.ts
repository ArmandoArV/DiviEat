/**
 * La orden, tal como la sirve la API.
 *
 * Antes vivía horneada en el cliente, y por eso dos teléfonos nunca veían lo
 * mismo: cada uno tenía su copia y nada de lo que hacía uno llegaba al otro.
 * Ahora la fuente de la verdad es el servidor, que es lo que permite que una
 * mesa se divida entre varias personas.
 */
import type { Centavos } from "./dinero";

export type EstadoComensal = "pendiente" | "pagando" | "pagado";

export type Comensal = {
  id: string;
  nombre: string;
  estado: EstadoComensal;
  color: string;
};

export type Producto = {
  id: string;
  nombre: string;
  cantidad: number;
  /** Importe del renglón completo, no unitario. */
  importe: Centavos;
  /** Ids de quienes lo pidieron. Vacío = nadie lo ha reclamado. */
  de: string[];
  compartido: boolean;
};

export type Orden = {
  numero: string;
  mesa: number;
  restaurante: string;
  direccion: string;
  abiertaDesde: string;
  total: Centavos;
  comensales: Comensal[];
  productos: Producto[];
  cobrado: Centavos;
  porCobrar: Centavos;
  /** Lo que nadie ha tomado. La mesa no cierra mientras esto no sea cero. */
  sinAsignar: Centavos;
};

/**
 * Lo que te toca a ti, compartidos incluidos.
 *
 * Se calcula igual que en el servidor —a centavos enteros, el sobrante de a
 * uno para los primeros— porque la pantalla tiene que coincidir con el cobro.
 * El importe que se cobra lo decide el servidor; esto solo es lo que se
 * muestra mientras tanto.
 */
export function loTuyo(orden: Orden, comensal: string): Centavos {
  let total = 0;
  for (const producto of orden.productos) {
    const posicion = producto.de.indexOf(comensal);
    if (posicion === -1) continue;
    const entre = producto.de.length;
    const base = Math.floor(producto.importe / entre);
    total += base + (posicion < producto.importe - base * entre ? 1 : 0);
  }
  return total;
}

/** Quién eres en este teléfono. Muere al cerrar la pestaña, como la sesión. */
const LLAVE = "divieat:comensal";

export function recordarComensal(orden: string, id: string): void {
  sessionStorage.setItem(LLAVE, JSON.stringify({ orden, id }));
}

export function comensalGuardado(orden: string): string | null {
  try {
    const guardado = JSON.parse(sessionStorage.getItem(LLAVE) ?? "null");
    return guardado?.orden === orden ? guardado.id : null;
  } catch {
    return null;
  }
}

export function colorPorEstado(comensal: Comensal, yo: string | null): string {
  if (comensal.id === yo) return "var(--color-primary-base)";
  return {
    pagado: "var(--color-success-base)",
    pagando: "var(--color-teal-base)",
    pendiente: "var(--color-border-strong)",
  }[comensal.estado];
}
