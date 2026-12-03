package cl.pasoapaso.app.ui

import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import android.widget.ImageView
import android.widget.LinearLayout
import androidx.appcompat.app.AppCompatActivity
import cl.pasoapaso.app.R
import cl.pasoapaso.app.datos.Frases
import cl.pasoapaso.app.datos.Preferencias
import cl.pasoapaso.app.servicio.dpi

/**
 * Pantalla principal de Famili-IA: estado del servicio, Ajustes (lado del botón, velocidad de voz,
 * capa 3, vibración), Métricas (solo números) y Créditos.
 */
class MainActivity : AppCompatActivity() {
    private lateinit var prefs: Preferencias

    override fun onCreate(estado: Bundle?) {
        super.onCreate(estado)
        prefs = Preferencias(this)
        Frases.cargar(this)
        if (!prefs.bienvenidaVista) {
            startActivity(Intent(this, BienvenidaActivity::class.java))
            finish()
        }
    }

    override fun onResume() {
        super.onResume()
        if (prefs.bienvenidaVista) dibujar()
    }

    private fun dibujar() {
        val c = Ui.pantalla(this, getString(R.string.app_nombre))
        Ui.logo(this, c)

        // Estado
        val activo = Ui.servicioActivo(this)
        Ui.agregar(c, Ui.texto(this, Frases.texto(if (activo) "ml_activo" else "ml_inactivo"), if (activo) Ui.VERDE else Ui.NARANJO_ALERTA, 24f).apply {
            text = (if (activo) "✓ " else "⚠ ") + text
        })
        if (activo) {
            Ui.agregar(c, Ui.boton(this, "Abrir Mercado Libre") { Ui.abrirMercadoLibre(this) }, 16)
        } else {
            Ui.agregar(c, Ui.boton(this, "Activar Famili-IA") { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }, 16)
        }

        // Ajustes
        Ui.agregar(c, Ui.titulo(this, "Ajustes"), 24)
        Ui.agregar(c, opcion("Botón a la derecha", "Botón a la izquierda", prefs.ladoBoton == Preferencias.LADO_DERECHA) {
            prefs.ladoBoton = if (it) Preferencias.LADO_DERECHA else Preferencias.LADO_IZQUIERDA
            prefs.alturaBoton = -1
        })
        Ui.agregar(c, opcion("Voz normal", "Voz más lenta", !prefs.vozLenta) { prefs.vozLenta = !it })
        Ui.agregar(c, interruptor("Vibración", prefs.vibracion) { prefs.vibracion = it })
        Ui.agregar(c, interruptor("Mirar con imagen como último intento", prefs.capaImagen) { prefs.capaImagen = it })
        Ui.agregar(c, Ui.texto(this, "Solo si las reglas y la IA de texto no alcanzan: se envía una foto reducida de la pantalla (nunca la de pago) y se borra al tiro. Puedes apagarlo.", tamano = 20f))
        Ui.agregar(c, interruptor("Ver lo que lee Famili-IA", prefs.diagnostico) { prefs.diagnostico = it })
        Ui.agregar(c, Ui.texto(this, "Modo diagnóstico: al tocar AYUDA muestra qué pantalla reconoció, de dónde salió la ayuda y los primeros textos, ya ocultos los datos personales. No se guarda ni se envía.", tamano = 18f))

        // Métricas
        Ui.agregar(c, Ui.titulo(this, "Métricas"), 24)
        val lineas = listOf(
            "Veces que pediste ayuda" to prefs.contador(Preferencias.M_AYUDAS),
            "Capturas tomadas" to prefs.contador(Preferencias.M_TOMADAS),
            "Capturas borradas" to prefs.contador(Preferencias.M_BORRADAS),
            "Capturas guardadas" to 0,
            "Alertas de estafa" to prefs.contador(Preferencias.M_ALERTAS),
            "Pausas en el pago" to prefs.contador(Preferencias.M_PAUSAS),
            "Resuelto sin internet (reglas)" to prefs.contador(Preferencias.M_CAPA1),
            "Con IA de texto" to prefs.contador(Preferencias.M_CAPA2),
            "Con IA con imagen" to prefs.contador(Preferencias.M_CAPA3),
            "Con orientación (sin IA)" to prefs.contador(Preferencias.M_ORIENTACION)
        )
        lineas.forEach { (nombre, valor) -> Ui.agregar(c, Ui.texto(this, "$nombre: $valor"), 2) }
        Ui.agregar(c, Ui.texto(this, "Fuente de la última ayuda: ${prefs.fuenteUltima.ifBlank { "todavía ninguna" }}"), 8)

        // Créditos
        Ui.agregar(c, Ui.titulo(this, "Créditos"), 24)
        val fila = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = android.view.Gravity.CENTER_VERTICAL }
        fila.addView(ImageView(this).apply {
            setImageResource(R.drawable.logo_vertical)
            adjustViewBounds = true
            contentDescription = getString(R.string.logo_descripcion)
        }, LinearLayout.LayoutParams(dpi(72), dpi(86)))
        fila.addView(Ui.titulo(this, getString(R.string.creditos_nombre)).apply { setPadding(dpi(12), 0, 0, 0); textSize = 22f },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        Ui.agregar(c, fila)
        Ui.agregar(c, Ui.texto(this, getString(R.string.creditos)))
        Ui.agregar(c, Ui.texto(this, "Sin cuentas, sin publicidad y sin analítica. Las capturas se borran al tiro.", tamano = 20f))

        Ui.agregar(c, Ui.boton(this, "Ver la bienvenida otra vez", principal = false) {
            prefs.bienvenidaVista = false
            startActivity(Intent(this, BienvenidaActivity::class.java))
        }, 24)
    }

    /** Dos opciones excluyentes como dos botones grandes (sin interruptores pequeños). */
    private fun opcion(si: String, no: String, actual: Boolean, alCambiar: (Boolean) -> Unit): LinearLayout {
        val fila = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val a = Ui.boton(this, if (actual) "✓ $si" else si, principal = actual) { alCambiar(true); dibujar() }
        val b = Ui.boton(this, if (!actual) "✓ $no" else no, principal = !actual) { alCambiar(false); dibujar() }
        a.textSize = 18f; b.textSize = 18f
        fila.addView(a, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        fila.addView(b, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dpi(8) })
        return fila
    }

    private fun interruptor(nombre: String, actual: Boolean, alCambiar: (Boolean) -> Unit) =
        Ui.boton(this, "$nombre: ${if (actual) "Sí" else "No"}", principal = actual) { alCambiar(!actual); dibujar() }
}
