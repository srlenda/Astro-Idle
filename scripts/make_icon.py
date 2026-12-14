#!/usr/bin/env python3
"""Gera os ícones do ASTRO IDLE a partir do sprite da nave (PNG puro, sem deps)."""
import zlib, struct, os

PAL = {
    'C': (70, 216, 255),   # ciano
    'c': (30, 122, 168),   # ciano escuro
    'W': (242, 247, 255),  # branco
    'w': (170, 184, 208),  # cinza claro
    'K': (13, 15, 26),     # quase preto
}

SHIP = [
    '......C......',
    '......W......',
    '.....cWc.....',
    '.....cWc.....',
    '....cCWCc....',
    '....cCWCc....',
    '...cCCWCCc...',
    '..cCWWWCCc...',
    '.cCWwKKKwWCc.',
    'cCCWWKKKWWCCc',
    'cC.WwKKKwW.Cc',
    'c..WW.C.WW..c',
    '....C...C....',
]

BASE = os.path.join(os.path.dirname(__file__), '..', 'build')
os.makedirs(BASE, exist_ok=True)

def png_rgba(path, pixels):
    h = len(pixels)
    w = len(pixels[0]) // 4  # cada pixel = 4 bytes RGBA
    raw = b''
    for row in pixels:
        raw += b'\x00' + row
    def chunk(tag, data):
        c = tag + data
        return struct.pack('>I', len(data)) + c + struct.pack('>I', zlib.crc32(c))
    ihdr = struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)
    data = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr)
            + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))
    with open(path, 'wb') as f:
        f.write(data)
    print(f'ok: {path} ({w}x{h})')

def make(size):
    """Sprite 13x13 ampliado por vizinho mais próximo, com fundo transparente e moldura."""
    n = len(SHIP)
    scale = max(1, size // (n + 1))
    px = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            sy, sx = (y - scale // 2) // scale, (x - scale // 2) // scale
            if 0 <= sx < n and 0 <= sy < n:
                col = PAL.get(SHIP[sy][sx])
                row += (bytes(col) + b'\xff') if col else b'\x00\x00\x00\x00'
            else:
                row += b'\x00\x00\x00\x00'
        px.append(bytes(row))
    return px

for s in (16, 32, 256):
    png_rgba(os.path.join(BASE, f'icon{s}.png'), make(s))

# ícone do tray (16x16) na pasta electron
os.makedirs(os.path.join(os.path.dirname(__file__), '..', 'electron'), exist_ok=True)
png_rgba(os.path.join(os.path.dirname(__file__), '..', 'electron', 'tray-icon.png'), make(16))
