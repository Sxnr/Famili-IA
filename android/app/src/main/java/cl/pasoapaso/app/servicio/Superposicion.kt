package cl.pasoapaso.app.servicio

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.PixelFormat
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowManager
import android.view.animation.AccelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import cl.pasoapaso.app.datos.Frases
import cl.pasoapaso.app.datos.Preferencias
import cl.pasoapaso.app.reglas.Caja
import cl.pasoapaso.app.reglas.Colocacion
import kotlin.math.abs

/**
 * Las ventanas de Famili-IA encima de Mercado Libre, todas TYPE_ACCESSIBILITY_OVERLAY
 * (no necesitan el permiso de "mostrar sobre otras apps"):
 *  - el botón AYUDA (círculo azul con micrófono; se puede arrastrar y se pega a un borde),
 *  - el resaltado (oscurece 25 % y marca el objetivo con un borde azul; no recibe toques),
 *  - UNA burbuja tipo chat (máx. 86 % del ancho, 3 líneas) que nace del botón y nunca tapa el objetivo.
 * No hay campos de texto aquí: "¿Qué quieres comprar?" es una pantallita aparte (PedirActivity).
 */
class Superposicion(private val contexto: Context, private val prefs: Preferencias, private val acciones: Acciones) {

    /** Lo que la persona toca dentro de las burbujas. */
    interface Acciones {
        fun alTocarAyuda()
        fun alElegir(peticion: String)
        fun pedirConVoz()
        fun repetir()
        fun noEntiendo()
        fun ocultar()
        fun cambiarObjetivo()
        fun llamarFamiliar()
        fun buscarObjetivo()
        /** Solo desplaza la pantalla (nunca toca ni compra). */
        fun desplazarPorMi(haciaAbajo: Boolean)
        /** Respuesta a "¿Qué ves ahora?": productos / producto / carrito / pago. */
        fun alElegirVes(clave: String)
        /** Vuelve a marcar el grupo de tallas. */
        fun cambiarTalla()
        /** Desliza SOLO la fila de tallas (no la página). */
        fun mostrarMasTallas()
        /** "Dime tu talla": la persona la dice o la escribe (solo para esta sesión). */
        fun pedirTalla()
        fun alTocarFuera()
    }

    /** Variante de color de la burbuja. */
    enum class Tono { ASISTENTE, ALERTA }

    private val ventanas = contexto.getSystemService(WindowManager::class.java)
    private val principal = Handler(Looper.getMainLooper())
    private val boton = BotonAyudaView(contexto)
    private var parametrosBoton: WindowManager.LayoutParams? = null
    private var primeraVez = true
    private val resaltado = ResaltadoView(contexto)
    private var resaltadoPuesto = false
    private var burbuja: View? = null
    private var burbujaEsEscribiendo = false
    private var burbujaAlerta = false
    private var cajaObjetivo: Caja? = null
    private var mensajePrincipal: TextView? = null
    private val cerrarBreve = Runnable { ocultarBurbuja() }
    private var pendiente: Runnable? = null
    /** Zonas que el botón no debe tapar (teclado, "Agregar al carrito", precios…), en coordenadas de pantalla. */
    private var obstaculos: List<Rect> = emptyList()

    /** Lo que la persona eligió o escribió: se muestra a la derecha antes de la próxima respuesta. */
    var persona: String? = null

    /** Modo diagnóstico: texto chico que va al final de la próxima burbuja (ya enmascarado). */
    var diagnostico: String? = null

    val botonVisible: Boolean get() = parametrosBoton != null
    val burbujaVisible: Boolean get() = burbuja != null && !burbujaEsEscribiendo
    val objetivoActual: Caja? get() = cajaObjetivo

    /* ================= Botón AYUDA ================= */

    @SuppressLint("ClickableViewAccessibility")
    fun mostrarBoton() {
        if (parametrosBoton != null) return
        val p = parametros(WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT, tocable = true)
        parametrosBoton = p
        colocarBoton()
        boton.setOnClickListener { boton.dejarDeRespirar(); acciones.alTocarAyuda() }
        boton.setOnTouchListener(Arrastre())
        agregar(boton, p)
        if (primeraVez) { primeraVez = false; boton.respirar() }
    }

