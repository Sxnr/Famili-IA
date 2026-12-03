package cl.pasoapaso.app.reglas

import cl.pasoapaso.app.Paquetes
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** La constante de paquetes permitidos y el XML del servicio de accesibilidad deben coincidir. */
class PaquetesTest {
    @Test fun xml_del_servicio_usa_los_mismos_paquetes() {
        val strings = File("src/main/res/values/strings.xml").readText()
        val valor = Regex("<string name=\"paquetes_permitidos\"[^>]*>([^<]+)</string>").find(strings)!!.groupValues[1]
        assertEquals(Paquetes.PERMITIDOS, valor.split(",").map { it.trim() }.toSet())
        val xml = File("src/main/res/xml/accesibilidad.xml").readText()
        assert(xml.contains("android:packageNames=\"@string/paquetes_permitidos\""))
    }
}
