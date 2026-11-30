"""Perfiles de punto de venta.

Los tickets no son texto libre: los imprime un POS con plantilla fija. En
Mexico **SOFT RESTAURANT** es el mas extendido, asi que conviene reconocer su
plantilla y usar su *estructura* en vez de adivinar renglon por renglon: el
bloque de productos vive entre el encabezado «CANT. DESCRIPCION ... IMPORTE»
y la linea «TOTAL:». Esa sola regla elimina los falsos positivos que generan
las lineas de direccion («... CP 97302») o de mesa («MESA:2Y7»).
"""

from __future__ import annotations

import re
import unicodedata
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Sequence


@dataclass(frozen=True)
class BloqueDeProductos:
    """Rango [inicio, fin) de renglones que contienen consumo."""

    inicio: int
    fin: int

    def contiene(self, indice: int) -> bool:
        return self.inicio <= indice < self.fin

    def __len__(self) -> int:
        return max(0, self.fin - self.inicio)


def normalizar_para_huellas(texto: str) -> str:
    """Aplana las confusiones del OCR antes de buscar una huella de plantilla.

    Las huellas se escribieron contra transcripciones limpias y por eso fallan
    sobre una foto: EasyOCR devuelve `HESA :2Y7` por `MESA:2Y7`, `FOlIO;` por
    `FOLIO:` y `LuGaR @E` por `LUGAR DE`. Cada una de esas sustituciones es
    inocua para identificar la plantilla y fatal para un `re.search` exacto.

    Esto solo alimenta la deteccion de perfil. El texto que llega al parser
    sigue intacto: aqui se puede ser agresivo porque lo unico que esta en
    juego es «de que POS es este papel», no cuanto cobraron.
    """
    plano = unicodedata.normalize("NFKD", texto)
    plano = "".join(c for c in plano if not unicodedata.combining(c))
    plano = plano.upper()
    # Confusiones de forma que comete el OCR en tipografia termica.
    plano = plano.translate(str.maketrans({
        "H": "M",   # MESA -> HESA, MESERO -> HESERO
        "0": "O",
        "1": "I",
        "5": "S",
        "@": "D",   # LUGAR DE -> LuGaR @E
        ";": ":",
        ",": ":",   # FOLIO, 122903
        ".": ":",
    }))
    # Espacios sobrantes alrededor del separador y entre palabras.
    plano = re.sub(r"\s*:\s*", ":", plano)
    plano = re.sub(r"[ \t]+", " ", plano)
    return plano


class PerfilDeTicket(ABC):
    """Conocimiento de una plantilla concreta de POS."""

    @property
    def nombre(self) -> str:
        return type(self).__name__

    @abstractmethod
    def puntaje(self, lineas: Sequence[str]) -> float:
        """Que tan seguro estoy de que el ticket es de este POS (0..1)."""

    @abstractmethod
    def localizar_productos(self, lineas: Sequence[str]) -> BloqueDeProductos | None:
        """Rango estructural de productos, o None si hay que caer a heuristica."""

    def __repr__(self) -> str:
        return f"<{self.nombre}>"


class PerfilSoftRestaurant(PerfilDeTicket):
    """SOFT RESTAURANT (v11/v12 PRO): el POS mas comun en restaurantes mexicanos."""

    # Se evaluan sobre `normalizar_para_huellas`, que ya aplano las
    # confusiones del OCR. Dejan de anclarse al inicio de renglon porque el
    # segmentador junta columnas: «PERSONAS:5 ORDEN:154» llega en una linea.
    HUELLAS: tuple[re.Pattern[str], ...] = (
        re.compile(r"SOFT ?RESTAURANT"),
        re.compile(r"\bMESA:"),
        # El segmentador parte palabras: «MESE RO:DIEGO».
        re.compile(r"\bMESE ?RO:"),
        re.compile(r"\bFOLIO:"),
        re.compile(r"CANT\W{0,3}DESCRIPCI[OU]N"),
        re.compile(r"\bSON:"),
        re.compile(r"CODIGO ?FACT"),
        re.compile(r"LUGAR DE EXPEDICION"),
    )
    # El ancla mas importante del perfil: sin ella no hay bloque, y sin bloque
    # el perfil no aporta nada. `DESCRIPCIUN` por `DESCRIPCION` es la confusion
    # O/U que comete el OCR en el ultimo caracter de la palabra.
    ENCABEZADO_TABLA = re.compile(r"CANT\W{0,3}DESCRIPCI[OU]N")
    # Lo que sigue a TOTAL varia con el ruido («TOTAL:», «TOTAL ' »):
    # basta con que el renglon empiece ahi. `\b` evita que SUBTOTAL cierre
    # el bloque antes de tiempo.
    CIERRE = re.compile(r"^ ?TOTAL\b")

    def puntaje(self, lineas: Sequence[str]) -> float:
        texto = normalizar_para_huellas("\n".join(lineas))
        encontradas = sum(1 for huella in self.HUELLAS if huella.search(texto))
        base = encontradas / len(self.HUELLAS)
        if not self.ENCABEZADO_TABLA.search(texto):
            # Sin su encabezado de tabla este perfil no puede acotar el bloque
            # de productos, que es justamente lo que aporta. Marcas sueltas
            # como «Mesero:» las comparte con otros POS.
            base *= 0.35
        return base

    def localizar_productos(self, lineas: Sequence[str]) -> BloqueDeProductos | None:
        # Mismo aplanado que las huellas: el encabezado llega como
        # «CANT. DESCRIPCION» o «CANT, DESCRIPCION» segun le toque al OCR.
        inicio = fin = None
        for indice, linea in enumerate(lineas):
            plano = normalizar_para_huellas(linea)
            if inicio is None and self.ENCABEZADO_TABLA.search(plano):
                inicio = indice + 1
            elif inicio is not None and self.CIERRE.search(plano):
                fin = indice
                break
        if inicio is None:
            return None
        return BloqueDeProductos(inicio, fin if fin is not None else len(lineas))


