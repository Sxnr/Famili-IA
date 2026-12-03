package cl.pasoapaso.app.servicio

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import cl.pasoapaso.app.datos.Frases
import java.util.Locale

/**
 * La voz del asistente.
 * - Frases fijas: res/raw/<id>.ogg (voz Daniela, generada desde frases.json por el workflow).
 * - Frases dinámicas (capas 2 y 3) o si falta un audio: TextToSpeech en español (es-CL > es-US > es-ES).
 * Si nada funciona, no pasa nada: el texto ya está en la burbuja.
 * Voz: Daniela (es_AR, Piper) por mathigatti, licencia CC BY-SA 4.0.
 */
class Voz(contexto: Context) : TextToSpeech.OnInitListener {

    /** Una parte de lo que se dice: una frase fija (por id) o un texto libre. */
    sealed class Parte {
        data class Frase(val id: String) : Parte()
        data class Texto(val texto: String) : Parte()
    }

    private val app = contexto.applicationContext
    private val principal = Handler(Looper.getMainLooper())
    private val audio = app.getSystemService(AudioManager::class.java)
    private var tts: TextToSpeech? = TextToSpeech(app, this)
    private var ttsListo = false
    private var reproductor: MediaPlayer? = null
    private var turno = 0
    private val alTerminar = HashMap<String, () -> Unit>()
    private var ultimo: List<Parte> = emptyList()

    /** "Más lenta" en ajustes. */
    var lenta = false

    override fun onInit(estado: Int) {
        val motor = tts ?: return
        if (estado != TextToSpeech.SUCCESS) return
        val idioma = IDIOMAS.firstOrNull { motor.isLanguageAvailable(it) >= TextToSpeech.LANG_AVAILABLE }
        if (idioma != null) motor.language = idioma
        motor.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String?) = Unit
            override fun onDone(id: String?) = seguir(id)
            @Deprecated("Requerido por la API")
            override fun onError(id: String?) = seguir(id)
            override fun onError(id: String?, codigo: Int) = seguir(id)
        })
        ttsListo = true
    }

    private fun seguir(id: String?) {
        val siguiente = synchronized(alTerminar) { alTerminar.remove(id) } ?: return
        principal.post(siguiente)
    }

    fun decir(vararg partes: Parte) = decir(partes.toList())

    /** Dice las partes una tras otra; corta lo que se estaba diciendo. */
    fun decir(partes: List<Parte>) {
        detener()
        ultimo = partes
        decirDesde(partes, 0, turno)
    }

    fun repetir() = decir(ultimo)

    private fun decirDesde(partes: List<Parte>, indice: Int, miTurno: Int) {
        if (miTurno != turno || indice >= partes.size) return
        val continuar = { decirDesde(partes, indice + 1, miTurno) }
        when (val parte = partes[indice]) {
            is Parte.Frase -> if (!reproducirAudio(parte.id, continuar)) hablarConSistema(Frases.texto(parte.id), continuar)
            is Parte.Texto -> hablarConSistema(parte.texto, continuar)
        }
    }

    /** true si existe el audio de Daniela y empezó a sonar. */
    private fun reproducirAudio(id: String, alFinal: () -> Unit): Boolean {
        @Suppress("DiscouragedApi") // los audios se generan desde frases.json: el nombre se conoce solo en ejecución
        val recurso = app.resources.getIdentifier(id, "raw", app.packageName)
        if (recurso == 0) return false
        return try {
            val atributos = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build()
            val mp = MediaPlayer.create(app, recurso, atributos, audio.generateAudioSessionId()) ?: return false
            reproductor = mp
            mp.setOnCompletionListener { it.release(); if (reproductor === it) reproductor = null; alFinal() }
            mp.setOnErrorListener { p, _, _ -> p.release(); if (reproductor === p) reproductor = null; alFinal(); true }
            mp.start()
            if (lenta) mp.playbackParams = mp.playbackParams.setSpeed(VELOCIDAD_AUDIO_LENTA)
            true
        } catch (error: Exception) {
            false
        }
    }

    private fun hablarConSistema(texto: String, alFinal: () -> Unit) {
        val motor = tts
        if (!ttsListo || motor == null || texto.isBlank()) { alFinal(); return }
        val id = "paso-${turno}-${System.nanoTime()}"
        synchronized(alTerminar) { alTerminar[id] = alFinal }
        motor.setSpeechRate(if (lenta) VELOCIDAD_TTS_LENTA else VELOCIDAD_TTS)
        if (motor.speak(texto, TextToSpeech.QUEUE_ADD, null, id) != TextToSpeech.SUCCESS) seguir(id)
    }

    /** Corta lo que se esté diciendo. */
    fun detener() {
        turno += 1
        synchronized(alTerminar) { alTerminar.clear() }
        reproductor?.let { try { it.stop() } catch (_: IllegalStateException) { } ; it.release() }
        reproductor = null
        tts?.stop()
    }

    fun cerrar() {
        detener()
        tts?.shutdown()
        tts = null
    }

    private companion object {
        val IDIOMAS = listOf(Locale("es", "CL"), Locale("es", "US"), Locale("es", "ES"), Locale("es"))
        const val VELOCIDAD_TTS = 0.9f
        const val VELOCIDAD_TTS_LENTA = 0.75f
        const val VELOCIDAD_AUDIO_LENTA = 0.85f
    }
}
