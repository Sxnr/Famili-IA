package cl.pasoapaso.app.reglas

/**
 * Dónde va la burbuja, en Kotlin puro: NUNCA encima de lo que pide tocar ni del precio principal.
 * Objetivo en la mitad de abajo → burbuja ARRIBA; en la mitad de arriba → ABAJO. Si no cabe, prueba
 * el otro lado; si tampoco, la versión compacta (solo Repetir y Ocultar).
 */
object Colocacion {

    data class Lugar(val y: Int, val debajo: Boolean, val alto: Int, val compactar: Boolean)

    /**
     * [arribaLibre]/[abajoLibre]: límites usables de la pantalla (bajo la barra de estado, sobre la
     * barra de navegación o el botón AYUDA). [evitar]: cajas que tampoco se tapan (el precio).
     */
    fun calcular(
        altoPantalla: Int, arribaLibre: Int, abajoLibre: Int, objetivo: Caja?, altoBurbuja: Int, altoCompacto: Int,
        margen: Int = 24, evitar: List<Caja> = emptyList()
    ): Lugar {
        if (objetivo == null || objetivo.vacia) {
            return Lugar((abajoLibre - altoBurbuja - margen).coerceAtLeast(arribaLibre), false, altoBurbuja, false)
        }
        val centro = (objetivo.arriba + objetivo.abajo) / 2
        val primeroArriba = centro > altoPantalla / 2
        val lados = if (primeroArriba) listOf(false, true) else listOf(true, false) // false = arriba del objetivo
        for (alto in listOf(altoBurbuja, altoCompacto)) {
            for (debajo in lados) {
                val y = probar(debajo, alto, objetivo, arribaLibre, abajoLibre, margen, evitar) ?: continue
                return Lugar(y, debajo, alto, alto != altoBurbuja)
            }
        }
        // Último recurso: compacta en el lado con más espacio, pegada al borde, sin tapar el objetivo
        val espacioArriba = objetivo.arriba - arribaLibre
        val espacioAbajo = abajoLibre - objetivo.abajo
        return if (espacioAbajo >= espacioArriba) Lugar(objetivo.abajo + 4, true, altoCompacto.coerceAtMost(espacioAbajo - 4).coerceAtLeast(0), true)
        else Lugar(arribaLibre, false, altoCompacto.coerceAtMost(espacioArriba - 4).coerceAtLeast(0), true)
    }

    private fun probar(debajo: Boolean, alto: Int, obj: Caja, arribaLibre: Int, abajoLibre: Int, margen: Int, evitar: List<Caja>): Int? {
        var y = if (debajo) obj.abajo + margen else obj.arriba - margen - alto
        repeat(evitar.size + 1) {
            if (y < arribaLibre || y + alto > abajoLibre) return null
            val choque = evitar.firstOrNull { it.arriba < y + alto && it.abajo > y && !it.seCruzaCon(obj) } ?: return y
            y = if (debajo) choque.abajo + 8 else choque.arriba - 8 - alto
        }
        return null
    }

    /** ¿La burbuja (franja vertical [y, y+alto]) tapa la caja? */
    fun tapa(lugar: Lugar, caja: Caja): Boolean = caja.arriba < lugar.y + lugar.alto && caja.abajo > lugar.y
}
