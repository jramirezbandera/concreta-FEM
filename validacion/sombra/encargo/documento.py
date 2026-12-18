"""El encargo de los modelos de contraste, en Word y PDF con la plantilla de ALTE.
   python3 validacion/sombra/encargo/documento.py <carpeta de salida>"""
import os, sys

sys.path.insert(0, r"Z:\00-PLANTILLAS\_claude")
from alte_docx import Cm, Memoria, WD_ALIGN_PARAGRAPH, exportar_pdf
from PIL import Image, ImageChops

from figuras import SAL

m = Memoria("Encargo interno", "Modelos de contraste en CYPECAD",
            "Definición de las estructuras de prueba y de la documentación que hay que obtener de cada una",
            meta="Destinatario: Equipo técnico del estudio · Programa: CYPECAD 2027 · Fecha: 18 de diciembre de 2026", indice=True, cabecera="Modelos de contraste en CYPECAD")


def fig(nombre, pie):
    im = Image.open(os.path.join(SAL, nombre + ".png")).convert("RGB")
    x0, y0, x1, y1 = ImageChops.difference(im, Image.new("RGB", im.size, "white")).getbbox()
    ruta = os.path.join(SAL, nombre + "_r.png")
    im.crop((x0, y0, x1, y1)).save(ruta, dpi=(300, 300))
    p = m.doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.keep_with_next = True
    p.paragraph_format.space_before = Cm(0.2)
    p.add_run().add_picture(ruta, width=Cm((x1 - x0) / 300 * 2.54))
    fig.n += 1
    q = m.nota(f"Figura {fig.n}. {pie}")
    q.alignment = WD_ALIGN_PARAGRAPH.CENTER


fig.n = 0


def modelo(titulo, salto=True):
    m.H(titulo, 2).paragraph_format.page_break_before = salto


m.H("Objeto")
m.P("El estudio está poniendo a punto un programa propio de cálculo de estructuras. Antes de usarlo en obra, sus resultados se comparan con los de CYPECAD sobre las mismas estructuras. El presente documento define los modelos que hay que preparar en CYPECAD y la documentación que hay que sacar de cada uno.")
m.P("No son proyectos: son estructuras pequeñas, pensadas para que cada una ponga a prueba pocas cosas. Por eso importa más que el modelo sea exactamente el descrito que el hecho de que la estructura resulte económica. Una diferencia de datos, por pequeña que sea, se confundiría después con una diferencia entre los dos programas.")

m.H("Relación de modelos y orden de trabajo")
m.P("Se numeran en el orden en que conviene hacerlos. Los cuatro primeros son los más urgentes. Puede entregarse cada modelo en cuanto esté terminado, sin esperar a los demás. El 12 es opcional.")
m.T([["N.º", "Modelo", "Variantes", "Qué se quiere comparar"],
     ["01", "Forjado reticular de 2 × 2 vanos", "a, b y c", "Armado completo y zapatas; efectos de segundo orden"],
     ["02", "Edificio de pórticos de cinco forjados", "a y b", "Sismo, viguetas, vigas, pilares circulares, medianera y centradoras"],
     ["03", "Losa maciza con hueco", "Una", "Armado de losa y punzonamiento"],
     ["04", "Vivienda de Alhaurín el Grande", "Una", "Armado de un proyecto real (el modelo ya existe)"],
     ["05", "Sótano y núcleo de ascensor", "Una", "Muros, empujes y zapatas corridas"],
     ["06", "Losa de cimentación", "a y b", "Tensiones, asientos y armado sobre el terreno"],
     ["07", "Pilares girados con punto fijo", "Una", "Excentricidad entre tramos de pilar"],
     ["08", "Desniveles de paño", "a y b", "Terraza rebajada, paño enrasado y pérgola"],
     ["09", "Cubierta a dos aguas", "a y b", "Losa inclinada y viguetas inclinadas"],
     ["10", "Rampa entre dos niveles", "Una", "Losa inclinada entre dos forjados"],
     ["11", "Pórticos de acero", "Una", "Pandeo, vuelco, flechas y placas de anclaje"],
     ["12", "Recuadro con voladizo", "Opcional", "Pilar con losa a los dos lados de la viga"]], widths=[1.1, 5.9, 2.0, 7.5])

