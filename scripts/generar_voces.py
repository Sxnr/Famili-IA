"""
Genera el audio de cada frase de frases.json con la voz Daniela (es_AR, Piper).
Lo usa el workflow .github/workflows/voces.yml (no se ejecuta en la app).

Uso: python scripts/generar_voces.py <modelo.onnx> [--solo-android-faltantes]
  --solo-android-faltantes  genera SOLO los audios que faltan en res/raw de Android
                            (lo usa .github/workflows/android.yml al compilar la APK).
Salida:
  audio/<id>.ogg                          (web)
  android/app/src/main/res/raw/<id>.ogg   (solo si existe la carpeta)
  audio/indice.json                       (lista de ids con audio)
Voz: Daniela (es_AR, Piper) por mathigatti, licencia CC BY-SA 4.0.
"""
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CARPETA_WEB = RAIZ / "audio"
CARPETA_ANDROID = RAIZ / "android" / "app" / "src" / "main" / "res" / "raw"
# Texto con el que se generó cada audio de Android (para regenerar si la frase cambió)
REGISTRO_ANDROID = RAIZ / "android" / "app" / "voces-generadas.json"
ID_VALIDO = re.compile(r"^[a-z0-9_]+$")


def sintetizar_con_tuberia(modelo, texto, salida):
    """Forma 1: echo texto | piper --model X --output_file Y"""
    subprocess.run(["piper", "--model", modelo, "--output_file", str(salida)],
                   input=texto.encode("utf-8"), check=True, capture_output=True)


def sintetizar_con_modulo(modelo, texto, salida):
    """Forma 2: python -m piper -m X -f Y -- texto"""
    subprocess.run([sys.executable, "-m", "piper", "-m", modelo, "-f", str(salida), "--", texto],
                   check=True, capture_output=True)


def elegir_forma(modelo, carpeta):
    """Detecta qué forma de la CLI de piper funciona en esta instalación."""
    prueba = carpeta / "prueba.wav"
    for forma in (sintetizar_con_tuberia, sintetizar_con_modulo):
        try:
            forma(modelo, "Hola.", prueba)
            if prueba.exists() and prueba.stat().st_size > 1000:
                print(f"Usando: {forma.__doc__}")
                return forma
        except (subprocess.CalledProcessError, FileNotFoundError):
            continue
    sys.exit("No se pudo usar piper con ninguna de las dos formas de la CLI.")


def a_ogg(wav, ogg):
    """WAV → OGG Opus a 48 kbps."""
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-c:a", "libopus", "-b:a", "48k", str(ogg)],
                   check=True)


def leer_registro():
    try:
        return json.loads(REGISTRO_ANDROID.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def guardar_registro(registro):
    REGISTRO_ANDROID.write_text(json.dumps(registro, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def faltantes_android(frases):
    """Frases sin audio en res/raw, o cuyo texto cambió desde que se generó (al compilar la APK)."""
    registro = leer_registro()
    return [f for f in frases
            if not (CARPETA_ANDROID / f"{f['id']}.ogg").exists() or registro.get(f["id"]) != f["texto"].strip()]


def main():
    argumentos = sys.argv[1:]
    solo_android = "--solo-android-faltantes" in argumentos
    argumentos = [a for a in argumentos if a != "--solo-android-faltantes"]
    if len(argumentos) != 1:
        sys.exit("Uso: python scripts/generar_voces.py <modelo.onnx> [--solo-android-faltantes]")
    modelo = argumentos[0]
    frases = json.loads((RAIZ / "frases.json").read_text(encoding="utf-8"))["frases"]
    # Las plantillas ({objetivo}…) no llevan audio: la app las dice con la voz del sistema
    frases = [f for f in frases if "{" not in f["texto"]]
    if solo_android:
        CARPETA_ANDROID.mkdir(parents=True, exist_ok=True)
        frases = faltantes_android(frases)
        if not frases:
            print("No falta ningún audio en Android.")
            return
    CARPETA_WEB.mkdir(exist_ok=True)
    android = CARPETA_ANDROID.is_dir()
    with tempfile.TemporaryDirectory() as temporal:
        carpeta = Path(temporal)
        sintetizar = elegir_forma(modelo, carpeta)
        ids = []
        for frase in frases:
            identificador, texto = frase["id"], frase["texto"].strip()
            if not ID_VALIDO.match(identificador) or not texto:
                sys.exit(f"Frase inválida: {frase!r}")
            wav = carpeta / f"{identificador}.wav"
            ogg = (carpeta if solo_android else CARPETA_WEB) / f"{identificador}.ogg"
            sintetizar(modelo, texto, wav)
            a_ogg(wav, ogg)
            if android:
                shutil.copyfile(ogg, CARPETA_ANDROID / f"{identificador}.ogg")
            ids.append(identificador)
            print(f"✓ {identificador}")
    if android:
        registro = leer_registro() if solo_android else {}
        registro.update({f["id"]: f["texto"].strip() for f in frases})
        guardar_registro(registro)
    if solo_android:
        print(f"Listo: {len(ids)} audios nuevos en Android.")
        return
    # Borra audios de frases que ya no existen (web y Android)
    for carpeta_audios in [CARPETA_WEB] + ([CARPETA_ANDROID] if android else []):
        for viejo in carpeta_audios.glob("*.ogg"):
            if viejo.stem not in ids:
                viejo.unlink()
    (CARPETA_WEB / "indice.json").write_text(json.dumps(sorted(ids), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Listo: {len(ids)} audios.")


if __name__ == "__main__":
    main()
