"""Lectura del total escrito con letras.

Un ticket mexicano imprime su total **dos veces**: en digitos junto a
«TOTAL:» y en palabras en el renglon «SON:SEISCIENTOS TREINTA Y OCHO PESOS
00/100 M.N.». Son dos canales independientes, y eso importa mas de lo que
parece.

El cuadre contra el total en digitos se puede defender a si mismo solo
mientras un lado este bien. Medido sobre un ticket real: el OCR leyo `$79`
como `579`, `$20` como `520`, `$259` como `8259` y el total `$638` como
`9638`. Los dos lados quedaron inflados **de forma consistente**, la suma
coincidio con el total, y la verificacion dio verde sobre datos del todo
equivocados — que es peor que fallar, porque invita a confiar.

Las palabras no se corrompen igual: para que «SEISCIENTOS TREINTA Y OCHO»
pasara a nueve mil habria que reescribir la frase, no agregar un digito.
"""

from __future__ import annotations

import re
import unicodedata

from divieat_ticket.dominio import Dinero

_UNIDADES = {
    "UNO": 1, "UN": 1, "UNA": 1, "DOS": 2, "TRES": 3, "CUATRO": 4, "CINCO": 5,
    "SEIS": 6, "SIETE": 7, "OCHO": 8, "NUEVE": 9, "DIEZ": 10, "ONCE": 11,
    "DOCE": 12, "TRECE": 13, "CATORCE": 14, "QUINCE": 15, "DIECISEIS": 16,
    "DIECISIETE": 17, "DIECIOCHO": 18, "DIECINUEVE": 19, "VEINTE": 20,
    "VEINTIUNO": 21, "VEINTIUN": 21, "VEINTIDOS": 22, "VEINTITRES": 23,
    "VEINTICUATRO": 24, "VEINTICINCO": 25, "VEINTISEIS": 26,
    "VEINTISIETE": 27, "VEINTIOCHO": 28, "VEINTINUEVE": 29,
    "TREINTA": 30, "CUARENTA": 40, "CINCUENTA": 50, "SESENTA": 60,
    "SETENTA": 70, "OCHENTA": 80, "NOVENTA": 90,
    "CIEN": 100, "CIENTO": 100, "DOSCIENTOS": 200, "TRESCIENTOS": 300,
    "CUATROCIENTOS": 400, "QUINIENTOS": 500, "SEISCIENTOS": 600,
    "SETECIENTOS": 700, "OCHOCIENTOS": 800, "NOVECIENTOS": 900,
}
_MULTIPLICADORES = {"MIL": 1_000, "MILLON": 1_000_000, "MILLONES": 1_000_000}

_SON = re.compile(r"\bSON\s*[:.]?\s*(.+)", re.IGNORECASE)
#: «00/100 M.N.» cierra la frase y da los centavos.
_CENTAVOS = re.compile(r"(\d{1,2})\s*/\s*100")


class LectorDeTotalEnLetras:
    """Convierte «SON:SEISCIENTOS TREINTA Y OCHO PESOS 00/100» en `Dinero`."""

    def leer(self, linea: str) -> Dinero | None:
        coincidencia = _SON.search(linea)
        if coincidencia is None:
            return None
        frase = coincidencia.group(1)

        centavos = 0
        if (cents := _CENTAVOS.search(frase)) is not None:
            centavos = int(cents.group(1))

        pesos = self._frase_a_entero(frase)
        if pesos is None:
            return None
        return Dinero(pesos * 100 + centavos)

    def _frase_a_entero(self, frase: str) -> int | None:
        total = 0
        parcial = 0
        visto = False

        for palabra in self._palabras(frase):
            if palabra in _UNIDADES:
                parcial += _UNIDADES[palabra]
                visto = True
            elif palabra in _MULTIPLICADORES:
                factor = _MULTIPLICADORES[palabra]
                # «MIL» sin nada delante vale mil, no cero.
                total += (parcial or 1) * factor
                parcial = 0
                visto = True
            elif palabra == "Y":
                continue
            elif palabra in {"PESOS", "PESO"}:
                break
            else:
                # Una palabra que no se reconoce invalida la frase entera.
                #
                # Saltarsela y seguir seria peor que no leer: el OCR devolvio
                # «CUATROCTENTOS VEINTIDOS» por «CUATROCIENTOS VEINTIDOS», y
                # quedarse con lo legible daba $22 en vez de $422. Un numero
                # escrito con palabras no se puede leer a medias, porque cada
                # palabra que falta cambia el orden de magnitud.
                return None

        return total + parcial if visto else None

    @staticmethod
    def _palabras(frase: str) -> list[str]:
        plano = unicodedata.normalize("NFKD", frase.upper())
        plano = "".join(c for c in plano if not unicodedata.combining(c))
        return re.findall(r"[A-Z]+", plano)