m.H("Datos comunes a todos los modelos")
m.P("Los datos de este apartado valen para todos los modelos, salvo que la ficha de alguno diga otra cosa. Los modelos 04 y 12 conservan los datos que ya tienen sus archivos.")
m.H("Normas, materiales y coeficientes", 2)
m.T([["Dato", "Valor"],
     ["Hormigón", "Código Estructural; HA-25 en todos los elementos, árido de cuarcita de 15 mm"],
     ["Acero en barras", "B 500 S"],
     ["Acero laminado", "CTE DB SE-A, S275"],
     ["Categoría de uso", "A, zonas residenciales, en todas las plantas"],
     ["Recubrimiento geométrico", "3,0 cm en pilares, vigas, losas y muros; 5,0 cm en zapatas y en la losa de cimentación"],
     ["Coeficientes de empotramiento", "1,00 en pie y cabeza; 0,30 en la cabeza de la última planta"],
     ["Coeficientes de pandeo", "1,00 en los dos planos"],
     ["Coeficiente de rigidez axil", "2,00"]], widths=[5, 11.5])
m.P("Las demás opciones de cálculo, los coeficientes de rigidez, las redistribuciones de momentos y las tablas de armado se dejan como las trae CYPECAD por defecto. Si la instalación del estudio tiene alguna modificada, se devuelve a su valor por defecto; si no es posible, se anota cuál es y qué valor tiene.")
m.H("Viento", 2)
m.P("Cuando la ficha dice que hay viento, se aplica en las direcciones X e Y según el CTE DB SE-AE, zona eólica A, con grado de aspereza IV, coeficientes de carga iguales a 1,00 y sin efectos de segundo orden, salvo que se indique. El ancho de banda es el ancho real del edificio en cada dirección, que figura en cada ficha. Hay que comprobarlo expresamente: en un modelo anterior se escribió un valor equivocado y falseó la comparación.")
m.H("Sismo", 2)
m.P("Cuando la ficha dice que hay sismo, se introduce con estos datos:")
m.T([["Dato", "Valor"],
     ["Norma y método", "NCSE-02, análisis mediante espectros de respuesta"],
     ["Aceleración básica y coeficiente de contribución", "ab = 0,11 g; K = 1,00"],
     ["Tipo de suelo", "II"],
     ["Importancia", "Construcción de importancia normal"],
     ["Ductilidad y amortiguamiento", "Ductilidad baja; Ω = 5 %"],
     ["Número de modos", "Según norma"],
     ["Fracción de sobrecarga de uso", "0,50"],
     ["Componente vertical y corrección del cortante basal", "No se consideran"],
     ["Criterio de armado por ductilidad", "Ninguno"]], widths=[7, 9.5])
m.H("Cimentación", 2)
m.P("Todos los pilares y muros llevan vinculación exterior, salvo en el modelo 06. Cuando la ficha pide zapatas, se dimensionan con una tensión admisible del terreno de 0,20 MPa, tanto en situaciones persistentes como sísmicas, y sin tierras sobre ellas.")
m.H("Criterios de introducción", 2)
m.P("Se seguirán los siguientes criterios:")
m.B("Las coordenadas son las de los ejes de las figuras, con el origen en el pilar P1. La numeración de pilares y muros es la de las figuras.")
m.B("Los pilares van centrados en su eje y sin giro, y las vigas, centradas en el eje de los pilares. La única excepción es el modelo 07.")
m.B("La cota de un forjado es la de su cara superior, y las alturas se miden entre caras superiores.")
m.B("En las secciones de viga, la primera cifra es el ancho y la segunda el canto, en centímetros.")
m.B("El peso propio lo calcula CYPECAD. Las cargas muertas, la sobrecarga de uso y las cargas lineales de las fichas se añaden a él.")
m.B("No se retocan a mano las secciones ni los armados que da el programa. Si un elemento no cumple, se deja como está y se anota.")
m.P("Para agilizar la introducción se adjunta una plantilla DXF de cada planta, en metros y con el origen en P1, en la carpeta «Plantillas DXF».")

