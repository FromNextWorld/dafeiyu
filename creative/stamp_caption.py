"""Place a single caption above the subject. Reads and writes PNG via pipes."""
import io
import os
import sys
from PIL import Image, ImageDraw, ImageFont, ImageChops


def stamp_caption(raw, text, font_file=None):
    if not 0 < len(raw) <= 1536 * 1024 or not 0 < len(text) <= 40 or not text.isprintable():
        raise ValueError("invalid image or caption")
    if not text.isascii() and not font_file:
        raise ValueError("set CAPTION_FONT for this script")
    with Image.open(io.BytesIO(raw), formats=["PNG"]) as src:
        w, h = src.size
        if not (64 <= w <= 2048 and 64 <= h <= 2048) or src.is_animated:
            raise ValueError("unsupported dimensions")
        base = Image.new("RGB", (w, h), "white")
        rgba = src.convert("RGBA")
        base.paste(rgba, mask=rgba.getchannel("A"))
    content = ImageChops.difference(base, Image.new("RGB", base.size, "white")).getbbox()
    top = content[1] if content else 0
    space = max(32, round(h * .18))
    extra = max(0, space - top)
    canvas = Image.new("RGB", (w, h + extra), "white")
    canvas.paste(base, (0, extra))
    draw = ImageDraw.Draw(canvas)
    for size in range(min(96, space - 6), 7, -1):
        font = ImageFont.truetype(font_file, size) if font_file else ImageFont.load_default(size)
        left, up, right, bottom = draw.textbbox((0, 0), text, font=font)
        if right - left <= w - 10 and bottom - up <= space - 6:
            draw.text(((w - right - left) / 2, (space - bottom - up) / 2), text,
                      fill="#173a66", font=font)
            output = io.BytesIO()
            canvas.save(output, "PNG")
            return output.getvalue()
    raise ValueError("caption does not fit")


if __name__ == "__main__":
    try:
        caption = sys.stdin.buffer.readline(512).decode("utf-8").rstrip("\n")
        image = sys.stdin.buffer.read(1536 * 1024 + 1)
        sys.stdout.buffer.write(stamp_caption(image, caption, os.getenv("CAPTION_FONT")))
    except Exception:
        sys.exit(2)
