"""Pruebas de lo que el OCR le hace al texto de un ticket fotografiado.

Las fotos reales estan en `.gitignore` —traen folio y nombre de mesero— asi
que estas pruebas no pueden partir de una imagen. Lo que fijan son las
cadenas **exactas** que EasyOCR devolvio sobre esas fotos, para que los
arreglos que las toleran no se deshagan sin que nadie se entere.
"""

import pytest

from divieat_ticket.parser import CorrectorDeImportes, ExtractorDeProductos
from divieat_ticket.perfiles import (
    DetectorDePerfil,
    PerfilSoftRestaurant,
    normalizar_para_huellas,
)
from divieat_ticket.dominio import Dinero


@pytest.mark.parametrize(
    "crudo,esperado",
    [
        ("HESA :2Y7", "MESA:2Y7"),                      # M leida como H
        ("FOlIO; 122903", "FOLIO:I229O3"),              # : leido como ;
        ("LuGaR @E EXPEDICION", "LUGAR DE EXPEDICION"), # D leida como @
        ("CANT. DESCRIPCION", "CANT:DESCRIPCION"),
        # Los digitos del valor tambien se manglan (`69916` -> `699I6`) y no
        # importa: este aplanado solo alimenta la deteccion de perfil, nunca
        # al parser. Lo que se busca es la palabra «FOLIO», no el folio.
        ("FOL10:69916", "FOLIO:699I6"),
    ],
)
def test_el_aplanado_dobla_las_confusiones_del_ocr(crudo, esperado):
    assert normalizar_para_huellas(crudo) == esperado


def test_las_huellas_reconocen_un_soft_restaurant_fotografiado():
    """Renglones tal como salieron de la foto de un ticket real.

    Sin tolerancia al ruido todo esto caia a perfil generico, que no acota el
    bloque de productos — que es lo unico que aporta conocer el POS.
    """
    lineas = [
        "HESA :2Y7",
        "HESERO:MAHOL",
        "FOlIO; 122903",
        "CANT . DESCRIPCIUN IMPORTE",
        "SON : MIL CIENTO SETENTA Y CINCO PESOS",
        "CODIGO FACT: 33267LARAXGLF",
    ]
    perfil, puntaje = DetectorDePerfil().detectar(lineas)
    assert isinstance(perfil, PerfilSoftRestaurant)
    assert puntaje > 0.5


def test_el_encabezado_de_tabla_aguanta_la_confusion_o_u():
    """`DESCRIPCIUN` es el ancla mas cara de perder: sin ella no hay bloque."""
    assert PerfilSoftRestaurant.ENCABEZADO_TABLA.search(
        normalizar_para_huellas("CANT . DESCRIPCIUN IMPORTE")
    )


def test_un_perfil_con_dos_huellas_sueltas_no_se_nombra():
    """Media industria imprime «MESA:» y «FOLIO:». Eso no es un SOFT."""
    perfil, _ = DetectorDePerfil().detectar(["MESA: 4", "FOLIO: 12"])
    assert not isinstance(perfil, PerfilSoftRestaurant)


@pytest.mark.parametrize(
    "crudo,esperado",
    [
        ("3 CHAPATA ARRACHERA $600 ,00", "3 CHAPATA ARRACHERA $600,00"),
        ("LIMONADA NATURAL 850,.00", "LIMONADA NATURAL 850.00"),
        ("COCA COLA LiGHT 865. 00", "COCA COLA LiGHT 865.00"),
        # Un importe bien escrito no se toca: 1,240.00 son mil doscientos
        # cuarenta pesos y el separador de miles tiene que sobrevivir.
        ("TACOS 1,240.00", "TACOS 1,240.00"),
    ],
)
def test_los_importes_partidos_se_reparan_sin_romper_los_sanos(crudo, esperado):
    assert ExtractorDeProductos.limpiar_importe(crudo) == esperado


@pytest.mark.parametrize("digito", ["4", "5", "8"])
def test_el_dolar_mal_leido_entra_como_lectura_alternativa(digito):
    """Segun la tipografia, el `$` le sale al OCR como 4, 5 u 8."""
    leido = Dinero.desde_texto(f"{digito}160.00")
    alternativas = CorrectorDeImportes().candidatos(leido)
    assert Dinero.desde_texto("160.00") in alternativas


# --- El total escrito con letras --------------------------------------------

@pytest.mark.parametrize(
    "linea,pesos",
    [
        ("SON:SEISCIENTOS TREINTA Y OCHO PESOS 00/100 M.N.", 63800),
        ("SON : CUATROCIENTOS VEINTIDOS PESOS 00/100 M", 42200),
        ("SON:UN MIL CIENTO SETENTA Y CINCO PESOS 00/100 M.N.", 117500),
        ("SON:MIL DOSCIENTOS CUARENTA PESOS 50/100 M.N.", 124050),
    ],
)
def test_lee_el_total_escrito_con_letras(linea, pesos):
    from divieat_ticket.letras import LectorDeTotalEnLetras

    leido = LectorDeTotalEnLetras().leer(linea)
    assert leido is not None and leido.centavos == pesos


def test_una_frase_a_medias_no_se_lee():
    """`CUATROCTENTOS` por `CUATROCIENTOS` salio de una foto real.

    Quedarse con lo legible daria $22 en vez de $422: cada palabra que falta
    en un numero escrito cambia el orden de magnitud, asi que una lectura
    parcial es peor que ninguna.
    """
    from divieat_ticket.letras import LectorDeTotalEnLetras

    assert LectorDeTotalEnLetras().leer("SON : CUATROCTENTOS VEINTIDOS PESOS 00/100") is None


def test_las_letras_corrigen_un_total_inflado():
    """El caso que obligo a existir a este modulo.

    En un ticket real el OCR leyo `$79` como `579`, `$20` como `520`, `$259`
    como `8259` y el total `$638` como `9638`. Los dos lados quedaron
    inflados igual, la suma coincidio con el total, y el cuadre dio verde
    sobre datos del todo equivocados. Las letras son el segundo testimonio
    que rompe ese empate.
    """
    from divieat_ticket.ocr import LineaOCR, ResultadoOCR
    from divieat_ticket.parser import AnalizadorDeTicket

    lineas = [
        "CANT. DESCRIPCION                  IMPORTE",
        "1     COCA COLA                      $55.00",
        "1     HORCHATA LATTE FRIO            579.00",
        "1     CAZUELA WESTERN               $225.00",
        "1     PAN MASA MADRE                 520.00",
        "1     STEAK SANDWICH                8259.00",
        "      TOTAL:            9638.00",
        "SON:SEISCIENTOS TREINTA Y OCHO PESOS 00/100 M.N.",
    ]
    resultado = ResultadoOCR([LineaOCR(t, 0.9, i) for i, t in enumerate(lineas)])
    ticket = AnalizadorDeTicket().analizar(resultado)

    assert ticket.total_impreso is not None
    assert ticket.total_impreso.centavos == 63800, "las letras mandan sobre los digitos"
    assert ticket.suma_productos.centavos == 63800
    assert ticket.cuadra()
