package cl.pasoapaso.app.ui

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityManager
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import cl.pasoapaso.app.Paquetes
import cl.pasoapaso.app.R
import cl.pasoapaso.app.servicio.PasoAPasoService
import cl.pasoapaso.app.servicio.dpi
import cl.pasoapaso.app.servicio.dp

/*
 * Piezas de las pantallas propias de Famili-IA: texto ≥ 20sp, botones ≥ 56dp, contraste ≥ 4.5:1.
 * Marino de marca #0B2545 en títulos y barra superior; el naranjo de marca #FD6C38 SOLO como
 * detalle decorativo (nunca en botones ni alertas). Azul del asistente #1D4ED8 en los botones.
 */
object Ui {
    const val MARINO = 0xFF0B2545.toInt()
    const val NARANJO_MARCA = 0xFFFD6C38.toInt()
    const val AZUL = 0xFF1D4ED8.toInt()
    const val HUESO = 0xFFFAF7F0.toInt()
    const val TINTA = 0xFF1F2937.toInt()
    const val VERDE = 0xFF166534.toInt()
    const val NARANJO_ALERTA = 0xFFB45309.toInt()
    const val BLANCO = 0xFFFFFFFF.toInt()

    /** Pantalla con barra superior marina, desplazable, fondo hueso. Devuelve la columna de contenido. */
    fun pantalla(actividad: Activity, titulo: String): LinearLayout {
        val raiz = LinearLayout(actividad).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(HUESO) }
        val barra = TextView(actividad).apply {
            text = titulo
            setTextColor(BLANCO)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 24f)
            typeface = Typeface.DEFAULT_BOLD
            setBackgroundColor(MARINO)
            setPadding(actividad.dpi(20), actividad.dpi(18), actividad.dpi(20), actividad.dpi(18))
            isFocusable = true
            isAccessibilityHeading = true
        }
        raiz.addView(barra, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        raiz.addView(View(actividad).apply { setBackgroundColor(NARANJO_MARCA); importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO },
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, actividad.dpi(3))) // línea fina decorativa
        val columna = LinearLayout(actividad).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(actividad.dpi(20), actividad.dpi(16), actividad.dpi(20), actividad.dpi(32))
        }
        raiz.addView(ScrollView(actividad).apply { addView(columna) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        raiz.fitsSystemWindows = true
        actividad.setContentView(raiz)
        return columna
    }

    /** Logo vertical de Famili-IA, centrado, con ancho máximo del 60 %. */
    fun logo(actividad: Activity, columna: LinearLayout, porcentaje: Float = 0.6f) {
        val ancho = (actividad.resources.displayMetrics.widthPixels * porcentaje).toInt()
        val imagen = ImageView(actividad).apply {
            setImageResource(R.drawable.logo_vertical)
            adjustViewBounds = true
            scaleType = ImageView.ScaleType.FIT_CENTER
            contentDescription = actividad.getString(R.string.logo_descripcion)
        }
        columna.addView(imagen, LinearLayout.LayoutParams(ancho, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            gravity = Gravity.CENTER_HORIZONTAL
            bottomMargin = actividad.dpi(12)
        })
    }

    fun titulo(contexto: Context, texto: String) = TextView(contexto).apply {
        text = texto
        setTextColor(MARINO)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 26f)
        typeface = Typeface.DEFAULT_BOLD
        isAccessibilityHeading = true
        setPadding(0, contexto.dpi(16), 0, contexto.dpi(8))
    }

    fun texto(contexto: Context, texto: String, color: Int = TINTA, tamano: Float = 22f) = TextView(contexto).apply {
        text = texto
        setTextColor(color)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, tamano)
        setLineSpacing(0f, 1.2f)
        setPadding(0, contexto.dpi(6), 0, contexto.dpi(6))
    }

    /** Botón grande. [principal]: azul con letra blanca; si no, blanco con borde y letra azul. */
    fun boton(contexto: Context, texto: String, principal: Boolean = true, alTocar: () -> Unit) = Button(contexto).apply {
        text = texto
        isAllCaps = false
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(if (principal) BLANCO else AZUL)
        minHeight = contexto.dpi(64)
        minimumHeight = contexto.dpi(64)
        stateListAnimator = null
        background = GradientDrawable().apply {
            setColor(if (principal) AZUL else BLANCO)
            cornerRadius = contexto.dp(16f)
            if (!principal) setStroke(contexto.dpi(2), AZUL)
        }
        contentDescription = texto
        setOnClickListener { alTocar() }
    }

    fun agregar(columna: LinearLayout, vista: View, arriba: Int = 12) {
        columna.addView(vista, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = columna.context.dpi(arriba)
        })
    }

    /** ¿Está activado el servicio de accesibilidad de Famili-IA? */
    fun servicioActivo(contexto: Context): Boolean {
        val gestor = contexto.getSystemService(AccessibilityManager::class.java) ?: return false
        return gestor.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK).any {
            it.resolveInfo.serviceInfo.packageName == contexto.packageName &&
                it.resolveInfo.serviceInfo.name == PasoAPasoService::class.java.name
        }
    }

    /** Abre Mercado Libre; si no está instalada, su ficha en Play Store. */
    fun abrirMercadoLibre(actividad: Activity) {
        val lanzar = actividad.packageManager.getLaunchIntentForPackage(Paquetes.MERCADO_LIBRE)
        if (lanzar != null) { actividad.startActivity(lanzar); return }
        try {
            actividad.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=${Paquetes.MERCADO_LIBRE}")))
        } catch (error: ActivityNotFoundException) {
            actividad.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=${Paquetes.MERCADO_LIBRE}")))
        }
    }
}
