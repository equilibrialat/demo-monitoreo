#!/usr/bin/env python3
"""Verifica el orden de elementos que exige el esquema OOXML en cada hoja.

Uso: python3 -I scripts/informe-excel/verificar-orden-ooxml.py <archivo.xlsx|archivo.zip> [...]

Para cada xl/worksheets/sheet*.xml (también los .xlsx dentro de un ZIP, como
la descarga masiva del admin) revisa:
  - los hijos de <sheetPr>: tabColor, outlinePr, pageSetUpPr (CT_SheetPr);
  - los elementos de <worksheet>, en la secuencia de CT_Worksheet;
  - que no haya elementos desconocidos ni repetidos donde el esquema no lo permite.
Sale con código 1 si alguna hoja no cumple. Solo usa la biblioteca estándar.
"""
import io
import sys
import zipfile
import xml.etree.ElementTree as ET

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"

# ECMA-376, parte 1, §18.3.1.82 (CT_SheetPr) y §18.3.1.99 (CT_Worksheet).
SHEETPR = ["tabColor", "outlinePr", "pageSetUpPr"]
WORKSHEET = [
    "sheetPr", "dimension", "sheetViews", "sheetFormatPr", "cols", "sheetData",
    "sheetCalcPr", "sheetProtection", "protectedRanges", "scenarios", "autoFilter",
    "sortState", "dataConsolidate", "customSheetViews", "mergeCells", "phoneticPr",
    "conditionalFormatting", "dataValidations", "hyperlinks", "printOptions",
    "pageMargins", "pageSetup", "headerFooter", "rowBreaks", "colBreaks",
    "customProperties", "cellWatches", "ignoredErrors", "smartTags", "drawing",
    "legacyDrawing", "legacyDrawingHF", "drawingHF", "picture", "oleObjects",
    "controls", "webPublishItems", "tableParts", "extLst",
]
REPETIBLES = {"conditionalFormatting"}


def nombre_local(tag):
    return tag.split("}", 1)[1] if tag.startswith(NS) else tag


def revisar_secuencia(hijos, secuencia, donde):
    errores = []
    pos_previa = -1
    vistos = set()
    for h in hijos:
        if h not in secuencia:
            errores.append(f"{donde}: elemento desconocido <{h}>")
            continue
        pos = secuencia.index(h)
        if pos < pos_previa:
            errores.append(
                f"{donde}: <{h}> debe ir antes de <{secuencia[pos_previa]}> (orden actual: {', '.join(hijos)})"
            )
        if h in vistos and h not in REPETIBLES:
            errores.append(f"{donde}: <{h}> repetido")
        vistos.add(h)
        pos_previa = max(pos_previa, pos)
    return errores


def revisar_xlsx(datos, etiqueta):
    errores, hojas = [], 0
    with zipfile.ZipFile(io.BytesIO(datos)) as z:
        prueba = z.testzip()
        if prueba:
            errores.append(f"{etiqueta}: archivo dañado dentro del .xlsx: {prueba}")
        nombres = sorted(
            (n for n in z.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")),
            key=lambda n: int("".join(c for c in n if c.isdigit()) or 0),
        )
        for n in nombres:
            hojas += 1
            raiz = ET.fromstring(z.read(n))
            hijos = [nombre_local(e.tag) for e in raiz]
            errores += revisar_secuencia(hijos, WORKSHEET, f"{etiqueta} {n} <worksheet>")
            sp = raiz.find(f"{NS}sheetPr")
            if sp is not None:
                errores += revisar_secuencia(
                    [nombre_local(e.tag) for e in sp], SHEETPR, f"{etiqueta} {n} <sheetPr>"
                )
    return hojas, errores


def main(rutas):
    total_hojas, total_err = 0, []
    for ruta in rutas:
        with open(ruta, "rb") as f:
            datos = f.read()
        with zipfile.ZipFile(io.BytesIO(datos)) as z:
            internos = [n for n in z.namelist() if n.lower().endswith(".xlsx")]
            es_libro = "[Content_Types].xml" in z.namelist()
            libros = [(ruta, datos)] if es_libro else [(f"{ruta}::{n}", z.read(n)) for n in internos]
        for etiqueta, contenido in libros:
            hojas, err = revisar_xlsx(contenido, etiqueta)
            total_hojas += hojas
            total_err += err
            print(f"{'✓' if not err else '✗'} {etiqueta}: {hojas} hojas, {len(err)} problemas")
            for e in err[:10]:
                print("    ", e)
    print(f"\nTOTAL: {total_hojas} hojas revisadas, {len(total_err)} problemas")
    return 1 if total_err or not total_hojas else 0


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(2)
    sys.exit(main(sys.argv[1:]))
