package cl.pasoapaso.app.servicio

import android.os.Handler
import android.os.Looper

/**
 * Puente entre PedirActivity y el servicio, dentro del mismo proceso (no sale nada del teléfono).
 * El servicio deja un receptor; la pantallita le entrega el texto (o null si la persona canceló).
 */
object Pedido {
    private val principal = Handler(Looper.getMainLooper())
    @Volatile private var receptor: ((String?) -> Unit)? = null

    fun esperar(alResponder: (String?) -> Unit) { receptor = alResponder }

    fun soltar() { receptor = null }

    fun responder(texto: String?) {
        val r = receptor ?: return
        receptor = null
        principal.post { r(texto) }
    }
}
