package cl.pasoapaso.app.reglas

/** Listas de nodos FALSAS que imitan las pantallas reales de la app de Mercado Libre (1080×2340). */
object PantallasMl {
    private var siguiente = 0
    private fun n(
        texto: String = "", desc: String = "", pista: String = "", idVista: String = "", clicable: Boolean = false,
        editable: Boolean = false, enfocado: Boolean = false, clave: Boolean = false,
        caja: Caja = Caja(0, 0, 100, 100), padre: String? = null, id: String = "n${++siguiente}"
    ) = Nodo(id, texto, desc, pista, idVista, if (editable) "android.widget.EditText" else "android.widget.TextView",
        clicable, editable, enfocado, clave, caja, padre ?: if (clicable) id else null)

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
}
