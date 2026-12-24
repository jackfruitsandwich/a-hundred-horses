# /// script
# requires-python = ">=3.10"
# dependencies = ["torch", "numpy", "scipy", "pillow"]
# ///
"""paint.py: one of your pictures, painted again with 31,416 brushstrokes.

    gpu run --gpu T4 -- python paint.py mine.jpg      on one of Google's GPUs, by way of Jack's Mac
    uv run paint.py mine.jpg                     on whatever you have (CUDA, Apple silicon, or patience)

You get mine.html. Open it: your picture arrives out of noise, every stroke along a straight line.

What happens in between. A stroke is nine numbers: where (x, y), which way (angle), how long, how wide, which colour (r, g, b), how opaque.
Laid over one another in order they make an image, and every pixel of it is a smooth function of those numbers:

    I(p) = sum_i  c_i a_i(p) prod_{j above i} (1 - a_j(p))  +  linen * prod_j (1 - a_j(p))

So the distance to your picture has a gradient with respect to all 282,744 numbers, and the strokes can simply walk downhill.
Broad strokes go first, then finer ones where the picture is still wrong. Nothing here knows what a face is.
"""
import base64, io, math, os, sys, time

N, KEYS, SITE = 31416, 88, "https://jackfruitsandwich.github.io/a-hundred-horses/"
KU, KV, PAD, TILE = 8.0, 6.0, 1.45, 32                       # softness of a stroke's ends and sides, reach, tile size in pixels
LINEN = (0.80, 0.76, 0.70)
#        share of strokes, how often they cover the picture, length : width, steps downhill
LEVELS = [(0.011, 3.6, 3.0, 150), (0.075, 3.4, 3.4, 250), (0.30, 3.0, 4.0, 400), (None, 1.7, 5.5, 900)]


