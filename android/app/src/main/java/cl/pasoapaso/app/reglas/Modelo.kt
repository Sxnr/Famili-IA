package cl.pasoapaso.app.reglas

/*
 * Modelo del motor de reglas. Kotlin puro (sin clases de Android) para probarlo en la JVM.
 */

/** Rectángulo en píxeles de pantalla (igual que getBoundsInScreen). */
data class Caja(val izquierda: Int, val arriba: Int, val derecha: Int, val abajo: Int) {
    val ancho: Int get() = derecha - izquierda
    val alto: Int get() = abajo - arriba
    val vacia: Boolean get() = ancho <= 0 || alto <= 0

    fun seCruzaCon(otra: Caja): Boolean =
        izquierda < otra.derecha && otra.izquierda < derecha && arriba < otra.abajo && otra.arriba < abajo
}

/**
 * Un elemento de la pantalla, YA enmascarado (nunca se guarda la versión original).
 * [idClicable] es el id del ancestro tocable más cercano (o el propio, si es tocable).
 */
data class Nodo(
    val id: String,
    val texto: String = "",
    val descripcion: String = "",
    val pista: String = "",
    val idVista: String = "",
    val clase: String = "",
    val clicable: Boolean = false,
    val editable: Boolean = false,
    val enfocado: Boolean = false,
    val esClave: Boolean = false,
    val caja: Caja,
    val idClicable: String? = null,
    /** false: existe en la ventana pero está fuera de la pantalla (p. ej. más abajo). Nunca se resalta. */
    val visible: Boolean = true,
    /** La lista o página se puede desplazar (para "Bajar por mí"). */
    val desplazable: Boolean = false,
    /** isSelected() o isChecked(): la opción está marcada (p. ej. la talla elegida). */
    val seleccionado: Boolean = false,
    /** stateDescription ("Seleccionado"), ya enmascarado. */
    val estado: String = "",
    /** isEnabled(): una talla agotada suele venir deshabilitada. */
    val habilitado: Boolean = true
) {
    /** Todo lo legible del nodo, para buscar palabras. */
    val todo: String get() = listOf(texto, descripcion, pista).filter { it.isNotBlank() }.joinToString(" ")
}

/** Lo que la persona pidió al tocar AYUDA. */
enum class Peticion(val clave: String) {
    COMPRAR("comprar"), NO_SE("no_se"), SEGURIDAD("seguridad");

    companion object {
        fun desde(clave: String?): Peticion? = entries.firstOrNull { it.clave == clave }
    }
}

enum class TipoResultado { INSTRUCCION, PAUSA_PAGO, ALERTA_ESTAFA, SIN_RESOLVER }

/** Pantallas de Mercado Libre que reconoce la capa 1. */
enum class EstadoMl { INICIO, ESCRIBIENDO, RESULTADOS, BUSQUEDA_DISTINTA, PRODUCTO_VARIANTE, PRODUCTO_LISTO, PRODUCTO_BAJAR, CARRITO, PAGO, SOSPECHOSO, DESCONOCIDO }

/** Qué hace la persona con la instrucción. BAJAR/SUBIR ofrecen "Bajar por mí" (solo desplaza). */
enum class Accion { TOCAR, BAJAR, SUBIR, ESCRIBIR, ATRAS, ELEGIR_VARIANTE, MAS_TALLAS, NINGUNA;

    companion object {
        fun desde(clave: String?): Accion = when (clave?.lowercase()) {
            "tocar" -> TOCAR; "bajar" -> BAJAR; "subir" -> SUBIR; "escribir" -> ESCRIBIR
            "atras", "volver" -> ATRAS; "elegir_variante" -> ELEGIR_VARIANTE; else -> NINGUNA
        }
    }
}

/**
 * Respuesta del motor: qué frase decir (id de frases.json), sobre qué nodo y con qué explicación
 * para "No entiendo". [frasesExtra] son frases que se dicen después (p. ej. las 3 reglas).
 * Si hay objetivo, [plantillaId] es la versión con {objetivo} y [valores] lo que va en ella
 * (se dice entera con la voz del sistema, para que suene natural).
 * [evitar]: zonas que la burbuja no debe tapar (el total y "Pagar y finalizar" en el pago).
 * [cajaBuscador]: dónde está la barra de búsqueda (para "Sí, buscar").
 */
data class Resultado(
    val tipo: TipoResultado,
    val estado: EstadoMl,
    val fraseId: String? = null,
    val explicacionId: String? = null,
    val nodoId: String? = null,
    val caja: Caja? = null,
    val frasesExtra: List<String> = emptyList(),
    val plantillaId: String? = null,
    val valores: Map<String, String> = emptyMap(),
    val evitar: List<Caja> = emptyList(),
    val cajaBuscador: Caja? = null,
    val accion: Accion = Accion.TOCAR,
    /** Ficha: el grupo de tallas (para "Cambiar talla") y cada opción (para la memoria de toques). */
    val cajaTallas: Caja? = null,
    val opcionesTalla: List<Caja> = emptyList(),
    /** Ficha: título del producto (la memoria de la sesión es por ficha). */
    val titulo: String? = null,
    /** Ficha: lo ya elegido ("talla 43, color Negro"), para el diagnóstico. */
    val resumen: String = "",
    /** Frase (plantilla) que va ANTES de la instrucción, p. ej. la respuesta de "¿Esto es seguro?". */
    val antesId: String? = null,
    /** Ficha: la fila (desplazable) de tallas, para "Mostrar más tallas". */
    val filaTallas: Caja? = null,
    /** Ficha: ofrecer "Dime tu talla" (la primera vez que hay que elegirla). */
    val ofrecerTalla: Boolean = false,
    /** Frases cortas que van debajo (p. ej. el aviso de cantidad), como plantillas. */
    val avisos: List<String> = emptyList()
)
