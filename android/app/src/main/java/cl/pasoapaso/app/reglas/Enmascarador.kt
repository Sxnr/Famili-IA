package cl.pasoapaso.app.reglas

/**
 * Enmascarado ANTES de cualquier análisis o envío: claves, tarjetas (13–19 dígitos), RUT, CVV,
 * correos, teléfonos y direcciones se reemplazan por "[OCULTO]".
 */
object Enmascarador {
    const val OCULTO = "[OCULTO]"

    // 13 a 19 dígitos, con espacios o guiones opcionales entre ellos
    private val TARJETA = Regex("(?<!\\d)(?:\\d[ -]?){12,18}\\d(?!\\d)")
    // RUT chileno: 12.345.678-9 / 12345678-K / 1.234.567-8
    private val RUT = Regex("(?<![\\d.])\\d{1,2}\\.?\\d{3}\\.?\\d{3}-[\\dkK](?![\\w])")
    private val CORREO = Regex("[\\w.+-]+@[\\w-]+(\\.[\\w-]+)+")
    private val TELEFONO = Regex("(?:\\+?56[ -]?)?9[ -]?\\d{4}[ -]?\\d{4}(?!\\d)")
    // "Av. Providencia 1234", "Calle Los Aromos #55", "Pasaje 3 1020, depto 4"
    private val DIRECCION = Regex(
        "(?i)\\b(calle|avenida|av\\.?|pasaje|psje\\.?|camino|depto\\.?|departamento|block|villa|poblaci[oó]n)\\b[^,\\n]{0,40}?\\d+"
    )
    // Campos cuyo contenido es secreto por su nombre (id de la vista, pista o descripción)
    private val CAMPO_SECRETO = Regex("(?i)cvv|cvc|c[oó]digo de seguridad|security.?code|clave|contrase[nñ]a|password|pin\\b")
    private val CAMPO_PERSONAL = Regex("(?i)direcci[oó]n|address|rut\\b|document|card.?number|n[uú]mero de tarjeta|tarjeta")

    /** Enmascara un texto libre. */
    fun enmascararTexto(texto: String): String {
        if (texto.isBlank()) return texto
        var limpio = texto
        limpio = CORREO.replace(limpio, OCULTO)
        limpio = RUT.replace(limpio, OCULTO)
        limpio = TARJETA.replace(limpio, OCULTO)
        limpio = TELEFONO.replace(limpio, OCULTO)
        limpio = DIRECCION.replace(limpio, OCULTO)
        return limpio
    }

    /** Enmascara un nodo: si es un campo de clave/CVV/dirección, todo su contenido; si no, los patrones. */
    fun enmascarar(nodo: Nodo): Nodo {
        val nombreCampo = listOf(nodo.idVista, nodo.pista, nodo.descripcion).joinToString(" ")
        val campoSecreto = nodo.esClave || (nodo.editable && (CAMPO_SECRETO.containsMatchIn(nombreCampo) || CAMPO_PERSONAL.containsMatchIn(nombreCampo)))
        return if (campoSecreto) {
            nodo.copy(texto = if (nodo.texto.isBlank()) "" else OCULTO, descripcion = enmascararTexto(nodo.descripcion))
        } else {
            nodo.copy(texto = enmascararTexto(nodo.texto), descripcion = enmascararTexto(nodo.descripcion), pista = enmascararTexto(nodo.pista))
        }
    }

    fun enmascarar(nodos: List<Nodo>): List<Nodo> = nodos.map(::enmascarar)
}
