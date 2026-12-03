package cl.pasoapaso.app.servicio

import cl.pasoapaso.app.BuildConfig
import cl.pasoapaso.app.reglas.Accion
import cl.pasoapaso.app.reglas.Nodo
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException

/**
 * CAPA 2 (texto) y CAPA 3 (imagen) contra el servidor de Paso a Paso en Vercel.
 * Solo se llama desde un hilo de fondo. Cada llamada recibe su tope (el total de la ayuda es 10 s).
 * Nunca se registra el contenido.
 * Ninguna clave vive en la app: el servidor guarda las suyas en variables de entorno.
 */
object ClienteIA {
    private const val CONFIANZA_MINIMA = 0.6
    /** Nunca se manda a llamar a alguien desde la IA: Famili-IA siempre da una acción. */
    private val PIDE_LLAMAR = Regex("\\b(llam[ae]|llamar|familiar)\\b", RegexOption.IGNORE_CASE)

    /** Lo que devuelve el servidor, ya validado. [fuente]: groq / gemini / imagen. */
    data class Respuesta(
        val texto: String, val nodoId: String?, val confianza: Double, val tipoMensaje: String,
        val accion: Accion = Accion.NINGUNA, val textoBuscar: String? = null, val fuente: String = ""
    )

    sealed class Resultado {
        data class Exito(val respuesta: Respuesta) : Resultado()
        /** Sin internet. La app igual orienta con sus reglas. */
        object SinSenal : Resultado()
        /** Falló, tardó o vino con poca confianza: la app orienta con sus reglas (nunca "llamar"). */
        object NoSeguro : Resultado()
    }

    private val TIPOS = setOf("instruccion", "alerta_estafa", "respuesta_seguridad", "no_veo_bien")

    /** Nodos en el formato del servidor: solo los VISIBLES, texto ya enmascarado, id, tipo y caja. */
    fun nodosJson(nodos: List<Nodo>): JSONArray = JSONArray().apply {
        nodos.filter { it.visible }.take(150).forEach { n ->
            put(JSONObject().apply {
                put("id", n.id)
                put("texto", listOf(n.texto, n.descripcion, n.pista).filter { it.isNotBlank() }.distinct().joinToString(" · ").take(80))
                put("tipo", when { n.editable -> "campo"; n.clicable -> "boton"; else -> "texto" })
                put("x", n.caja.izquierda); put("y", n.caja.arriba); put("ancho", n.caja.ancho); put("alto", n.caja.alto)
            })
        }
    }

    /** CAPA 2: solo texto de la pantalla + objetivo, estado probable y si hay más abajo. */
    fun pedirTexto(nodos: List<Nodo>, peticion: String, objetivo: String, estado: String, masAbajo: Boolean, topeMs: Int): Resultado {
        val cuerpo = JSONObject().put("nodos", nodosJson(nodos)).put("peticion", peticion).put("objetivo", objetivo)
            .put("estado", estado).put("masAbajo", masAbajo)
        return enviar("/api/ayuda-texto", cuerpo, nodos.filter { it.visible }.map { it.id }.toSet(), topeMs) { datos ->
            Respuesta(
                datos.optString("texto"), datos.optString("nodoId").ifBlank { null }.takeUnless { it == "null" },
                datos.optDouble("confianza", 0.0), datos.optString("tipoMensaje"),
                Accion.desde(datos.optString("accion")), datos.optString("textoBuscar").ifBlank { null }.takeUnless { it == "null" },
                datos.optString("fuente").ifBlank { "texto" }
            )
        }
    }

    /** CAPA 3: la captura reducida (JPEG base64) + los nodos. Respuesta de /api/ayuda (elementoId). */
    fun pedirConImagen(imagenBase64: String, nodos: List<Nodo>, peticion: String, objetivo: String, topeMs: Int): Resultado {
        val visibles = nodos.filter { it.visible }
        val elementos = nodosJson(visibles.filter { it.clicable || it.editable }.take(80))
        val cuerpo = JSONObject().put("imagen", imagenBase64).put("elementos", elementos)
            .put("peticion", peticion).put("objetivo", objetivo).put("modo", "app")
        return enviar("/api/ayuda", cuerpo, visibles.map { it.id }.toSet(), topeMs) { datos ->
            val nodoId = datos.optString("elementoId").ifBlank { null }.takeUnless { it == "null" }
            Respuesta(datos.optString("texto"), nodoId, datos.optDouble("confianza", 0.0), datos.optString("tipoMensaje"),
                if (nodoId != null) Accion.TOCAR else Accion.NINGUNA, fuente = "imagen")
        }
    }

    private fun enviar(ruta: String, cuerpo: JSONObject, ids: Set<String>, topeMs: Int, leer: (JSONObject) -> Respuesta): Resultado {
        if (topeMs < 1500) return Resultado.NoSeguro
        var conexion: HttpURLConnection? = null
        return try {
            conexion = (URL(BuildConfig.URL_SERVIDOR + ruta).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = minOf(topeMs, 4000)
                readTimeout = topeMs
                doOutput = true
                useCaches = false
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                setRequestProperty("Accept", "application/json")
                // Identifica la app ante el servidor. NO es un secreto: la protección real es el límite por IP.
                setRequestProperty("X-Paso-A-Paso", "android")
            }
            val inicio = System.currentTimeMillis()
            conexion.outputStream.use { it.write(cuerpo.toString().toByteArray(Charsets.UTF_8)) }
            if (conexion.responseCode != HttpURLConnection.HTTP_OK) return Resultado.NoSeguro
            val texto = conexion.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            if (System.currentTimeMillis() - inicio > topeMs) return Resultado.NoSeguro
            val respuesta = leer(JSONObject(texto))
            val valida = respuesta.texto.isNotBlank() && respuesta.tipoMensaje in TIPOS &&
                (respuesta.nodoId == null || respuesta.nodoId in ids) && !PIDE_LLAMAR.containsMatchIn(respuesta.texto)
            if (!valida || respuesta.confianza < CONFIANZA_MINIMA) Resultado.NoSeguro else Resultado.Exito(respuesta)
        } catch (error: UnknownHostException) {
            Resultado.SinSenal
        } catch (error: SocketTimeoutException) {
            Resultado.NoSeguro
        } catch (error: IOException) {
            Resultado.SinSenal
        } catch (error: Exception) {
            Resultado.NoSeguro
        } finally {
            conexion?.disconnect()
        }
    }
}
