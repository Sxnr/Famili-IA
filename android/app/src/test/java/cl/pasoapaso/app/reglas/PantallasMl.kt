package cl.pasoapaso.app.reglas

/** Listas de nodos FALSAS que imitan las pantallas reales de la app de Mercado Libre (1080×2340). */
object PantallasMl {
    private var siguiente = 0
    private fun n(
        texto: String = "", desc: String = "", pista: String = "", idVista: String = "", clicable: Boolean = false,
        editable: Boolean = false, enfocado: Boolean = false, clave: Boolean = false,
        caja: Caja = Caja(0, 0, 100, 100), padre: String? = null, id: String = "n${++siguiente}",
        visible: Boolean = true, desplazable: Boolean = false, seleccionado: Boolean = false, habilitado: Boolean = true
    ) = Nodo(id, texto, desc, pista, idVista, if (editable) "android.widget.EditText" else "android.widget.TextView",
        clicable, editable, enfocado, clave, caja, padre ?: if (clicable) id else null, visible, desplazable, seleccionado, habilitado = habilitado)

    fun inicio() = listOf(
        n(texto = "Buscar en Mercado Libre", idVista = "com.mercadolibre:id/search_bar", clicable = true, caja = Caja(40, 120, 900, 220)),
        n(texto = "Ofertas", clicable = true, caja = Caja(40, 700, 200, 800)),
        n(texto = "BLACK FRIDAY hasta 50% OFF", caja = Caja(0, 300, 1080, 600)),
        n(desc = "Inicio", clicable = true, caja = Caja(0, 2200, 200, 2340)),
        n(desc = "Carrito", clicable = true, caja = Caja(400, 2200, 600, 2340))
    )

    fun escribiendo() = listOf(
        n(texto = "zapat", pista = "Buscar en Mercado Libre", idVista = "com.mercadolibre:id/search_input",
            editable = true, enfocado = true, clicable = true, caja = Caja(120, 110, 1000, 210)),
        n(texto = "zapatillas hombre", clicable = true, caja = Caja(0, 260, 1080, 360))
    )

    fun resultados() = listOf(
        n(texto = "Zapatillas", idVista = "com.mercadolibre:id/search_bar", clicable = true, caja = Caja(120, 110, 1000, 210)),
        n(id = "tarjeta1", clicable = true, caja = Caja(20, 600, 530, 1500)),
        n(texto = "Zapatillas Running Hombre", caja = Caja(40, 1100, 520, 1200), padre = "tarjeta1"),
        n(texto = "$ 39.990", caja = Caja(40, 1220, 400, 1290), padre = "tarjeta1"),
        n(texto = "6 cuotas sin interés", caja = Caja(40, 1300, 500, 1350), padre = "tarjeta1"),
        n(id = "tarjeta2", clicable = true, caja = Caja(550, 600, 1060, 1500)),
        n(texto = "$ 29.990", caja = Caja(570, 1220, 900, 1290), padre = "tarjeta2"),
        n(texto = "+1000 vendidos", caja = Caja(570, 1300, 900, 1350), padre = "tarjeta2"),
        n(texto = "$ 54.990", caja = Caja(40, 2000, 400, 2070))
    )

    fun productoSinTalla() = listOf(
        n(texto = "Zapatillas Unisex adidas Casual Daily 4.0", caja = Caja(40, 300, 1040, 400)),
        n(texto = "$ 32.990", caja = Caja(40, 1200, 400, 1280)),
        n(texto = "Talla:", caja = Caja(40, 1400, 300, 1460)),
        n(texto = "38", clicable = true, caja = Caja(40, 1480, 180, 1600)),
        n(texto = "39", clicable = true, caja = Caja(200, 1480, 340, 1600)),
        n(texto = "Comprar ahora", clicable = true, caja = Caja(40, 1900, 1040, 2010)),
        n(texto = "Agregar al carrito", clicable = true, caja = Caja(40, 2030, 1040, 2140))
    )

    fun productoConTalla() = listOf(
        n(texto = "Zapatillas Unisex adidas Casual Daily 4.0", caja = Caja(40, 300, 1040, 400)),
        n(texto = "$ 32.990", caja = Caja(40, 1200, 400, 1280)),
        n(texto = "Talla: 40", caja = Caja(40, 1400, 300, 1460)),
        n(texto = "Comprar ahora", clicable = true, caja = Caja(40, 1900, 1040, 2010)),
        n(id = "agregar", texto = "Agregar al carrito", clicable = true, caja = Caja(40, 2030, 1040, 2140))
    )