m.H("Documentación que hay que entregar")
m.P("Cada variante se guarda en una carpeta propia con su número («01a», «01b»…), que contendrá lo siguiente.")
m.H("Obra de CYPECAD", 2)
m.P("Los archivos completos de la obra ya calculada, comprimidos en un único fichero.")
m.H("Listados", 2)
m.P("Un PDF con los listados siguientes, y además en DOCX o TXT si el programa lo permite, porque se leen después de forma automática. Los nombres son, en lo posible, los de los listados de las pruebas anteriores:")
m.B("Listado de datos de la obra, completo, y combinaciones usadas en el cálculo.")
m.B("Esfuerzos y armados de pilares, pantallas y muros, con todos sus apartados. Los imprescindibles son los esfuerzos por hipótesis, los arranques por hipótesis y el sumatorio de esfuerzos por hipótesis y planta.")
m.B("Comprobaciones E.L.U. de pilares y de vigas.")
m.B("Esfuerzos y armado de vigas, con sus flechas.")
m.B("Armados de losas, cuando haya losas macizas o reticulares, y comprobaciones de punzonamiento.")
m.B("Desplazamientos y distorsiones de pilares.")
m.B("Justificación de la acción del viento y cargas horizontales de viento, cuando haya viento.")
m.B("Justificación de la acción sísmica, con coeficientes de participación, centros de masas y cortantes por planta, cuando haya sismo.")
m.B("Consideración de los efectos de segundo orden, cuando estén activados.")
m.B("Cimentación: geometría, armado y comprobaciones de zapatas, vigas centradoras y vigas de atado, cuando las haya.")
m.P("No hace falta el listado de esfuerzos y desplazamientos en nudos de losas, salvo donde la ficha lo pida: ocupa cientos de páginas.")
m.H("Capturas de los forjados", 2)
m.P("De cada losa maciza, reticular o de cimentación, en la planta que indique la ficha, se sacan los isovalores de estas magnitudes: desplazamiento vertical, momentos en X, en Y y torsor XY, y cortantes en X y en Y. Se sacan dos veces, siempre con una combinación concreta y nunca con la envolvente: 1,35·PP + 1,35·CM + 1,50·Qa, y PP + CM. Se añaden los isovalores de cuantía necesaria en las dos caras y en las dos direcciones.")
m.P("En cada captura tiene que verse la planta entera y la leyenda completa, con su máximo y su mínimo. Se guardan en PNG, a pantalla completa, con un nombre que diga el forjado, la magnitud y la combinación, por ejemplo «F1 momento X 1,35PP+1,35CM+1,5Qa.png».")
m.H("Planos", 2)
m.P("En DWG, el replanteo de cada planta, con los casetones y los ábacos dibujados si el forjado es reticular, los planos de armado de forjados y vigas, el cuadro de pilares y la planta de cimentación.")
m.H("Hoja de incidencias", 2)
m.P("Un texto breve con los errores y avisos que dé el programa, los elementos que no cumplan, cualquier dato que no se haya podido introducir como se describe y las respuestas a las cuestiones del apartado 7 que correspondan al modelo. Si un dato no se puede introducir, no se sustituye por otro parecido sin anotarlo.")

m.H("Definición de los modelos").paragraph_format.page_break_before = True
m.P("En las figuras, las cotas van en metros y las secciones en centímetros.")

# 01
modelo("Modelo 01. Forjado reticular de 2 × 2 vanos", False)
m.P("Se parte del archivo del primer ejemplo reticular (obra «prueba», tres forjados de 2 × 2 vanos de 6 m), sobre una copia. Se cambian los pilares, de 30 × 30 a 40 × 40, y las vigas de borde, de 30 × 30 a 40 × 30, de modo que la losa llegue hasta la cara exterior de las vigas, a 0,20 m del eje.")
fig("01", "Modelo 01. Planta")
m.T([["Dato", "Valor"],
     ["Plantas", "Cimentación a 0,00; forjados a 3,00, 6,00 y 9,00"],
     ["Pilares", "40 × 40 en toda la altura"],
     ["Vigas", "40 × 30 planas, solo en el perímetro"],
     ["Forjado", "Reticular 25+5 de casetón perdido, intereje 72, nervio 12, con los ábacos que genera CYPECAD"],
     ["Cargas en las tres plantas", "CM 2,0 kN/m²; uso 2,0 kN/m²; lineal de 3,0 kN/m (CM) en el perímetro"],
     ["Viento", "Zona A, aspereza I, como en el archivo; ancho de banda de 12,40 m en X y en Y, en lugar de los 18,00 m actuales"],
     ["Cimentación", "Zapatas aisladas centradas"]], widths=[4, 12.5])
m.P("Se calculan tres variantes:")
m.L("a)", "Variante 01a: con viento, sin sismo y sin efectos de segundo orden.")
m.L("b)", "Variante 01b: la anterior con el sismo del apartado 3.3 y los efectos de segundo orden activados para viento y sismo, con el multiplicador de los desplazamientos en 1,00.")
m.L("c)", "Variante 01c: la 01b con el multiplicador de los desplazamientos en 2,00.")
m.P("De la 01a se entrega toda la documentación, con capturas del forjado 1 y el listado de esfuerzos y desplazamientos en nudos solo de ese forjado. De la 01b y la 01c bastan los listados de datos, de pilares, de viento, de sismo y de segundo orden, este último con el factor de amplificación de cada combinación. En estas dos es posible que el punzonamiento de los pilares de borde no cumpla; se anota y no se corrige.")

