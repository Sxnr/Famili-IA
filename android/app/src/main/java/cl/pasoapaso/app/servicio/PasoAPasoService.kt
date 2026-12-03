package cl.pasoapaso.app.servicio

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.graphics.Rect
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import cl.pasoapaso.app.Paquetes
import cl.pasoapaso.app.datos.Frases
import cl.pasoapaso.app.datos.Preferencias
import cl.pasoapaso.app.reglas.Caja
import cl.pasoapaso.app.reglas.MotorReglas
import cl.pasoapaso.app.reglas.Nodo
import cl.pasoapaso.app.reglas.Peticion
import cl.pasoapaso.app.reglas.TipoResultado
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Servicio de accesibilidad de Famili-IA.
 *
 * Principio: UN toque = UNA captura interna = UNA ayuda. Nada automático: la pantalla se lee
 * solo cuando la persona toca AYUDA. Lo único que se hace sin tocar AYUDA es mostrar u ocultar
 * el botón (según la app activa) y apartarlo del teclado o de "Agregar al carrito"; eso no se
 * guarda ni se envía.
 *
 * Al tocar AYUDA: leer el árbol (enmascarado al momento) → capa 1 (reglas locales) → si no
 * resuelve, capa 2 (IA de texto) o capa 3 (IA con imagen, solo si está activada) → borrar → UNA
 * instrucción con resaltado, burbuja y voz. En la pantalla de pago no se analiza ni se envía nada.
 */
class PasoAPasoService : AccessibilityService(), Superposicion.Acciones {

    private lateinit var prefs: Preferencias
    private lateinit var voz: Voz
    private lateinit var superposicion: Superposicion
    private val principal = Handler(Looper.getMainLooper())
    private var fondo: ExecutorService? = null
    private var analizando = false
    private var enPausa = false
    private var ultimaReubicacion = 0L

    /** Lo que se está mostrando (para Repetir y No entiendo). Nunca guarda la pantalla. */
    private var fraseActual: String? = null
    private var textoActual: String? = null
    private var explicacionActual: String? = null
    private var extrasActuales: List<String> = emptyList()

    private val vigilar = object : Runnable {
        override fun run() {
            revisarAppActiva()
            principal.postDelayed(this, INTERVALO_VIGILANCIA_MS)
        }
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        prefs = Preferencias(this)
        Frases.cargar(this)
        voz = Voz(this)
        superposicion = Superposicion(this, prefs, this)
        fondo = Executors.newSingleThreadExecutor()
        principal.post(vigilar)
    }

    override fun onAccessibilityEvent(evento: AccessibilityEvent) {
        if (!::superposicion.isInitialized) return
        val paquete = evento.packageName
        if (!Paquetes.permitido(paquete)) return
        when (evento.eventType) {
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED -> {
                superposicion.mostrarBoton()
                if (enPausa && !analizando) salirDePausa()
                // Pantalla nueva: la instrucción anterior ya no corresponde
                if (superposicion.burbujaVisible && superposicion.objetivoActual != null && !analizando) alTocarFuera()
                reubicarBoton()
            }
            AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED -> {
                superposicion.mostrarBoton()
                val ahora = SystemClock.uptimeMillis()
                if (ahora - ultimaReubicacion > REUBICAR_CADA_MS) { ultimaReubicacion = ahora; reubicarBoton() }
            }
            AccessibilityEvent.TYPE_VIEW_CLICKED -> {
                // Tocó otro lugar mientras había una instrucción: vibración suave (si está activada)
                val objetivo = superposicion.objetivoActual ?: return
                val fuente = evento.source ?: return
                val r = Rect()
                fuente.getBoundsInScreen(r)
                reciclar(fuente)
                if (!Rect.intersects(r, Rect(objetivo.izquierda, objetivo.arriba, objetivo.derecha, objetivo.abajo))) vibrar(VIBRACION_ERROR)
            }
        }
    }

    override fun onInterrupt() { if (::voz.isInitialized) voz.detener() }

    override fun onDestroy() {
        principal.removeCallbacksAndMessages(null)
        if (::superposicion.isInitialized) superposicion.ocultarTodo()
        if (::voz.isInitialized) voz.cerrar()
        fondo?.shutdownNow()
        super.onDestroy()
    }

    /* ================= Mostrar / ocultar el botón según la app activa ================= */

