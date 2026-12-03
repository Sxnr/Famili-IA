package cl.pasoapaso.app.reglas

import java.text.Normalizer

/** Normaliza para comparar: sin tildes, minúsculas y espacios simples ("Pagar y Finalizar" → "pagar y finalizar"). */
fun normalizar(texto: String): String =
    Normalizer.normalize(texto, Normalizer.Form.NFD)
        .replace(Regex("\\p{Mn}+"), "")
        .lowercase()
        .replace(Regex("\\s+"), " ")
        .trim()
