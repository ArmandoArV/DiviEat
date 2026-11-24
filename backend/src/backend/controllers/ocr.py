"""Lectura de un ticket fotografiado.

Dos cosas que no son detalles de implementacion:

**La imagen se procesa y se descarta.** Eso esta prometido en la UI, asi que
el archivo no toca disco ni base: entra como bytes, se convierte en memoria y
se suelta. Guardarla «por si acaso» romperia esa promesa.

**El OCR bloquea.** EasyOCR es CPU y tarda segundos; correrlo en el bucle de
eventos congelaria el resto de la API mientras alguien fotografia un ticket.
Va a un hilo aparte.
"""

import io
import logging

from fastapi.concurrency import run_in_threadpool

from backend.models.ticket import TicketLeido
from backend.types.errores import TicketIlegible

log = logging.getLogger(__name__)

#: Una foto de celular ronda los 3-5 MB. Arriba de esto es un error o un
#: abuso, y en ninguno de los dos casos conviene gastar segundos de CPU.
MAXIMO_BYTES = 12 * 1024 * 1024

#: Debajo de esto el OCR no entendio el papel. Medido: un ticket ilegible
#: devuelve confianza ~0.23 y puro ruido, mientras que los que se leen bien
#: rondan 0.5-0.7. Decirlo es mejor que entregar productos inventados.
CONFIANZA_MINIMA = 0.35


class ControladorOCR:
    def __init__(self) -> None:
        self._tuberia = None

    def _obtener_tuberia(self):
        """Carga perezosa: construir el motor baja los modelos de EasyOCR.

        Hacerlo al arrancar retrasaria el arranque de toda la API por algo
        que quiza nadie use en esa sesion.
        """
        if self._tuberia is None:
            from divieat_ticket.pipeline import PipelineExtraccionTicket

            self._tuberia = PipelineExtraccionTicket.automatico()
        return self._tuberia

    async def leer(self, contenido: bytes, nombre: str | None = None) -> TicketLeido:
        if not contenido:
            raise TicketIlegible("La foto llego vacia")
        if len(contenido) > MAXIMO_BYTES:
            raise TicketIlegible(
                f"La foto pesa {len(contenido) // 1024 // 1024} MB; el maximo son "
                f"{MAXIMO_BYTES // 1024 // 1024} MB"
            )

        datos = await run_in_threadpool(self._extraer, contenido, nombre)
        ticket = TicketLeido.model_validate(datos)

        if not ticket.productos:
            raise TicketIlegible(
                "No pudimos leer ningun producto. Vuelve a tomar la foto con "
                "mas luz y el ticket completo dentro del recuadro."
            )
        return ticket

    def _extraer(self, contenido: bytes, nombre: str | None) -> dict:
        from PIL import Image

        from divieat_ticket.imagen import Imagen

        try:
            with Image.open(io.BytesIO(contenido)) as pil:
                pil.load()
                imagen = Imagen.desde_pil(pil.convert("RGB"), origen=nombre)
        except Exception as error:
            raise TicketIlegible(f"No pudimos abrir la imagen: {error}") from error

        ticket = self._obtener_tuberia().procesar(imagen)
        # `contenido` e `imagen` quedan sin referencias al salir: nada se
        # escribe, nada se guarda.
        return ticket.a_dict()
