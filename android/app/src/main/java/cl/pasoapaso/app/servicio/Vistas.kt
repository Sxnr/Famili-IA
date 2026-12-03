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
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import cl.pasoapaso.app.reglas.Caja

/* Colores fijos de Paso a Paso */
const val AZUL = 0xFF1D4ED8.toInt()
const val AZUL_OSCURO = 0xFF1E3A8A.toInt()
const val NARANJO = 0xFFB45309.toInt()
const val AMBAR = 0xFFFCD34D.toInt()
const val TINTA = 0xFF1F2937.toInt()
const val BLANCO = Color.WHITE

fun Context.dp(valor: Float): Float = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, valor, resources.displayMetrics)
fun Context.dpi(valor: Int): Int = dp(valor.toFloat()).toInt()

/**
 * Botón flotante AYUDA: círculo azul de 68dp, borde blanco de 3dp, sombra, micrófono y "AYUDA".
 * En pausa (pantalla de pago) se pone ámbar y dice "EN PAUSA".
 */
@SuppressLint("ViewConstructor")
class BotonAyudaView(contexto: Context) : View(contexto) {
    enum class Estado { AYUDA, MIRANDO, PAUSA }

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

    override fun onDraw(lienzo: Canvas) {
        val objetivo = caja ?: return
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

/** Piezas de texto y botones grandes para las burbujas (≥ 20sp en el mensaje, botones ≥ 56dp). */
object Piezas {
    fun mensaje(contexto: Context, texto: String, color: Int = BLANCO, tamano: Float = 22f) = TextView(contexto).apply {
        this.text = texto
        setTextColor(color)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, tamano)
        typeface = Typeface.DEFAULT_BOLD
        setLineSpacing(0f, 1.15f)
    }

    fun boton(contexto: Context, texto: String, fondo: Int, letra: Int, alTocar: () -> Unit, tamano: Float = 18f) = Button(contexto).apply {
        this.text = texto
        isAllCaps = false
        setTextColor(letra)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, tamano)
        typeface = Typeface.DEFAULT_BOLD
        minHeight = contexto.dpi(56)
        minimumHeight = contexto.dpi(56)
        stateListAnimator = null
        background = GradientDrawable().apply { setColor(fondo); cornerRadius = contexto.dp(14f) }
        contentDescription = texto
        setOnClickListener { alTocar() }
    }

    /** Fila de botones que se reparten el ancho. */
    fun fila(contexto: Context, vararg botones: View) = LinearLayout(contexto).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER
        botones.forEachIndexed { i, b ->
            addView(b, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                if (i > 0) marginStart = contexto.dpi(8)
            })
        }
    }
}