    private fun revisarAppActiva() {
        val raiz = try { rootInActiveWindow } catch (error: Exception) { null } ?: return
        val paquete = raiz.packageName?.toString()
        reciclar(raiz)
        when {
            paquete == packageName -> Unit // una burbuja propia (p. ej. el campo "¿Qué quieres comprar?")
            Paquetes.permitido(paquete) -> superposicion.mostrarBoton()
            else -> if (superposicion.botonVisible) { superposicion.ocultarTodo(); voz.detener(); enPausa = false }
        }
    }

    /** Aparta el botón del teclado y de "Agregar al carrito", "Comprar ahora" y precios. No guarda nada. */
    private fun reubicarBoton() {
        val zonas = ArrayList<Rect>()
        try {
            windows.firstOrNull { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD }?.let { teclado ->
                val r = Rect(); teclado.getBoundsInScreen(r); zonas += r
            }
            val raiz = rootInActiveWindow
            if (raiz != null && Paquetes.permitido(raiz.packageName)) {
                for (texto in listOf("Agregar al carrito", "Comprar ahora", "$")) {
                    raiz.findAccessibilityNodeInfosByText(texto).take(12).forEach { n ->
                        if (n.isVisibleToUser) { val r = Rect(); n.getBoundsInScreen(r); zonas += r }
                        reciclar(n)
                    }
                }
            }
            raiz?.let(::reciclar)
        } catch (error: Exception) { /* sin acceso a la ventana: se deja donde está */ }
        superposicion.evitar(zonas)
    }

    /* ================= Toque de AYUDA ================= */

    override fun alTocarAyuda() {
        if (analizando) return
        prefs.sumar(Preferencias.M_AYUDAS)
        voz.detener()
        voz.lenta = prefs.vozLenta
        superposicion.ocultarBurbuja()
        val peticion = Peticion.desde(prefs.peticion)
        if (peticion == null) {
            superposicion.mostrarPregunta()
            decir("que_necesitas")
            return
        }
        analizar(peticion)
    }

    override fun alElegir(peticion: String) {
        when (peticion) {
            Peticion.COMPRAR.clave -> {
                prefs.peticion = peticion
                superposicion.mostrarPreguntaObjetivo()
                decir("ml_que_comprar")
            }
            Peticion.NO_SE.clave -> { prefs.peticion = peticion; analizarDespues(Peticion.NO_SE) }
            else -> analizarDespues(Peticion.SEGURIDAD) // "¿Esto es seguro?" vale solo para este toque
        }
    }

    override fun alEscribirObjetivo(texto: String) {
        prefs.objetivo = texto
        analizarDespues(Peticion.COMPRAR)
    }

    /** Cierra la burbuja propia y espera a que Mercado Libre vuelva a ser la ventana activa. */
    private fun analizarDespues(peticion: Peticion) {
        superposicion.ocultarBurbuja()
        principal.postDelayed({ analizar(peticion) }, ESPERA_TRAS_BURBUJA_MS)
    }

    private fun analizar(peticion: Peticion) {
        if (analizando) return
        analizando = true
        enPausa = false
        val inicio = SystemClock.uptimeMillis()
        superposicion.estadoBoton(BotonAyudaView.Estado.MIRANDO)

        // b + c. Captura interna: árbol de accesibilidad, enmascarado nodo por nodo
        val raiz = raizDeLaApp()
        if (raiz == null) { terminar(inicio) { mostrarFrase("ml_no_veo") }; return }
        var nodos: List<Nodo>? = Captura.leerArbol(raiz)
        prefs.sumar(Preferencias.M_TOMADAS)
        if (nodos.isNullOrEmpty()) { borrar(); terminar(inicio) { mostrarFrase("ml_no_veo") }; return }

        // d. CAPA 1: reglas locales
        val resultado = MotorReglas.evaluar(nodos, peticion)
        when (resultado.tipo) {
            TipoResultado.PAUSA_PAGO -> { nodos = null; borrar(); terminar(inicio) { mostrarPausa() } }
            TipoResultado.ALERTA_ESTAFA -> {
                nodos = null; borrar(); prefs.sumar(Preferencias.M_CAPA1)
                terminar(inicio) { mostrarAlerta(Frases.texto("ml_alerta_estafa"), resultado.frasesExtra, "ml_alerta_estafa") }
            }
            TipoResultado.INSTRUCCION -> {
                nodos = null; borrar(); prefs.sumar(Preferencias.M_CAPA1)
                terminar(inicio) {
                    fraseActual = resultado.fraseId; textoActual = null; explicacionActual = resultado.explicacionId
                    superposicion.mostrarInstruccion(Frases.texto(resultado.fraseId!!), resultado.caja)
                    decir(resultado.fraseId)
                }
            }
            TipoResultado.SIN_RESOLVER -> {
                val lista = nodos
                nodos = null
                if (prefs.capaImagen) pedirConImagen(lista, peticion, inicio) else pedirTexto(lista, peticion, inicio)
            }
        }
    }

