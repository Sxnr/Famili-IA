package cl.pasoapaso.app.servicio

import cl.pasoapaso.app.BuildConfig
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
 * Solo se llama desde un hilo de fondo. Tope total de 6 segundos. Nunca se registra el contenido.
 * Ninguna clave vive en la app: el servidor guarda las suyas en variables de entorno.
 */
object ClienteIA {
    private const val TIEMPO_MAXIMO_MS = 6000
    private const val CONFIANZA_MINIMA = 0.7

    /** Lo que devuelve el servidor, ya validado. */
    data class Respuesta(val texto: String, val nodoId: String?, val confianza: Double, val tipoMensaje: String)

    sealed class Resultado {
        data class Exito(val respuesta: Respuesta) : Resultado()
        /** Sin internet: "Se me fue la señal un segundo, no te preocupes". */
        object SinSenal : Resultado()
        /** Falló, tardó o vino con poca confianza: "No estoy seguro. ¿Quieres llamar a un familiar?". */
        object NoSeguro : Resultado()
    }

    private val TIPOS = setOf("instruccion", "alerta_estafa", "respuesta_seguridad", "no_veo_bien")

    /** Nodos en el formato del servidor: solo texto ya enmascarado, id, tipo y caja. */
    fun nodosJson(nodos: List<Nodo>): JSONArray = JSONArray().apply {
        nodos.take(150).forEach { n ->
            put(JSONObject().apply {
                put("id", n.id)
                put("texto", listOf(n.texto, n.descripcion, n.pista).filter { it.isNotBlank() }.distinct().joinToString(" · ").take(80))
                put("tipo", when { n.editable -> "campo"; n.clicable -> "boton"; else -> "texto" })
                put("x", n.caja.izquierda); put("y", n.caja.arriba); put("ancho", n.caja.ancho); put("alto", n.caja.alto)
            })
        }
    }

    /** CAPA 2: solo texto de la pantalla. */
    fun pedirTexto(nodos: List<Nodo>, peticion: String, objetivo: String): Resultado {
        val cuerpo = JSONObject().put("nodos", nodosJson(nodos)).put("peticion", peticion).put("objetivo", objetivo)
        return enviar("/api/ayuda-texto", cuerpo, nodos.map { it.id }.toSet()) { datos ->
            Respuesta(datos.optString("texto"), datos.optString("nodoId").ifBlank { null }, datos.optDouble("confianza", 0.0), datos.optString("tipoMensaje"))
        }
    }

    /** CAPA 3: la captura reducida (JPEG base64) + los nodos. Respuesta de /api/ayuda (elementoId). */
    fun pedirConImagen(imagenBase64: String, nodos: List<Nodo>, peticion: String, objetivo: String): Resultado {
        val elementos = nodosJson(nodos.filter { it.clicable || it.editable }.take(80))
        val cuerpo = JSONObject().put("imagen", imagenBase64).put("elementos", elementos)
            .put("peticion", peticion).put("objetivo", objetivo).put("modo", "app")
        return enviar("/api/ayuda", cuerpo, nodos.map { it.id }.toSet()) { datos ->
            Respuesta(datos.optString("texto"), datos.optString("elementoId").ifBlank { null }, datos.optDouble("confianza", 0.0), datos.optString("tipoMensaje"))
        }
    }

    private fun enviar(ruta: String, cuerpo: JSONObject, ids: Set<String>, leer: (JSONObject) -> Respuesta): Resultado {
        var conexion: HttpURLConnection? = null
        return try {
            conexion = (URL(BuildConfig.URL_SERVIDOR + ruta).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = TIEMPO_MAXIMO_MS
                readTimeout = TIEMPO_MAXIMO_MS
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
            if (System.currentTimeMillis() - inicio > TIEMPO_MAXIMO_MS) return Resultado.NoSeguro
            val respuesta = leer(JSONObject(texto))
            val valida = respuesta.texto.isNotBlank() && respuesta.tipoMensaje in TIPOS &&
                (respuesta.nodoId == null || respuesta.nodoId in ids)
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
