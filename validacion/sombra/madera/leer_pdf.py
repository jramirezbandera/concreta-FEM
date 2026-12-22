"""Un listado de CYPE 3D en PDF a filas de texto, con las palabras puestas por su posición (`pdftotext
-layout` mezcla las filas de estas tablas). Escribe `<salida>`: una línea por fila, con las palabras y su x.

    .venv/Scripts/python.exe validacion/sombra/madera/leer_pdf.py <listado.pdf> <salida.tsv> [desde] [hasta]
"""
import sys

import pymupdf as fitz

doc = fitz.open(sys.argv[1])
a, b = int(sys.argv[3]) if len(sys.argv) > 3 else 0, int(sys.argv[4]) if len(sys.argv) > 4 else doc.page_count
with open(sys.argv[2], "w", encoding="utf-8", newline="\n") as f:
    for i in range(a, min(b, doc.page_count)):
        ws = sorted(doc[i].get_text("words"), key=lambda w: ((w[1] + w[3]) / 2, w[0]))
        filas = []
        for w in ws:
            y = (w[1] + w[3]) / 2
            if filas and abs(filas[-1][0] - y) < 2.5:
                filas[-1][1].append(w)
            else:
                filas.append([y, [w]])
        f.write(f"#\t{i + 1}\n")
        for y, g in filas:
            g.sort(key=lambda w: w[0])
            f.write(f"{y:.0f}\t" + "\t".join(f"{w[0]:.0f}|{w[4]}" for w in g) + "\n")
