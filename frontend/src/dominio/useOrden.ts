"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { obtenerOrden, ErrorDeApi } from "./api";
import { comensalGuardado, type Orden } from "./orden";

/** Cada cuánto se vuelve a preguntar por la mesa. */
const CADA_MS = 3000;

/**
 * La mesa, viva.
 *
 * Se consulta en intervalo en vez de abrir un socket: a cuatro personas por
 * mesa el costo es irrelevante, y un sondeo se recupera solo de un túnel que
 * se cae o de un teléfono que se bloquea, cosa que una conexión persistente
 * no hace sin código extra. Si eso deja de alcanzar, el cambio es local.
 */
export function useOrden(numero: string) {
  const [orden, setOrden] = useState<Orden | null>(null);
  const [error, setError] = useState<string | null>(null);
  const vivo = useRef(true);

  // `cargando` se deriva en vez de ser estado propio: mientras no haya ni
  // orden ni error, la primera consulta sigue en vuelo. Un tercer estado que
  // siempre se puede deducir de los otros dos es un estado que se puede
  // desincronizar.
  const cargando = orden === null && error === null;

  const refrescar = useCallback(async () => {
    try {
      const nueva = await obtenerOrden(numero);
      if (vivo.current) {
        setOrden(nueva);
        setError(null);
      }
    } catch (fallo) {
      if (!vivo.current) return;
      // Un fallo del sondeo no borra lo que ya se mostraba: la cuenta que
      // tienes en pantalla sigue siendo la última cierta.
      setError(
        fallo instanceof ErrorDeApi
          ? fallo.paraLaPersona
          : "No pudimos actualizar la mesa.",
      );
    }
  }, [numero]);

  useEffect(() => {
    vivo.current = true;
    // La regla existe para evitar que un efecto encadene renders de golpe.
    // Aqui no puede: `refrescar` empieza por un `await`, asi que no toca
    // estado hasta que la peticion vuelve, ya fuera de la fase sincrona del
    // efecto. Y la primera consulta tiene que salir al montar, o la pantalla
    // se queda en blanco los tres segundos que tarda el primer sondeo.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refrescar();
    const reloj = setInterval(refrescar, CADA_MS);
    return () => {
      vivo.current = false;
      clearInterval(reloj);
    };
  }, [refrescar]);

  return { orden, error, cargando, refrescar, setOrden };
}

/**
 * Quién eres en este teléfono.
 *
 * Por `useSyncExternalStore` y no por un efecto: `sessionStorage` no existe
 * en el servidor, así que leerlo durante el render rompe la hidratación y
 * leerlo en un efecto es fijar estado mientras se renderiza. Esto entrega
 * null en el servidor y el valor real en cuanto hidrata.
 */
export function useComensal(numero: string): string | null {
  return useSyncExternalStore(
    suscribirAlComensal,
    () => comensalGuardado(numero),
    () => null,
  );
}

const oyentes = new Set<() => void>();

function suscribirAlComensal(oyente: () => void): () => void {
  oyentes.add(oyente);
  window.addEventListener("storage", oyente);
  return () => {
    oyentes.delete(oyente);
    window.removeEventListener("storage", oyente);
  };
}
