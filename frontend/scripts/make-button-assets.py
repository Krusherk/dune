#!/usr/bin/env python3
"""Turn generated blank button objects into UI button assets.

Inputs (generated, blank faces, white bg) in ../design-assets/raw-buttons/:
  black pill, lime pill, white tile, black tile.
Outputs public/assets/buttons/{variant}.png plus feathered cap slices
{variant}-l.png / {variant}-r.png — CSS layers caps over the stretched
full asset so any label width works without distortion or seams. White/pink/amber pills are recolored from
the generated black pill, preserving its gloss/shading and white sticker
border.
"""
from PIL import Image, ImageDraw, ImageFilter
import numpy as np
import os

ROOT = os.path.join(os.path.dirname(__file__), '..')
RAW = os.path.join(ROOT, '..', 'design-assets', 'raw-buttons')
OUT = os.path.join(ROOT, 'public', 'assets', 'buttons')
os.makedirs(OUT, exist_ok=True)

SOURCES = {
    'pill-black': 'media-generation-product-photo-of-one-single-bl-0-1c8713f1-0420-4733-a71a-14bb756e45b3.webp',
    'tile-black': 'media-generation-product-photo-of-one-single-bl-0-62b39e23-bd78-48e7-b9d3-899139f6a4ff.webp',
    'tile-white': 'media-generation-product-photo-of-one-single-bl-0-9540be9f-9b45-4d42-9d4c-323a4d49f80f.webp',
    'pill-lime': 'media-generation-product-photo-of-one-single-bl-0-f4805655-dc7e-4701-8a59-22ad57f4a862.webp',
}


def cutout(path):
    """Flood-fill the white background from the corners -> alpha."""
    im = Image.open(path).convert('RGB')
    m = im.copy()
    w, h = im.size
    for xy in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        ImageDraw.floodfill(m, xy, (255, 0, 255), thresh=16)
    a = np.asarray(m).astype(int)
    bg = (a[:, :, 0] > 240) & (a[:, :, 1] < 40) & (a[:, :, 2] > 240)
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    # keep only the largest opaque component (the object), fill its holes
    from scipy import ndimage
    labels, n = ndimage.label(alpha > 0)
    if n > 1:
        sizes = ndimage.sum(alpha > 0, labels, range(1, n + 1))
        alpha = np.where(labels == (np.argmax(sizes) + 1), 255, 0).astype(np.uint8)
    alpha = np.where(ndimage.binary_fill_holes(alpha > 0), 255, 0).astype(np.uint8)
    # tighten the ragged shadow edge, then feather 1px
    alpha = np.clip((alpha.astype(int) - 70) * 2.4, 0, 255).astype(np.uint8)
    out = im.convert('RGBA')
    out.putalpha(Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(1.0)))
    # crop to the object's own bbox (dark/saturated pixels) + pad for the
    # white sticker border and shadow
    rgb = np.asarray(im).astype(int)
    lum = rgb.mean(axis=2)
    sat = rgb.max(axis=2) - rgb.min(axis=2)
    ys, xs = np.where((lum < 242) | (sat > 40))
    pad = 30
    bbox = (max(0, xs.min() - pad), max(0, ys.min() - pad),
            min(w, xs.max() + pad), min(h, ys.max() + pad))
    return out.crop(bbox)


def normalize(im, target_h=400):
    """Scale so object height is uniform across variants; pad canvas."""
    scale = target_h / im.height
    im = im.resize((round(im.width * scale), target_h), Image.LANCZOS)
    canvas = Image.new('RGBA', (im.width + 24, target_h + 44), (0, 0, 0, 0))
    canvas.alpha_composite(im, (12, 8))
    return canvas


def recolor_face(im, base, gloss_white=0.22):
    """Recolor the dark face of the black pill, keep border/shadow/gloss."""
    a = np.asarray(im).astype(float)
    lum = a[:, :, :3].mean(axis=2)
    # face mask: 1 where dark, fading out into the white border
    mask = np.clip((232 - lum) / 42, 0, 1)
    mask = mask * (a[:, :, 3] / 255)
    shade = 0.74 + 0.52 * np.sqrt(np.clip(lum, 0, 255) / 255)
    out = a.copy()
    for ch in range(3):
        colored = base[ch] * shade + lum * gloss_white
        out[:, :, ch] = a[:, :, ch] * (1 - mask) + np.clip(colored, 0, 255) * mask
    return Image.fromarray(out.astype(np.uint8), 'RGBA')


def white_face(im):
    a = np.asarray(im).astype(float)
    lum = a[:, :, :3].mean(axis=2)
    mask = np.clip((232 - lum) / 42, 0, 1) * (a[:, :, 3] / 255)
    v = 224 + 31 * np.sqrt(np.clip(lum, 0, 255) / 255)
    out = a.copy()
    for ch, tint in enumerate((-7, -3, 1)):
        colored = np.clip(v + tint, 0, 255)
        out[:, :, ch] = a[:, :, ch] * (1 - mask) + colored * mask
    return Image.fromarray(out.astype(np.uint8), 'RGBA')


def slices(im, name, cap_frac):
    """Save full asset + feathered cap slices at retina height 222px.

    CSS layers: left cap slice, right cap slice, and the full asset
    stretched underneath the middle. Cap inner edges feather to
    transparent so they blend over the stretched middle with no seam
    at any label width.
    """
    h = 222
    im = im.resize((round(im.width * h / im.height), h), Image.LANCZOS)
    im.save(os.path.join(OUT, f'{name}.png'), optimize=True)
    cap = round(h * cap_frac)
    for side, box in [('l', (0, 0, cap, h)), ('r', (im.width - cap, 0, im.width, h))]:
        piece = np.asarray(im.crop(box)).astype(float)
        fade = round(cap * 0.55)
        ramp = np.ones(cap)
        ramp[-fade:] = np.linspace(1, 0, fade)
        if side == 'r':
            ramp = ramp[::-1]
        piece[:, :, 3] *= ramp[None, :]
        Image.fromarray(piece.astype(np.uint8), 'RGBA').save(
            os.path.join(OUT, f'{name}-{side}.png'), optimize=True)
    print(name, 'full', im.size, 'cap', cap)


def main():
    assets = {}
    for name, fn in SOURCES.items():
        assets[name] = normalize(cutout(os.path.join(RAW, fn)))
        print(name, assets[name].size)
    assets['pill-white'] = white_face(assets['pill-black'])
    assets['pill-pink'] = recolor_face(assets['pill-black'], (255, 122, 178))
    assets['pill-amber'] = recolor_face(assets['pill-black'], (247, 166, 24))
    for name, im in assets.items():
        slices(im, name, cap_frac=0.66 if name.startswith('pill') else 0.42)
    # preview sheet on sky blue (not shipped in public/)
    names = list(assets)
    sheet = Image.new('RGB', (1150, 225 * len(names)), (90, 165, 230))
    for i, n in enumerate(names):
        im = assets[n].copy()
        im.thumbnail((1120, 210))
        sheet.paste(im, (12, i * 225 + 6), im)
    sheet.save(os.path.join(ROOT, 'screenshots', 'button-assets-sheet.jpg'), quality=90)
    print('sheet saved')


if __name__ == '__main__':
    main()
