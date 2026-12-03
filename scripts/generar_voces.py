"""
Genera el audio de cada frase de frases.json con la voz Daniela (es_AR, Piper).
Lo usa el workflow .github/workflows/voces.yml (no se ejecuta en la app).

Uso: python scripts/generar_voces.py <modelo.onnx>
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


def main():
    if len(sys.argv) != 2:
        sys.exit("Uso: python scripts/generar_voces.py <modelo.onnx>")
    modelo = sys.argv[1]
    frases = json.loads((RAIZ / "frases.json").read_text(encoding="utf-8"))["frases"]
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
            ogg = CARPETA_WEB / f"{identificador}.ogg"
            sintetizar(modelo, texto, wav)
            a_ogg(wav, ogg)
            if android:
                shutil.copyfile(ogg, CARPETA_ANDROID / f"{identificador}.ogg")
            ids.append(identificador)
            print(f"✓ {identificador}")
    # Borra audios de frases que ya no existen
    for viejo in CARPETA_WEB.glob("*.ogg"):
        if viejo.stem not in ids:
            viejo.unlink()
    (CARPETA_WEB / "indice.json").write_text(json.dumps(sorted(ids), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Listo: {len(ids)} audios.")


if __name__ == "__main__":
    main()