    fun carrito() = listOf(
        n(texto = "Carrito (1)", caja = Caja(120, 100, 600, 200)),
        n(texto = "Zapatillas Unisex adidas Casual Daily 4.0 Negro", caja = Caja(300, 500, 1000, 600)),
        n(texto = "$ 32.990", caja = Caja(700, 700, 1000, 770)),
        n(texto = "Envío Gratis", caja = Caja(40, 900, 600, 960)),
        n(id = "continuar", texto = "Continuar (1)", clicable = true, caja = Caja(560, 2150, 1040, 2260))
    )

    fun pago() = listOf(
        n(texto = "Finaliza tu compra", caja = Caja(120, 100, 800, 200)),
        n(texto = "Medios de pago", caja = Caja(40, 1500, 600, 1560)),
        n(texto = "Pagar y finalizar", clicable = true, caja = Caja(560, 2150, 1040, 2260))
    )

    fun formularioTarjeta() = listOf(
        n(texto = "4111 1111 1111 1111", pista = "Número de tarjeta", idVista = "card_number", editable = true, caja = Caja(40, 400, 1040, 500)),
        n(texto = "123", pista = "Código de seguridad", idVista = "cvv", editable = true, caja = Caja(40, 600, 500, 700))
    )

    fun mensajeSospechoso() = listOf(
        n(texto = "Vendedor: Hola! Para que te llegue antes, haz una transferencia a mi cuenta 123456789 y envíame tu clave de Mercado Pago.",
            caja = Caja(40, 600, 1040, 900)),
        n(texto = "Responder", clicable = true, caja = Caja(40, 2100, 1040, 2200))
    )

    fun pantallaTranquila() = listOf(
        n(texto = "Mis compras", caja = Caja(40, 100, 600, 200)),
        n(texto = "Ver detalle", clicable = true, caja = Caja(40, 400, 600, 500))
    )

    /** Ficha real con "Medios de pago", cuotas, Mercado Crédito y cashback: NO es el pago. */
    fun productoConMediosDePago() = listOf(
        n(texto = "Pantalón Cargo Hombre Gabardina", caja = Caja(40, 300, 1040, 400)),
        n(texto = "$ 19.990", caja = Caja(40, 1200, 400, 1280)),
        n(texto = "Mismo precio en 6 cuotas de $ 3.331", caja = Caja(40, 1290, 900, 1340)),
        n(texto = "Medios de pago", clicable = true, caja = Caja(40, 1350, 600, 1400)),
        n(texto = "Paga con Mercado Crédito", caja = Caja(40, 1410, 800, 1460)),
        n(texto = "5% de cashback con Mercado Pago", caja = Caja(40, 1470, 900, 1520)),
        n(texto = "Talla: 42", caja = Caja(40, 1550, 300, 1600)),
        n(texto = "Comprar ahora", clicable = true, caja = Caja(40, 1900, 1040, 2010)),
        n(id = "agregar2", texto = "Agregar al carrito", clicable = true, caja = Caja(40, 2030, 1040, 2140))
    )

    /** Resultados de "Pantalon": el buscador tiene la consulta escrita. */
    fun resultadosPantalon() = listOf(
        n(texto = "Pantalon", idVista = "com.mercadolibre:id/search_bar", clicable = true, caja = Caja(120, 110, 1000, 210)),
        n(texto = "Filtrar (2)", clicable = true, caja = Caja(40, 260, 300, 330)),
        n(id = "t1", clicable = true, caja = Caja(20, 400, 1060, 900)),
        n(texto = "Pantalón Cargo Hombre Gabardina", caja = Caja(400, 420, 1040, 520), padre = "t1"),
        n(texto = "$ 19.990", caja = Caja(400, 600, 800, 670), padre = "t1"),
        n(id = "t2", clicable = true, caja = Caja(20, 920, 1060, 1420)),
        n(texto = "Pantalones Jeans Mujer Tiro Alto", caja = Caja(400, 940, 1040, 1040), padre = "t2"),
        n(texto = "$ 14.990", caja = Caja(400, 1120, 800, 1190), padre = "t2")
    )

