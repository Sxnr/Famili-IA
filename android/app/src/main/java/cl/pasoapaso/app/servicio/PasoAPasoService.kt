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
import cl.pasoapaso.app.reglas.EstadoMl
import cl.pasoapaso.app.reglas.Nodo
import cl.pasoapaso.app.reglas.Objetivo
import cl.pasoapaso.app.reglas.Peticion
import cl.pasoapaso.app.reglas.Resultado
import cl.pasoapaso.app.reglas.TipoResultado
import cl.pasoapaso.app.ui.PedirActivity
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
    /** Dónde está la barra de búsqueda (para "Sí, buscar"). */
    private var cajaBuscador: Caja? = null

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
                // Salir de la pausa lo decide reubicarBoton(): solo cuando ya no se ve el pago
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
        Pedido.soltar()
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
            paquete == packageName -> Unit // la pantallita propia "¿Qué quieres comprar?"
            Paquetes.permitido(paquete) -> superposicion.mostrarBoton()
            else -> if (superposicion.botonVisible) { superposicion.ocultarTodo(); voz.detener(); enPausa = false }
        }
    }

    /**
     * Aparta el botón del teclado, de los precios y de los botones principales. Si estaba EN PAUSA
     * y ya no se ve el pago, vuelve a azul. Solo busca textos fijos; no guarda ni envía nada.
     */
    private fun reubicarBoton() {
        val zonas = ArrayList<Rect>()
        var sigueElPago = false
        try {
            windows.firstOrNull { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD }?.let { teclado ->
                val r = Rect(); teclado.getBoundsInScreen(r); zonas += r
            }
            val raiz = rootInActiveWindow
            if (raiz != null && Paquetes.permitido(raiz.packageName)) {
                for (texto in OBSTACULOS) {
                    raiz.findAccessibilityNodeInfosByText(texto).take(16).forEach { n ->
                        if (n.isVisibleToUser) { val r = Rect(); n.getBoundsInScreen(r); zonas += r }
                        reciclar(n)
                    }
                }
                if (enPausa) sigueElPago = TEXTOS_PAUSA.any { texto ->
                    raiz.findAccessibilityNodeInfosByText(texto).let { lista -> lista.forEach(::reciclar); lista.isNotEmpty() }
                }
            }
            if (raiz != null && enPausa && !analizando && Paquetes.permitido(raiz.packageName) && !sigueElPago) salirDePausa()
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
        superposicion.ocultarBurbuja(animado = false)
        val peticion = Peticion.desde(prefs.peticion)
        if (peticion == null || (peticion == Peticion.COMPRAR && prefs.objetivo.isBlank())) {
            preguntar()
            return
        }
        analizar(peticion)
    }

    private fun preguntar() {
        superposicion.escribirYMostrar {
            superposicion.mostrarPregunta()
            decir("que_necesitas")
        }
    }

    override fun alElegir(peticion: String) {
        when (peticion) {
            Peticion.COMPRAR.clave -> { superposicion.persona = null; abrirPedido(conVoz = false) }
            Peticion.NO_SE.clave -> { prefs.peticion = peticion; analizarDespues(Peticion.NO_SE) }
            else -> analizarDespues(Peticion.SEGURIDAD) // "¿Esto es seguro?" vale solo para este toque
        }
    }

    override fun pedirConVoz() = abrirPedido(conVoz = true)

    /** Abre "¿Qué quieres comprar?" (PedirActivity) y espera el texto. */
    private fun abrirPedido(conVoz: Boolean) {
        voz.detener()
        superposicion.ocultarBurbuja(animado = false)
        Pedido.esperar { texto -> alEscribirObjetivo(texto) }
        try {
            startActivity(Intent(this, PedirActivity::class.java)
                .putExtra(PedirActivity.EXTRA_VOZ, conVoz)
                .putExtra(PedirActivity.EXTRA_ACTUAL, prefs.objetivo)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION))
            if (!conVoz) decir("que_comprar")
        } catch (error: Exception) {
            Pedido.soltar()
            mostrarFrase("ml_no_veo")
        }
    }

    /** Vuelve de PedirActivity: con texto, se guarda como objetivo y se mira la pantalla. */
    private fun alEscribirObjetivo(texto: String?) {
        val limpio = texto?.trim().orEmpty()
        if (limpio.isBlank()) { superposicion.mostrarBreve(Frases.texto("oculto")); return }
        prefs.peticion = Peticion.COMPRAR.clave
        prefs.objetivo = limpio
        superposicion.persona = limpio
        principal.postDelayed({ analizar(Peticion.COMPRAR) }, ESPERA_TRAS_PEDIDO_MS)
    }

    /** Cierra la burbuja propia y espera a que Mercado Libre vuelva a ser la ventana activa. */
    private fun analizarDespues(peticion: Peticion) {
        superposicion.ocultarBurbuja(animado = false)
        principal.postDelayed({ analizar(peticion) }, ESPERA_TRAS_BURBUJA_MS)
    }

    private fun analizar(peticion: Peticion) {
        if (analizando) return
        analizando = true
        enPausa = false
        val inicio = SystemClock.uptimeMillis()
        superposicion.estadoBoton(BotonAyudaView.Estado.MIRANDO)
        superposicion.mostrarEscribiendo()

        // b + c. Captura interna: árbol de accesibilidad, enmascarado nodo por nodo
        val raiz = raizDeLaApp()
        if (raiz == null) { terminar(inicio) { mostrarFrase("ml_no_veo") }; return }
        var nodos: List<Nodo>? = Captura.leerArbol(raiz)
        prefs.sumar(Preferencias.M_TOMADAS)
        if (nodos.isNullOrEmpty()) { borrar(); terminar(inicio) { mostrarFrase("ml_no_veo") }; return }

        // d. CAPA 1: reglas locales
        val resultado = MotorReglas.evaluar(nodos, peticion, prefs.objetivo)
        when (resultado.tipo) {
            TipoResultado.PAUSA_PAGO -> { nodos = null; borrar(); terminar(inicio) { mostrarPausa(resultado.evitar) } }
            TipoResultado.ALERTA_ESTAFA -> {
                nodos = null; borrar(); prefs.sumar(Preferencias.M_CAPA1)
                terminar(inicio) { mostrarAlerta(Frases.texto("ml_alerta_estafa"), resultado.frasesExtra, "ml_alerta_estafa") }
            }
            TipoResultado.INSTRUCCION -> {
                nodos = null; borrar(); prefs.sumar(Preferencias.M_CAPA1)
                terminar(inicio) { mostrarResultado(resultado) }
            }
            TipoResultado.SIN_RESOLVER -> {
                val lista = nodos
                nodos = null
                if (prefs.capaImagen) pedirConImagen(lista, peticion, inicio) else pedirTexto(lista, peticion, inicio)
            }
        }
    }

    /**
     * Una instrucción de la capa 1. Si trae plantilla con el objetivo ("Toca el pantalón que más te
     * guste"), se dice entera con la voz del sistema para que suene natural; si no, con Daniela.
     */
    private fun mostrarResultado(r: Resultado) {
        explicacionActual = r.explicacionId
        cajaBuscador = r.cajaBuscador
        val conBuscar = r.estado == EstadoMl.BUSQUEDA_DISTINTA
        val plantilla = r.plantillaId
        if (plantilla != null) {
            val texto = Objetivo.rellenar(Frases.texto(plantilla), r.valores)
            fraseActual = null; textoActual = texto
            superposicion.mostrarInstruccion(texto, if (conBuscar) null else r.caja, conBuscar = conBuscar)
            voz.lenta = prefs.vozLenta
            voz.decir(Voz.Parte.Texto(texto))
        } else {
            fraseActual = r.fraseId; textoActual = null
            superposicion.mostrarInstruccion(Frases.texto(r.fraseId!!), r.caja)
            decir(r.fraseId)
        }
    }

    /** "Sí, buscar": marca la barra de búsqueda y dice qué escribir (la persona lo escribe). */
    override fun buscarObjetivo() {
        voz.detener()
        val objetivo = Objetivo.limpio(prefs.objetivo)
        val texto = Objetivo.rellenar(Frases.texto("ml_buscar_objetivo"), mapOf("objetivo" to objetivo))
        fraseActual = null; textoActual = texto; explicacionActual = "ml_inicio_buscar_explicacion"
        superposicion.persona = "Sí, buscar $objetivo"
        superposicion.mostrarInstruccion(texto, cajaBuscador)
        voz.lenta = prefs.vozLenta
        voz.decir(Voz.Parte.Texto(texto))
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
                is Captura.Imagen.VentanaSegura -> principal.post { borrar(); terminar(inicio) { mostrarPausa(emptyList()) } }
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
    private fun mostrarPausa(evitar: List<Caja>) {
        enPausa = true
        prefs.sumar(Preferencias.M_PAUSAS)
        superposicion.estadoBoton(BotonAyudaView.Estado.PAUSA)
        fraseActual = MotorReglas.FRASE_PAUSA; textoActual = null; explicacionActual = null
        superposicion.mostrarInstruccion(Frases.texto(MotorReglas.FRASE_PAUSA), null, Superposicion.Tono.ALERTA,
            conCambiar = false, evitar = evitar)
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
        superposicion.mostrarInstruccion(texto, null, Superposicion.Tono.ALERTA, reglas.map(Frases::texto), conCambiar = false)
        val primera = if (fraseId != null) Voz.Parte.Frase(fraseId) else Voz.Parte.Texto(texto)
        voz.decir(listOf(primera) + reglas.map { Voz.Parte.Frase(it) })
    }

    private fun decir(id: String) {
        voz.lenta = prefs.vozLenta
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
        superposicion.persona = "Cambiar lo que busco"
        preguntar()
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
        /** Lo que tarda en cerrarse PedirActivity y volver Mercado Libre. */
        const val ESPERA_TRAS_PEDIDO_MS = 550L
        /** Los puntitos "escribiendo…" se ven entre 0,6 y 0,9 s. */
        const val DURACION_MINIMA_MIRANDO_MS = 750L
        /** Lo que el botón no debe tapar. */
        val OBSTACULOS = listOf("Agregar al carrito", "Comprar ahora", "Continuar", "$")
        /** Mientras se vea alguno, el botón sigue EN PAUSA. */
        val TEXTOS_PAUSA = listOf("Finaliza tu compra", "Pagar y finalizar", "Confirmar compra", "Confirma tu compra")
        val VIBRACION_ERROR = longArrayOf(0, 40)
        val VIBRACION_ALERTA = longArrayOf(0, 120, 80, 120)
    }
}