    /** CAPA 2: IA de texto (solo los nodos enmascarados). */
    private fun pedirTexto(nodos: List<Nodo>, peticion: Peticion, inicio: Long) {
        val objetivo = prefs.objetivo
        fondo?.execute {
            val respuesta = ClienteIA.pedirTexto(nodos, peticion.clave, objetivo)
            principal.post {
                borrar()
                prefs.sumar(Preferencias.M_CAPA2)
                terminar(inicio) { mostrarRespuestaIA(respuesta, nodos) }
            }
        }
    }

    /** CAPA 3: IA con imagen (desactivada por defecto). Si la pantalla es segura (FLAG_SECURE), pausa. */
    private fun pedirConImagen(nodos: List<Nodo>, peticion: Peticion, inicio: Long) {
        val objetivo = prefs.objetivo
        val ejecutor = fondo ?: return
        Captura.tomarImagen(this, ejecutor) { imagen ->
            when (imagen) {
                is Captura.Imagen.VentanaSegura -> principal.post { borrar(); terminar(inicio) { mostrarPausa() } }
                is Captura.Imagen.Fallo -> {
                    val respuesta = ClienteIA.pedirTexto(nodos, peticion.clave, objetivo)
                    principal.post { borrar(); prefs.sumar(Preferencias.M_CAPA2); terminar(inicio) { mostrarRespuestaIA(respuesta, nodos) } }
                }
                is Captura.Imagen.Lista -> {
                    val respuesta = ClienteIA.pedirConImagen(imagen.base64, nodos, peticion.clave, objetivo)
                    principal.post { borrar(); prefs.sumar(Preferencias.M_CAPA3); terminar(inicio) { mostrarRespuestaIA(respuesta, nodos) } }
                }
            }
        }
    }

    private fun mostrarRespuestaIA(resultado: ClienteIA.Resultado, nodos: List<Nodo>) {
        when (resultado) {
            is ClienteIA.Resultado.SinSenal -> mostrarFrase("ml_sin_senal")
            is ClienteIA.Resultado.NoSeguro -> mostrarNoSeguro()
            is ClienteIA.Resultado.Exito -> {
                val r = resultado.respuesta
                val caja: Caja? = nodos.firstOrNull { it.id == r.nodoId }?.caja
                when (r.tipoMensaje) {
                    "alerta_estafa" -> mostrarAlerta(r.texto, MotorReglas.REGLAS, null)
                    "no_veo_bien" -> mostrarFrase("ml_no_veo")
                    else -> {
                        fraseActual = null; textoActual = r.texto; explicacionActual = null
                        superposicion.mostrarInstruccion(r.texto, caja)
                        voz.decir(Voz.Parte.Texto(r.texto))
                    }
                }
            }
        }
    }

    /** e. Borrado inmediato: las referencias ya se soltaron; aquí se cuenta. Guardadas = 0 siempre. */
    private fun borrar() = prefs.sumar(Preferencias.M_BORRADAS)

    /** Mantiene "Mirando…" un instante (para que se note) y luego muestra la respuesta. */
    private fun terminar(inicio: Long, mostrar: () -> Unit) {
        val espera = (DURACION_MINIMA_MIRANDO_MS - (SystemClock.uptimeMillis() - inicio)).coerceAtLeast(0)
        principal.postDelayed({
            analizando = false
            superposicion.estadoBoton(if (enPausa) BotonAyudaView.Estado.PAUSA else BotonAyudaView.Estado.AYUDA)
            mostrar()
        }, espera)
    }

    /** La ventana de la app permitida (aunque una burbuja propia esté encima). */
    private fun raizDeLaApp(): AccessibilityNodeInfo? {
        val activa = try { rootInActiveWindow } catch (error: Exception) { null }
        if (activa != null && Paquetes.permitido(activa.packageName)) return activa
        activa?.let(::reciclar)
        return try {
            windows.filter { it.type == AccessibilityWindowInfo.TYPE_APPLICATION }
                .firstNotNullOfOrNull { ventana -> ventana.root?.takeIf { Paquetes.permitido(it.packageName) } }
        } catch (error: Exception) { null }
    }

    /* ================= Mensajes ================= */