    /** Inicio con ofertas y precios: sigue siendo inicio (placeholder visible, sin lista de resultados). */
    fun inicioConPrecios() = inicio() + listOf(
        n(texto = "Ofertas del día", caja = Caja(40, 900, 600, 960)),
        n(texto = "$ 9.990", caja = Caja(40, 1000, 300, 1060)),
        n(texto = "$ 12.990", caja = Caja(400, 1000, 700, 1060)),
        n(texto = "$ 4.990", caja = Caja(750, 1000, 1040, 1060))
    )

    /** Ficha con la talla ya elegida y el color sin elegir. */
    fun productoColorPendiente() = listOf(
        n(texto = "Polera Básica Algodón", caja = Caja(40, 300, 1040, 400)),
        n(texto = "$ 7.990", caja = Caja(40, 1200, 400, 1280)),
        n(texto = "Talla: M", caja = Caja(40, 1300, 300, 1350)),
        n(texto = "Color:", caja = Caja(40, 1400, 300, 1460)),
        n(id = "negro", desc = "Negro", clicable = true, caja = Caja(40, 1480, 180, 1600)),
        n(desc = "Blanco", clicable = true, caja = Caja(200, 1480, 340, 1600)),
        n(texto = "Agregar al carrito", clicable = true, caja = Caja(40, 2030, 1040, 2140))
    )

    /** Ficha de un celular: falta elegir la capacidad. */
    fun productoCapacidadPendiente() = listOf(
        n(texto = "Samsung Galaxy A15", caja = Caja(40, 300, 1040, 400)),
        n(texto = "$ 149.990", caja = Caja(40, 1200, 400, 1280)),
        n(texto = "Color: Azul", caja = Caja(40, 1300, 400, 1350)),
        n(texto = "Capacidad", caja = Caja(40, 1400, 400, 1460)),
        n(id = "gb128", texto = "128 GB", clicable = true, caja = Caja(40, 1480, 300, 1600)),
        n(texto = "256 GB", clicable = true, caja = Caja(320, 1480, 580, 1600)),
        n(texto = "Comprar ahora", clicable = true, caja = Caja(40, 1900, 1040, 2010))
    )

    /** Ficha sin variantes (una tetera). */
    fun productoSinVariantes() = listOf(
        n(texto = "Tetera Eléctrica 1.7 Litros", caja = Caja(40, 300, 1040, 400)),
        n(texto = "$ 15.990", caja = Caja(40, 1200, 400, 1280)),
        n(texto = "Comprar ahora", clicable = true, caja = Caja(40, 1900, 1040, 2010)),
        n(id = "agregar3", texto = "Agregar al carrito", clicable = true, caja = Caja(40, 2030, 1040, 2140))
    )

    /** Revisión final con "Confirmar compra". */
    fun checkoutConfirmar() = listOf(
        n(texto = "Revisa y confirma", caja = Caja(120, 100, 800, 200)),
        n(texto = "Total $ 19.990", caja = Caja(40, 1900, 1040, 1980)),
        n(texto = "Confirmar compra", clicable = true, caja = Caja(40, 2150, 1040, 2260))
    )

    /**
     * Real (Mercado Libre, dic. 2026): resultados de "Zapatillas". La barra muestra la consulta
     * como texto con el placeholder en la pista, y el precio viene partido: "$" y "37.990".
     */
    fun resultadosRealesZapatillas() = listOf(
        n(desc = "Volver", clicable = true, caja = Caja(0, 110, 120, 230)),
        n(texto = "Zapatillas", pista = "Buscar en Mercado Libre", clicable = true, caja = Caja(130, 120, 900, 220)),
        n(texto = "Filtros (1)", clicable = true, caja = Caja(40, 260, 300, 330)),
        n(texto = "Género", clicable = true, caja = Caja(320, 260, 520, 330)),
        n(texto = "Talla", clicable = true, caja = Caja(540, 260, 700, 330)),
        n(id = "z1", clicable = true, caja = Caja(20, 380, 1060, 900)),
        n(texto = "OFERTA DEL DÍA", caja = Caja(400, 390, 700, 430), padre = "z1"),
        n(texto = "Zapatillas Running Hombre Liviana", caja = Caja(400, 440, 1040, 540), padre = "z1"),
        n(texto = "$", caja = Caja(400, 600, 430, 660), padre = "z1"),
        n(texto = "37.990", caja = Caja(432, 600, 600, 660), padre = "z1"),
        n(texto = "Envío gratis", caja = Caja(400, 700, 700, 750), padre = "z1"),
        n(id = "z2", clicable = true, caja = Caja(20, 920, 1060, 1440)),
        n(texto = "Zapatillas Urbanas Mujer", caja = Caja(400, 940, 1040, 1040), padre = "z2"),
        n(texto = "$", caja = Caja(400, 1120, 430, 1180), padre = "z2"),
        n(texto = "24.990", caja = Caja(432, 1120, 600, 1180), padre = "z2"),
        n(texto = "Mismo precio en 6 cuotas de $ 4.165", caja = Caja(400, 1190, 1040, 1240), padre = "z2"),
        n(id = "listaZ", desplazable = true, caja = Caja(0, 360, 1080, 2200))
    )

