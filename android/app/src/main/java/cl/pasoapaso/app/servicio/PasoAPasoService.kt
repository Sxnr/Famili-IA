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
import cl.pasoapaso.app.reglas.Accion
import cl.pasoapaso.app.reglas.Caja
import cl.pasoapaso.app.reglas.MotorReglas
import cl.pasoapaso.app.reglas.EstadoMl
import cl.pasoapaso.app.reglas.Ficha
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
    /** Pedidos de ayuda seguidos en la misma pantalla (solo un número y un hash; nada de texto). */
    private var pedidosSinAvance = 0
    private var ultimaFirma = 0
    /** Solo en modo diagnóstico, y solo hasta mostrar la próxima burbuja. */
    private var diagTextos: String? = null
    /** Ficha actual (título) y lo que la persona tocó en ella: tipo → texto ("talla" → "43"). */
    private var tituloFicha: String? = null
    private val memoria = HashMap<String, String>()
    private var opcionesTalla: List<Caja> = emptyList()
    private var cajaTallas: Caja? = null
    private var filaTallas: Caja? = null
    /** La talla que la persona dijo con "Dime tu talla" (solo en esta sesión, nunca se guarda). */
    private var tallaPersona: String? = null
    /** Movimientos de "Bajar por mí" en curso (máximo 4) y si se está moviendo ahora. */
    private var movimientos = 0
    private var moviendo = false
    /** Cambia con cada pantalla nueva o desplazamiento: un análisis de una pantalla anterior se descarta. */
    private var generacion = 0
    private var generacionAnalisis = 0
    private var reintentado = false
    /** El último paso dicho (para no repetirlo igual). */
    private var ultimoPaso: String? = null
    private var ultimaPeticion: Peticion = Peticion.COMPRAR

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
        if (!Paquetes.permitido(paquete)) {
            // Otra app pasó adelante: la burbuja y el resaltado se van al tiro (no la pantallita propia)
            if (evento.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED && paquete?.toString() != packageName) revisarAppActiva()
            return
        }
        when (evento.eventType) {
            AccessibilityEvent.TYPE_VIEW_SCROLLED -> if (!moviendo) generacion++
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED -> {
                if (!moviendo) generacion++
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
                val fuente = evento.source ?: return
                val r = Rect()
                fuente.getBoundsInScreen(r)
                recordarTalla(fuente, r)
                reciclar(fuente)
                // Tocó otro lugar mientras había una instrucción: vibración suave (si está activada)
                val objetivo = superposicion.objetivoActual ?: return
                if (!Rect.intersects(r, Rect(objetivo.izquierda, objetivo.arriba, objetivo.derecha, objetivo.abajo))) vibrar(VIBRACION_ERROR)
            }
        }
    }

    /**
     * Memoria de la sesión: si la persona tocó una talla en ESTA ficha, se recuerda su texto
     * ("43") aunque Mercado Libre no actualice la etiqueta. Solo el texto de la opción.
     */
    private fun recordarTalla(fuente: AccessibilityNodeInfo, r: Rect) {
        if (tituloFicha == null) return
        val texto = textoCombinado(fuente)
        if (!Ficha.esOpcionTalla(texto)) return
        val enGrupo = opcionesTalla.isEmpty() || opcionesTalla.any { Rect.intersects(r, Rect(it.izquierda, it.arriba, it.derecha, it.abajo)) }
        if (enGrupo) memoria["talla"] = Ficha.valorTalla(texto).take(12)
    }

    /** El texto del botón + el de sus hijos ("7" + "39 CL" = "7 39 CL"). Solo para la memoria de la talla. */
    private fun textoCombinado(nodo: AccessibilityNodeInfo): String {
        val partes = ArrayList<String>()
        fun juntar(n: AccessibilityNodeInfo, nivel: Int) {
            (n.text ?: n.contentDescription)?.toString()?.trim()?.takeIf { it.isNotBlank() }?.let(partes::add)
            if (nivel < 2) for (i in 0 until n.childCount) n.getChild(i)?.let { hijo -> juntar(hijo, nivel + 1); if (hijo != n) reciclar(hijo) }
        }
        juntar(nodo, 0)
        return partes.distinct().joinToString(" ").take(40)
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
            else -> if (superposicion.botonVisible || superposicion.burbujaVisible) {
                superposicion.ocultarTodo(); voz.detener(); enPausa = false; moviendo = false; generacion++
            }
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
        // Antirrebote: mientras se analiza (puntitos a la vista) o se desplaza, los toques se ignoran
        if (analizando || moviendo) return
        reintentado = false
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
        generacionAnalisis = generacion
        val inicio = SystemClock.uptimeMillis()
        superposicion.estadoBoton(BotonAyudaView.Estado.MIRANDO)
        superposicion.mostrarEscribiendo()

        // b + c. Captura interna: árbol COMPLETO de la ventana, enmascarado nodo por nodo
        val raiz = raizDeLaApp()
        if (raiz == null) { terminar(inicio) { orientar(emptyList(), "sin_ventana") }; return }
        var nodos: List<Nodo>? = Captura.leerArbol(raiz)
        prefs.sumar(Preferencias.M_TOMADAS)
        if (nodos.isNullOrEmpty()) { borrar(); terminar(inicio) { orientar(emptyList(), "sin_nodos") }; return }
        contarPedido(nodos)
        diagTextos = if (prefs.diagnostico) nodos.filter { it.visible && it.todo.isNotBlank() }.take(15)
            .joinToString("\n") { "· " + it.todo.replace('\n', ' ').take(38) } else null

        // d. CAPA 1: reglas locales (con la memoria de esta ficha)
        ultimaPeticion = peticion
        val titulo = Ficha.titulo(nodos)
        if (titulo != tituloFicha) { memoria.clear(); opcionesTalla = emptyList(); cajaTallas = null; filaTallas = null }
        val resultado = MotorReglas.evaluar(nodos, peticion, prefs.objetivo, memoria, tallaPersona)
        val enFicha = resultado.estado in setOf(EstadoMl.PRODUCTO_VARIANTE, EstadoMl.PRODUCTO_LISTO, EstadoMl.PRODUCTO_BAJAR)
        tituloFicha = if (enFicha) titulo else null
        if (!enFicha) memoria.clear()
        if (resultado.opcionesTalla.isNotEmpty()) { opcionesTalla = resultado.opcionesTalla; cajaTallas = resultado.cajaTallas; filaTallas = resultado.filaTallas }
        val estado = resultado.estado.name.lowercase()
        when (resultado.tipo) {
            TipoResultado.PAUSA_PAGO -> { nodos = null; borrar(); terminar(inicio) { fuente("reglas", estado); mostrarPausa(resultado.evitar) } }
            TipoResultado.ALERTA_ESTAFA -> {
                nodos = null; borrar(); prefs.sumar(Preferencias.M_CAPA1)
                terminar(inicio) { fuente("reglas", estado); mostrarAlerta(Frases.texto("ml_alerta_estafa"), resultado.frasesExtra, "ml_alerta_estafa") }
            }
            TipoResultado.INSTRUCCION -> {
                nodos = null; borrar(); prefs.sumar(Preferencias.M_CAPA1)
                terminar(inicio) { fuente("reglas", estado); mostrarResultado(resultado) }
            }
            TipoResultado.SIN_RESOLVER -> {
                val lista = nodos
                nodos = null
                pedirIA(lista, peticion, inicio, estado)
            }
        }
    }

    /**
     * CAPA 2 (texto: Groq → Gemini en el servidor) y, si no alcanza, CAPA 3 (imagen) como último
     * intento. Todo dentro de 10 s con los puntitos a la vista. Si nada resuelve: orientación.
     */
    private fun pedirIA(nodos: List<Nodo>, peticion: Peticion, inicio: Long, estado: String) {
        val objetivo = prefs.objetivo
        val masAbajo = MotorReglas.hayMasAbajo(nodos)
        val conImagen = prefs.capaImagen
        val ejecutor = fondo ?: run { borrar(); terminar(inicio) { orientar(nodos, estado) }; return }
        fun quedan(): Int = (TOPE_TOTAL_IA_MS - (SystemClock.uptimeMillis() - inicio)).toInt()
        ejecutor.execute {
            val texto = ClienteIA.pedirTexto(nodos, peticion.clave, objetivo, estado, masAbajo, quedan() - 300)
            if (texto is ClienteIA.Resultado.Exito || !conImagen || quedan() < 3000) {
                principal.post {
                    borrar()
                    if (texto is ClienteIA.Resultado.Exito) prefs.sumar(Preferencias.M_CAPA2)
                    terminar(inicio) { mostrarRespuestaIA(texto, nodos, estado) }
                }
                return@execute
            }
            // CAPA 3: un toque = una captura; se borra al instante. En una pantalla protegida, pausa.
            Captura.tomarImagen(this, ejecutor) { imagen ->
                when (imagen) {
                    is Captura.Imagen.VentanaSegura -> principal.post { borrar(); terminar(inicio) { fuente("reglas", "pago"); mostrarPausa(emptyList()) } }
                    is Captura.Imagen.Fallo -> principal.post { borrar(); terminar(inicio) { orientar(nodos, estado) } }
                    is Captura.Imagen.Lista -> {
                        val r = ClienteIA.pedirConImagen(imagen.base64, nodos, peticion.clave, objetivo, quedan() - 200)
                        principal.post {
                            borrar()
                            if (r is ClienteIA.Resultado.Exito) prefs.sumar(Preferencias.M_CAPA3)
                            terminar(inicio) { mostrarRespuestaIA(r, nodos, estado) }
                        }
                    }
                }
            }
        }
    }

    private fun mostrarRespuestaIA(resultado: ClienteIA.Resultado, nodos: List<Nodo>, estado: String) {
        val r = (resultado as? ClienteIA.Resultado.Exito)?.respuesta
        if (r == null || r.tipoMensaje == "no_veo_bien") { orientar(nodos, estado); return }
        fuente(r.fuente, estado)
        if (r.tipoMensaje == "alerta_estafa") { mostrarAlerta(r.texto, MotorReglas.REGLAS, null); return }
        // Solo se resalta algo que se ve, que es del producto (no la barra de abajo) y que calza con la frase
        val nodo = nodos.firstOrNull { it.id == r.nodoId && it.visible }
        if (nodo != null && (Ficha.esNavegacion(nodo, nodos) || !Ficha.coincideConFrase(r.texto, nodo, nodos))) {
            orientar(nodos, estado); return
        }
        val caja: Caja? = when (r.accion) {
            Accion.BAJAR, Accion.SUBIR, Accion.ATRAS -> null
            Accion.ESCRIBIR -> nodo?.caja ?: nodos.firstOrNull { it.visible && esBuscador(it) }?.caja
            else -> nodo?.caja
        }
        fraseActual = null; textoActual = r.texto; explicacionActual = null
        superposicion.diagnostico = diagnostico(estado, r.fuente)
        superposicion.mostrarInstruccion(r.texto, caja, conFamiliar = sinAvance(),
            desplazar = when (r.accion) { Accion.BAJAR -> true; Accion.SUBIR -> false; else -> null })
        voz.lenta = prefs.vozLenta
        voz.decir(Voz.Parte.Texto(r.texto))
    }

    /**
     * Una instrucción de la capa 1. Si trae plantilla con el objetivo ("Toca el pantalón que más te
     * guste"), se dice entera con la voz del sistema para que suene natural; si no, con Daniela.
     * Si la acción es BAJAR (la ficha con los botones más abajo), ofrece "Bajar por mí".
     */
    private fun mostrarResultado(r: Resultado) {
        explicacionActual = r.explicacionId
        cajaBuscador = r.cajaBuscador
        superposicion.diagnostico = diagnostico(r.estado.name.lowercase(), "reglas" + if (r.resumen.isNotBlank()) " · elegido: ${r.resumen}" else "")
        val conBuscar = r.estado == EstadoMl.BUSQUEDA_DISTINTA
        val desplazar = when (r.accion) { Accion.BAJAR -> true; Accion.SUBIR -> false; else -> null }
        val conCambiarTalla = r.estado == EstadoMl.PRODUCTO_LISTO && cajaTallas != null
        val masTallas = r.accion == Accion.MAS_TALLAS
        // "Dime tu talla" se ofrece (opcional) mientras la persona no la haya dicho
        val conDimeTalla = r.ofrecerTalla && tallaPersona == null
        // Avisos aparte (la cantidad cuando no es 1): van como puntos y se dicen al final
        val avisos = r.avisos.map { Objetivo.rellenar(Frases.texto(it), r.valores) }
        val paso = r.plantillaId ?: r.fraseId
        val repetido = paso != null && paso == ultimoPaso && pedidosSinAvance >= 2
        ultimoPaso = paso
        val plantilla = r.plantillaId
        val antes = r.antesId?.let { Objetivo.rellenar(Frases.texto(it), r.valores) + " " }.orEmpty()
        val concreto = if (repetido && r.caja != null) " " + Objetivo.rellenar(Frases.texto("ml_mas_concreto"), mapOf("donde" to dondeEsta(r))) else ""
        if (plantilla != null || antes.isNotEmpty() || concreto.isNotEmpty() || avisos.isNotEmpty()) {
            val base = if (plantilla != null) Objetivo.rellenar(Frases.texto(plantilla), r.valores) else Frases.texto(r.fraseId!!)
            val texto = antes + base + concreto
            fraseActual = null; textoActual = (listOf(texto) + avisos).joinToString(" ")
            superposicion.mostrarInstruccion(texto, if (conBuscar) null else r.caja, extras = avisos, conBuscar = conBuscar,
                conFamiliar = sinAvance(), desplazar = desplazar, conCambiarTalla = conCambiarTalla, evitar = r.evitar,
                masTallas = masTallas, conDimeTalla = conDimeTalla)
            voz.lenta = prefs.vozLenta
            voz.decir(Voz.Parte.Texto(textoActual!!)) // con valores (talla, color): la voz del teléfono
        } else {
            fraseActual = r.fraseId; textoActual = null
            superposicion.mostrarInstruccion(Frases.texto(r.fraseId!!), r.caja, conFamiliar = sinAvance(), desplazar = desplazar,
                conCambiarTalla = conCambiarTalla, evitar = r.evitar, masTallas = masTallas, conDimeTalla = conDimeTalla)
            decir(r.fraseId)
        }
    }

    /** "es el botón celeste, abajo de la pantalla": posición y color, para no repetir igual. */
    private fun dondeEsta(r: Resultado): String {
        val caja = r.caja ?: return "en la pantalla"
        val alto = resources.displayMetrics.heightPixels.coerceAtLeast(1)
        val ancho = resources.displayMetrics.widthPixels.coerceAtLeast(1)
        val centroY = (caja.arriba + caja.abajo) / 2
        val vertical = when { centroY < alto / 3 -> "arriba"; centroY > alto * 2 / 3 -> "abajo"; else -> "al medio" }
        val lado = when {
            caja.ancho > ancho * 0.6 -> ""
            (caja.izquierda + caja.derecha) / 2 < ancho / 3 -> " a la izquierda"
            (caja.izquierda + caja.derecha) / 2 > ancho * 2 / 3 -> " a la derecha"
            else -> ""
        }
        val que = when (r.fraseId) {
            "ml_producto_agregar" -> "es el botón celeste que dice Agregar al carrito, "
            "ml_producto_comprar" -> "es el botón azul que dice Comprar ahora, "
            "ml_toca_talla" -> "son los cuadritos con números, "
            else -> ""
        }
        return "$que$vertical$lado de la pantalla"
    }

    /** "Cambiar talla": vuelve a marcar el grupo de tallas. */
    override fun cambiarTalla() {
        voz.detener()
        memoria.remove("talla")
        superposicion.persona = Frases.texto("cambiar_talla")
        fraseActual = "ml_toca_talla"; textoActual = null; explicacionActual = "ml_elegir_explicacion"
        superposicion.mostrarInstruccion(Frases.texto("ml_toca_talla"), cajaTallas)
        decir("ml_toca_talla")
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

    /* ================= Orientación: nunca rendirse ================= */

    /**
     * Cuando ni las reglas ni la IA reconocen la pantalla, siempre se da una orientación útil, en
     * orden según los pedidos seguidos en la misma pantalla: (a) la acción más probable ("Baja un
     * poco la pantalla para ver más", si hay más abajo), (b) "¿Qué ves ahora?" con opciones, y
     * (c) "Toca la flecha de arriba para volver atrás".
     */
    private fun orientar(nodos: List<Nodo>, estado: String) {
        prefs.sumar(Preferencias.M_ORIENTACION)
        fuente("orientación", estado)
        superposicion.diagnostico = diagnostico(estado, "orientación")
        val pasos = ArrayList<String>()
        if (nodos.isNotEmpty() && MotorReglas.hayMasAbajo(nodos)) pasos += "bajar"
        pasos += "que_ves"
        pasos += "atras"
        when (pasos[(pedidosSinAvance - 1).coerceIn(0, pasos.size - 1)]) {
            "bajar" -> {
                fraseActual = "ml_bajar"; textoActual = null; explicacionActual = "ml_bajar_explicacion"
                superposicion.mostrarInstruccion(Frases.texto("ml_bajar"), null, conFamiliar = sinAvance(), desplazar = true)
                decir("ml_bajar")
            }
            "que_ves" -> {
                fraseActual = "que_ves"; textoActual = null; explicacionActual = null
                superposicion.mostrarPreguntaQueVes()
                decir("que_ves")
            }
            else -> {
                fraseActual = "ml_volver_atras"; textoActual = null; explicacionActual = "ml_volver_atras_explicacion"
                superposicion.mostrarInstruccion(Frases.texto("ml_volver_atras"), null, conFamiliar = sinAvance())
                decir("ml_volver_atras")
            }
        }
    }

    /** Respuesta a "¿Qué ves ahora?": una guía fija para esa pantalla (sin volver a mirar). */
    override fun alElegirVes(clave: String) {
        voz.detener()
        val objetivo = Objetivo.limpio(prefs.objetivo)
        when (clave) {
            "productos" -> if (objetivo.isNotBlank()) {
                decirTexto(Objetivo.rellenar(Frases.texto("ml_resultados_objetivo"), mapOf("el_objetivo" to Objetivo.conArticulo(objetivo))),
                    "ml_resultados_producto_explicacion")
            } else mostrarFraseCon("ml_resultados_producto", "ml_resultados_producto_explicacion")
            "producto" -> {
                fraseActual = "ml_producto_bajar"; textoActual = null; explicacionActual = "ml_bajar_explicacion"
                superposicion.mostrarInstruccion(Frases.texto("ml_producto_bajar"), null, desplazar = true)
                decir("ml_producto_bajar")
            }
            "carrito" -> mostrarFraseCon("ml_carrito_continuar", "ml_carrito_continuar_explicacion")
            else -> mostrarPausa(emptyList())
        }
    }

    /**
     * "Bajar por mí" / "Subir por mí": SOLO desplaza (nunca toca ni compra), de a poco: un gesto de
     * ~35 % del alto (o ~20 % para corregir hacia arriba), espera 600 ms y vuelve a mirar en
     * silencio. Para en cuanto las reglas ya no piden bajar ni subir (las tallas o el botón quedaron
     * a la vista) y recién ahí muestra la ayuda. Máximo 4 movimientos. Mientras se mueve, sin
     * burbuja ni resaltado (las posiciones se recalculan después).
     */
    override fun desplazarPorMi(haciaAbajo: Boolean) {
        if (moviendo) return
        voz.detener()
        superposicion.ocultarBurbuja(animado = false)
        movimientos = 0
        moviendo = true
        mover(haciaAbajo, if (haciaAbajo) PASO_BAJAR else PASO_SUBIR)
    }

    private fun mover(haciaAbajo: Boolean, fraccion: Float) {
        if (movimientos >= MAX_MOVIMIENTOS) {
            moviendo = false
            mostrarFraseCon("ml_no_encuentro_tallas", "ml_bajar_explicacion")
            return
        }
        movimientos++
        val revisar = { principal.postDelayed({ revisarTrasMover() }, ESPERA_TRAS_MOVER_MS) }
        if (deslizar(haciaAbajo, fraccion) { revisar() }) return
        // Sin gestos: un paso de la lista desplazable más grande
        val raiz = raizDeLaApp()
        val hecho = raiz?.let { r ->
            val lista = desplazableMayor(r)
            val ok = lista?.performAction(
                if (haciaAbajo) AccessibilityNodeInfo.ACTION_SCROLL_FORWARD else AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
            ) ?: false
            lista?.let(::reciclar)
            ok
        } ?: false
        if (hecho) revisar() else { moviendo = false; superposicion.mostrarBreve(Frases.texto("ml_bajar_tu")) }
    }

    /** Mira en silencio tras moverse: ¿sigue faltando bajar o subir? Nada se muestra ni se guarda. */
    private fun revisarTrasMover() {
        if (!moviendo) return
        val raiz = raizDeLaApp()
        val nodos = raiz?.let { Captura.leerArbol(it) }.orEmpty()
        if (nodos.isEmpty()) { moviendo = false; analizar(ultimaPeticion); return }
        val r = MotorReglas.evaluar(nodos, ultimaPeticion, prefs.objetivo, memoria, tallaPersona)
        val alto = resources.displayMetrics.heightPixels
        borrar()
        when {
            r.tipo != TipoResultado.INSTRUCCION -> Unit
            r.accion == Accion.BAJAR -> { mover(true, PASO_BAJAR); return }
            r.accion == Accion.SUBIR -> { mover(false, PASO_SUBIR); return }
            // Las tallas aparecieron, pero muy abajo: un paso corto más para dejarlas al centro
            r.cajaTallas != null && r.caja != null && r.cajaTallas.abajo > alto * 0.8 && movimientos < MAX_MOVIMIENTOS -> {
                mover(true, PASO_SUBIR); return
            }
        }
        moviendo = false
        analizar(ultimaPeticion)
    }

    /**
     * "Mostrar más tallas": desliza SOLO la fila de tallas hacia la izquierda (ACTION_SCROLL_FORWARD
     * en esa fila; si no se puede, un gesto horizontal sobre ella). Después vuelve a mirar.
     */
    override fun mostrarMasTallas() {
        voz.detener()
        superposicion.ocultarBurbuja(animado = false)
        val fila = filaTallas ?: cajaTallas
        val seguir = { principal.postDelayed({ analizar(ultimaPeticion) }, ESPERA_TRAS_MOVER_MS) }
        val raiz = raizDeLaApp()
        val hecho = if (raiz != null && fila != null) desplazableEn(raiz, fila)?.let { n ->
            val ok = n.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD)
            reciclar(n); ok
        } ?: false else false
        if (hecho) { seguir(); return }
        if (fila == null || !deslizarFila(fila) { seguir() }) superposicion.mostrarBreve(Frases.texto("ml_mas_tallas"))
    }

    /** La lista desplazable más chica que contiene la fila de tallas (se busca en vivo). */
    private fun desplazableEn(raiz: AccessibilityNodeInfo, fila: Caja): AccessibilityNodeInfo? {
        var mejor: AccessibilityNodeInfo? = null
        var mejorArea = Long.MAX_VALUE
        val pendientes = ArrayDeque<AccessibilityNodeInfo>().apply { addLast(raiz) }
        val r = Rect()
        val objetivo = Rect(fila.izquierda, fila.arriba, fila.derecha, fila.abajo)
        val centro = objetivo.centerY()
        var vistos = 0
        while (pendientes.isNotEmpty() && vistos < 1500) {
            val n = pendientes.removeFirst(); vistos++
            var guardar = false
            if (n.isScrollable && n.isVisibleToUser) {
                n.getBoundsInScreen(r)
                val area = r.width().toLong() * r.height()
                if (centro in r.top..r.bottom && r.height() < resources.displayMetrics.heightPixels * 0.4 && area < mejorArea) {
                    mejor?.let(::reciclar); mejor = n; mejorArea = area; guardar = true
                }
            }
            for (i in 0 until n.childCount) n.getChild(i)?.let(pendientes::addLast)
            if (!guardar) reciclar(n)
        }
        return mejor
    }

    /** Gesto horizontal sobre la fila de tallas (de derecha a izquierda). */
    private fun deslizarFila(fila: Caja, alTerminar: () -> Unit): Boolean {
        val ancho = resources.displayMetrics.widthPixels
        val y = ((fila.arriba + fila.abajo) / 2).toFloat()
        val camino = android.graphics.Path().apply { moveTo(ancho * 0.85f, y); lineTo(ancho * 0.25f, y) }
        val gesto = android.accessibilityservice.GestureDescription.Builder()
            .addStroke(android.accessibilityservice.GestureDescription.StrokeDescription(camino, 0, 350)).build()
        return try {
            dispatchGesture(gesto, object : GestureResultCallback() {
                override fun onCompleted(descripcion: android.accessibilityservice.GestureDescription?) { alTerminar() }
            }, null)
        } catch (error: Exception) { false }
    }

    /** "Dime tu talla": pantallita con teclado de números y micrófono. Se recuerda solo esta sesión. */
    override fun pedirTalla() {
        voz.detener()
        superposicion.ocultarBurbuja(animado = false)
        Pedido.esperar { texto ->
            val talla = texto?.let { Regex("\\d{1,2}([.,]5)?|\\b(xxs|xs|s|m|l|xl|xxl|[2-5]xl)\\b", RegexOption.IGNORE_CASE).find(it)?.value }
            if (talla.isNullOrBlank()) { superposicion.mostrarBreve(Frases.texto("oculto")); return@esperar }
            tallaPersona = talla.replace(',', '.').uppercase()
            superposicion.persona = "Mi talla es $tallaPersona"
            principal.postDelayed({ analizar(ultimaPeticion) }, ESPERA_TRAS_PEDIDO_MS)
        }
        try {
            startActivity(Intent(this, PedirActivity::class.java)
                .putExtra(PedirActivity.EXTRA_MODO, PedirActivity.MODO_TALLA)
                .putExtra(PedirActivity.EXTRA_ACTUAL, tallaPersona.orEmpty())
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION))
            decir("cual_es_tu_talla")
        } catch (error: Exception) {
            Pedido.soltar()
        }
    }

    /** Deslizamiento vertical suave de [fraccion] del alto (400 ms) en el centro de la pantalla. */
    private fun deslizar(haciaAbajo: Boolean, fraccion: Float, alTerminar: () -> Unit): Boolean {
        val metricas = resources.displayMetrics
        val x = metricas.widthPixels / 2f
        val centro = metricas.heightPixels * 0.5f
        val mitad = metricas.heightPixels * fraccion / 2f
        val abajo = centro + mitad
        val arriba = centro - mitad
        val camino = android.graphics.Path().apply {
            if (haciaAbajo) { moveTo(x, abajo); lineTo(x, arriba) } else { moveTo(x, arriba); lineTo(x, abajo) }
        }
        val gesto = android.accessibilityservice.GestureDescription.Builder()
            .addStroke(android.accessibilityservice.GestureDescription.StrokeDescription(camino, 0, 400))
            .build()
        return try {
            dispatchGesture(gesto, object : GestureResultCallback() {
                override fun onCompleted(descripcion: android.accessibilityservice.GestureDescription?) { alTerminar() }
                override fun onCancelled(descripcion: android.accessibilityservice.GestureDescription?) {
                    moviendo = false
                    superposicion.mostrarBreve(Frases.texto("ml_bajar_tu"))
                }
            }, null)
        } catch (error: Exception) { false }
    }

    /** La lista o página desplazable más grande que se ve (se busca en vivo, no se guarda). */
    private fun desplazableMayor(raiz: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        var mejor: AccessibilityNodeInfo? = null
        var mejorArea = 0L
        val pendientes = ArrayDeque<AccessibilityNodeInfo>().apply { addLast(raiz) }
        val r = Rect()
        var vistos = 0
        while (pendientes.isNotEmpty() && vistos < 1500) {
            val n = pendientes.removeFirst(); vistos++
            var guardar = false
            if (n.isScrollable && n.isVisibleToUser) {
                n.getBoundsInScreen(r)
                val area = r.width().toLong() * r.height()
                if (area > mejorArea) { mejor?.let(::reciclar); mejor = n; mejorArea = area; guardar = true }
            }
            for (i in 0 until n.childCount) n.getChild(i)?.let(pendientes::addLast)
            if (!guardar) reciclar(n)
        }
        return mejor
    }

    /** Cuenta los pedidos seguidos en la MISMA pantalla (solo un número; nunca se guarda el texto). */
    private fun contarPedido(nodos: List<Nodo>) {
        val firma = nodos.filter { it.visible }.take(25).joinToString("|") { it.todo.take(30) }.hashCode()
        pedidosSinAvance = if (firma == ultimaFirma) pedidosSinAvance + 1 else 1
        ultimaFirma = firma
    }

    /** Después de 3 pedidos seguidos sin avance aparece el botón chico "Llamar a un familiar". */
    private fun sinAvance() = pedidosSinAvance >= 3

    private fun fuente(nombre: String, estado: String) {
        prefs.fuenteUltima = nombre
        if (superposicion.diagnostico == null) superposicion.diagnostico = diagnostico(estado, nombre)
    }

    private fun diagnostico(estado: String, fuente: String): String? {
        val textos = diagTextos ?: return null
        diagTextos = null
        return "Estado: $estado · Fuente: $fuente\n$textos"
    }

    private fun esBuscador(n: Nodo): Boolean =
        cl.pasoapaso.app.reglas.normalizar("${n.idVista} ${n.pista} ${n.descripcion}").let { it.contains("search") || it.contains("busca") }

    private fun mostrarFraseCon(id: String, explicacion: String) {
        fraseActual = id; textoActual = null; explicacionActual = explicacion
        superposicion.mostrarInstruccion(Frases.texto(id), null)
        decir(id)
    }

    private fun decirTexto(texto: String, explicacion: String?) {
        fraseActual = null; textoActual = texto; explicacionActual = explicacion
        superposicion.mostrarInstruccion(texto, null)
        voz.lenta = prefs.vozLenta
        voz.decir(Voz.Parte.Texto(texto))
    }

    /** e. Borrado inmediato: las referencias ya se soltaron; aquí se cuenta. Guardadas = 0 siempre. */
    private fun borrar() = prefs.sumar(Preferencias.M_BORRADAS)

    /** Mantiene "Mirando…" un instante (para que se note) y luego muestra la respuesta. */
    private fun terminar(inicio: Long, mostrar: () -> Unit) {
        val espera = (DURACION_MINIMA_MIRANDO_MS - (SystemClock.uptimeMillis() - inicio)).coerceAtLeast(0)
        principal.postDelayed({
            analizando = false
            superposicion.estadoBoton(if (enPausa) BotonAyudaView.Estado.PAUSA else BotonAyudaView.Estado.AYUDA)
            // La pantalla cambió mientras se miraba: ese resultado ya no sirve. Se mira una vez más.
            if (generacionAnalisis != generacion && !enPausa && !reintentado) {
                reintentado = true
                superposicion.ocultarBurbuja(animado = false)
                principal.postDelayed({ analizar(ultimaPeticion) }, ESPERA_TRAS_BURBUJA_MS)
                return@postDelayed
            }
            reintentado = false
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
        const val INTERVALO_VIGILANCIA_MS = 500L
        const val REUBICAR_CADA_MS = 800L
        const val ESPERA_TRAS_BURBUJA_MS = 350L
        /** Tras cada movimiento de "Bajar por mí", se espera que la pantalla se quede quieta. */
        const val ESPERA_TRAS_MOVER_MS = 600L
        const val MAX_MOVIMIENTOS = 4
        /** Bajar ~35 % del alto; corregir hacia arriba ~20 %. */
        const val PASO_BAJAR = 0.35f
        const val PASO_SUBIR = 0.20f
        /** Lo que tarda en cerrarse PedirActivity y volver Mercado Libre. */
        const val ESPERA_TRAS_PEDIDO_MS = 550L
        /** Los puntitos "escribiendo…" se ven entre 0,6 y 0,9 s. */
        const val DURACION_MINIMA_MIRANDO_MS = 750L
        /** Tope total de la ayuda con IA (texto + imagen), con los puntitos a la vista. */
        const val TOPE_TOTAL_IA_MS = 10_000L
        /** Lo que el botón no debe tapar. */
        val OBSTACULOS = listOf("Agregar al carrito", "Comprar ahora", "Continuar", "$")
        /** Mientras se vea alguno, el botón sigue EN PAUSA. */
        val TEXTOS_PAUSA = listOf("Finaliza tu compra", "Pagar y finalizar", "Confirmar compra", "Confirma tu compra")
        val VIBRACION_ERROR = longArrayOf(0, 40)
        val VIBRACION_ALERTA = longArrayOf(0, 120, 80, 120)
    }
}