# 02
modelo("Modelo 02. Edificio de pórticos de cinco forjados")
m.P("Es el modelo principal para el sismo y para el armado de vigas y pilares. Los vanos son distintos a propósito.")
fig("02", "Modelo 02. Planta de los cinco forjados, con los pilares de las dos primeras plantas")
m.T([["Dato", "Valor"],
     ["Plantas", "Cimentación a 0,00; forjados a 4,00, 7,00, 10,00, 13,00 y 16,00"],
     ["Pilares de fachada", "40 × 40 hasta el forjado 2; 30 × 30 desde él hasta el forjado 5"],
     ["Pilares P6 y P7", "Circulares: diámetro 50 hasta el forjado 2 y 40 desde él hasta el 5"],
     ["Vigas", "Descolgadas; 30 × 50 según X y 30 × 40 según Y"],
     ["Forjado", "Viguetas de hormigón 25+5, intereje 70, nervio de 12, bovedilla de hormigón, paralelas a Y en los seis paños"],
     ["Cargas, forjados 1 a 4", "CM 2,0 kN/m²; uso 2,0 kN/m²; lineal de 7,0 kN/m (CM) en las vigas del perímetro"],
     ["Cargas, forjado 5", "CM 2,0 kN/m²; uso 1,0 kN/m²; lineal de 3,0 kN/m (CM) en las vigas del perímetro"],
     ["Viento", "Ancho de banda de 16,30 m en la fachada larga (viento Y) y de 10,80 m en la corta (viento X)"],
     ["Sismo", "El del apartado 3.3"],
     ["Cimentación", "P1, P5 y P9, zapatas de medianera (lindero en el lado de x = 0) con viga centradora a P2, P6 y P10; las demás, aisladas centradas, con vigas de atado"]], widths=[4, 12.5])
m.L("a)", "Variante 02a: sin efectos de segundo orden.")
m.L("b)", "Variante 02b: con efectos de segundo orden para viento y sismo y multiplicador de los desplazamientos en 2,00.")
m.P("De la 02a se entrega toda la documentación, y además los diagramas de momentos y cortantes de los pórticos de y = 0 y de y = 5,50 en el forjado 1, por hipótesis (PP, CM, uso y sismo X) y en envolvente. De los pilares P6 y P7 interesa la comprobación detallada de cortante, con los valores de ancho y canto útil que usa el programa. De la 02b bastan los listados de datos, de pilares, de sismo y de segundo orden.")

# 03
modelo("Modelo 03. Losa maciza con hueco")
m.P("No lleva viento ni sismo, para que solo trabaje la losa. El hueco queda a 0,30 m de las caras de P5 y reduce su perímetro de punzonamiento.")
fig("03", "Modelo 03. Planta de los dos forjados")
m.T([["Dato", "Valor"],
     ["Plantas", "Cimentación a 0,00; forjados a 3,00 y 6,00"],
     ["Pilares", "40 × 40"],
     ["Vigas", "40 × 25 planas, solo en el perímetro"],
     ["Forjado", "Losa maciza de 25, hasta la cara exterior de las vigas"],
     ["Armadura base", "Ø12 cada 25 cm en las dos caras y en las dos direcciones, descontada en el cálculo de los refuerzos"],
     ["Hueco", "De x = 6,50 a 7,70 y de y = 5,50 a 7,90, sin viga ni zuncho resistente en el borde"],
     ["Cargas en las dos plantas", "CM 2,0 kN/m²; uso 2,0 kN/m²; lineal de 7,0 kN/m (CM) en las vigas del perímetro"],
     ["Cimentación", "Zapatas aisladas centradas"]], widths=[4, 12.5])
m.P("Se entrega la documentación general, con capturas de los dos forjados. De P4 y P5 interesa la comprobación completa de punzonamiento: perímetros, coeficiente β, tensiones y armadura. Se sacará también el listado de esfuerzos en nudos del forjado 1.")

# 04
modelo("Modelo 04. Vivienda de Alhaurín el Grande")
m.P("El modelo ya está hecho y sus esfuerzos ya se han comparado. No hay que cambiar ningún dato: se abre el archivo con el que se sacaron los listados de octubre, se comprueba que sigue calculado y se obtiene lo que faltaba, que es:")
m.B("El armado de pilares, con sus comprobaciones E.L.U.")
m.B("El armado de las vigas de las dos cubiertas, con sus comprobaciones y sus flechas.")
m.B("El armado de las dos cubiertas, con indicación de la armadura base considerada, y las comprobaciones de punzonamiento.")
m.B("La justificación de la acción sísmica: periodos, coeficientes de participación, centros de masas y cortantes por planta.")
m.B("Los planos de armado en DWG.")
m.P("Además se sacarán los diagramas, por hipótesis de peso propio, de las vigas P4–P5 y P4–P12 de la cubierta alta, y se indicará de qué tipo se han definido las vigas de borde de las dos cubiertas y qué coeficiente de empotramiento tienen los bordes de los paños.")

