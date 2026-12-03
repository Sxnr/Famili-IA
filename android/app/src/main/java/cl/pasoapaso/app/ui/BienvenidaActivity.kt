package cl.pasoapaso.app.ui

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.appcompat.app.AppCompatActivity
import cl.pasoapaso.app.R
import cl.pasoapaso.app.datos.Frases
import cl.pasoapaso.app.datos.Preferencias
import cl.pasoapaso.app.servicio.Voz

/**
 * Primera apertura, sin cuentas y en máximo 3 pantallas, con la voz Daniela:
 *  1. Bienvenida y transparencia → "Está bien".
 *  2. Activar la ayuda en Accesibilidad (y, si Android lo bloquea por "ajustes restringidos",
 *     la pantalla que explica cómo permitirlos).
 *  3. Listo → "Abrir Mercado Libre".
 */
class BienvenidaActivity : AppCompatActivity() {
    private lateinit var prefs: Preferencias
    private lateinit var voz: Voz
    private var paso = PASO_BIENVENIDA
    private var fueAAjustes = false

    override fun onCreate(estado: Bundle?) {
        super.onCreate(estado)
        prefs = Preferencias(this)
        Frases.cargar(this)
        voz = Voz(this).also { it.lenta = prefs.vozLenta }
        paso = estado?.getInt("paso") ?: PASO_BIENVENIDA
        mostrar()
    }

    override fun onSaveInstanceState(salida: Bundle) {
        super.onSaveInstanceState(salida)
        salida.putInt("paso", paso)
    }

    override fun onResume() {
        super.onResume()
        // Al volver de los ajustes: ¿quedó activado?
        if (fueAAjustes) {
            fueAAjustes = false
            paso = when {
                Ui.servicioActivo(this) -> PASO_LISTO
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> PASO_RESTRINGIDO // Android 13+: ajustes restringidos
                else -> PASO_ACTIVAR
            }
            mostrar()
        }
    }

    override fun onDestroy() {
        voz.cerrar()
        super.onDestroy()
    }

    private fun mostrar() {
        when (paso) {
            PASO_BIENVENIDA -> bienvenida()
            PASO_ACTIVAR -> activar()
            PASO_RESTRINGIDO -> restringido()
            else -> listo()
        }
    }

    private fun bienvenida() {
        val c = Ui.pantalla(this, getString(R.string.app_nombre))
        Ui.logo(this, c)
        Ui.agregar(c, Ui.titulo(this, "Hola"))
        Ui.agregar(c, Ui.texto(this, Frases.texto("onboarding_bienvenida")))
        Ui.agregar(c, Ui.boton(this, "Está bien") { paso = PASO_ACTIVAR; mostrar() }, 24)
        voz.decir(Voz.Parte.Frase("onboarding_bienvenida"))
    }

    private fun activar() {
        val c = Ui.pantalla(this, "Activar la ayuda")
        Ui.logo(this, c, 0.4f)
        Ui.agregar(c, Ui.titulo(this, "Un solo permiso"))
        Ui.agregar(c, Ui.texto(this, "Para que el botón AYUDA aparezca en Mercado Libre, hay que activar Famili-IA en los ajustes de Accesibilidad del teléfono."))
        Ui.agregar(c, Ui.texto(this, Frases.texto("onboarding_activar")))
        Ui.agregar(c, Ui.boton(this, "Abrir ajustes") { abrirAccesibilidad() }, 24)
        if (Ui.servicioActivo(this)) Ui.agregar(c, Ui.boton(this, "Ya está activado", principal = false) { paso = PASO_LISTO; mostrar() })
        voz.decir(Voz.Parte.Frase("onboarding_activar"))
    }

    private fun restringido() {
        val c = Ui.pantalla(this, "Falta un paso")
        Ui.agregar(c, Ui.titulo(this, "Android lo bloqueó"))
        Ui.agregar(c, Ui.texto(this, "Como Famili-IA no viene de Play Store, Android pide un permiso extra."))
        Ui.agregar(c, Ui.texto(this, Frases.texto("onboarding_restringido")))
        Ui.agregar(c, Ui.boton(this, "Abrir información de la app") { abrirInfoApp() }, 24)
        Ui.agregar(c, Ui.boton(this, "Volver a Accesibilidad", principal = false) { abrirAccesibilidad() })
        voz.decir(Voz.Parte.Frase("onboarding_restringido"))
    }

    private fun listo() {
        val c = Ui.pantalla(this, "¡Listo!")
        Ui.logo(this, c)
        if (!Ui.servicioActivo(this)) {
            Ui.agregar(c, Ui.texto(this, Frases.texto("onboarding_falta"), Ui.NARANJO_ALERTA))
            Ui.agregar(c, Ui.boton(this, "Activar ahora") { abrirAccesibilidad() }, 24)
            voz.decir(Voz.Parte.Frase("onboarding_falta"))
            return
        }
        prefs.bienvenidaVista = true
        Ui.agregar(c, Ui.titulo(this, "Todo listo"))
        Ui.agregar(c, Ui.texto(this, Frases.texto("onboarding_listo")))
        Ui.agregar(c, Ui.boton(this, "Abrir Mercado Libre") { Ui.abrirMercadoLibre(this); finish() }, 24)
        Ui.agregar(c, Ui.boton(this, "Ir a Famili-IA", principal = false) {
            startActivity(Intent(this, MainActivity::class.java)); finish()
        })
        voz.decir(Voz.Parte.Frase("onboarding_listo"))
    }

    private fun abrirAccesibilidad() {
        fueAAjustes = true
        startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
    }

    private fun abrirInfoApp() {
        fueAAjustes = true
        startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
    }

    private companion object {
        const val PASO_BIENVENIDA = 1
        const val PASO_ACTIVAR = 2
        const val PASO_RESTRINGIDO = 3
        const val PASO_LISTO = 4
    }
}
