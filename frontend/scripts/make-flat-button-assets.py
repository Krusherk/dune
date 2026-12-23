#!/usr/bin/env python3
"""Flat printed-sticker button assets (NO gloss/bevel/3D).

Style/colors taken from the generated flat sticker sheet in
../design-assets/raw-buttons-flat/ (matte die-cut paper stickers,
thick white border, flat solid faces) and the existing
QUOTE WITHOUT TELLING sticker. Rendered clean at 2x so caps stretch
without distortion; a whisper of print grain keeps them matte-printed,
not CSS-flat. Outputs public/assets/buttons/{variant}.png + feathered
cap slices {variant}-l/-r.png (same layering contract as before).
"""
from PIL import Image, ImageDraw
import numpy as np
import os

ROOT = os.path.join(os.path.dirname(__file__), '..')
OUT = os.path.join(ROOT, 'public', 'assets', 'buttons')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)

# flat matte colours sampled from the generated sheet / sticker / keychain
VARIANTS = {
    'pill-black': ((11, 13, 16), True),
    'pill-lime': ((155, 232, 0), True),
    'pill-white': ((255, 255, 255), True),
    'pill-pink': ((245, 143, 190), True),
    'pill-amber': ((247, 166, 24), True),
    'tile-white': ((255, 255, 255), False),
    'tile-black': ((11, 13, 16), False),
}


def render(face, pill):
    S = 4                      # supersample
    W, H = 600 * S, 222 * S
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    border = 13 * S            # white sticker border
    inset = 3 * S
    r_out = (H // 2 - inset) if pill else 46 * S
    # white sticker backing
    d.rounded_rectangle([inset, inset, W - inset - 1, H - inset - 1],
                        radius=r_out, fill=(255, 255, 255, 255))
    # flat solid face
    fi = inset + border
    r_in = max(8 * S, r_out - border)
    d.rounded_rectangle([fi, fi, W - fi - 1, H - fi - 1],
                        radius=r_in, fill=face + (255,))
    if face == (255, 255, 255):
        # thin printed keyline so white face reads on white border/cards
        d.rounded_rectangle([fi, fi, W - fi - 1, H - fi - 1], radius=r_in,
                            outline=(205, 213, 222, 255), width=2 * S)
    im = im.resize((600, 222), Image.LANCZOS)
    # matte print grain on the face only (+-3 levels, no shine)
    a = np.asarray(im).astype(int)
    face_mask = (a[:, :, 3] > 200) & ~(
        (a[:, :, 0] > 250) & (a[:, :, 1] > 250) & (a[:, :, 2] > 250))
    noise = rng.integers(-3, 4, a.shape[:2])
    for ch in range(3):
        a[:, :, ch] = np.where(face_mask,
                               np.clip(a[:, :, ch] + noise, 0, 255),
                               a[:, :, ch])
    return Image.fromarray(a.astype(np.uint8), 'RGBA')


def slices(im, name, cap_frac):
    im.save(os.path.join(OUT, f'{name}.png'), optimize=True)
    cap = round(im.height * cap_frac)
    for side, box in [('l', (0, 0, cap, im.height)),
                      ('r', (im.width - cap, 0, im.width, im.height))]:
        # opaque caps: their inner edge is the straight section, whose
        # vertical profile matches the centre strip exactly -> no seam,
        # and no feathered crescents that read as shine
        im.crop(box).save(os.path.join(OUT, f'{name}-{side}.png'),
                          optimize=True)
    # centre strip repeated horizontally behind caps (flat = seamless)
    cx = im.width // 2
    im.crop((cx - 2, 0, cx + 2, im.height)).save(
        os.path.join(OUT, f'{name}-mid.png'), optimize=True)
    print(name, im.size, 'cap', cap)


def main():
    assets = {}
    for name, (face, pill) in VARIANTS.items():
        assets[name] = render(face, pill)
        slices(assets[name], name, 0.66 if pill else 0.42)
    # asset sheet on sky blue, sticker asset beside for family comparison
    names = list(assets)
    sheet = Image.new('RGB', (1250, 240 * len(names) + 260), (90, 165, 230))
    sticker = Image.open(os.path.join(ROOT, 'public', 'assets', 'sticker.png'))
    sticker.thumbnail((240, 240))
    sheet.paste(sticker, (980, 10), sticker)
    for i, n in enumerate(names):
        im = assets[n].copy()
        im.thumbnail((940, 220))
        sheet.paste(im, (12, i * 240 + 10), im)
    sheet.save(os.path.join(ROOT, 'screenshots', 'button-assets-sheet.jpg'),
               quality=90)
    print('sheet saved')


if __name__ == '__main__':
    main()