# 05
modelo("Modelo 05. Sótano y núcleo de ascensor")
m.P("El sótano queda bajo la rasante, que está a la cota 0,00. Los pilares de fachada nacen en la coronación de los muros; P6 y P7 nacen en la cimentación.")
fig("05", "Modelo 05. Plantas")
fig("05s", "Modelo 05. Sección por el núcleo")
m.T([["Dato", "Valor"],
     ["Plantas", "Cimentación a −3,00; planta baja a ±0,00; forjados a 3,20 y 6,40"],
     ["Muros de sótano M1 a M4", "Hormigón, 30, con el eje en el de los pilares, de la cimentación a la planta baja"],
     ["Núcleo", "Muros de 25 de la cimentación al forjado 2; ejes en x = 6,25 y 8,75 y en y = 7,00 y 9,50"],
     ["Puertas del núcleo", "1,00 × 2,10 en el muro de y = 7,00, de x = 7,00 a 8,00, en las tres plantas, desde el suelo"],
     ["Pilares", "P6 y P7 de 40 × 40; los de fachada, de 30 × 30"],
     ["Vigas", "30 × 40 en el perímetro de los forjados 1 y 2"],
     ["Forjado", "Losa maciza de 25 en las tres plantas, con hueco dentro del núcleo"],
     ["Armadura base", "Ø12 cada 25 cm en las dos caras y en las dos direcciones, descontada en los refuerzos"],
     ["Cargas, planta baja y forjado 1", "CM 2,0 kN/m²; uso 2,0 kN/m²; lineal de 7,0 kN/m (CM) en el perímetro"],
     ["Cargas, forjado 2", "CM 2,0 kN/m²; uso 1,0 kN/m²; lineal de 3,0 kN/m (CM) en el perímetro"],
     ["Terreno tras M1 a M4", "Hasta la cota 0,00; 18 kN/m³; rozamiento interno 30°; empuje en reposo; sin agua; sobrecarga de 5 kN/m²"],
     ["Viento", "Ancho de banda de 15,30 m (viento Y) y de 11,30 m (viento X)"],
     ["Sismo", "El del apartado 3.3, sin considerar las plantas bajo rasante en el modelo dinámico"],
     ["Cimentación", "Zapatas corridas bajo los muros y el núcleo; la de M4, de medianera, sin vuelo hacia fuera; P6 y P7, aisladas"]], widths=[4.3, 12.2])
m.P("A la documentación general se añaden los esfuerzos y el armado de todos los muros, sus diagramas o isovalores por hipótesis, los empujes que aplica el programa y las zapatas corridas con sus comprobaciones. Las capturas de forjados se sacan de la planta baja y del forjado 1.")

# 06
modelo("Modelo 06. Losa de cimentación")
m.P("Los pilares y el muro se apoyan en la losa, por lo que se definen sin vinculación exterior.")
fig("06", "Modelo 06. Plantas")
m.T([["Dato", "Valor"],
     ["Plantas", "Cimentación a 0,00; forjados a 3,00, 6,00 y 9,00"],
     ["Pilares", "P1 a P6, de 40 × 40"],
     ["Muro", "25, con el eje en y = 11,00, de x = −0,20 a 11,20, de la cimentación al forjado 3"],
     ["Vigas", "40 × 40 en los tres lados sin muro"],
     ["Forjado", "Losa maciza de 25"],
     ["Losa de cimentación", "Canto 60; vuela 0,50 m desde los ejes en todo el contorno (12,00 × 12,00 m)"],
     ["Armadura base", "Ø12 cada 25 cm en los forjados y Ø16 cada 20 cm en la cimentación, en las dos caras y en las dos direcciones"],
     ["Terreno", "Tensión admisible de 0,15 MPa"],
     ["Cargas, cimentación y forjados 1 y 2", "CM 2,0 kN/m²; uso 2,0 kN/m²"],
     ["Cargas, forjado 3", "CM 2,0 kN/m²; uso 1,0 kN/m²"],
     ["Cargas lineales en vigas", "7,0 kN/m (CM) en los forjados 1 y 2; 3,0 kN/m en el 3; ninguna sobre el muro"],
     ["Viento", "Ancho de banda de 11,40 m (viento Y) y de 11,33 m (viento X)"]], widths=[4.3, 12.2])
m.L("a)", "Variante 06a: módulo de balasto de 30 000 kN/m³.")
m.L("b)", "Variante 06b: módulo de balasto de 100 000 kN/m³.")
m.P("De las dos variantes se sacan las tensiones en el terreno, los asientos y los momentos de la losa de cimentación, por hipótesis (PP, CM, uso y viento +X) y en las dos combinaciones del apartado 4.3. De la 06a, además, la documentación general, con el listado de esfuerzos y desplazamientos en nudos de la losa de cimentación y con capturas del forjado 1.")

