package cl.pasoapaso.app.reglas

/**
 * Lo que la persona quiere comprar ("pantalón", "una tetera", "pañales"), en Kotlin puro.
 * Sirve para armar frases naturales ("Toca el pantalón que más te guste") y para saber si la
 * búsqueda escrita en Mercado Libre coincide con lo que busca.
 */
object Objetivo {
    private val ARTICULOS = Regex("^(un|una|unos|unas|el|la|los|las|mi|mis|unas?|unos?)\\s+", RegexOption.IGNORE_CASE)
    private val PALABRAS_VACIAS = setOf("de", "del", "para", "con", "sin", "y", "o", "en", "por", "que", "mas", "muy")

    /** Sin artículo inicial y con espacios simples: "una Tetera " → "tetera". */
    fun limpio(objetivo: String): String =
        objetivo.trim().replace(Regex("\\s+"), " ").replace(ARTICULOS, "").trim().lowercase()

    /** Con el artículo que corresponde: "el pantalón", "la tetera", "los pañales", "las zapatillas". */
    fun conArticulo(objetivo: String): String {
        val original = objetivo.trim().lowercase().replace(Regex("\\s+"), " ")
        val dicho = Regex("^(un|una|unos|unas)\\s+").find(original)?.groupValues?.get(1)
        val cosa = limpio(objetivo)
        if (cosa.isBlank()) return ""
        val articulo = when (dicho) {
            "un" -> "el"; "una" -> "la"; "unos" -> "los"; "unas" -> "las"
            else -> {
                val primera = normalizar(cosa.substringBefore(' '))
                when {
                    primera.endsWith("as") -> "las"
                    primera.endsWith("s") -> "los"
                    primera.endsWith("a") || primera.endsWith("cion") || primera.endsWith("dad") -> "la"
                    else -> "el"
                }
            }
        }
        return "$articulo $cosa"
    }

    /** Raíz para comparar: sin tildes, minúsculas y sin plural ("pantalones" → "pantalon"). */
    fun raiz(palabra: String): String {
        val p = normalizar(palabra)
        return when {
            p.length > 5 && p.endsWith("es") -> p.dropLast(2)
            p.length > 3 && p.endsWith("s") -> p.dropLast(1)
            else -> p
        }
    }

    /** Palabras que importan (de 3 letras o más, sin "de", "para"…), ya como raíz. */
    fun palabras(texto: String): List<String> =
        normalizar(limpio(texto)).split(Regex("[^a-z0-9ñ]+"))
            .filter { it.length >= 3 && it !in PALABRAS_VACIAS }
            .map(::raiz)

    /** ¿El texto (una búsqueda, un título) habla de lo que la persona quiere? */
    fun coincide(objetivo: String, texto: String): Boolean {
        val buscadas = palabras(objetivo)
        if (buscadas.isEmpty()) return true
        val vistas = palabras(texto)
        return buscadas.any { b -> vistas.any { v -> v.startsWith(b) || b.startsWith(v) && v.length >= 4 } }
    }

    /** Rellena una plantilla: {objetivo}, {el_objetivo} y {consulta}. */
    fun rellenar(plantilla: String, valores: Map<String, String>): String =
        valores.entries.fold(plantilla) { texto, (clave, valor) -> texto.replace("{$clave}", valor) }
}
