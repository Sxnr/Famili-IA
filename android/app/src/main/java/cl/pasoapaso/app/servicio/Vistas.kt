package cl.pasoapaso.app.servicio

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.animation.ValueAnimator
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.animation.AccelerateDecelerateInterpolator
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.graphics.drawable.RoundedBitmapDrawableFactory
import cl.pasoapaso.app.R
import cl.pasoapaso.app.reglas.Caja

/* Colores fijos de Paso a Paso */
const val AZUL = 0xFF1D4ED8.toInt()
const val AZUL_OSCURO = 0xFF1E3A8A.toInt()
const val NARANJO = 0xFFB45309.toInt()
const val AMBAR = 0xFFFCD34D.toInt()
const val TINTA = 0xFF1F2937.toInt()
const val BLANCO = Color.WHITE
const val MARINO = 0xFF0B2545.toInt()
/** Burbuja de la persona (lo que eligió o escribió), a la derecha. */
const val PERSONA = 0xFFDCE6F0.toInt()
const val BORDE_SUAVE = 0xFFC7D2E0.toInt()

/** ¿El sistema tiene las animaciones activadas? ("Quitar animaciones" las apaga.) */
fun animacionesActivas(): Boolean = ValueAnimator.areAnimatorsEnabled()

fun Context.dp(valor: Float): Float = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, valor, resources.displayMetrics)
fun Context.dpi(valor: Int): Int = dp(valor.toFloat()).toInt()

/**
 * Botón flotante AYUDA: círculo azul de 68dp, borde blanco de 3dp, sombra, micrófono y "AYUDA".
 * En pausa (pantalla de pago) se pone ámbar y dice "EN PAUSA".
 */
@SuppressLint("ViewConstructor")
class BotonAyudaView(contexto: Context) : View(contexto) {
    enum class Estado { AYUDA, MIRANDO, PAUSA }
    private companion object { const val MAX_RESPIROS = 5 }

    val diametro = contexto.dpi(68)
    val sombra = contexto.dpi(8)
    private val borde = contexto.dp(3f)
    private val relleno = Paint(Paint.ANTI_ALIAS_FLAG)
    private val trazo = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = borde; color = BLANCO }
    private val letras = Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = Typeface.DEFAULT_BOLD; textAlign = Paint.Align.CENTER }
    private val icono = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
    var estado = Estado.AYUDA
        set(valor) {
            field = valor
            contentDescription = when (valor) {
                Estado.AYUDA -> "AYUDA. Toca para que te diga qué hacer."
                Estado.MIRANDO -> "Mirando la pantalla"
                Estado.PAUSA -> "Paso a Paso en pausa. Estás en tu pago."
            }
            invalidate()
        }

    init {
        setLayerType(LAYER_TYPE_SOFTWARE, null) // para la sombra
        isClickable = true
        isFocusable = true
        estado = Estado.AYUDA
    }

    override fun onMeasure(ancho: Int, alto: Int) = setMeasuredDimension(diametro + sombra * 2, diametro + sombra * 2)

    private var respiros = 0
    private var respirando = false
    private val respiro = object : Runnable {
        override fun run() {
            if (!respirando || respiros >= MAX_RESPIROS) return
            respiros++
            ValueAnimator.ofFloat(0f, 1f, 0f).apply {
                duration = 1400
                interpolator = AccelerateDecelerateInterpolator()
                addUpdateListener { val e = 1f + 0.04f * (it.animatedValue as Float); scaleX = e; scaleY = e }
                start()
            }
            postDelayed(this, 6000)
        }
    }

    /** "Respira" (1.0 → 1.04 → 1.0) cada 6 s, solo la primera vez en la sesión. Se detiene al tocar. */
    fun respirar() {
        if (!animacionesActivas() || respirando || respiros > 0) return
        respirando = true
        postDelayed(respiro, 800)
    }

    fun dejarDeRespirar() {
        respirando = false
        respiros = MAX_RESPIROS
        removeCallbacks(respiro)
        scaleX = 1f; scaleY = 1f
    }

    override fun onDraw(lienzo: Canvas) {
        val cx = width / 2f
        val cy = height / 2f - sombra / 4f
        val r = diametro / 2f - borde / 2f
        relleno.color = if (estado == Estado.PAUSA) AMBAR else AZUL
        relleno.setShadowLayer(sombra * 0.8f, 0f, sombra / 3f, 0x66000000)
        lienzo.drawCircle(cx, cy, r, relleno)
        trazo.color = if (estado == Estado.PAUSA) NARANJO else BLANCO
        lienzo.drawCircle(cx, cy, r, trazo)
        val tinta = if (estado == Estado.PAUSA) TINTA else BLANCO
        // Micrófono
        icono.color = tinta
        icono.strokeWidth = context.dp(2.5f)
        val m = context.dp(1f)
        val arriba = cy - 22 * m
        lienzo.drawRoundRect(RectF(cx - 5 * m, arriba, cx + 5 * m, arriba + 16 * m), 5 * m, 5 * m, icono)
        lienzo.drawArc(RectF(cx - 9 * m, arriba + 4 * m, cx + 9 * m, arriba + 20 * m), 0f, 180f, false, icono)
        lienzo.drawLine(cx, arriba + 20 * m, cx, arriba + 24 * m, icono)
        // Texto
        letras.color = tinta
        val texto = when (estado) { Estado.AYUDA -> "AYUDA"; Estado.MIRANDO -> "Mirando…"; Estado.PAUSA -> "EN PAUSA" }
        letras.textSize = context.dp(if (estado == Estado.AYUDA) 15f else 11.5f)
        lienzo.drawText(texto, cx, cy + 20 * m, letras)
    }
}