# 07
modelo("Modelo 07. Pilares girados con punto fijo")
m.P("Se parte del archivo del segundo ejemplo reticular (clave «prueba 2»: pilares de 40, 30 y 25 con punto fijo en la cara o la esquina exterior), sobre una copia. Se cambian solo P2 y P5 y las acciones horizontales.")
fig("07", "Modelo 07. Posición de P2 y P5 en cada tramo. El círculo es el punto fijo y las líneas de trazos, los ejes")
m.T([["Dato", "Valor"],
     ["Secciones de P2 y P5", "50 × 30 en el primer tramo, 40 × 30 en el segundo y 30 × 30 en el tercero"],
     ["P2, en (6,00; 0,00)", "Ángulo de 90°; punto fijo en la mitad del lado corto exterior, de modo que esa cara quede en y = 0,00 en los tres tramos"],
     ["P5, en (6,00; 6,00)", "Ángulo de 30°; punto fijo en la esquina inferior izquierda del pilar"],
     ["Viento", "Zona A, aspereza IV; ancho de banda de 12,30 m en X y en Y"],
     ["Sismo", "Se elimina"]], widths=[4.3, 12.2])
m.P("La figura manda sobre el nombre del punto fijo. Si para que el pilar quede como en ella hay que elegir otro punto u otro ángulo, se elige y se anota cuál. Se entregan los listados de datos y de pilares, con los esfuerzos por hipótesis y tramo, el replanteo en DWG de las tres plantas y una captura de cada planta en la que se vean P2 y P5.")

# 08
modelo("Modelo 08. Desniveles de paño")
m.P("En el forjado 1, la terraza queda 25 cm por debajo del interior, con una viga en el escalón, y el paño norte enrasa por abajo con el interior.")
fig("08", "Modelo 08. Plantas")
fig("08s", "Modelo 08. Secciones por el escalón")
m.T([["Dato", "Valor"],
     ["Plantas", "Cimentación a 0,00; forjados a 3,00 y 6,00"],
     ["Pilares", "30 × 30"],
     ["Vigas, forjado 1", "30 × 50 en el perímetro y entre la terraza y el paño norte; 30 × 60 entre P2 y P5; 30 × 30 entre P5 y P8"],
     ["Vigas, forjado 2", "30 × 50 en el perímetro"],
     ["Forjado 1", "Interior, maciza de 30 a cota +3,00; terraza, maciza de 20 a +2,75; paño norte, maciza de 20 a +2,90"],
     ["Forjado 2", "Losa maciza de 25"],
     ["Armadura base", "Ø10 cada 15 cm en el forjado 1 y Ø12 cada 25 cm en el 2, en las dos caras y en las dos direcciones"],
     ["Cargas", "CM 2,0 kN/m² en los dos forjados; uso 2,0 kN/m² en el 1 y 1,0 kN/m² en el 2"],
     ["Viento", "Ancho de banda de 10,30 m en X y en Y"]], widths=[4, 12.5])
m.L("a)", "Variante 08a: la descrita.")
m.L("b)", "Variante 08b: se prolongan P1, P2, P4 y P5 hasta la cota 8,50 y se unen con cuatro vigas de 25 × 40, sin forjado ni cargas, que forman una pérgola abierta. El viento se deja como lo genere el programa, sin corregirlo.")
m.P("De la 08a se entrega la documentación general, con capturas del forjado 1 y los diagramas de las vigas P2–P5 y P5–P6, incluida la torsión. De la 08b bastan los listados de datos, de viento y de pilares.")

# 09
modelo("Modelo 09. Cubierta a dos aguas")
m.P("Una sola planta, con la cumbrera en la fila de P4, P5 y P6. El grupo se define a la cota 4,50 y cada faldón, con un plano inclinado que baja 1,50 m hasta el alero.")
fig("09", "Modelo 09. Planta y sección. Las flechas y la viga de 30 × 40 entre P2, P5 y P8 son solo de la variante b")
m.T([["Dato", "Valor"],
     ["Plantas", "Cimentación a 0,00; cubierta a 4,50 en la cumbrera y a 3,00 en los aleros (pendiente del 30 %)"],
     ["Plano del faldón sur", "Por los puntos (0; 5; 0,00), (10; 5; 0,00) y (0; 0; −1,50)"],
     ["Plano del faldón norte", "Por los puntos (0; 5; 0,00), (10; 5; 0,00) y (0; 10; −1,50)"],
     ["Pilares", "30 × 30"],
     ["Vigas", "30 × 40 en los aleros, en la cumbrera y en los dos hastiales; las de los hastiales, inclinadas con el faldón"],
     ["Cargas", "CM 1,5 kN/m²; uso 1,0 kN/m²; nieve 0,5 kN/m², en una hipótesis adicional de nieve"],
     ["Viento y sismo", "No se consideran"],
     ["Cimentación", "Zapatas aisladas centradas"]], widths=[4, 12.5])