    fun estadoBoton(estado: BotonAyudaView.Estado) { boton.estado = estado }
    val estadoDelBoton: BotonAyudaView.Estado get() = boton.estado

    /** Reubica el botón si tapa algo importante o si apareció el teclado. */
    fun evitar(zonas: List<Rect>) {
        obstaculos = zonas
        val p = parametrosBoton ?: return
        val x = p.x; val y = p.y
        colocarBoton()
        if (p.x != x || p.y != y) actualizar(boton, p)
    }

    private fun pantalla(): Rect = ventanas.currentWindowMetrics.bounds

    private fun margenes(): android.graphics.Insets =
        ventanas.currentWindowMetrics.windowInsets.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())

    /**
     * Lugar del botón: el lado y la altura que eligió la persona; si ahí tapa un precio, un botón
     * principal o el teclado, prueba el otro lado y después va subiendo hasta quedar libre.
     */
    private fun colocarBoton() {
        val p = parametrosBoton ?: return
        val pantalla = pantalla()
        val m = margenes()
        val lado = boton.diametro + boton.sombra * 2
        val margen = contexto.dpi(12)
        val izquierda = m.left + margen
        val derecha = pantalla.width() - lado - m.right - margen
        val xPreferida = if (prefs.ladoBoton == Preferencias.LADO_IZQUIERDA) izquierda else derecha
        val xOtra = if (xPreferida == izquierda) derecha else izquierda
        // Por defecto, abajo a la derecha, sobre la barra de abajo de Mercado Libre
        val porDefecto = pantalla.height() - lado - m.bottom - contexto.dpi(84)
        val tope = m.top + margen
        var y = if (prefs.alturaBoton >= 0) prefs.alturaBoton.coerceIn(tope, porDefecto) else porDefecto
        fun choque(x: Int, yy: Int): Rect? {
            val rect = Rect(x, yy, x + lado, yy + lado)
            return obstaculos.filter { Rect.intersects(it, rect) }.minByOrNull { it.top }
        }
        repeat(8) {
            val enPreferida = choque(xPreferida, y) ?: run { p.x = xPreferida; p.y = y; return }
            if (choque(xOtra, y) == null) { p.x = xOtra; p.y = y; return }
            y = enPreferida.top - lado - contexto.dpi(4)
            if (y < tope) { p.x = xPreferida; p.y = tope; return }
        }
        p.x = xPreferida
        p.y = y.coerceAtLeast(tope)
    }

    /** Arrastre opcional: al soltar, el botón se pega al borde más cercano (imán). */
    private inner class Arrastre : View.OnTouchListener {
        private var inicioX = 0f
        private var inicioY = 0f
        private var origenX = 0
        private var origenY = 0
        private var arrastrando = false
        private val umbral = ViewConfiguration.get(contexto).scaledTouchSlop * 2

        @SuppressLint("ClickableViewAccessibility")
        override fun onTouch(vista: View, evento: MotionEvent): Boolean {
            val p = parametrosBoton ?: return false
            when (evento.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    inicioX = evento.rawX; inicioY = evento.rawY; origenX = p.x; origenY = p.y; arrastrando = false
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = evento.rawX - inicioX
                    val dy = evento.rawY - inicioY
                    if (!arrastrando && (abs(dx) > umbral || abs(dy) > umbral)) arrastrando = true
                    if (arrastrando) {
                        p.x = (origenX + dx).toInt(); p.y = (origenY + dy).toInt()
                        actualizar(boton, p)
                    }
                }
                MotionEvent.ACTION_UP -> {
                    if (!arrastrando) { vista.performClick(); return true }
                    val centro = p.x + vista.width / 2
                    prefs.ladoBoton = if (centro < pantalla().width() / 2) Preferencias.LADO_IZQUIERDA else Preferencias.LADO_DERECHA
                    prefs.alturaBoton = p.y
                    colocarBoton()
                    actualizar(boton, p)
                }
                MotionEvent.ACTION_CANCEL -> arrastrando = false
            }
            return true
        }
    }

    /* ================= Resaltado ================= */

    private fun resaltar(caja: Caja?, alerta: Boolean) {
        cajaObjetivo = caja
        if (caja == null) { quitarResaltado(); return }
        resaltado.caja = caja
        resaltado.alerta = alerta
        if (!resaltadoPuesto) {
            val p = parametros(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT, tocable = false)
            agregar(resaltado, p)
            resaltadoPuesto = true
            // El botón queda encima del oscurecido
            parametrosBoton?.let { quitar(boton); agregar(boton, it) }
        }
        resaltado.pulsar()
    }

    private fun quitarResaltado() {
        cajaObjetivo = null
        if (resaltadoPuesto) { quitar(resaltado); resaltadoPuesto = false }
    }

    /* ================= Burbujas ================= */

    /** Tres puntitos "escribiendo…" junto al botón, mientras Famili-IA mira. */
    fun mostrarEscribiendo() {
        cancelarPendiente()
        quitarResaltado()
        val contenido = columna()
        contenido.addView(Piezas.cabecera(contexto, BLANCO))
        contenido.addView(PuntosView(contexto), separado(8).apply { width = ViewGroup.LayoutParams.WRAP_CONTENT })
        mostrarBurbuja(contenido, Tono.ASISTENTE, null, breve = true, ancho = contexto.dpi(150), escribiendo = true)
    }

    /** Muestra los puntitos un momento (0,7 s) y después lo que viene. */
    fun escribirYMostrar(mostrar: () -> Unit) {
        mostrarEscribiendo()
        val r = Runnable { pendiente = null; mostrar() }
        pendiente = r
        principal.postDelayed(r, if (animacionesActivas()) PUNTOS_MS else 150)
    }

    private fun cancelarPendiente() { pendiente?.let(principal::removeCallbacks); pendiente = null }

    /** "¿Qué necesitas?" con 3 opciones y un micrófono para decirlo con la voz. */
    fun mostrarPregunta() {
        val contenido = columna()
        contenido.addView(Piezas.cabecera(contexto, BLANCO))
        contenido.addView(Piezas.mensaje(contexto, Frases.texto("que_necesitas"), tamano = 22f).also { mensajePrincipal = it }, separado(8))
        listOf("comprar" to "opcion_comprar", "no_se" to "opcion_no_se", "seguridad" to "opcion_seguro").forEach { (clave, frase) ->
            contenido.addView(Piezas.boton(contexto, Frases.texto(frase), BLANCO, AZUL, {
                persona = Frases.texto(frase); acciones.alElegir(clave)
            }), separado(10))
        }
        contenido.addView(Piezas.fila(contexto,
            Piezas.control(contexto, "🎤", "Decirlo", AZUL, BLANCO, acciones::pedirConVoz),
            Piezas.control(contexto, "✕", "Ocultar", AZUL, BLANCO, acciones::ocultar)
        ), separado(12))
        mostrarBurbuja(contenido, Tono.ASISTENTE, null)
    }

    /** "¿Qué ves ahora?" con 4 opciones grandes (cuando nada reconoce la pantalla). */
    fun mostrarPreguntaQueVes() {
        cancelarPendiente()
        quitarResaltado()
        val contenido = columna()
        contenido.addView(Piezas.cabecera(contexto, BLANCO))
        contenido.addView(Piezas.mensaje(contexto, Frases.texto("que_ves"), tamano = 22f).also { mensajePrincipal = it }, separado(8))
        listOf("productos" to "ves_productos", "producto" to "ves_producto", "carrito" to "ves_carrito", "pago" to "ves_pago")
            .forEach { (clave, frase) ->
                contenido.addView(Piezas.boton(contexto, Frases.texto(frase), BLANCO, AZUL, {
                    persona = Frases.texto(frase); acciones.alElegirVes(clave)
                }), separado(8))
            }
        contenido.addView(Piezas.fila(contexto,
            Piezas.control(contexto, "🔊", "Repetir", AZUL, BLANCO, acciones::repetir),
            Piezas.control(contexto, "✕", "Ocultar", AZUL, BLANCO, acciones::ocultar)
        ), separado(12))
        mostrarBurbuja(contenido, Tono.ASISTENTE, null)
    }

    /**
     * UNA instrucción: resaltado sobre [caja] + burbuja con colita hacia el objetivo y una fila de
     * controles redondos. En la pausa o la alerta: "⚠ Cuidado" una vez, solo Repetir y Ocultar, y
     * la burbuja se aparta de [evitar] (el total y "Pagar y finalizar").
     */
    fun mostrarInstruccion(
        texto: String, caja: Caja?, tono: Tono = Tono.ASISTENTE, extras: List<String> = emptyList(),
        conCambiar: Boolean = true, conFamiliar: Boolean = false, conBuscar: Boolean = false, evitar: List<Caja> = emptyList(),
        desplazar: Boolean? = null, conCambiarTalla: Boolean = false, masTallas: Boolean = false, conDimeTalla: Boolean = false
    ) {
        cancelarPendiente()
        val alerta = tono == Tono.ALERTA
        val letra = if (alerta) TINTA else BLANCO
        val tinta = if (alerta) NARANJO else AZUL
        val contenido = columna()
        contenido.addView(Piezas.cabecera(contexto, letra))
        if (alerta) contenido.addView(Piezas.mensaje(contexto, "⚠ Cuidado", letra, 22f, 1), separado(8))
        val cuerpo = if (alerta) sinCuidado(texto) else texto
        contenido.addView(Piezas.mensaje(contexto, cuerpo, letra).also { mensajePrincipal = it }, separado(if (alerta) 2 else 8))
        extras.forEach { contenido.addView(Piezas.mensaje(contexto, "• $it", letra, 16f, 2), separado(4)) }
        // "Bajar por mí" es el botón PRINCIPAL de la burbuja (grande), no solo un control chico
        if (desplazar != null && !alerta) {
            val etiqueta = (if (desplazar) "⬇  " else "⬆  ") + Frases.texto(if (desplazar) "bajar_por_mi" else "subir_por_mi")
            contenido.addView(Piezas.boton(contexto, etiqueta, BLANCO, AZUL, { acciones.desplazarPorMi(desplazar) }, 20f).apply {
                minHeight = contexto.dpi(60); minimumHeight = contexto.dpi(60)
            }, separado(12))
        }
        // "Mostrar más tallas": desliza la fila de tallas hacia la izquierda (solo esa fila)
        if (masTallas && !alerta) {
            contenido.addView(Piezas.boton(contexto, "⇠  " + Frases.texto("mostrar_mas_tallas"), BLANCO, AZUL, acciones::mostrarMasTallas, 20f).apply {
                minHeight = contexto.dpi(60); minimumHeight = contexto.dpi(60)
            }, separado(12))
        }
        val controles = ArrayList<View>()
        if (conBuscar && !alerta) controles += Piezas.control(contexto, "🔍", "Sí, buscar", tinta, letra, acciones::buscarObjetivo)
        controles += Piezas.control(contexto, "🔊", "Repetir", tinta, letra, acciones::repetir)
        if (!alerta) controles += Piezas.control(contexto, "?", "No entiendo", tinta, letra, acciones::noEntiendo)
        controles += Piezas.control(contexto, "✕", "Ocultar", tinta, letra, acciones::ocultar)
        if (conCambiar && !alerta) controles += Piezas.control(contexto, "↻", "Cambiar", tinta, letra, acciones::cambiarObjetivo)
        contenido.addView(Piezas.fila(contexto, *controles.toTypedArray()), separado(12))
        if (conCambiarTalla && !alerta) contenido.addView(Piezas.secundario(contexto, Frases.texto("cambiar_talla"), letra, acciones::cambiarTalla), separado(6))
        if (conDimeTalla && !alerta) contenido.addView(Piezas.secundario(contexto, "🎤 " + Frases.texto("dime_tu_talla"), letra, acciones::pedirTalla), separado(6))
        // "Llamar a un familiar" ya no es respuesta: solo un botón chico tras 3 pedidos sin avance
        if (conFamiliar) contenido.addView(Piezas.secundario(contexto, "📞 Llamar a un familiar", letra, acciones::llamarFamiliar), separado(6))
        resaltar(caja, alerta)
        // Si no cabe sin tapar lo que pide tocar: la versión compacta (el mensaje + Repetir y Ocultar)
        val compacto = if (caja != null && !alerta) columna().apply {
            addView(Piezas.mensaje(contexto, cuerpo, letra))
            addView(Piezas.fila(contexto,
                Piezas.control(contexto, "🔊", "Repetir", tinta, letra, acciones::repetir),
                Piezas.control(contexto, "✕", "Ocultar", tinta, letra, acciones::ocultar)), separado(8))
        } else null
        mostrarBurbuja(contenido, tono, caja, evitar = evitar, compacto = compacto)
    }

    /** Burbuja corta junto al botón ("Si necesitas más ayuda, toca AYUDA."). Se va sola o al tocar fuera. */
    fun mostrarBreve(texto: String) {
        cancelarPendiente()
        quitarResaltado()
        val contenido = columna()
        contenido.addView(Piezas.mensaje(contexto, texto, tamano = 18f, lineas = 2))
        mostrarBurbuja(contenido, Tono.ASISTENTE, null, breve = true)
        principal.postDelayed(cerrarBreve, 6000)
    }

    fun cambiarTextoPrincipal(texto: String) {
        val mensaje = mensajePrincipal ?: return
        mensaje.text = if (burbujaAlerta) sinCuidado(texto) else texto
        reubicarBurbuja()
    }

    /** Cierra la burbuja: vuelve hacia el botón en 200 ms (o al tiro si no hay animaciones). */
    fun ocultarBurbuja(animado: Boolean = true) {
        principal.removeCallbacks(cerrarBreve)
        cancelarPendiente()
        val vista = burbuja
        burbuja = null
        burbujaEsEscribiendo = false
        mensajePrincipal = null
        ultimaColocacion = null
        quitarResaltado()
        if (vista == null) return
        if (!animado || !animacionesActivas() || !vista.isAttachedToWindow) { quitar(vista); return }
        vista.animate().cancel()
        vista.animate().scaleX(0.2f).scaleY(0.2f).alpha(0f).setDuration(200).setInterpolator(AccelerateInterpolator())
            .withEndAction { quitar(vista) }.start()
    }

    fun ocultarTodo() {
        ocultarBurbuja(animado = false)
        if (parametrosBoton != null) { boton.dejarDeRespirar(); quitar(boton); parametrosBoton = null }
    }

    private var ultimaColocacion: (() -> Unit)? = null

    private fun reubicarBurbuja() { ultimaColocacion?.invoke() }

    @SuppressLint("ClickableViewAccessibility")
    private fun mostrarBurbuja(
        contenido: LinearLayout, tono: Tono, caja: Caja?, breve: Boolean = false, evitar: List<Caja> = emptyList(),
        ancho: Int? = null, escribiendo: Boolean = false, compacto: LinearLayout? = null
    ) {
        principal.removeCallbacks(cerrarBreve)
        val vieneDeEscribir = burbujaEsEscribiendo
        burbuja?.let { it.animate().cancel(); quitar(it) }
        burbuja = null
        val pantalla = pantalla()
        val m = margenes()
        val margen = contexto.dpi(12)
        val anchoBurbuja = ancho ?: minOf((pantalla.width() * 0.86f).toInt(), pantalla.width() - m.left - m.right - margen * 2)
        val fondoLleno = FondoBurbuja(contexto, if (tono == Tono.ALERTA) AMBAR else AZUL)
        var fondo = fondoLleno
        val fondoCompacto = FondoBurbuja(contexto, AZUL)
        if (!escribiendo) diagnostico?.let { contenido.addView(Piezas.diagnostico(contexto, it, if (tono == Tono.ALERTA) TINTA else BLANCO), separado(10)) }
        if (!escribiendo) diagnostico = null
        val desplazable = ScrollView(contexto).apply { isFillViewport = false; addView(contenido) }
        val marco = FrameLayout(contexto).apply {
            background = fondo
            addView(desplazable)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        val marcoCompacto = compacto?.let { c ->
            FrameLayout(contexto).apply { background = fondoCompacto; addView(c); accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
        }
        // La burbuja de la persona va al lado contrario de la colita, alineada a la derecha
        val textoPersona = if (escribiendo) null else persona.also { persona = null }
        val vistaPersona = textoPersona?.let { Piezas.persona(contexto, it) }
        val envoltorio = LinearLayout(contexto).apply { orientation = LinearLayout.VERTICAL; clipChildren = false }
        // Tocar fuera de la burbuja: la persona ya está tocando la pantalla de Mercado Libre
        envoltorio.setOnTouchListener { _, e ->
            if (e.actionMasked == MotionEvent.ACTION_OUTSIDE) { acciones.alTocarFuera(); true } else false
        }
        val p = parametros(anchoBurbuja, WindowManager.LayoutParams.WRAP_CONTENT, tocable = true, fuera = true)
        val evitarRects = evitar.filter { !it.vacia }.map { Rect(it.izquierda, it.arriba, it.derecha, it.abajo) }
        val colocar = {
            val arribaLibre = m.top + margen
            val abajoLibre = pantalla.height() - m.bottom - margen
            // Ancla: el objetivo; si no hay, el botón AYUDA
            val anclaBoton = parametrosBoton?.let { Rect(it.x, it.y, it.x + boton.width.coerceAtLeast(boton.diametro), it.y + boton.diametro) }
            val ancla = caja?.let { Rect(it.izquierda, it.arriba, it.derecha, it.abajo) } ?: anclaBoton
                ?: Rect(pantalla.width() / 2, abajoLibre, pantalla.width() / 2, abajoLibre)
            fondo.conCola = true
            fun medir(): Int {
                envoltorio.measure(View.MeasureSpec.makeMeasureSpec(anchoBurbuja, View.MeasureSpec.EXACTLY),
                    View.MeasureSpec.makeMeasureSpec(pantalla.height(), View.MeasureSpec.AT_MOST))
                return envoltorio.measuredHeight
            }
            fondo = fondoLleno
            fun ponerCola(f: FondoBurbuja, mc: FrameLayout, arriba: Boolean) {
                f.conCola = true; f.colaArriba = arriba
                val r = Rect(); f.getPadding(r); mc.setPadding(r.left, r.top, r.right, r.bottom)
            }
            fun armar(mc: FrameLayout, debajo: Boolean) {
                envoltorio.removeAllViews()
                (mc.parent as? ViewGroup)?.removeView(mc)
                envoltorio.addView(mc, LinearLayout.LayoutParams(anchoBurbuja, ViewGroup.LayoutParams.WRAP_CONTENT))
                if (vistaPersona != null) {
                    val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                        gravity = Gravity.END
                        if (debajo) topMargin = contexto.dpi(8) else bottomMargin = contexto.dpi(8)
                    }
                    (vistaPersona.parent as? ViewGroup)?.removeView(vistaPersona)
                    if (debajo) envoltorio.addView(vistaPersona, lp) else envoltorio.addView(vistaPersona, 0, lp)
                    vistaPersona.maxWidth = (anchoBurbuja * 0.8f).toInt()
                }
            }
            var alto: Int
            var altoFinal: Int
            var y: Int
            var x = (ancla.centerX() - anchoBurbuja / 2).coerceIn(m.left + margen, pantalla.width() - m.right - margen - anchoBurbuja)
            if (caja != null) {
                // Objetivo abajo → burbuja ARRIBA; objetivo arriba → ABAJO. Nunca encima de él ni del precio.
                ponerCola(fondo, marco, false); armar(marco, false)
                val altoLleno = medir()
                val altoChico = marcoCompacto?.let { ponerCola(fondoCompacto, it, false); armar(it, false); medir() } ?: altoLleno
                val lugar = Colocacion.calcular(pantalla.height(), arribaLibre, abajoLibre, caja, altoLleno, altoChico,
                    margen = contexto.dpi(2), evitar = evitar.filter { !it.vacia })
                val usarCompacto = lugar.compactar && marcoCompacto != null
                if (usarCompacto) fondo = fondoCompacto
                val elegido = if (usarCompacto) marcoCompacto!! else marco
                ponerCola(fondo, elegido, lugar.debajo); armar(elegido, lugar.debajo)
                alto = medir()
                altoFinal = minOf(alto, lugar.alto.coerceAtLeast(1))
                y = lugar.y
            } else {
                ponerCola(fondo, marco, false); armar(marco, false)
                alto = medir()
                val espacioArriba = ancla.top - arribaLibre
                altoFinal = minOf(alto, espacioArriba.coerceAtLeast(contexto.dpi(160)))
                y = (ancla.top - altoFinal).coerceAtLeast(arribaLibre)
                // Pausa / alerta: no tapar el total ni "Pagar y finalizar" → arriba del todo, sin colita
                if (evitarRects.any { Rect.intersects(it, Rect(x, y, x + anchoBurbuja, y + altoFinal)) }) {
                    fondo.conCola = false
                    marco.setPadding(contexto.dpi(16), contexto.dpi(16), contexto.dpi(16), contexto.dpi(16))
                    alto = medir()
                    val libreArriba = (evitarRects.minOf { it.top } - arribaLibre - margen)
                    altoFinal = minOf(alto, libreArriba.coerceAtLeast(contexto.dpi(160)))
                    y = arribaLibre
                    x = (pantalla.width() - anchoBurbuja) / 2
                }
            }
            p.height = if (altoFinal < alto) altoFinal else WindowManager.LayoutParams.WRAP_CONTENT
            p.y = y
            p.x = x
            fondo.colaX = (ancla.centerX() - p.x).toFloat()
            fondo.invalidateSelf()
            // La animación nace del botón AYUDA (el punto de la burbuja más cercano a él)
            val centroBoton = anclaBoton?.let { it.centerX() to it.centerY() } ?: (x + anchoBurbuja / 2 to y + altoFinal)
            envoltorio.pivotX = (centroBoton.first - x).toFloat().coerceIn(0f, anchoBurbuja.toFloat())
            envoltorio.pivotY = (centroBoton.second - y).toFloat().coerceIn(0f, altoFinal.toFloat())
        }
        colocar()
        ultimaColocacion = { colocar(); burbuja?.let { actualizar(it, p) } }
        burbuja = envoltorio
        burbujaEsEscribiendo = escribiendo
        burbujaAlerta = tono == Tono.ALERTA
        if (animacionesActivas()) {
            if (vieneDeEscribir) {
                envoltorio.alpha = 0f
                envoltorio.animate().alpha(1f).setDuration(160).start()
            } else {
                envoltorio.scaleX = 0.2f; envoltorio.scaleY = 0.2f; envoltorio.alpha = 0f
                envoltorio.animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(280).setInterpolator(OvershootInterpolator(1.2f)).start()
            }
        }
        agregar(envoltorio, p)
        if (!breve) envoltorio.announceForAccessibility(listOfNotNull(textoPersona, mensajePrincipal?.text).joinToString(". "))
    }

    /** "Cuidado. Aquí está tu pago…" → "Aquí está tu pago…" (el "⚠ Cuidado" ya va arriba). */
    private fun sinCuidado(texto: String): String =
        texto.replace(Regex("^\\s*cuidado\\s*[.,:;!]*\\s*", RegexOption.IGNORE_CASE), "").replaceFirstChar { it.uppercase() }

    /* ================= Utilidades de ventanas ================= */

    private fun columna() = LinearLayout(contexto).apply { orientation = LinearLayout.VERTICAL }

    private fun separado(arriba: Int = 12) = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        .apply { topMargin = contexto.dpi(arriba) }

    private fun parametros(ancho: Int, alto: Int, tocable: Boolean, fuera: Boolean = false): WindowManager.LayoutParams {
        var banderas = WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
        if (!tocable) banderas = banderas or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
        if (tocable) banderas = banderas or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
        if (fuera) banderas = banderas or WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH
        return WindowManager.LayoutParams(ancho, alto, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY, banderas, PixelFormat.TRANSLUCENT).apply {
            gravity = Gravity.TOP or Gravity.START
            layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
            setFitInsetsTypes(0)
        }
    }

    private fun agregar(vista: View, p: WindowManager.LayoutParams) {
        try { ventanas.addView(vista, p) } catch (error: Exception) { /* la ventana ya no existe: nada que hacer */ }
    }

    private fun actualizar(vista: View, p: WindowManager.LayoutParams) {
        try { if (vista.isAttachedToWindow) ventanas.updateViewLayout(vista, p) } catch (error: Exception) { }
    }

    private fun quitar(vista: View) {
        try { if (vista.isAttachedToWindow || vista.parent != null) ventanas.removeViewImmediate(vista) } catch (error: Exception) { }
    }

    private companion object {
        const val PUNTOS_MS = 700L
    }
}
