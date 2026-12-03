"""
Genera los íconos y el logo de Famili-IA para la app Android a partir de /marca (sin modificarla).

Uso: python scripts/iconos_android.py    (requiere Pillow)
Salida en android/app/src/main/res/:
  mipmap-<densidad>/ic_launcher_foreground.png   foreground del ícono adaptativo (108dp)
  mipmap-<densidad>/ic_launcher.png              ícono legacy (48dp) desde icono-512.png
  mipmap-<densidad>/ic_launcher_round.png        ícono legacy redondo
  drawable-nodpi/logo_vertical.png               logo de las pantallas de bienvenida y principal
El fondo blanco del ícono adaptativo está en mipmap-anydpi-v26/ic_launcher*.xml.
"""
import shutil
from pathlib import Path

from PIL import Image, ImageDraw

RAIZ = Path(__file__).resolve().parent.parent
MARCA = RAIZ / "marca"
RES = RAIZ / "android" / "app" / "src" / "main" / "res"
DENSIDADES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def redondo(imagen):
    """Recorta el ícono en círculo (fondo transparente fuera)."""
    grande = imagen.size[0] * 4
    mascara = Image.new("L", (grande, grande), 0)
    ImageDraw.Draw(mascara).ellipse([0, 0, grande - 1, grande - 1], fill=255)
    mascara = mascara.resize(imagen.size, Image.LANCZOS)
    salida = imagen.convert("RGBA")
    salida.putalpha(mascara)
    return salida


def main():
    frente = Image.open(MARCA / "icono-adaptativo-foreground.png").convert("RGBA")
    legado = Image.open(MARCA / "icono-512.png").convert("RGBA")
    for nombre, escala in DENSIDADES.items():
        carpeta = RES / f"mipmap-{nombre}"
        carpeta.mkdir(parents=True, exist_ok=True)
        lado = round(108 * escala)
        frente.resize((lado, lado), Image.LANCZOS).save(carpeta / "ic_launcher_foreground.png", optimize=True)
        lado = round(48 * escala)
        icono = legado.resize((lado, lado), Image.LANCZOS)
        icono.save(carpeta / "ic_launcher.png", optimize=True)
        redondo(icono).save(carpeta / "ic_launcher_round.png", optimize=True)
    logo = RES / "drawable-nodpi"
    logo.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(MARCA / "logo-vertical-recortado.png", logo / "logo_vertical.png")
    print("Íconos y logo de Famili-IA listos.")


if __name__ == "__main__":
    main()