m.L("a)", "Variante 09a: losa maciza de 20 en los dos faldones, sin viga entre P2, P5 y P8. Armadura base Ø10 cada 15 cm en las dos caras y en las dos direcciones.")
m.L("b)", "Variante 09b: viguetas 25+5 como las del modelo 02, del alero a la cumbrera, con una viga de 30 × 40 inclinada entre P2, P5 y P8.")
m.P("De las dos variantes se entrega la documentación general. Interesan sobre todo los axiles y cortantes por hipótesis de los pilares, en los que se ve el empuje de los faldones, y los esfuerzos de las vigas de alero y de cumbrera.")

# 10
modelo("Modelo 10. Rampa entre dos niveles")
m.P("Dos forjados separados 7,50 m en planta y 1,50 m en altura, unidos por una rampa que se apoya en la viga P2–P6 del nivel bajo y en la viga P3–P7 del nivel alto.")
fig("10", "Modelo 10. Planta y sección")
m.T([["Dato", "Valor"],
     ["Plantas", "Cimentación a 0,00; nivel bajo a 3,00; nivel alto a 4,50"],
     ["Pilares", "30 × 30; P1, P2, P5 y P6 acaban en el nivel bajo; P3, P4, P7 y P8, en el alto"],
     ["Vigas", "30 × 50 en el contorno de cada nivel; los lados largos de la rampa, libres"],
     ["Forjado", "Losa maciza de 25 en los dos niveles y en la rampa"],
     ["Armadura base", "Ø12 cada 25 cm en las dos caras y en las dos direcciones"],
     ["Cargas, también en la rampa", "CM 2,0 kN/m²; uso 2,0 kN/m²"],
     ["Viento y sismo", "No se consideran"]], widths=[4.3, 12.2])
m.P("P3, P4, P7 y P8 no tienen ningún elemento a la cota del nivel bajo. La rampa se introduce previsiblemente en el grupo del nivel alto, como paño con plano inclinado, y la viga P2–P6 tendrá que servir a los dos grupos, para lo que CYPECAD dispone de las vigas comunes. Si ese camino no resulta, se admite otro, siempre que la rampa quede unida a las dos vigas y se explique cómo se ha hecho. Se entrega la documentación general, con capturas de la rampa.")

# 11
modelo("Modelo 11. Pórticos de acero")
m.P("Es el único modelo con vigas y pilares metálicos. No lleva diagonales: la estabilidad horizontal la dan los nudos rígidos.")
fig("11", "Modelo 11. Planta de los dos forjados")
m.T([["Dato", "Valor"],
     ["Plantas", "Cimentación a 0,00; forjados a 3,50 y 7,00"],
     ["Pilares", "HEB 200, con el alma paralela a X"],
     ["Vigas según X", "IPE 400"],
     ["Vigas según Y", "IPE 270"],
     ["Nudos", "Rígidos en las dos direcciones; arranques empotrados con placa de anclaje"],
     ["Forjado", "Viguetas 25+5 como las del modelo 02, paralelas a Y, sin conexión con las vigas"],
     ["Cargas, forjado 1", "CM 2,0 kN/m²; uso 2,0 kN/m²"],
     ["Cargas, forjado 2", "CM 2,0 kN/m²; uso 1,0 kN/m²"],
     ["Viento", "Ancho de banda de 12,00 m (viento Y) y de 10,00 m (viento X), con efectos de segundo orden y multiplicador de 2,00"],
     ["Pandeo lateral de las vigas", "Ala superior arriostrada por el forjado; ala inferior, con la longitud del vano"],
     ["Límites de flecha", "L/300 la total y L/400 la activa"]], widths=[4.3, 12.2])
m.P("No se cambian los perfiles aunque el programa proponga otros. A la documentación general se añaden las comprobaciones completas de P2, P5, la viga P4–P5 y la viga P2–P5 del forjado 1, y el cálculo de las placas de anclaje de P1 y P5.")

