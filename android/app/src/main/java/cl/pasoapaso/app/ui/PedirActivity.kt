package cl.pasoapaso.app.ui

import android.content.Context
import android.content.Intent
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.speech.RecognizerIntent
import android.text.InputType
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import cl.pasoapaso.app.datos.Frases
import cl.pasoapaso.app.servicio.Pedido

/**
 * "¿Qué quieres comprar?": una pantallita transparente abajo (sobre Mercado Libre) con un campo
 * grande, "Listo", un micrófono y "Cancelar". Es una Activity de verdad para que el teclado
 * funcione bien; al terminar cierra el teclado, se cierra sola y le pasa el texto al servicio.
 * El micrófono usa el reconocimiento de voz del sistema (es-CL): el texto queda en el campo
 * para que la persona lo confirme con "Listo". La app no graba ni guarda audio.
 */
class PedirActivity : AppCompatActivity() {

    private lateinit var campo: EditText
    private var respondido = false

    private val reconocer = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { resultado ->
        val dicho = resultado.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.trim()
        if (!dicho.isNullOrBlank()) {
            // En modo talla solo el número ("talla cuarenta y uno" → el reconocedor da "41")
            val valor = if (intent.getStringExtra(EXTRA_MODO) == MODO_TALLA)
                Regex("\\d{1,2}([.,]5)?").find(dicho)?.value?.replace(',', '.') ?: dicho.take(6) else dicho.take(60)
            campo.setText(valor)
            campo.setSelection(campo.text.length)
        } else {
            campo.hint = Frases.texto("pedir_no_escuche")
        }
        campo.requestFocus()
        mostrarTeclado()
    }

    override fun onCreate(estado: Bundle?) {
        super.onCreate(estado)
        Frases.cargar(this)
        val talla = intent.getStringExtra(EXTRA_MODO) == MODO_TALLA
        val raiz = FrameLayout(this).apply {
            setBackgroundColor(0x59000000) // oscurece un poco Mercado Libre detrás
            setOnClickListener { responder(null) } // tocar fuera de la tarjeta = Cancelar
        }
        val tarjeta = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            isClickable = true // que los toques dentro no cierren
            val p = dpi(20)
            setPadding(p, p, p, p)
            background = GradientDrawable().apply {
                setColor(BLANCO); val r = dp(24f); cornerRadii = floatArrayOf(r, r, r, r, 0f, 0f, 0f, 0f)
            }
        }
        tarjeta.addView(TextView(this).apply {
            text = Frases.texto(if (talla) "cual_es_tu_talla" else "que_comprar")
            setTextColor(MARINO)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 24f)
            typeface = Typeface.DEFAULT_BOLD
            isAccessibilityHeading = true
        })
        campo = EditText(this).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
            setTextColor(TINTA)
            setHintTextColor(0xFF4B5563.toInt())
            hint = if (talla) "Por ejemplo: 41" else "Por ejemplo: pantalón"
            contentDescription = if (talla) "Cuál es tu talla" else "Qué quieres comprar"
            // La talla: teclado de números (con punto para 7.5)
            inputType = if (talla) InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            else InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            imeOptions = EditorInfo.IME_ACTION_DONE
            minHeight = dpi(60)
            filters = arrayOf(android.text.InputFilter.LengthFilter(if (talla) 6 else 60))
            setText(intent.getStringExtra(EXTRA_ACTUAL).orEmpty())
            setSelection(text.length)
            setOnEditorActionListener { _, accion, _ ->
                if (accion == EditorInfo.IME_ACTION_DONE) { listo(); true } else false
            }
        }
        tarjeta.addView(campo, fila(12))
        val botones = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        val listo = boton("Listo", BLANCO, AZUL) { listo() }
        botones.addView(listo, LinearLayout.LayoutParams(0, dpi(64), 1f))
        if (hayReconocimiento()) {
            val mic = boton("🎤 Decir", AZUL, BLANCO) { escuchar() }.apply { contentDescription = "Decirlo con la voz" }
            botones.addView(mic, LinearLayout.LayoutParams(0, dpi(64), 1f).apply { marginStart = dpi(12) })
        }
        tarjeta.addView(botones, fila(14))
        tarjeta.addView(boton("Cancelar", AZUL, 0xFFF3F4F6.toInt()) { responder(null) }, fila(10).apply { height = dpi(56) })
        raiz.addView(tarjeta, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM))
        // De borde a borde (Android 15): la tarjeta sube con el teclado
        raiz.setOnApplyWindowInsetsListener { v, insets ->
            val abajo = maxOf(insets.getInsets(WindowInsets.Type.ime()).bottom, insets.getInsets(WindowInsets.Type.systemBars()).bottom)
            v.setPadding(0, 0, 0, abajo)
            insets
        }
        setContentView(raiz)
        if (intent.getBooleanExtra(EXTRA_VOZ, false) && hayReconocimiento()) escuchar()
        else { campo.requestFocus(); mostrarTeclado() }
    }

    private fun listo() {
        val texto = campo.text.toString().trim()
        if (texto.isBlank()) { campo.requestFocus(); return }
        responder(texto)
    }

    private fun escuchar() {
        ocultarTeclado()
        val pedido = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "es-CL")
            .putExtra(RecognizerIntent.EXTRA_PROMPT, Frases.texto(if (intent.getStringExtra(EXTRA_MODO) == MODO_TALLA) "pedir_dime_talla" else "pedir_dime").trimEnd('.'))
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        try { reconocer.launch(pedido) } catch (error: Exception) { campo.requestFocus(); mostrarTeclado() }
    }

    private fun hayReconocimiento(): Boolean =
        Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).resolveActivity(packageManager) != null

    private fun responder(texto: String?) {
        if (respondido) return
        respondido = true
        ocultarTeclado()
        Pedido.responder(texto)
        finish()
    }

    override fun onDestroy() {
        if (!respondido && isFinishing) { respondido = true; Pedido.responder(null) }
        super.onDestroy()
    }

    @Deprecated("Atrás = Cancelar")
    override fun onBackPressed() { responder(null) }

    private fun mostrarTeclado() {
        campo.post { getSystemService(InputMethodManager::class.java).showSoftInput(campo, InputMethodManager.SHOW_IMPLICIT) }
    }

    private fun ocultarTeclado() {
        getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(campo.windowToken, 0)
    }

    private fun boton(texto: String, letra: Int, fondo: Int, alTocar: () -> Unit) = Button(this).apply {
        text = texto
        isAllCaps = false
        setTextColor(letra)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
        typeface = Typeface.DEFAULT_BOLD
        stateListAnimator = null
        background = GradientDrawable().apply { setColor(fondo); cornerRadius = dp(16f) }
        setOnClickListener { alTocar() }
    }

    private fun fila(arriba: Int) = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        .apply { topMargin = dpi(arriba) }

    private fun Context.dp(v: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, resources.displayMetrics)
    private fun Context.dpi(v: Int) = dp(v.toFloat()).toInt()

    companion object {
        const val EXTRA_VOZ = "voz"
        const val EXTRA_ACTUAL = "actual"
        /** "talla": pide la talla con teclado de números ("¿Cuál es tu talla?"). */
        const val EXTRA_MODO = "modo"
        const val MODO_TALLA = "talla"
        private const val MARINO = 0xFF0B2545.toInt()
        private const val AZUL = 0xFF1D4ED8.toInt()
        private const val TINTA = 0xFF1F2937.toInt()
        private const val BLANCO = 0xFFFFFFFF.toInt()
    }
}