    /** Real: ficha de unas zapatillas con "Agregar al carrito" y las tallas más abajo (fuera de pantalla). */
    fun fichaRealBotonesAbajo() = listOf(
        n(desc = "Volver", clicable = true, caja = Caja(0, 110, 120, 230)),
        n(desc = "Buscar", clicable = true, caja = Caja(700, 110, 820, 230)),
        n(desc = "Compartir", clicable = true, caja = Caja(830, 110, 950, 230)),
        n(desc = "Carrito", clicable = true, caja = Caja(960, 110, 1080, 230)),
        n(texto = "Nuevo | +1000 vendidos", caja = Caja(40, 260, 600, 310)),
        n(texto = "Zapatillas Running Hombre Liviana", caja = Caja(40, 320, 1040, 420)),
        n(texto = "1 / 7", caja = Caja(40, 440, 160, 490)),
        n(desc = "Imagen del producto", caja = Caja(0, 430, 1080, 1400)),
        n(texto = "$", caja = Caja(40, 1440, 80, 1520)),
        n(texto = "37.990", caja = Caja(82, 1440, 400, 1520)),
        n(texto = "Mismo precio en 6 cuotas de $ 6.331", caja = Caja(40, 1530, 900, 1580)),
        n(texto = "Llega gratis mañana", caja = Caja(40, 1600, 700, 1650)),
        n(texto = "Color y Diseño: Negro", caja = Caja(40, 1700, 700, 1760)),
        n(id = "paginaFicha", desplazable = true, caja = Caja(0, 240, 1080, 2200)),
        // Más abajo, fuera de la pantalla: existen, pero no se resaltan
        n(texto = "Talla:", caja = Caja(40, 2400, 300, 2460), visible = false),
        n(texto = "40", clicable = true, caja = Caja(40, 2480, 180, 2600), visible = false),
        n(texto = "Medios de pago", caja = Caja(40, 3000, 600, 3060), visible = false),
        n(id = "agregarAbajo", texto = "Agregar al carrito", clicable = true, caja = Caja(40, 2800, 1040, 2910), visible = false)
    )

    /** Barra de abajo de Mercado Libre (nunca se resalta). */
    private fun barraDeAbajo() = listOf(
        n(texto = "Inicio", clicable = true, caja = Caja(0, 2200, 216, 2340)),
        n(id = "categorias", texto = "Categorías", clicable = true, caja = Caja(216, 2200, 432, 2340)),
        n(texto = "Carrito", clicable = true, caja = Caja(432, 2200, 648, 2340)),
        n(texto = "Videos", clicable = true, caja = Caja(648, 2200, 864, 2340)),
        n(texto = "Más", clicable = true, caja = Caja(864, 2200, 1080, 2340))
    )

