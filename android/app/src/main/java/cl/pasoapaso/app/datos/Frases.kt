package cl.pasoapaso.app.datos

import android.content.Context
import org.json.JSONObject

/**
 * Frases fijas, desde frases.json de la raíz del repo (se copia a los assets al compilar).
 * El audio de cada una es res/raw/<id>.ogg (voz Daniela), si existe.
 */
object Frases {
    @Volatile private var textos: Map<String, String> = emptyMap()

    fun cargar(contexto: Context) {
        if (textos.isNotEmpty()) return
        textos = try {
            val json = contexto.assets.open("frases.json").bufferedReader(Charsets.UTF_8).use { it.readText() }
            val lista = JSONObject(json).getJSONArray("frases")
            (0 until lista.length()).associate { i ->
                val frase = lista.getJSONObject(i)
                frase.getString("id") to frase.getString("texto")
            }
        } catch (error: Exception) {
            emptyMap()
        }
    }

    /** Texto de una frase; si falta, el propio id (nunca se cae). */
    fun texto(id: String): String = textos[id] ?: id
}