class PerfilMiyabi(PerfilDeTicket):
    """Plantilla con columna de `$` separada y la linea de IVA suelta.

    No lleva el nombre de un POS porque el ticket no lo declara; lo identifica
    el encabezado de tabla con IMPORTE y la ausencia de las huellas de SOFT.
    """

    ENCABEZADO_TABLA = re.compile(r"CANT\.?\s*DESCRIPCION.*IMPORTE", re.IGNORECASE)
    CIERRE = re.compile(r"^\s*(TOTAL|IVA)\s*:", re.IGNORECASE)

    def puntaje(self, lineas: Sequence[str]) -> float:
        texto = "\n".join(lineas)
        if PerfilSoftRestaurant().puntaje(lineas) > 0.5:
            return 0.0
        if not self.ENCABEZADO_TABLA.search(texto):
            # Igual que SOFT: sin su encabezado no puede acotar el bloque, que
            # es lo unico que aporta. Un RFC lo lleva cualquier ticket mexicano.
            return 0.0
        marcas = [
            re.search(r"\bRFC\b", texto, re.IGNORECASE) is not None,
            re.search(r"^\s*IVA\s*:", texto, re.IGNORECASE | re.MULTILINE) is not None,
        ]
        return 0.6 + 0.2 * sum(marcas)

    def localizar_productos(self, lineas: Sequence[str]) -> BloqueDeProductos | None:
        inicio = fin = None
        for indice, linea in enumerate(lineas):
            if inicio is None and self.ENCABEZADO_TABLA.search(linea):
                inicio = indice + 1
            elif inicio is not None and self.CIERRE.search(linea):
                fin = indice
                break
        if inicio is None:
            return None
        return BloqueDeProductos(inicio, fin if fin is not None else len(lineas))


class PerfilTablaGenerica(PerfilDeTicket):
    """Cualquier POS que imprima una tabla con encabezado y un total al cierre.

    Cubre las cajas que no son SOFT RESTAURANT pero si estructuran el consumo:
    «Descripcion (Cantidad*Precio) TOTAL» cerrando con «(=)Total C/Iva($)».
    Lo que importa no es la marca del POS sino que exista un encabezado y una
    linea de cierre: con eso el bloque de productos queda acotado igual.
    """

    ENCABEZADO_TABLA = re.compile(
        r"(DESCRIPCION|DESCRIPCIÓN|CONCEPTO|ARTICULO).*(IMPORTE|TOTAL|PRECIO|CANTIDAD)",
        re.IGNORECASE,
    )
    CIERRE = re.compile(r"^[\s(=)]*(TOTAL|SUBTOTAL|IMPORTE\s+TOTAL)\b", re.IGNORECASE)

    def puntaje(self, lineas: Sequence[str]) -> float:
        texto = "\n".join(lineas)
        if not self.ENCABEZADO_TABLA.search(texto):
            return 0.0
        marcas = [
            True,                                                      # encabezado
            any(self.CIERRE.search(l) for l in lineas),                # cierre
            re.search(r"\bMES(A|ERO)\b", texto, re.IGNORECASE) is not None,
        ]
        # Es un respaldo, no un competidor: tiene que ceder ante un perfil
        # especifico que si reconozca su POS, pero ganarle al generico.
        return 0.30 + 0.10 * sum(marcas[1:])

    def localizar_productos(self, lineas: Sequence[str]) -> BloqueDeProductos | None:
        inicio = fin = None
        for indice, linea in enumerate(lineas):
            if inicio is None and self.ENCABEZADO_TABLA.search(linea):
                inicio = indice + 1
            elif inicio is not None and self.CIERRE.search(linea):
                fin = indice
                break
        if inicio is None:
            return None
        return BloqueDeProductos(inicio, fin if fin is not None else len(lineas))


class PerfilGenerico(PerfilDeTicket):
    """Ultimo recurso: sin estructura conocida, decide la heuristica por linea."""

    def puntaje(self, lineas: Sequence[str]) -> float:
        return 0.05

    def localizar_productos(self, lineas: Sequence[str]) -> BloqueDeProductos | None:
        return None


class DetectorDePerfil:
    """Elige el perfil con mayor puntaje; `PerfilGenerico` siempre empata al fondo."""

    #: Debajo de esto, nombrar una plantilla concreta es mentir en el
    #: diagnostico: dos huellas sueltas las comparte media industria. El perfil
    #: debil ya degradaba solo —sin su encabezado no acota el bloque— pero
    #: reportarlo como «SOFT RESTAURANT» manda a depurar al lugar equivocado.
    UMBRAL_MINIMO = 0.25

    def __init__(self, perfiles: Sequence[PerfilDeTicket] | None = None) -> None:
        self.perfiles = list(perfiles) if perfiles else [
            PerfilSoftRestaurant(), PerfilMiyabi(), PerfilTablaGenerica(), PerfilGenerico()
        ]

    def detectar(self, lineas: Sequence[str]) -> tuple[PerfilDeTicket, float]:
        puntuados = [(perfil, perfil.puntaje(lineas)) for perfil in self.perfiles]
        perfil, score = max(puntuados, key=lambda par: par[1])
        if score < self.UMBRAL_MINIMO and not isinstance(perfil, PerfilGenerico):
            generico = next(p for p in self.perfiles if isinstance(p, PerfilGenerico))
            return generico, generico.puntaje(lineas)
        return perfil, score

    def diagnostico(self, lineas: Sequence[str]) -> dict[str, float]:
        return {p.nombre: round(p.puntaje(lineas), 3) for p in self.perfiles}
