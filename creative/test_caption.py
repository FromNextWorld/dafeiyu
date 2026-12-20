import io
import unittest
from PIL import Image
from stamp_caption import stamp_caption


class CaptionTests(unittest.TestCase):
    def test_content_moves_below_text(self):
        im = Image.new("RGBA", (180, 120), (0, 90, 130, 255))
        raw = io.BytesIO()
        im.save(raw, "PNG")
        out = stamp_caption(raw.getvalue(), "Test")
        self.assertEqual(out, stamp_caption(raw.getvalue(), "Test"))
        with Image.open(io.BytesIO(out)) as rendered:
            self.assertGreater(rendered.height, im.height)
            self.assertEqual(rendered.getpixel((0, rendered.height - 1)), (0, 90, 130))
            self.assertLess(rendered.crop((0, 0, 180, 32)).getextrema()[0][0], 255)

    def test_invalid_caption(self):
        for text in ("", "x\nz", "x" * 41, "海"):
            with self.assertRaises(ValueError):
                stamp_caption(b"image", text)


if __name__ == "__main__":
    unittest.main()
