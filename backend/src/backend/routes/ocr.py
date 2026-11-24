"""Lectura de tickets. Solo transporte."""

from fastapi import APIRouter, File, UploadFile

from backend.dependencies import ControladorOCRDep
from backend.models.ticket import TicketLeido

router = APIRouter(prefix="/ocr", tags=["ocr"])


@router.post(
    "/tickets",
    response_model=TicketLeido,
    summary="Lee la foto de un ticket y devuelve los productos",
    description=(
        "La imagen se procesa y se descarta: no se guarda en disco ni en base. "
        "Responde 422 cuando el papel no se dejo leer, que es un caso esperado "
        "y no una falla."
    ),
)
async def leer_ticket(
    controlador: ControladorOCRDep,
    foto: UploadFile = File(..., description="Foto del ticket"),
) -> TicketLeido:
    contenido = await foto.read()
    return await controlador.leer(contenido, foto.filename)