/**
 * Resaltado de pantalla completa (no recibe toques): oscurece un 25 % todo menos el objetivo y
 * dibuja un borde azul de 4dp alrededor.
 */
class ResaltadoView(contexto: Context) : View(contexto) {
    private val oscuro = Paint().apply { color = 0x40000000 } // 25 %
    private val borde = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = contexto.dp(4f) }
    private val camino = Path()
    private val posicion = IntArray(2)
    var caja: Caja? = null
        set(valor) { field = valor; invalidate() }
    var alerta = false
        set(valor) { field = valor; invalidate() }
    private var grosor = contexto.dp(4f)

    /** Aparece con un pulso suave del borde (4 → 7 → 4 dp), dos veces. */
    fun pulsar() {
        if (!animacionesActivas()) { grosor = context.dp(4f); invalidate(); return }
        ValueAnimator.ofFloat(4f, 7f, 4f, 6f, 4f).apply {
            duration = 900
            addUpdateListener { grosor = context.dp(it.animatedValue as Float); invalidate() }
            start()
        }
    }

    override fun onDraw(lienzo: Canvas) {
        val objetivo = caja ?: return
        borde.strokeWidth = grosor
        getLocationOnScreen(posicion) // las cajas vienen en coordenadas de pantalla
        val margen = context.dp(6f)
        val rect = RectF(
            objetivo.izquierda - posicion[0] - margen, objetivo.arriba - posicion[1] - margen,
            objetivo.derecha - posicion[0] + margen, objetivo.abajo - posicion[1] + margen
        )
        val radio = context.dp(12f)
        camino.reset()
        camino.fillType = Path.FillType.EVEN_ODD
        camino.addRect(0f, 0f, width.toFloat(), height.toFloat(), Path.Direction.CW)
        camino.addRoundRect(rect, radio, radio, Path.Direction.CW)
        lienzo.drawPath(camino, oscuro)
        borde.color = if (alerta) NARANJO else AZUL
        lienzo.drawRoundRect(rect, radio, radio, borde)
    }
}

