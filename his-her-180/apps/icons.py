"""Makes every icon of the site and the Android app from apps/icon.png: python3 apps/icons.py (needs Pillow)."""
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw

HERE = Path(__file__).parent
SITE = HERE.parent / 'public/icons'
ANDROID = HERE / 'android/app/src/main/res'
PICTURE = Image.open(HERE / 'icon.png').convert('RGB')
MIDDLE = (649, 617)  # of what is drawn on it, which isn't the middle of the picture


def cut(wide, size):
    """A square of the picture around what is drawn, `wide` of its pixels wide. It is black beyond its edges."""
    left, top = (round(m - wide / 2) for m in MIDDLE)
    return PICTURE.crop((left, top, left + wide, top + wide)).resize((size, size), Image.LANCZOS)


def rounded(picture):
    """The same with round corners."""
    size = picture.width
    corners = Image.new('L', (size * 4, size * 4))
    ImageDraw.Draw(corners).rounded_rectangle((0, 0, size * 4 - 1, size * 4 - 1), size * 4 * .225, 255)
    picture = picture.convert('RGBA')
    picture.putalpha(corners.resize((size, size), Image.LANCZOS))
    return picture


def outline(wide, size):
    """Only the shapes, white on nothing, for where the phone colours them in itself. The glow isn't a shape."""
    light = cut(wide, size * 4)
    red, green, blue = light.split()
    shapes = ImageChops.lighter(ImageChops.lighter(red, green), blue).point(lambda v: max(0, min(255, (v - 150) * 4)))
    picture = Image.new('RGBA', (size, size), 'white')
    picture.putalpha(shapes.resize((size, size), Image.LANCZOS))
    return picture


def save(picture, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    picture.save(path, optimize=True)


for size in (96, 192, 512):
    save(rounded(cut(900, size)), SITE / f'glow-{size}.png')
save(cut(960, 180), SITE / 'glow-apple-180.png')  # an iPhone rounds the corners itself
save(cut(1080, 512), SITE / 'glow-maskable-512.png')  # cut to a circle or any other shape
save(outline(800, 96), SITE / 'glow-badge-96.png')

save(rounded(cut(900, 192)), ANDROID / 'mipmap-xxxhdpi/app.png')
save(cut(1380, 432), ANDROID / 'drawable-xxxhdpi/icon.png')
save(outline(1380, 432), ANDROID / 'drawable-xxxhdpi/icon_one_colour.png')
save(outline(800, 96), ANDROID / 'drawable-xxxhdpi/reminder.png')
save(rounded(cut(900, 512)), ANDROID / 'drawable-xxhdpi/splash.png')
