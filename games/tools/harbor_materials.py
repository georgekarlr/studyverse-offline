"""Tileable color maps for the offline harbor build. No runtime dependencies."""
from functools import lru_cache
from io import BytesIO

import numpy as np
from PIL import Image


def jpeg(rgb):
    stream = BytesIO()
    Image.fromarray(np.clip(rgb, 0, 255).astype('uint8')).save(stream, 'JPEG', quality=91)
    return stream.getvalue()


def field(size, seed):
    # Frequencies are integer multiples of the tile period on both axes.
    rng = np.random.default_rng(seed)
    u = np.fft.rfftfreq(size)[None, :] * size
    v = np.fft.fftfreq(size)[:, None] * size

    def layer(width, height):
        noise = rng.normal(size=(size, size))
        spectrum = np.exp(-((u / width)**2 + (v / height)**2))
        signal = np.fft.irfft2(np.fft.rfft2(noise) * spectrum)
        return signal / signal.std()

    return layer


@lru_cache(None)
def waves(size):
    noise = field(size, 840)
    swell = noise(5, 9)
    chop = noise(14, 79)
    ripples = noise(39, 173)
    slope = .31 * swell + .74 * chop + .62 * ripples
    shade = np.tanh(slope)[:, :, None]
    sky = np.maximum(0, slope - 1.50)[:, :, None] ** 2
    return jpeg([13, 127, 147] + shade * [14, 29, 30] + sky * [140, 125, 105]
                + noise(3, 4)[:, :, None] * [2, 9, 5])


@lru_cache(None)
def sky(size):
    noise = field(size, 26)
    y = np.linspace(0, 1, size)[:, None, None]
    cloud = noise(5, 9) + .43 * noise(11, 18) + .18 * noise(39, 58) + .1 * noise(93, 132)
    blend = np.clip(1.6 * (cloud[:, :, None] - .37), 0, .86)
    blue = [240, 249, 255] - np.power(y, .65) * [199, 108, 44]
    return jpeg(blue + blend * ([255, 252, 243] - blue))


@lru_cache(None)
def timber():
    size = 512
    noise = field(size, 247)
    # Cut along the grain, bending the growth rings around knots.
    y, x = np.mgrid[0:size, 0:size] / size
    grain = y * 77 + .35 * noise(3, 6) + .11 * noise(8, 25)
    for u, v in [(.21, .31), (.65, .82), (.73, .18)]:
        grain += 2.6 * np.exp(-(((x-u)*11)**2 + ((y-v)*27)**2))
    tone = (225 + 7 * noise(4, 12) + 6 * noise(12, 110) + 5 * noise(69, 211)
            + 7 * np.sin(grain * np.pi * 2) - 22 * np.maximum(noise(7, 159) - 1.1, 0))
    return jpeg(tone[:, :, None] * [1., .98, .96])
