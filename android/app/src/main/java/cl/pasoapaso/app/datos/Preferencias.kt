package cl.pasoapaso.app.datos

import android.content.Context
import android.content.SharedPreferences

/**
 * Ajustes y métricas (solo contadores; nunca capturas ni textos de la pantalla).
 * Lo comparten la app y el servicio de accesibilidad.
 */
class Preferencias(contexto: Context) {
    private val prefs: SharedPreferences = contexto.applicationContext.getSharedPreferences("paso_a_paso", Context.MODE_PRIVATE)

    var bienvenidaVista: Boolean
        get() = prefs.getBoolean("bienvenida_vista", false)
        set(v) = prefs.edit().putBoolean("bienvenida_vista", v).apply()

    /** "derecha" o "izquierda" */
    var ladoBoton: String
        get() = prefs.getString("lado_boton", LADO_DERECHA) ?: LADO_DERECHA
        set(v) = prefs.edit().putString("lado_boton", v).apply()

    /** Altura del botón (px desde abajo) si la persona lo arrastró; -1 = posición por defecto. */
    var alturaBoton: Int
        get() = prefs.getInt("altura_boton", -1)
        set(v) = prefs.edit().putInt("altura_boton", v).apply()

    var vozLenta: Boolean
        get() = prefs.getBoolean("voz_lenta", false)
        set(v) = prefs.edit().putBoolean("voz_lenta", v).apply()

    /**
     * Capa 3 (IA con imagen) como ÚLTIMO intento, cuando las reglas y la IA de texto no alcanzan
     * (nunca en el pago). Encendida por defecto; se apaga en Ajustes.
     */
    var capaImagen: Boolean
        get() = prefs.getBoolean("capa_imagen_respaldo", true)
        set(v) = prefs.edit().putBoolean("capa_imagen_respaldo", v).apply()

    /** "Ver lo que lee Famili-IA" (modo diagnóstico). Apagado por defecto. No guarda ni envía nada. */
    var diagnostico: Boolean
        get() = prefs.getBoolean("diagnostico", false)
        set(v) = prefs.edit().putBoolean("diagnostico", v).apply()

    /** De dónde salió la última ayuda: reglas / groq / gemini / imagen / orientación. */
    var fuenteUltima: String
        get() = prefs.getString("fuente_ultima", "") ?: ""
        set(v) = prefs.edit().putString("fuente_ultima", v.take(20)).apply()

    var vibracion: Boolean
        get() = prefs.getBoolean("vibracion", true)
        set(v) = prefs.edit().putBoolean("vibracion", v).apply()

    /** Lo que la persona pidió ("comprar" / "no_se"); null = todavía no lo dice. */
    var peticion: String?
        get() = prefs.getString("peticion", null)
        set(v) = prefs.edit().putString("peticion", v).apply()

    /** Lo que quiere comprar (opcional, máx. 60 letras). */
    var objetivo: String
        get() = prefs.getString("objetivo", "") ?: ""
        set(v) = prefs.edit().putString("objetivo", v.take(60)).apply()

    fun olvidarObjetivo() = prefs.edit().remove("peticion").remove("objetivo").apply()

    /* ---------- Métricas (solo números) ---------- */
    fun sumar(metrica: String) = prefs.edit().putInt("m_$metrica", contador(metrica) + 1).apply()
    fun contador(metrica: String): Int = prefs.getInt("m_$metrica", 0)

    companion object {
        const val LADO_DERECHA = "derecha"
        const val LADO_IZQUIERDA = "izquierda"
        const val M_AYUDAS = "ayudas"
        const val M_TOMADAS = "tomadas"
        const val M_BORRADAS = "borradas"
        const val M_ALERTAS = "alertas"
        const val M_PAUSAS = "pausas"
        const val M_CAPA1 = "capa1"
        const val M_CAPA2 = "capa2"
        const val M_CAPA3 = "capa3"
        const val M_ORIENTACION = "orientacion"
    }
}
