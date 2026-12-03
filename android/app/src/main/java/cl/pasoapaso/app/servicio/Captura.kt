package cl.pasoapaso.app.servicio

import android.accessibilityservice.AccessibilityService
import android.graphics.Bitmap
import android.graphics.Rect
import android.os.Build
import android.util.Base64
import android.view.Display
import android.view.accessibility.AccessibilityNodeInfo
import cl.pasoapaso.app.reglas.Caja
import cl.pasoapaso.app.reglas.Enmascarador
import cl.pasoapaso.app.reglas.Nodo
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executor

/**
 * Captura INTERNA, una por toque de AYUDA. Nada se escribe a disco ni a los registros.
 * - leerArbol: lee el árbol de accesibilidad y ENMASCARA cada nodo al momento (nunca existe
 *   una lista con los datos originales). Recicla cada AccessibilityNodeInfo al terminar.
 * - tomarImagen: solo con la capa 3 activa. JPEG 720px calidad 0.7 en memoria; el Bitmap y el
 *   HardwareBuffer se liberan apenas se codifica.
 */
object Captura {
    private const val MAXIMO_NODOS = 500
    private const val ANCHO_IMAGEN = 720
    private const val CALIDAD_JPEG = 70
    /** AccessibilityService.ERROR_TAKE_SCREENSHOT_SECURE_WINDOW (FLAG_SECURE), API 34. */
    const val ERROR_VENTANA_SEGURA = 5

    @Suppress("DEPRECATION") // recycle() no hace nada desde Android 13, pero sí en 11 y 12
    private fun reciclar(nodo: AccessibilityNodeInfo) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) nodo.recycle()
    }

    /**
     * Lee la ventana activa COMPLETA: también los nodos fuera de la pantalla (visible = false),
     * para saber que más abajo hay "Agregar al carrito" o las tallas. Solo se resaltan los visibles.
     * Lista vacía si no se puede.
     */
    fun leerArbol(raiz: AccessibilityNodeInfo): List<Nodo> {
        val nodos = ArrayList<Nodo>()
        val pendientes = ArrayDeque<Pair<AccessibilityNodeInfo, String?>>()
        pendientes.addLast(raiz to null)
        val caja = Rect()
        val pantalla = Rect().also { raiz.getBoundsInScreen(it) }
        var contador = 0
        while (pendientes.isNotEmpty()) {
            val (nodo, clicableAncestro) = pendientes.removeFirst()
            try {
                nodo.getBoundsInScreen(caja)
                // Visible si Android lo dice, o si sus bounds están dentro de la pantalla (aunque estén bajos)
                val visible = nodo.isVisibleToUser || (!caja.isEmpty && pantalla.contains(caja))
                contador += 1
                val id = "n$contador"
                val clicable = nodo.isClickable || nodo.isLongClickable
                val idClicable = if (clicable) id else clicableAncestro
                val texto = nodo.text?.toString().orEmpty()
                val descripcion = nodo.contentDescription?.toString().orEmpty()
                val pista = nodo.hintText?.toString().orEmpty()
                val desplazable = nodo.isScrollable
                val util = texto.isNotBlank() || descripcion.isNotBlank() || pista.isNotBlank() ||
                    (visible && (clicable || nodo.isEditable)) || (visible && desplazable)
                if (util && nodos.size < MAXIMO_NODOS && (!visible || !caja.isEmpty)) {
                    nodos += Enmascarador.enmascarar(
                        Nodo(
                            id = id,
                            texto = texto.take(200),
                            descripcion = descripcion.take(200),
                            pista = pista.take(80),
                            idVista = nodo.viewIdResourceName.orEmpty(),
                            clase = nodo.className?.toString().orEmpty(),
                            clicable = clicable,
                            editable = nodo.isEditable,
                            enfocado = nodo.isFocused,
                            esClave = nodo.isPassword,
                            caja = Caja(caja.left, caja.top, caja.right, caja.bottom),
                            idClicable = idClicable,
                            visible = visible,
                            desplazable = desplazable,
                            seleccionado = nodo.isSelected || (nodo.isCheckable && nodo.isChecked),
                            estado = Enmascarador.enmascararTexto(nodo.stateDescription?.toString().orEmpty().take(40)),
                            habilitado = nodo.isEnabled
                        )
                    )
                }
                if (contador < MAXIMO_NODOS * 3) {
                    for (i in 0 until nodo.childCount) nodo.getChild(i)?.let { pendientes.addLast(it to idClicable) }
                }
            } finally {
                reciclar(nodo)
            }
        }
        return nodos
    }

    /** Resultado de la captura de imagen: JPEG en base64, o el motivo por el que no se pudo. */
    sealed class Imagen {
        data class Lista(val base64: String) : Imagen()
        object VentanaSegura : Imagen()
        object Fallo : Imagen()
    }

    /** Captura de pantalla (solo capa 3). El callback llega en [ejecutor]. */
    fun tomarImagen(servicio: AccessibilityService, ejecutor: Executor, alTerminar: (Imagen) -> Unit) {
        try {
            servicio.takeScreenshot(Display.DEFAULT_DISPLAY, ejecutor, object : AccessibilityService.TakeScreenshotCallback {
                override fun onSuccess(resultado: AccessibilityService.ScreenshotResult) {
                    var buffer: android.hardware.HardwareBuffer? = resultado.hardwareBuffer
                    var original: Bitmap? = null
                    var copia: Bitmap? = null
                    var reducida: Bitmap? = null
                    try {
                        original = Bitmap.wrapHardwareBuffer(buffer!!, resultado.colorSpace)
                        copia = original?.copy(Bitmap.Config.ARGB_8888, false)
                        val fuente = copia ?: return alTerminar(Imagen.Fallo)
                        val escala = minOf(1f, ANCHO_IMAGEN.toFloat() / fuente.width)
                        reducida = Bitmap.createScaledBitmap(fuente, (fuente.width * escala).toInt(), (fuente.height * escala).toInt(), true)
                        val salida = ByteArrayOutputStream()
                        reducida.compress(Bitmap.CompressFormat.JPEG, CALIDAD_JPEG, salida)
                        val bytes = salida.toByteArray()
                        val base64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                        bytes.fill(0)
                        alTerminar(Imagen.Lista(base64))
                    } catch (error: Exception) {
                        alTerminar(Imagen.Fallo)
                    } finally {
                        // Borrado inmediato: nada queda en memoria
                        if (reducida !== copia) reducida?.recycle()
                        copia?.recycle()
                        original?.recycle()
                        buffer?.close()
                        reducida = null; copia = null; original = null; buffer = null
                    }
                }

                override fun onFailure(codigo: Int) {
                    alTerminar(if (codigo == ERROR_VENTANA_SEGURA) Imagen.VentanaSegura else Imagen.Fallo)
                }
            })
        } catch (error: Exception) {
            alTerminar(Imagen.Fallo)
        }
    }
}
