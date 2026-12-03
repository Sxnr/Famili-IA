package cl.pasoapaso.app

/**
 * Apps donde aparece el botón AYUDA. En cualquier otra app la burbuja no se muestra.
 * Para ampliar la lista, agrega el paquete aquí Y en res/values/strings.xml (paquetes_permitidos);
 * una prueba unitaria verifica que coincidan.
 */
object Paquetes {
    const val MERCADO_LIBRE = "com.mercadolibre"
    val PERMITIDOS: Set<String> = setOf(MERCADO_LIBRE)

    fun permitido(paquete: CharSequence?): Boolean = paquete != null && paquete.toString() in PERMITIDOS
}
