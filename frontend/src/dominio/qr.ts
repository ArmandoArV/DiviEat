
/**
 * El QR apunta a una ORDEN. Puede llegar de tres formas y todas deben
 * funcionar: el portamenus imprime una URL, un ticket puede traer solo el
 * numero, y en pruebas se pega pelado. Devuelve el numero normalizado o null.
 */
export function interpretarQR(texto: string): string | null {
  const limpio = texto.trim();
  if (!limpio) return null;

  // 1. URL completa: https://divieat.mx/orden/2471
  try {
    const url = new URL(limpio);
    const partes = url.pathname.split("/").filter(Boolean);
    const indice = partes.indexOf("orden");
    if (indice !== -1 && partes[indice + 1]) return normalizar(partes[indice + 1]);
  } catch {
    // no era URL; seguimos con los otros formatos
  }

  // 2. Esquema propio: divieat:2471
  if (limpio.toLowerCase().startsWith("divieat:")) {
    return normalizar(limpio.slice("divieat:".length));
  }

  // 3. Numero pelado
  return normalizar(limpio);
}

function normalizar(codigo: string): string | null {
  const limpio = codigo.trim().toUpperCase();
  return /^[A-Z0-9]{4,10}$/.test(limpio) ? limpio : null;
}

/**
 * El numero que lleva un QR, o null si no lleva ninguno.
 *
 * Que la orden exista lo decide el servidor, no esto: comprobarlo aqui
 * exigiria una copia local de las mesas abiertas, que es justo lo que se
 * quito. El escaner navega y la pantalla de la orden dice si no esta.
 */
export function ordenDelQR(texto: string): string | null {
  return interpretarQR(texto);
}