def paint(data: bytes, pixels: float = 1.6e6, log=print):
    """bytes of an image -> (strokes as 16 bytes each, aspect ratio)"""
    import numpy as np, torch
    from PIL import Image, ImageOps
    from scipy import ndimage as ndi

    dev = torch.device("cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu")
    log(f"painting on {torch.cuda.get_device_name(0) if dev.type == 'cuda' else dev.type}")
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    k = math.sqrt(pixels / (im.width * im.height)); W, H = round(im.width * k), round(im.height * k)
    ref = np.asarray(im.resize((W, H), Image.LANCZOS), np.float32) / 255; asp = W / H
    ty, tx = math.ceil(H / TILE), math.ceil(W / TILE); T = ty * tx
    grid = lambda f: torch.tensor(f, dtype=torch.float32, device=dev)

    # every tile knows where its pixels are (unit = picture height, origin in the middle, y down)
    yy, xx = np.mgrid[0:TILE, 0:TILE]; oy, ox = np.mgrid[0:ty, 0:tx]
    X = grid((ox.reshape(-1, 1) * TILE + xx.reshape(1, -1) + .5) / H - asp / 2); Y = grid((oy.reshape(-1, 1) * TILE + yy.reshape(1, -1) + .5) / H - .5)
    cut = lambda a: grid(np.pad(a, ((0, ty * TILE - H), (0, tx * TILE - W), (0, 0)), mode="edge").reshape(ty, TILE, tx, TILE, -1).transpose(0, 2, 1, 3, 4).reshape(T, TILE * TILE, -1).copy())
    linen, R = grid(LINEN), cut(ref)

    # look harder where there is drawing
    grey = ref @ np.array([.35, .5, .15], np.float32)
    edge = ndi.gaussian_filter(np.hypot(ndi.gaussian_filter(grey, 1, order=(0, 1)), ndi.gaussian_filter(grey, 1, order=(1, 0))), 1.5)
    edge = np.clip(edge / (np.percentile(edge, 99) + 1e-6), 0, 1); Wt = cut((1 + 2 * edge)[..., None])

    P, lim = torch.zeros((0, 9), device=dev), torch.zeros((0, 4), device=dev)

    def bins(P):
        """which strokes touch which tile, in drawing order"""
        p = P.detach().cpu().numpy(); c, s = np.cos(p[:, 2]), np.sin(p[:, 2]); hl, hw = np.exp(p[:, 3]) * PAD * H, np.exp(p[:, 4]) * PAD * H
        px, py = (p[:, 0] + asp / 2) * H, (p[:, 1] + .5) * H; ex, ey = abs(c) * hl + abs(s) * hw, abs(s) * hl + abs(c) * hw
        lo = lambda q, e, m: np.clip(np.floor((q - e) / TILE), 0, m - 1).astype(int); hi = lambda q, e, m: np.clip(np.floor((q + e) / TILE), 0, m - 1).astype(int)
        x0, x1, y0, y1 = lo(px, ex, tx), hi(px, ex, tx), lo(py, ey, ty), hi(py, ey, ty); nx = x1 - x0 + 1; n = nx * (y1 - y0 + 1)
        i = np.repeat(np.arange(len(p)), n); j = np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n); gx, gy = x0[i] + j % nx[i], y0[i] + j // nx[i]
        dx, dy = (gx + .5) * TILE - px[i], (gy + .5) * TILE - py[i]; r = TILE / 2 * (abs(c[i]) + abs(s[i]))
        ok = (abs(dx * c[i] + dy * s[i]) <= hl[i] + r) & (abs(dy * c[i] - dx * s[i]) <= hw[i] + r); i, t = i[ok], (gy * tx + gx)[ok]
        o = np.lexsort((i, t)); i, t = i[o], t[o]; cnt = np.bincount(t, minlength=T); K = max(1, min(int(cnt.max()), 384)); pos = np.arange(len(t)) - (np.cumsum(cnt) - cnt)[t]; drop = np.maximum(cnt - K, 0); keep = pos >= drop[t]
        idx = np.full((T, K), len(p)); idx[t[keep], (pos - drop[t])[keep]] = i[keep]; return torch.tensor(idx, device=dev), np.minimum(cnt, K)

    def render(P, idx, sel):
        """the formula above, for a few tiles"""
        ghost = torch.zeros((1, 9), device=dev); ghost[0, 3:5] = -5.; ghost[0, 8] = -30.
        q = torch.cat([P, ghost])[idx]; x, y, th, l, w = (q[..., i:i + 1] for i in range(5)); dx, dy = X[sel][:, None] - x, Y[sel][:, None] - y; c, s = torch.cos(th), torch.sin(th)
        u, v = (dx * c + dy * s) * torch.exp(-l), (dy * c - dx * s) * torch.exp(-w)
        a = (torch.sigmoid(q[..., 8:9]) * torch.sigmoid((1 - u.abs()) * KU) * torch.sigmoid((1 - v.abs()) * KV)).clamp(max=.995)
        t = torch.log1p(-a); total = t.sum(1, keepdim=True); weight = a * torch.exp(total - torch.cumsum(t, 1))
        return torch.einsum("bkp,bkc->bpc", weight, q[..., 5:8]) + torch.exp(total[:, 0])[..., None] * linen

    def room(K):
        """how many tiles fit in memory at once"""
        free = torch.cuda.mem_get_info()[0] * .55 if dev.type == "cuda" else 2.2e9; return max(8, min(T, int(free / (K * TILE * TILE * 60))))

    def picture():
        idx, cnt = bins(P); out = np.zeros((T, TILE * TILE, 3), np.float32); b = room(idx.shape[1])
        with torch.no_grad():
            for i in range(0, T, b): sel = torch.arange(i, min(i + b, T), device=dev); out[i:i + b] = render(P, idx[sel], sel).cpu().numpy()
        return out.reshape(ty, tx, TILE, TILE, 3).transpose(0, 2, 1, 3, 4).reshape(ty * TILE, tx * TILE, 3)[:H, :W]

    t0 = time.time(); left = N; rng = np.random.default_rng(1)
    for level, (share, cover, ratio, steps) in enumerate(LEVELS):
        n = left if share is None else int(N * share); left -= n; size = math.sqrt(cover * asp / (4 * n * ratio)); sig = max(size * H * .8, .6)
        # begin where the picture is wrong, lying along its edges
        soft = np.stack([ndi.gaussian_filter(ref[..., c], sig) for c in range(3)], -1); cur = picture() if len(P) else np.broadcast_to(np.array(LINEN, np.float32), ref.shape)
        err = (ndi.gaussian_filter(np.sqrt(((cur - soft) ** 2).sum(-1)), sig) + .004) * (1 + (1.6 * edge if level else 0)); p = (err / err.sum()).ravel()
        at = rng.choice(p.size, n, replace=n > p.size // 2, p=p); cy, cx = np.unravel_index(at, err.shape)
        gx, gy = (ndi.gaussian_filter(grey, max(.7 * sig, .8), order=o) for o in ((0, 1), (1, 0))); jxx, jyy, jxy = (ndi.gaussian_filter(q, max(1.2 * sig, 1)) for q in (gx * gx, gy * gy, gx * gy))
        coh = (np.sqrt((jxx - jyy) ** 2 + 4 * jxy ** 2) / (jxx + jyy + 1e-5))[cy, cx]; th = (.5 * np.arctan2(2 * jxy, jxx - jyy) + np.pi / 2)[cy, cx] + rng.normal(0, .75, n) * (1 - coh)
        hw = size * np.exp(rng.normal(0, .28, n)); hl = hw * ratio * np.exp(rng.normal(0, .22, n)) * (.65 + .7 * coh)
        new = np.c_[(cx + .5) / H - asp / 2, (cy + .5) / H - .5, th, np.log(hl), np.log(hw), soft[cy, cx], np.full(n, 1.73)]
        P = torch.cat([P, grid(new)]); lim = torch.cat([lim, grid(np.tile(np.log([size * ratio * .35, size * ratio * 2.4, size * .45, size * 1.9]), (n, 1)))])
        # and walk downhill
        rate = grid([.0012, .0012, .03, .025, .02, .012, .012, .012, .05]); m, v = torch.zeros_like(P), torch.zeros_like(P); order = np.zeros(0, int); loss = None
        for it in range(steps):
            if it % 20 == 0: idx, cnt = bins(P); batch = room(idx.shape[1])
            if len(order) < batch: order = np.concatenate([order, rng.permutation(T)])
            pick = np.unique(order[:batch]); order = order[batch:]; sel = torch.tensor(pick, device=dev); P.requires_grad_(True)
            d = render(P, idx[sel][:, :max(1, int(cnt[pick].max()))], sel) - R[sel]; loss = ((Wt[sel] if level > 1 else 1.) * (d.abs() + 2 * d * d)).mean(); loss.backward()
            with torch.no_grad():
                G = P.grad; hit = (G.abs().sum(1, keepdim=True) > 0).float(); P = P.detach(); m = torch.where(hit > 0, .85 * m + .15 * G, m); v = torch.where(hit > 0, .98 * v + .02 * G * G, v)
                P = P - hit * rate * min(1., 2.5 * (1 - it / steps) + .1) * m / (v.sqrt() + 1e-9)
                P[:, 3] = torch.minimum(torch.maximum(P[:, 3], lim[:, 0]), lim[:, 1]); P[:, 4] = torch.minimum(torch.maximum(P[:, 4], lim[:, 2]), lim[:, 3]); P[:, 5:8] = P[:, 5:8].clamp(0, 1); P[:, 8] = P[:, 8].clamp(.2, 4.2); P[:, 0] = P[:, 0].clamp(-asp / 2, asp / 2); P[:, 1] = P[:, 1].clamp(-.5, .5)
        log(f"  {len(P):6,} strokes   loss {loss.item():.4f}   {time.time() - t0:5.0f} s")
    psnr = -10 * math.log10(((picture() - ref) ** 2).mean()); log(f"  {psnr:.1f} dB from your picture")

    # 16 bytes a stroke; the widest strokes belong to the lowest piano keys, 357 to each
    p = P.cpu().numpy(); o = np.zeros(N, np.dtype([("xy", "<u2", 2), ("turn", "u1", 2), ("size", "u1", 2), ("rgba", "u1", 4), ("layer", "u1"), ("key", "u1"), ("w", "u1"), ("glow", "u1")]))
    R_ = max(1., asp / 2 + .05); byte = lambda v: np.clip(np.round(v), 0, 255); scale = 1 / R_                      # the format holds -1..1: wide pictures are shrunk to fit
    o["xy"] = np.clip(np.round((p[:, :2] * scale + 1) / 2 * 65535), 0, 65535); o["turn"][:, 0] = np.round((p[:, 2] + rng.integers(0, 2, N) * np.pi) % (2 * np.pi) / (2 * np.pi) * 256).astype(int) % 256; o["turn"][:, 1] = rng.integers(0, 8, N)
    o["size"] = byte((np.log2(np.exp(p[:, 3:5]) * scale) + 10) / 9 * 255); o["rgba"][:, :3] = byte(p[:, 5:8] * 255); o["rgba"][:, 3] = byte(255 / (1 + np.exp(-p[:, 8]))); o["w"] = 255
    rank = np.empty(N, int); rank[np.argsort(-(p[:, 3] + p[:, 4]), kind="stable")] = np.arange(N); o["key"] = rank // (N // KEYS)
    return o.tobytes(), asp, scale


PAGE = """<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>%(title)s</title>
<style>html,body{margin:0;height:100%%;background:#e9e4da;overflow:hidden}canvas{position:fixed;inset:0;width:100vw;height:100vh;touch-action:none}</style><canvas></canvas>
<script type="module">
import { yours } from '%(site)sjs/yours.js';
yours(document.querySelector('canvas'), '%(strokes)s', %(asp).6f, %(scale).6f);
</script>"""


def save(picture, result):
    strokes, asp, scale = result; out = os.path.splitext(os.path.basename(picture))[0]; back = os.environ.get("GPU_OUT")   # on a borrowed GPU: the folder that travels home
    if back: os.makedirs(back, exist_ok=True)
    open(os.path.join(back or "", out + ".html"), "w").write(PAGE % dict(title=out, site=SITE, strokes=base64.b64encode(strokes).decode(), asp=asp, scale=scale)); print(f"\n  {out}.html is on its way home" if back else f"\n  open {out}.html")


try:
    import modal
except ImportError:
    modal = None

if modal:
    app = modal.App("a-hundred-horses", image=modal.Image.debian_slim(python_version="3.12").pip_install("torch", "numpy", "scipy", "pillow"))

    @app.function(gpu="H100", timeout=1200)
    def horse(data: bytes):
        return paint(data)

    @app.local_entrypoint()
    def main(picture: str):
        save(picture, horse.remote(open(picture, "rb").read()))

if __name__ == "__main__":
    if len(sys.argv) != 2: sys.exit(__doc__)
    save(sys.argv[1], paint(open(sys.argv[1], "rb").read()))