    /**
     * Real (dic. 2026): ficha "Zapatilla Hombre Light Knit Negro Lippi". El color ya está elegido
     * en dos nodos ("Color y Diseño:" + "Negro"), la talla dice "Elige" y hay una sola opción.
     */
    fun fichaLippi(talla: String = "Elige", seleccionada: Boolean = false, conBoton: Boolean = false) = listOf(
        n(desc = "Volver", clicable = true, caja = Caja(0, 110, 120, 230)),
        n(desc = "Buscar", clicable = true, caja = Caja(700, 110, 820, 230)),
        n(desc = "Compartir", clicable = true, caja = Caja(830, 110, 950, 230)),
        n(texto = "Tienda oficial Lippi", clicable = true, caja = Caja(40, 250, 600, 300)),
        n(texto = "Zapatilla Hombre Light Knit Negro Lippi", caja = Caja(40, 320, 1040, 420)),
        n(texto = "1 / 6", caja = Caja(40, 440, 160, 490)),
        n(texto = "$", caja = Caja(40, 1100, 80, 1180)),
        n(texto = "59.990", caja = Caja(82, 1100, 400, 1180)),
        n(texto = "Mismo precio en 6 cuotas de $ 9.998", caja = Caja(40, 1190, 900, 1240)),
        n(texto = "Color y Diseño:", caja = Caja(40, 1300, 330, 1360)),
        n(texto = "Negro", caja = Caja(340, 1300, 520, 1360)),
        n(desc = "Negro", clicable = true, caja = Caja(40, 1380, 200, 1540), seleccionado = true),
        n(texto = "Talla: $talla", caja = Caja(40, 1600, 600, 1660)),
        n(id = "t43", texto = "43 / 43 CL", clicable = true, caja = Caja(40, 1680, 300, 1800), seleccionado = seleccionada),
        n(id = "paginaLippi", desplazable = true, caja = Caja(0, 240, 1080, 2190))
    ) + (if (conBoton) listOf(
        n(texto = "Comprar ahora", clicable = true, caja = Caja(40, 1880, 1040, 1990)),
        n(id = "agregarLippi", texto = "Agregar al carrito", clicable = true, caja = Caja(40, 2010, 1040, 2120))
    ) else emptyList()) + barraDeAbajo()

    /** Ficha arriba del todo: ni talla ni botones a la vista (están más abajo). */
    fun fichaSoloArriba() = listOf(
        n(desc = "Volver", clicable = true, caja = Caja(0, 110, 120, 230)),
        n(desc = "Compartir", clicable = true, caja = Caja(830, 110, 950, 230)),
        n(texto = "Tienda oficial Lippi", clicable = true, caja = Caja(40, 250, 600, 300)),
        n(texto = "Zapatilla Hombre Light Knit Negro Lippi", caja = Caja(40, 320, 1040, 420)),
        n(texto = "1 / 6", caja = Caja(40, 440, 160, 490)),
        n(desc = "Imagen del producto", caja = Caja(0, 430, 1080, 1700)),
        n(texto = "$", caja = Caja(40, 1750, 80, 1830)),
        n(texto = "59.990", caja = Caja(82, 1750, 400, 1830)),
        n(texto = "Mismo precio en 6 cuotas de $ 9.998", caja = Caja(40, 1840, 900, 1890)),
        n(id = "paginaArriba", desplazable = true, caja = Caja(0, 240, 1080, 2190))
    ) + barraDeAbajo()

    /** Una talla como en la app real: un botón sin texto con dos hijos ("7" y "39 CL"). */
    private fun talla(id: String, us: String, cl: String, x: Int, y: Int, visible: Boolean = true, habilitado: Boolean = true) = listOf(
        n(id = id, clicable = true, caja = Caja(x, y, x + 220, y + 120), visible = visible, habilitado = habilitado),
        n(texto = us, caja = Caja(x + 20, y + 10, x + 200, y + 60), padre = id, visible = visible, habilitado = habilitado),
        n(texto = "$cl CL", caja = Caja(x + 20, y + 60, x + 200, y + 110), padre = id, visible = visible, habilitado = habilitado)
    )

    private fun cabeceraNewBalance() = listOf(
        n(desc = "Volver", clicable = true, caja = Caja(0, 110, 120, 230)),
        n(desc = "Compartir", clicable = true, caja = Caja(830, 110, 950, 230)),
        n(texto = "Nuevo | +100 vendidos", caja = Caja(40, 250, 600, 300)),
        n(texto = "Zapatillas New Balance 515 Hombre Gris", caja = Caja(40, 320, 1040, 420)),
        n(texto = "$", caja = Caja(40, 1100, 80, 1180)),
        n(texto = "79.990", caja = Caja(82, 1100, 400, 1180)),
        n(texto = "Mismo precio en 6 cuotas de $ 13.331", caja = Caja(40, 1190, 900, 1240))
    )

