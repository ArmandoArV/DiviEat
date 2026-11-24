"""Forma de la lectura de un ticket que devuelve el OCR.

El dinero viaja en **centavos enteros**, igual que en `ai/` y en el frontend.
Esta es la unica frontera donde eso podria perderse y no se pierde.
"""

from pydantic import BaseModel, Field


class ProductoLeido(BaseModel):
    descripcion: str
    cantidad: int
    importe_centavos: int
    precio_unitario_centavos: int | None = None
    #: Baja cuando el renglon se reparo por cuadre en vez de leerse limpio.
    #: La pantalla «Revisar lo detectado» lo usa para resaltar que revisar.
    confianza: float = Field(ge=0, le=1)
    linea: int | None = None


class Cuadre(BaseModel):
    suma_productos_centavos: int
    diferencia_centavos: int | None = None
    cuadra: bool


class TicketLeido(BaseModel):
    restaurante: str | None = None
    fecha: str | None = None
    folio: str | None = None
    mesa: str | None = None
    comensales: int | None = None
    perfil_pos: str | None = None
    motor_ocr: str | None = None
    productos: list[ProductoLeido]
    subtotal_centavos: int | None = None
    iva_centavos: int | None = None
    propina_centavos: int | None = None
    total_impreso_centavos: int | None = None
    cuadre: Cuadre

    @property
    def legible(self) -> bool:
        return bool(self.productos)
