package cl.pasoapaso.app.servicio

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.PixelFormat
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import cl.pasoapaso.app.datos.Frases
import cl.pasoapaso.app.datos.Preferencias
import cl.pasoapaso.app.reglas.Caja
import kotlin.math.abs

/**
 * Las ventanas de Famili-IA encima de Mercado Libre, todas TYPE_ACCESSIBILITY_OVERLAY
 * (no necesitan el permiso de "mostrar sobre otras apps"):
 *  - el botón AYUDA (círculo azul con micrófono; se puede arrastrar y se pega a un borde),
 *  - el resaltado (oscurece 25 % y marca el objetivo con un borde azul; no recibe toques),
 *  - UNA burbuja tipo chat con colita, que nunca tapa el objetivo.
 */
class Superposicion(private val contexto: Context, private val prefs: Preferencias, private val acciones: Acciones) {

    /** Lo que la persona toca dentro de las burbujas. */
    interface Acciones {
        fun alTocarAyuda()
        fun alElegir(peticion: String)
        fun alEscribirObjetivo(texto: String)
        fun repetir()
        fun noEntiendo()
        fun ocultar()
        fun cambiarObjetivo()
        fun llamarFamiliar()
        fun alTocarFuera()
    }

    /** Variante de color de la burbuja. */
    enum class Tono { ASISTENTE, ALERTA }

    private val ventanas = contexto.getSystemService(WindowManager::class.java)
    private val principal = Handler(Looper.getMainLooper())
    private val boton = BotonAyudaView(contexto)
    private var parametrosBoton: WindowManager.LayoutParams? = null
    private val resaltado = ResaltadoView(contexto)
    private var resaltadoPuesto = false
    private var burbuja: View? = null
    private var cajaObjetivo: Caja? = null
    private val cerrarBreve = Runnable { ocultarBurbuja() }
    /** Zonas que el botón no debe tapar (teclado, "Agregar al carrito", precios…), en coordenadas de pantalla. */
    private var obstaculos: List<Rect> = emptyList()

    val botonVisible: Boolean get() = parametrosBoton != null
    val burbujaVisible: Boolean get() = burbuja != null
    val objetivoActual: Caja? get() = cajaObjetivo

    /* ================= Botón AYUDA ================= */

    @SuppressLint("ClickableViewAccessibility")
    fun mostrarBoton() {
        if (parametrosBoton != null) return
        val p = parametros(WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT, tocable = true)
        parametrosBoton = p
        colocarBoton()
        boton.setOnClickListener { acciones.alTocarAyuda() }
        boton.setOnTouchListener(Arrastre())
        agregar(boton, p)
    }

    fun estadoBoton(estado: BotonAyudaView.Estado) { boton.estado = estado }
    val estadoDelBoton: BotonAyudaView.Estado get() = boton.estado

    /** Reubica el botón si tapa algo importante o si apareció el teclado. */
    fun evitar(zonas: List<Rect>) {
        obstaculos = zonas
        if (parametrosBoton == null) return
        colocarBoton()
        actualizar(boton, parametrosBoton!!)
    }

    private fun pantalla(): Rect = ventanas.currentWindowMetrics.bounds