/** Fondo de la burbuja tipo chat, con una colita que apunta al objetivo (arriba o abajo). */
class FondoBurbuja(private val contexto: Context, private val color: Int) : Drawable() {
    private val pintura = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = this@FondoBurbuja.color }
    private val contorno = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = contexto.dp(2f); color = BLANCO }
    private val camino = Path()
    val cola = contexto.dpi(14)
    /** Posición horizontal de la colita (px dentro de la burbuja). */
    var colaX = 0f
    /** true: la colita sale por arriba (el objetivo está arriba de la burbuja). */
    var colaArriba = false
    var conCola = true

    override fun draw(lienzo: Canvas) {
        val b = bounds
        val radio = contexto.dp(18f)
        val arriba = if (conCola && colaArriba) cola.toFloat() else 0f
        val abajo = if (conCola && !colaArriba) b.height() - cola.toFloat() else b.height().toFloat()
        camino.reset()
        camino.addRoundRect(RectF(0f, arriba, b.width().toFloat(), abajo), radio, radio, Path.Direction.CW)
        if (conCola) {
            val x = colaX.coerceIn(radio + cola, b.width() - radio - cola)
            if (colaArriba) {
                camino.moveTo(x - cola, arriba + 1); camino.lineTo(x, 0f); camino.lineTo(x + cola, arriba + 1); camino.close()
            } else {
                camino.moveTo(x - cola, abajo - 1); camino.lineTo(x, b.height().toFloat()); camino.lineTo(x + cola, abajo - 1); camino.close()
            }
        }
        lienzo.drawPath(camino, pintura)
        lienzo.drawPath(camino, contorno)
    }

    override fun getPadding(relleno: Rect): Boolean {
        val p = contexto.dpi(16)
        relleno.set(p, p + if (conCola && colaArriba) cola else 0, p, p + if (conCola && !colaArriba) cola else 0)
        return true
    }

    override fun setAlpha(alpha: Int) { pintura.alpha = alpha }
    override fun setColorFilter(filtro: ColorFilter?) { pintura.colorFilter = filtro }
    @Deprecated("Requerido por Drawable")
    override fun getOpacity(): Int = PixelFormat.TRANSLUCENT
}