    /** (a) "Talla: Elige" bajo en la pantalla, con 7 tallas en una fila horizontal cortada a la derecha. */
    fun fichaNewBalanceTallasAbajo(agotada: Boolean = false): List<Nodo> {
        val nombres = listOf("7" to "39", "7.5" to "39.5", "8" to "40", "8.5" to "40.5", "9" to "41", "10" to "42", "10.5" to "42.5")
        val opciones = nombres.flatMapIndexed { i, (us, cl) ->
            val x = 40 + i * 240
            talla("nb$i", us, cl, x, 1780, visible = x + 220 <= 1080, habilitado = !(agotada && i == 1))
        }
        return cabeceraNewBalance() + listOf(
            n(texto = "Talla: Elige", caja = Caja(40, 1690, 400, 1750)),
            n(texto = "Guía de tallas", clicable = true, caja = Caja(700, 1690, 1040, 1750)),
            n(id = "filaNb", desplazable = true, caja = Caja(0, 1770, 1080, 1910))
        ) + opciones + listOf(
            n(texto = "Llega gratis mañana", caja = Caja(40, 1960, 900, 2020)),
            n(id = "paginaNb", desplazable = true, caja = Caja(0, 240, 1080, 2190))
        ) + barraDeAbajo()
    }

    /** (b) Bajó de más: se ve "Cantidad: 1 (+5 disponibles)" y los botones; las tallas quedaron arriba. */
    fun fichaNewBalancePasada() = listOf(
        n(texto = "Llega gratis mañana", caja = Caja(40, 260, 900, 320)),
        n(id = "cantidad", texto = "Cantidad: 1", clicable = true, caja = Caja(40, 400, 400, 470)),
        n(texto = "(+5 disponibles)", caja = Caja(420, 400, 760, 470)),
        n(texto = "Comprar ahora", clicable = true, caja = Caja(40, 560, 1040, 670)),
        n(id = "agregarNb", texto = "Agregar al carrito", clicable = true, caja = Caja(40, 690, 1040, 800)),
        n(texto = "Vendido por NEW BALANCE", caja = Caja(40, 900, 900, 960)),
        n(id = "paginaPasada", desplazable = true, caja = Caja(0, 240, 1080, 2190))
    ) + barraDeAbajo()

    /** (c)(f) Las tallas y justo debajo la cantidad, con botones. */
    fun fichaNewBalanceConCantidad(cantidad: Int = 1, talla: String = "Elige") = cabeceraNewBalance().filter { !it.todo.startsWith("Mismo") } + listOf(
        n(texto = "Talla: $talla", caja = Caja(40, 1260, 400, 1320))
    ) + talla("c0", "8", "40", 40, 1340) + talla("c1", "9", "41", 280, 1340) + talla("c2", "10", "42", 520, 1340) + listOf(
        n(id = "cant", texto = "Cantidad:", clicable = true, caja = Caja(40, 1500, 260, 1560)),
        n(texto = "$cantidad", caja = Caja(270, 1500, 320, 1560), padre = "cant"),
        n(texto = "(+5 disponibles)", caja = Caja(340, 1500, 700, 1560), padre = "cant"),
        n(id = "dos", texto = "2", clicable = true, caja = Caja(40, 1580, 140, 1640)),
        n(texto = "Comprar ahora", clicable = true, caja = Caja(40, 1700, 1040, 1810)),
        n(id = "agregarCc", texto = "Agregar al carrito", clicable = true, caja = Caja(40, 1830, 1040, 1940)),
        n(id = "paginaCc", desplazable = true, caja = Caja(0, 240, 1080, 2190))
    ) + barraDeAbajo()

    /** (d) Dos tallas sin fila desplazable; una agotada. */
    fun fichaDosTallasUnaAgotada() = cabeceraNewBalance() + listOf(
        n(texto = "Talla: Elige", caja = Caja(40, 1300, 400, 1360)),
        n(id = "t40", texto = "40", clicable = true, caja = Caja(40, 1380, 200, 1480)),
        n(id = "t41", texto = "41", desc = "Agotado", clicable = true, caja = Caja(220, 1380, 380, 1480), habilitado = false),
        n(id = "t42", texto = "42", clicable = true, caja = Caja(400, 1380, 560, 1480), habilitado = false),
        n(texto = "Agregar al carrito", clicable = true, caja = Caja(40, 1700, 1040, 1810))
    ) + barraDeAbajo()
}