    private fun margenes(): android.graphics.Insets =
        ventanas.currentWindowMetrics.windowInsets.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())

    private fun colocarBoton() {
        val p = parametrosBoton ?: return
        val pantalla = pantalla()
        val m = margenes()
        val lado = boton.diametro + boton.sombra * 2
        val margen = contexto.dpi(12)
        p.x = if (prefs.ladoBoton == Preferencias.LADO_IZQUIERDA) m.left + margen else pantalla.width() - lado - m.right - margen
        // Por defecto, abajo a la derecha, sobre la barra de abajo de Mercado Libre
        val porDefecto = pantalla.height() - lado - m.bottom - contexto.dpi(84)
        var y = if (prefs.alturaBoton >= 0) prefs.alturaBoton.coerceIn(m.top, porDefecto) else porDefecto
        // Sube por encima de lo que tape (hasta 4 intentos)
        repeat(4) {
            val rect = Rect(p.x, y, p.x + lado, y + lado)
            val choque = obstaculos.filter { Rect.intersects(it, rect) }.minByOrNull { it.top } ?: return@repeat
            y = choque.top - lado - contexto.dpi(4)
        }
        p.y = y.coerceAtLeast(m.top + margen)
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
    }

    private fun quitarResaltado() {
        cajaObjetivo = null
        if (resaltadoPuesto) { quitar(resaltado); resaltadoPuesto = false }
    }

    /* ================= Burbujas ================= */

    /** "¿Qué necesitas?" con 3 botones grandes. */
    fun mostrarPregunta() {
        val contenido = columna()
        contenido.addView(Piezas.mensaje(contexto, Frases.texto("que_necesitas"), tamano = 24f))
        listOf("comprar" to "opcion_comprar", "no_se" to "opcion_no_se", "seguridad" to "opcion_seguro").forEach { (clave, frase) ->
            contenido.addView(Piezas.boton(contexto, Frases.texto(frase), BLANCO, AZUL, { acciones.alElegir(clave) }, tamano = 22f).apply {
                minHeight = contexto.dpi(64)
            }, separado())
        }
        mostrarBurbuja(contenido, Tono.ASISTENTE, null)
    }

    /** "¿Qué quieres comprar?" con un campo de texto (opcional) y "Seguir". */
    fun mostrarPreguntaObjetivo() {
        val contenido = columna()
        contenido.addView(Piezas.mensaje(contexto, Frases.texto("ml_que_comprar")))
        val campo = EditText(contexto).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
            setTextColor(TINTA)
            setHintTextColor(0xFF4B5563.toInt())
            hint = "Por ejemplo: zapatillas"
            contentDescription = "Qué quieres comprar"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            imeOptions = EditorInfo.IME_ACTION_DONE
            minHeight = contexto.dpi(56)
            setBackgroundColor(BLANCO)
            setPadding(contexto.dpi(12), 0, contexto.dpi(12), 0)
            setOnEditorActionListener { v, _, _ -> acciones.alEscribirObjetivo(v.text.toString().trim()); true }
        }
        contenido.addView(campo, separado())
        contenido.addView(Piezas.boton(contexto, "Seguir", BLANCO, AZUL, { acciones.alEscribirObjetivo(campo.text.toString().trim()) }, 22f), separado())
        mostrarBurbuja(contenido, Tono.ASISTENTE, null, enfocable = true)
        campo.requestFocus()
    }

    /**
     * UNA instrucción: resaltado sobre [caja] + burbuja con colita hacia el objetivo y los botones
     * Repetir, No entiendo, Ocultar y Cambiar lo que busco.
     */
    fun mostrarInstruccion(texto: String, caja: Caja?, tono: Tono = Tono.ASISTENTE, extras: List<String> = emptyList(),
                           conCambiar: Boolean = true, conFamiliar: Boolean = false) {
        val alerta = tono == Tono.ALERTA
        val letra = if (alerta) TINTA else BLANCO
        val contenido = columna()
        if (alerta) contenido.addView(Piezas.mensaje(contexto, "⚠ Cuidado", letra, 24f))
        contenido.addView(Piezas.mensaje(contexto, texto, letra))
        extras.forEach { contenido.addView(Piezas.mensaje(contexto, "• $it", letra, 20f), separado(6)) }
        val fondo = BLANCO
        val tinta = if (alerta) NARANJO else AZUL // en la alerta: letra naranja sobre blanco (contraste 5:1)
        val repetir = Piezas.boton(contexto, "Repetir", fondo, tinta, acciones::repetir)
        val noEntiendo = Piezas.boton(contexto, "No entiendo", fondo, tinta, acciones::noEntiendo)
        val ocultar = Piezas.boton(contexto, "Ocultar", fondo, tinta, acciones::ocultar)
        contenido.addView(Piezas.fila(contexto, repetir, noEntiendo), separado())
        if (conCambiar) {
            val cambiar = Piezas.boton(contexto, "Cambiar lo que busco", fondo, tinta, acciones::cambiarObjetivo)
            contenido.addView(Piezas.fila(contexto, ocultar, cambiar), separado(8))
        } else {
            contenido.addView(Piezas.fila(contexto, ocultar), separado(8))
        }
        if (conFamiliar) {
            contenido.addView(Piezas.boton(contexto, "Llamar a un familiar", fondo, tinta, acciones::llamarFamiliar, 20f), separado(8))
        }
        resaltar(caja, alerta)
        mostrarBurbuja(contenido, tono, caja)
    }

    /** Burbuja corta junto al botón ("Si necesitas más ayuda, toca AYUDA."). Se va sola o al tocar fuera. */
    fun mostrarBreve(texto: String) {
        quitarResaltado()
        val contenido = columna()
        contenido.addView(Piezas.mensaje(contexto, texto, tamano = 20f))
        mostrarBurbuja(contenido, Tono.ASISTENTE, null, breve = true)
        principal.postDelayed(cerrarBreve, 6000)
    }

    fun cambiarTextoPrincipal(texto: String) {
        val contenedor = burbuja as? ViewGroup ?: return
        val mensajes = ArrayList<TextView>()
        fun recorrer(v: View) {
            if (v is TextView && v !is android.widget.Button && v !is EditText) mensajes += v
            if (v is ViewGroup) (0 until v.childCount).forEach { recorrer(v.getChildAt(it)) }
        }
        recorrer(contenedor)
        val principalTexto = mensajes.firstOrNull { it.text != "⚠ Cuidado" } ?: return
        principalTexto.text = texto
        reubicarBurbuja()
    }

    fun ocultarBurbuja() {
        principal.removeCallbacks(cerrarBreve)
        burbuja?.let { quitar(it) }
        burbuja = null
        quitarResaltado()
    }

    fun ocultarTodo() {
        ocultarBurbuja()
        if (parametrosBoton != null) { quitar(boton); parametrosBoton = null }
    }

    private var ultimaColocacion: (() -> Unit)? = null

    private fun reubicarBurbuja() { ultimaColocacion?.invoke() }

    @SuppressLint("ClickableViewAccessibility")
    private fun mostrarBurbuja(contenido: LinearLayout, tono: Tono, caja: Caja?, enfocable: Boolean = false, breve: Boolean = false) {
        principal.removeCallbacks(cerrarBreve)
        burbuja?.let { quitar(it) }
        val pantalla = pantalla()
        val m = margenes()
        val margen = contexto.dpi(12)
        val ancho = minOf(pantalla.width() - m.left - m.right - margen * 2, contexto.dpi(460))
        val fondo = FondoBurbuja(contexto, if (tono == Tono.ALERTA) AMBAR else AZUL)
        val desplazable = ScrollView(contexto).apply { isFillViewport = false; addView(contenido) }
        val marco = FrameLayout(contexto).apply {
            background = fondo
            addView(desplazable)
            contentDescription = null
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        // Tocar fuera de la burbuja: la persona ya está tocando la pantalla de Mercado Libre
        marco.setOnTouchListener { _, e ->
            if (e.actionMasked == MotionEvent.ACTION_OUTSIDE) { acciones.alTocarFuera(); true } else false
        }
        val p = parametros(ancho, WindowManager.LayoutParams.WRAP_CONTENT, tocable = true, enfocable = enfocable, fuera = true)
        val colocar = {
            fondo.conCola = true
            marco.measure(View.MeasureSpec.makeMeasureSpec(ancho, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(pantalla.height(), View.MeasureSpec.AT_MOST))
            val alto = marco.measuredHeight
            val arribaLibre = m.top + margen
            val abajoLibre = pantalla.height() - m.bottom - margen
            // Ancla: el objetivo; si no hay, el botón AYUDA
            val ancla = caja?.let { Rect(it.izquierda, it.arriba, it.derecha, it.abajo) }
                ?: parametrosBoton?.let { Rect(it.x, it.y, it.x + boton.width.coerceAtLeast(boton.diametro), it.y + boton.diametro) }
                ?: Rect(pantalla.width() / 2, abajoLibre, pantalla.width() / 2, abajoLibre)
            val espacioAbajo = abajoLibre - ancla.bottom
            val espacioArriba = ancla.top - arribaLibre
            val debajo = caja != null && (espacioAbajo >= alto || espacioAbajo > espacioArriba)
            val disponible = if (debajo) espacioAbajo else espacioArriba
            val altoFinal = minOf(alto, disponible.coerceAtLeast(contexto.dpi(160)))
            p.height = if (altoFinal < alto) altoFinal else WindowManager.LayoutParams.WRAP_CONTENT
            p.y = if (debajo) ancla.bottom else (ancla.top - altoFinal).coerceAtLeast(arribaLibre)
            p.x = (ancla.centerX() - ancho / 2).coerceIn(m.left + margen, pantalla.width() - m.right - margen - ancho)
            fondo.colaArriba = debajo
            fondo.colaX = (ancla.centerX() - p.x).toFloat()
            fondo.invalidateSelf()
            // El relleno cambia según el lado de la colita
            val r = Rect(); fondo.getPadding(r); marco.setPadding(r.left, r.top, r.right, r.bottom)
        }
        colocar()
        ultimaColocacion = { colocar(); burbuja?.let { actualizar(it, p) } }
        burbuja = marco
        agregar(marco, p)
        if (!breve) marco.announceForAccessibility(textoDe(contenido))
    }

    private fun textoDe(grupo: ViewGroup): String = (0 until grupo.childCount).mapNotNull { (grupo.getChildAt(it) as? TextView)?.text }
        .filter { it.isNotBlank() }.take(2).joinToString(". ")

    /* ================= Utilidades de ventanas ================= */

    private fun columna() = LinearLayout(contexto).apply { orientation = LinearLayout.VERTICAL }

    private fun separado(arriba: Int = 12) = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        .apply { topMargin = contexto.dpi(arriba) }

    private fun parametros(ancho: Int, alto: Int, tocable: Boolean, enfocable: Boolean = false, fuera: Boolean = false): WindowManager.LayoutParams {
        var banderas = WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
        if (!enfocable) banderas = banderas or WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
        if (!tocable) banderas = banderas or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
        if (tocable) banderas = banderas or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
        if (fuera) banderas = banderas or WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH
        return WindowManager.LayoutParams(ancho, alto, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY, banderas, PixelFormat.TRANSLUCENT).apply {
            gravity = Gravity.TOP or Gravity.START
            layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
            setFitInsetsTypes(0)
            if (enfocable) softInputMode = WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE or WindowManager.LayoutParams.SOFT_INPUT_ADJUST_PAN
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
}