# 12
modelo("Modelo 12. Recuadro con voladizo (opcional)")
m.P("Se parte del archivo del recuadro reticular de 6,00 × 5,85 m con cuatro pilares y vigas planas de 30 × 30, sobre una copia. El forjado se prolonga 2,00 m más allá de la viga P2–P4, en todo el ancho del recuadro, y se remata con otra viga plana de 30 × 30 en el borde nuevo. Las dos vigas según X se prolongan también hasta él. La viga P2–P4 se mantiene, y lo demás no cambia: solo actúa el peso propio.")
m.P("Se entregan los listados de datos, de pilares y de esfuerzos y desplazamientos en nudos, las capturas del forjado con la hipótesis de peso propio y los diagramas de todas las vigas.")

m.H("Comprobaciones antes de entregar")
m.P("La tabla siguiente da la resultante de cada hipótesis en la cimentación. Sirve para descubrir errores de introducción: si la suma del listado de arranques se separa más de un 3 % en las cargas muertas o en la sobrecarga, falta o sobra alguna carga o hay una superficie equivocada. En el viento, que cada programa puede repartir entre plantas a su manera, conviene revisar los datos si la diferencia pasa del 10 %.")
m.T([["Modelo", "Cargas muertas (kN)", "Uso (kN)", "Viento X (kN)", "Viento Y (kN)"],
     ["01", "1.355", "923", "121", "121"], ["02", "3.323", "1.512", "136", "224"], ["03", "1.088", "485", "—", "—"],
     ["05", "1.868", "817", "34", "48"], ["06", "1.615", "926", "63", "64"], ["07", "1.340", "908", "67", "67"],
     ["08a", "424", "318", "30", "30"], ["09a", "166", "106", "—", "—"], ["09b", "157", "100", "—", "—"],
     ["10", "141", "140", "—", "—"], ["11", "480", "360", "35", "44"]], widths=[2.5, 4, 3, 3, 3])
m.nota("En el modelo 06, la suma es la carga que llega al terreno. En el 09, la nieve suma 53 kN en la variante a y 50 kN en la b. El peso propio no se incluye porque es uno de los valores que se comparan.")
m.P("Antes de dar por terminada una variante se comprobará también que:")
m.B("El listado de datos de la obra coincide, dato por dato, con la ficha del modelo y con el apartado 3.")
m.B("Los anchos de banda del viento son los de la ficha.")
m.B("Los listados se han sacado después del último cálculo.")
m.B("Están todas las plantas y todas las hipótesis en los listados de pilares.")

m.H("Cuestiones a las que hay que responder")
m.P("Son aspectos de CYPECAD que no se han podido aclarar hasta ahora. Se contestan en la hoja de incidencias, a la vista del programa, y con una captura cuando ayude. Si algo no se puede averiguar, basta con decirlo.")
m.T([["Modelo", "Cuestión"],
     ["Todos", "¿Hay alguna opción para considerar la imperfección geométrica global del edificio en estructuras de hormigón? ¿Está activada?"],
     ["01 y 02", "¿Aplica el programa alguna excentricidad accidental en el sismo o la deja elegir?"],
     ["02", "¿Qué peso propio da al forjado de viguetas y qué peso tiene la bovedilla elegida?"],
     ["02", "¿Con qué ancho y canto útil comprueba a cortante los pilares circulares?"],
     ["02", "¿Comprueba con sismo el axil de atado de las vigas centradoras y de atado?"],
     ["03", "¿Cómo descuenta el hueco en el punzonamiento de P5 y qué coeficiente β usa en P4 y en P5?"],
     ["05", "¿Qué ley de empujes aplica a los muros y en qué hipótesis la incluye?"],
     ["05", "¿Cómo reparte la carga de los pilares que nacen en los muros al calcular la zapata corrida?"],
     ["06", "¿Están impedidos los desplazamientos horizontales de la losa de cimentación o se pide algún dato para ellos?"],
     ["06", "¿Avisa el programa si alguna zona de la losa se despega del terreno?"],
     ["07", "¿Se mide el punto fijo en los ejes del pilar girado o en los ejes generales?"],
     ["08", "¿Aplica viento a la pérgola? En tal caso, ¿cuánto?"],
     ["09 y 10", "El canto de una losa inclinada, ¿se mide perpendicular a ella o en vertical?"],
     ["09 y 10", "Las cargas superficiales, ¿se aplican por metro cuadrado real o en proyección horizontal?"],
     ["09 y 10", "¿Considera el programa los forjados inclinados indeformables en su plano?"],
     ["11", "¿Considera el axil de las vigas en sus comprobaciones?"]], widths=[2.2, 14.3])
m.P("Cualquier duda sobre los datos se consultará antes de calcular, ya que un modelo con un dato supuesto habría que repetirlo.")

sal = sys.argv[1]
os.makedirs(sal, exist_ok=True)
ruta = os.path.join(sal, "Encargo_modelos_CYPECAD_v1.docx")
m.save(ruta)
print(exportar_pdf(ruta))