    private fun mostrarFrase(id: String) {
        fraseActual = id; textoActual = null; explicacionActual = null
        superposicion.mostrarInstruccion(Frases.texto(id), null, conCambiar = false)
        decir(id)
    }

    private fun mostrarNoSeguro() {
        fraseActual = "no_seguro"; textoActual = null; explicacionActual = null
        superposicion.mostrarInstruccion(Frases.texto("no_seguro"), null, conFamiliar = true)
        decir("no_seguro")
    }

    /** 4. Pantalla de pago: no se analiza ni se envía nada; botón EN PAUSA en ámbar. */
    private fun mostrarPausa() {
        enPausa = true
        prefs.sumar(Preferencias.M_PAUSAS)
        superposicion.estadoBoton(BotonAyudaView.Estado.PAUSA)
        fraseActual = MotorReglas.FRASE_PAUSA; textoActual = null; explicacionActual = null
        superposicion.mostrarInstruccion(Frases.texto(MotorReglas.FRASE_PAUSA), null, Superposicion.Tono.ALERTA, conCambiar = false)
        decir(MotorReglas.FRASE_PAUSA)
    }

    private fun salirDePausa() {
        enPausa = false
        superposicion.estadoBoton(BotonAyudaView.Estado.AYUDA)
    }

    private fun mostrarAlerta(texto: String, reglas: List<String>, fraseId: String?) {
        prefs.sumar(Preferencias.M_ALERTAS)
        vibrar(VIBRACION_ALERTA)
        fraseActual = fraseId; textoActual = if (fraseId == null) texto else null; explicacionActual = null
        extrasActuales = reglas
        superposicion.mostrarInstruccion(texto, null, Superposicion.Tono.ALERTA, reglas.map(Frases::texto), conCambiar = false)
        val primera = if (fraseId != null) Voz.Parte.Frase(fraseId) else Voz.Parte.Texto(texto)
        voz.decir(listOf(primera) + reglas.map { Voz.Parte.Frase(it) })
    }

    private fun decir(id: String) {
        voz.lenta = prefs.vozLenta
        extrasActuales = emptyList()
        voz.decir(Voz.Parte.Frase(id))
    }

    /* ================= Botones de la burbuja ================= */

    override fun repetir() { voz.lenta = prefs.vozLenta; voz.repetir() }

    override fun noEntiendo() {
        val id = explicacionActual ?: "ml_explicacion_general"
        superposicion.cambiarTextoPrincipal(Frases.texto(id))
        voz.lenta = prefs.vozLenta
        voz.decir(Voz.Parte.Frase(id))
    }

    override fun ocultar() {
        voz.detener()
        superposicion.ocultarBurbuja()
        superposicion.mostrarBreve(Frases.texto("oculto"))
    }

    override fun cambiarObjetivo() {
        voz.detener()
        prefs.olvidarObjetivo()
        superposicion.mostrarPregunta()
        decir("que_necesitas")
    }

    override fun llamarFamiliar() {
        superposicion.ocultarBurbuja()
        try {
            startActivity(Intent(Intent.ACTION_DIAL).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) // abre el teléfono, sin permisos
        } catch (error: Exception) { }
    }

    override fun alTocarFuera() {
        if (!superposicion.burbujaVisible) return
        if (enPausa) return // el aviso de pago se queda a la vista
        val habiaInstruccion = superposicion.objetivoActual != null
        superposicion.ocultarBurbuja()
        if (habiaInstruccion) superposicion.mostrarBreve(Frases.texto("siguiente"))
    }

    /* ================= Vibración ================= */

    private fun vibrar(patron: LongArray) {
        if (!prefs.vibracion) return
        try {
            val vibrador = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                getSystemService(VibratorManager::class.java).defaultVibrator
            } else {
                @Suppress("DEPRECATION") getSystemService(Vibrator::class.java)
            }
            vibrador.vibrate(VibrationEffect.createWaveform(patron, -1))
        } catch (error: Exception) { }
    }

    @Suppress("DEPRECATION")
    private fun reciclar(nodo: AccessibilityNodeInfo) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) nodo.recycle()
    }

    private companion object {
        const val INTERVALO_VIGILANCIA_MS = 1000L
        const val REUBICAR_CADA_MS = 800L
        const val ESPERA_TRAS_BURBUJA_MS = 350L
        const val DURACION_MINIMA_MIRANDO_MS = 700L
        val VIBRACION_ERROR = longArrayOf(0, 40)
        val VIBRACION_ALERTA = longArrayOf(0, 120, 80, 120)
    }
}