/** Piezas de texto y controles para las burbujas (mensaje 20sp, máximo 3 líneas). */
object Piezas {
    fun mensaje(contexto: Context, texto: String, color: Int = BLANCO, tamano: Float = 20f, lineas: Int = 3) = TextView(contexto).apply {
        this.text = texto
        setTextColor(color)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, tamano)
        typeface = Typeface.DEFAULT_BOLD
        setLineSpacing(0f, 1.12f)
        maxLines = lineas
        ellipsize = TextUtils.TruncateAt.END
    }

    /** Botón de opción ("Quiero comprar algo"): blanco, redondeado, 52dp. */
    fun boton(contexto: Context, texto: String, fondo: Int, letra: Int, alTocar: () -> Unit, tamano: Float = 18f) = Button(contexto).apply {
        this.text = texto
        isAllCaps = false
        setTextColor(letra)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, tamano)
        typeface = Typeface.DEFAULT_BOLD
        minHeight = contexto.dpi(52)
        minimumHeight = contexto.dpi(52)
        stateListAnimator = null
        background = GradientDrawable().apply { setColor(fondo); cornerRadius = contexto.dp(26f) }
        contentDescription = texto
        setOnClickListener { alTocar() }
    }

    /** Control redondo de 48dp (fondo blanco, borde suave) con ícono y etiqueta de 13sp debajo. */
    fun control(contexto: Context, icono: String, etiqueta: String, tinta: Int, letra: Int, alTocar: () -> Unit) =
        LinearLayout(contexto).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            isClickable = true
            isFocusable = true
            contentDescription = etiqueta
            minimumWidth = contexto.dpi(56)
            setOnClickListener { alTocar() }
            val circulo = TextView(contexto).apply {
                text = icono
                gravity = Gravity.CENTER
                setTextColor(tinta)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
                typeface = Typeface.DEFAULT_BOLD
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL; setColor(BLANCO); setStroke(contexto.dpi(1), BORDE_SUAVE)
                }
            }
            addView(circulo, LinearLayout.LayoutParams(contexto.dpi(48), contexto.dpi(48)))
            // La etiqueta nunca se corta: si no cabe ("No entiendo"), pasa a 2 líneas de 13sp
            addView(TextView(contexto).apply {
                text = etiqueta
                gravity = Gravity.CENTER
                setTextColor(letra)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                typeface = Typeface.DEFAULT_BOLD
                maxLines = 2
                setHorizontallyScrolling(false)
                setLineSpacing(0f, 1f)
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                topMargin = contexto.dpi(4)
            })
        }

    /** Cabecera: avatar circular de 28dp + "Famili-IA" en 14sp. */
    fun cabecera(contexto: Context, letra: Int) = LinearLayout(contexto).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        val imagen = ImageView(contexto).apply {
            val mapa = android.graphics.BitmapFactory.decodeResource(contexto.resources, R.drawable.avatar)
            setImageDrawable(RoundedBitmapDrawableFactory.create(contexto.resources, mapa).apply { isCircular = true })
            background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(BLANCO) }
        }
        addView(imagen, LinearLayout.LayoutParams(contexto.dpi(28), contexto.dpi(28)))
        addView(TextView(contexto).apply {
            text = "Famili-IA"
            setTextColor(letra)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            typeface = Typeface.DEFAULT_BOLD
        }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            marginStart = contexto.dpi(8)
        })
    }

    /** Burbuja de la persona: su mensaje en #DCE6F0, a la derecha. */
    fun persona(contexto: Context, texto: String) = TextView(contexto).apply {
        text = texto
        setTextColor(MARINO)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
        typeface = Typeface.DEFAULT_BOLD
        maxLines = 2
        ellipsize = TextUtils.TruncateAt.END
        val p = contexto.dpi(12)
        setPadding(p + contexto.dpi(4), p, p + contexto.dpi(4), p)
        background = GradientDrawable().apply {
            setColor(PERSONA)
            val r = contexto.dp(18f); val chico = contexto.dp(4f)
            cornerRadii = floatArrayOf(r, r, r, r, chico, chico, r, r) // esquina de abajo a la derecha más recta
        }
    }

    /** Fila de controles, centrada y repartida. */
    fun fila(contexto: Context, vararg controles: View) = LinearLayout(contexto).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER or Gravity.TOP
        controles.forEach { c -> addView(c, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)) }
    }

    /** Botón secundario pequeño (texto subrayado de 15sp), p. ej. "Llamar a un familiar". */
    fun secundario(contexto: Context, texto: String, letra: Int, alTocar: () -> Unit) = TextView(contexto).apply {
        text = texto
        setTextColor(letra)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
        paintFlags = paintFlags or Paint.UNDERLINE_TEXT_FLAG
        gravity = Gravity.CENTER
        minHeight = contexto.dpi(44)
        isClickable = true
        isFocusable = true
        contentDescription = texto
        setOnClickListener { alTocar() }
    }

    /** Diagnóstico: letra chica, monoespaciada. */
    fun diagnostico(contexto: Context, texto: String, letra: Int) = TextView(contexto).apply {
        text = texto
        setTextColor(letra)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
        typeface = Typeface.MONOSPACE
        maxLines = 18
        alpha = 0.9f
    }
}

/** "Escribiendo…": tres puntos que suben y bajan mientras Famili-IA mira. */
class PuntosView(contexto: Context, private val color: Int = BLANCO) : View(contexto) {
    private val pintura = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = this@PuntosView.color }
    private var fase = 0f
    private val animador = ValueAnimator.ofFloat(0f, 1f).apply {
        duration = 900; repeatCount = ValueAnimator.INFINITE
        addUpdateListener { fase = it.animatedValue as Float; invalidate() }
    }

    init { contentDescription = "Famili-IA está mirando" }

    override fun onMeasure(ancho: Int, alto: Int) = setMeasuredDimension(context.dpi(64), context.dpi(24))
    override fun onAttachedToWindow() { super.onAttachedToWindow(); if (animacionesActivas()) animador.start() }
    override fun onDetachedFromWindow() { animador.cancel(); super.onDetachedFromWindow() }

    override fun onDraw(lienzo: Canvas) {
        val r = context.dp(5f)
        val paso = width / 3f
        for (i in 0 until 3) {
            val t = ((fase - i * 0.18f) % 1f + 1f) % 1f
            val salto = if (t < 0.5f) kotlin.math.sin(t * 2 * Math.PI).toFloat() else 0f
            pintura.alpha = (140 + 115 * salto).toInt()
            lienzo.drawCircle(paso * i + paso / 2, height / 2f + r - salto * context.dp(6f) , r, pintura)
        }
    }
}
