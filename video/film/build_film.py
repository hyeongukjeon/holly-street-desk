"""Builds the HyperFrames project for the Holly Street Desk demo film.

python build_film.py   ->  film/hf/index.html + film/hf/assets/*
Inputs: render/lidar.mp4 (+ lidar_anchors.json), out/rec/<take>/<take>.mp4 (+ mouse.json),
film/audio/<scene>.wav + durations.json, film/assets_src (music, sfx), fonts from node_modules.
Everything visible is a function of timeline time (HyperFrames contract): no timers, no randomness.
"""
import json, math, shutil, subprocess, wave
from pathlib import Path
import numpy as np

V = Path(__file__).resolve().parent.parent          # video/
HF = V / 'film' / 'hf'
A = HF / 'assets'
REC = V / 'out' / 'rec'
FPS = 30
W, H = 1920, 1080

def probe(p):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(p)], capture_output=True, text=True).stdout.strip())

# ---------------- assets ----------------
(A / 'video').mkdir(parents=True, exist_ok=True)
(A / 'audio').mkdir(parents=True, exist_ok=True)
(A / 'fonts').mkdir(parents=True, exist_ok=True)
shutil.copy(V / 'render' / 'lidar.mp4', A / 'video' / 'lidar.mp4')
TAKES = ['portal', 'triage', 'duplicate', 'dash_intro', 'dash_approve', 'dash_patterns', 'rovo_fix', 'rovo_after', 'confluence']
recdur, mouse = {}, {}
for t in TAKES:
    shutil.copy(REC / t / f'{t}.mp4', A / 'video' / f'{t}.mp4')
    recdur[t] = probe(A / 'video' / f'{t}.mp4')
    mouse[t] = json.loads((REC / t / 'mouse.json').read_text(encoding='utf-8'))
nm = V / 'node_modules'
shutil.copy(nm / '@fontsource/share-tech-mono/files/share-tech-mono-latin-400-normal.woff2', A / 'fonts' / 'mono.woff2')
shutil.copy(nm / '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2', A / 'fonts' / 'geist.woff2')
gsap_src = next((p for p in [nm / 'gsap/dist/gsap.min.js', nm / 'hyperframes/node_modules/gsap/dist/gsap.min.js'] if p.exists()), None)
if gsap_src is None:
    found = list(nm.rglob('gsap.min.js'))
    gsap_src = found[0] if found else None
if gsap_src:
    shutil.copy(gsap_src, A / 'gsap.min.js')
durs = json.loads((V / 'film' / 'audio' / 'durations.json').read_text(encoding='utf-8'))
for sid in durs:
    shutil.copy(V / 'film' / 'audio' / f'{sid}.wav', A / 'audio' / f'{sid}.wav')
anchors = json.loads((V / 'render' / 'lidar_anchors.json').read_text(encoding='utf-8'))['frames']
view = json.loads((V / 'blender-data' / 'view.json').read_text(encoding='utf-8'))

# ---------------- timing ----------------
ORDER = [('s01_scan', 1.4, 0.6), ('s02_order', 0.3, 0.9), ('s03_groningen', 0.5, 1.1), ('s04_title', 0.5, 1.3),
         ('s05_intake', 0.4, 0.6), ('s06_dupe', 0.3, 0.9), ('s07_patterns', 0.4, 0.6), ('s08_honest', 0.3, 0.9),
         ('s08b_confluence', 0.4, 0.8), ('s09_beams', 0.5, 0.9), ('s10_approve', 0.3, 0.9), ('s11_rovo', 0.4, 0.7),
         ('s12_after', 0.3, 1.1), ('s13_mcp', 0.5, 1.0), ('s14_close', 0.5, 4.2)]
T = {}
t = 0.0
for sid, pre, post in ORDER:
    win0 = t
    start = t + pre
    end = start + durs[sid]['duration'] + post
    T[sid] = {'win0': win0, 'say': start, 'win1': end, 'cues': [(start + a, start + b, txt) for a, b, txt in durs[sid]['cues']]}
    t = end
TOTAL = round(t, 2)
def win(*ids):
    return T[ids[0]]['win0'], T[ids[-1]]['win1']

# ---------------- clip + overlay builders ----------------
html, js = [], []
uid = [0]
def nid(p):
    uid[0] += 1
    return f'{p}{uid[0]}'

def ease_io(u):
    return 2 * u * u if u < 0.5 else 1 - (-2 * u + 2) ** 2 / 2

def bg_video(src, start, dur, media=0.0, rate=1.0, z=1, dim=0.0, cls=''):
    vid = nid('v')
    html.append(f'<video id="{vid}" class="clip bgv {cls}" src="assets/video/{src}" muted playsinline data-start="{start:.3f}" data-duration="{dur:.3f}" '
                f'data-media-start="{media:.3f}" data-playback-rate="{rate}" data-track-index="0" style="z-index:{z}"></video>')
    if dim:
        did = nid('dim')
        html.append(f'<div id="{did}" class="clip dim" data-start="{start:.3f}" data-duration="{dur:.3f}" data-track-index="1" style="z-index:{z + 1};opacity:{dim}"></div>')
    return vid

def rec_video(take, start, dur, media, rate, zoom=None, z=2, cursor=True, instant=False):
    """A screen recording with an optional punch-in (scale s toward focus fx,fy over 0.9 s) and a drawn cursor."""
    vid = bg_video(f'{take}.mp4', start, dur, media, rate, z=z, cls='rec')
    s1, fx, fy = zoom if zoom else (1.0, W / 2, H / 2)
    tx1, ty1 = W / 2 - fx * s1, H / 2 - fy * s1
    # keep the frame covered
    tx1 = min(0, max(W - W * s1, tx1)); ty1 = min(0, max(H - H * s1, ty1))
    zin = 0.9
    if instant:
        zin = 0.001
        js.append(f'tl.set("#{vid}", {{scale:{s1},x:{tx1:.1f},y:{ty1:.1f}}}, {start:.3f});')
    else:
        js.append(f'tl.fromTo("#{vid}", {{scale:1,x:0,y:0}}, {{scale:{s1},x:{tx1:.1f},y:{ty1:.1f},duration:{zin},ease:"power2.inOut"}}, {start + 0.15:.3f});')
    def xf(tt, px, py):
        u = 1.0 if instant else min(max((tt - start - 0.15) / zin, 0), 1)
        e = ease_io(u)
        s = 1 + (s1 - 1) * e; tx = tx1 * e; ty = ty1 * e
        return px * s + tx, py * s + ty, s
    if cursor:
        m = mouse[take]
        off = m['offset']
        pts = m['points']
        cid = nid('cur')
        html.append(f'<div id="{cid}" class="clip cursor" data-start="{start:.3f}" data-duration="{dur:.3f}" data-track-index="3" style="z-index:{z + 5}">'
                    f'<svg viewBox="0 0 24 24" width="30" height="30"><path d="M3 2 L3 19 L8 14.5 L11.5 22 L14.5 20.6 L11 13.2 L17.5 13.2 Z" fill="#fff" stroke="#0b1020" stroke-width="1.4" stroke-linejoin="round"/></svg></div>')
        # sample at 15 fps for smooth motion
        frames, last = [], None
        steps = int(dur * 15)
        for i in range(steps + 1):
            tt = start + i / 15
            rt = media + (tt - start) * rate + off  # time in mouse log
            # nearest previous mouse point
            px, py = pts[0][1], pts[0][2]
            for p in pts:
                if p[0] <= rt:
                    px, py = p[1], p[2]
                else:
                    break
            x, y, _ = xf(tt, px, py)
            frames.append((tt, x, y))
        js.append(f'tl.set("#{cid}", {{x:{frames[0][1]:.1f},y:{frames[0][2]:.1f}}}, {start:.3f});')
        for (ta, xa, ya), (tb, xb, yb) in zip(frames, frames[1:]):
            if abs(xa - xb) > 0.3 or abs(ya - yb) > 0.3:
                js.append(f'tl.to("#{cid}", {{x:{xb:.1f},y:{yb:.1f},duration:{tb - ta:.3f},ease:"none"}}, {ta:.3f});')
        # click ripples
        for p in pts:
            if p[3]:
                tt = start + (p[0] - off - media) / rate
                if start <= tt < start + dur - 0.3:
                    x, y, _ = xf(tt, p[1], p[2])
                    rid = nid('rip')
                    html.append(f'<div id="{rid}" class="clip ripple" data-start="{tt:.3f}" data-duration="0.6" data-track-index="4" style="z-index:{z + 4};left:{x - 26:.0f}px;top:{y - 26:.0f}px"></div>')
                    js.append(f'tl.fromTo("#{rid}", {{scale:0.3,opacity:0.95}}, {{scale:1.6,opacity:0,duration:0.55,ease:"power2.out"}}, {tt:.3f});')
    return vid, xf

def typed(text, start, x, y, cls='type', z=20, cps=34, dur=None, anchor='left', caret=True, sfx=True):
    """Typewriter text: characters appear one by one; returns end time. Adds a typing-click track."""
    eid = nid('tw')
    end = start + len(text) / cps
    d = dur if dur else (end - start + 3.0)
    spans = ''.join(f'<span id="{eid}c{i}" class="ch">{"&nbsp;" if c == " " else c.replace("&", "&amp;").replace("<", "&lt;")}</span>' for i, c in enumerate(text))
    car = f'<span id="{eid}k" class="caret">&#9612;</span>' if caret else ''
    style = f'left:{x}px;top:{y}px' if anchor == 'left' else f'left:0;right:0;top:{y}px;text-align:center'
    html.append(f'<div id="{eid}" class="clip {cls}" data-start="{start:.3f}" data-duration="{d:.3f}" data-track-index="5" style="z-index:{z};{style}">{spans}{car}</div>')
    for i in range(len(text)):
        js.append(f'tl.set("#{eid}c{i}", {{opacity:1}}, {start + i / cps:.3f});')
    if caret:
        # blink while visible (finite, deterministic)
        k = 0.0
        while k < d - 0.2:
            js.append(f'tl.set("#{eid}k", {{opacity:{0 if int(k / 0.45) % 2 else 1}}}, {start + k:.3f});')
            k += 0.45
    if sfx:
        typing_track(text, start, cps)
    return end

SFX = []  # (start, path)
def typing_track(text, start, cps):
    sr = 44100
    n = int((len(text) / cps + 0.3) * sr)
    buf = np.zeros(n, np.float32)
    rng = np.random.default_rng(len(text) * 7 + int(start * 10))
    for i, c in enumerate(text):
        if c == ' ':
            continue
        p = int(i / cps * sr)
        L = int(0.018 * sr)
        click = rng.normal(0, 1, L).astype(np.float32) * np.exp(-np.linspace(0, 9, L)).astype(np.float32)
        click = np.diff(np.concatenate([[0], click])).astype(np.float32)  # high-pass-ish
        g = 0.16 * rng.uniform(0.7, 1.0)
        buf[p:p + L] += click[: max(0, min(L, n - p))] * g
    path = A / 'audio' / f'type_{len(SFX):03d}.wav'
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((np.clip(buf, -1, 1) * 32767).astype(np.int16).tobytes())
    SFX.append((start, path.name, n / sr))

def card(start, dur, x, y, eyebrow, title, rows=(), accent='cyan', w=520, z=24):
    cid = nid('card')
    rows_html = ''.join(f'<div class="crow"><span>{a}</span><b class="{c}">{b}</b></div>' for a, b, c in rows)
    html.append(f'<div id="{cid}" class="clip card {accent}" data-start="{start:.3f}" data-duration="{dur:.3f}" data-track-index="6" '
                f'style="z-index:{z};left:{x}px;top:{y}px;width:{w}px"><div class="eyebrow">{eyebrow}</div><div class="ctitle">{title}</div>{rows_html}</div>')
    js.append(f'tl.fromTo("#{cid}", {{opacity:0,y:18,filter:"blur(6px)"}}, {{opacity:1,y:0,filter:"blur(0px)",duration:0.5,ease:"power3.out"}}, {start + 0.02:.3f});')
    js.append(f'tl.to("#{cid}", {{opacity:0,y:-10,duration:0.35,ease:"power2.in"}}, {start + dur - 0.4:.3f});')
    return cid

def tag(start, dur, x, y, text, accent='cyan', z=26):
    tid = nid('tag')
    html.append(f'<div id="{tid}" class="clip tag {accent}" data-start="{start:.3f}" data-duration="{dur:.3f}" data-track-index="7" style="z-index:{z};left:{x}px;top:{y}px">{text}</div>')
    js.append(f'tl.fromTo("#{tid}", {{opacity:0,x:-8}}, {{opacity:1,x:0,duration:0.35,ease:"power2.out"}}, {start + 0.02:.3f});')
    js.append(f'tl.to("#{tid}", {{opacity:0,duration:0.3}}, {start + dur - 0.32:.3f});')
    return tid

def captions(sid, z=30):
    for a, b, txt in T[sid]['cues']:
        cid = nid('cap')
        html.append(f'<div id="{cid}" class="clip caption" data-start="{a:.3f}" data-duration="{max(b - a + 0.25, 0.6):.3f}" data-track-index="8" style="z-index:{z}"><span>{txt}</span></div>')
        js.append(f'tl.fromTo("#{cid} span", {{opacity:0,y:8}}, {{opacity:1,y:0,duration:0.25,ease:"power2.out"}}, {a:.3f});')

def flash(at, z=40):
    fid = nid('fl')
    html.append(f'<div id="{fid}" class="clip flash" data-start="{at - 0.12:.3f}" data-duration="0.5" data-track-index="9" style="z-index:{z}"></div>')
    js.append(f'tl.fromTo("#{fid}", {{opacity:0}}, {{opacity:0.55,duration:0.1,ease:"power1.in"}}, {at - 0.12:.3f});')
    js.append(f'tl.to("#{fid}", {{opacity:0,duration:0.35,ease:"power2.out"}}, {at - 0.02:.3f});')

def hud_corners(start, dur, tl_text, tr_text, z=22):
    tag(start, dur, 64, 52, tl_text, 'ghost', z)
    rid = nid('hudr')
    html.append(f'<div id="{rid}" class="clip tag ghost" data-start="{start:.3f}" data-duration="{dur:.3f}" data-track-index="7" style="z-index:{z};right:64px;top:52px">{tr_text}</div>')
    js.append(f'tl.fromTo("#{rid}", {{opacity:0}}, {{opacity:1,duration:0.5}}, {start + 0.1:.3f});')
    js.append(f'tl.to("#{rid}", {{opacity:0,duration:0.3}}, {start + dur - 0.32:.3f});')

def frame_brackets(start, dur, z=21):
    bid = nid('br')
    html.append(f'<div id="{bid}" class="clip brackets" data-start="{start:.3f}" data-duration="{dur:.3f}" data-track-index="10" style="z-index:{z}"><i></i><i></i><i></i><i></i></div>')
    js.append(f'tl.fromTo("#{bid}", {{opacity:0,scale:1.04}}, {{opacity:1,scale:1,duration:0.6,ease:"power2.out"}}, {start:.3f});')

# ---------------- the film ----------------
# A. LiDAR scan + hook (s01, s02)
a0, a1 = win('s01_scan', 's02_order')
bg_video('lidar.mp4', a0, a1 - a0, 0.0, 1.0)
hud_corners(a0 + 0.4, a1 - a0 - 0.4, 'LIDAR SCAN // SEONGSU-DONG, SEOUL', '37.5437&deg;N &nbsp;127.0556&deg;E')
frame_brackets(a0, a1 - a0)
rid = nid('scan')
html.append(f'<div id="{rid}" class="clip tag ghost" data-start="{a0 + 0.6:.3f}" data-duration="{a1 - a0 - 0.9:.3f}" data-track-index="7" style="z-index:22;left:64px;bottom:58px">SCAN RADIUS <b id="{rid}n">0</b> m &nbsp;// 531 BUILDINGS &nbsp;// 150 STREET ASSETS &nbsp;// 400 REPORTS (SIMULATED)</div>')
js.append(f'var sr={{v:0}}; tl.fromTo(sr, {{v:0}}, {{v:650, duration:{min(a1 - a0 - 1, 9):.2f}, ease:"power1.out", onUpdate:function(){{document.getElementById("{rid}n").textContent=Math.round(sr.v)}}}}, {a0 + 0.6:.3f});')
y = 760
for i, (s, e, txt) in enumerate(T['s01_scan']['cues'] + T['s02_order']['cues']):
    pass
lines1 = [c[2] for c in T['s01_scan']['cues']]
lines2 = [c[2] for c in T['s02_order']['cues']]
# s01: first sentence on line 1, fragments on line 2
c = T['s01_scan']['cues']
typed(c[0][2], c[0][0], 0, 800, 'type center', dur=T['s01_scan']['win1'] - c[0][0], anchor='center', cps=30)
frag = '  '.join(x[2] for x in c[1:])
typed(frag, c[1][0], 0, 858, 'type center dimtxt', dur=T['s01_scan']['win1'] - c[1][0], anchor='center', cps=36, caret=False)
c = T['s02_order']['cues']
typed(c[0][2], c[0][0], 0, 800, 'type center', dur=T['s02_order']['win1'] - c[0][0], anchor='center', cps=34)
typed(c[1][2], c[1][0], 0, 858, 'type center accent', dur=T['s02_order']['win1'] - c[1][0], anchor='center', cps=30, caret=False)

# B. Groningen (s03)
b0, b1 = win('s03_groningen')
flash(b0)
bg_video('lidar.mp4', b0, b1 - b0, 12.8, 0.62, dim=0.62)
hud_corners(b0 + 0.2, b1 - b0 - 0.2, 'FIELD EXPERIMENT // GRONINGEN, NL', 'KEIZER, LINDENBERG &amp; STEG // SCIENCE 2008')
gid = nid('gron')
html.append(f'''<div id="{gid}" class="clip gron" data-start="{b0 + 0.3:.3f}" data-duration="{b1 - b0 - 0.5:.3f}" data-track-index="6" style="z-index:24">
  <div class="gcol"><div class="glabel">Clean alley</div><div class="gbar"><i id="{gid}a"></i></div><div class="gnum" id="{gid}an">0%</div></div>
  <div class="gcol"><div class="glabel">Alley with graffiti</div><div class="gbar"><i id="{gid}b" class="rose"></i></div><div class="gnum rose" id="{gid}bn">0%</div></div>
  <div class="gcap">of people littered a flyer</div></div>''')
js.append(f'tl.fromTo("#{gid}", {{opacity:0,y:20}}, {{opacity:1,y:0,duration:0.6,ease:"power3.out"}}, {b0 + 0.3:.3f});')
js.append(f'tl.fromTo("#{gid}a", {{scaleY:0}}, {{scaleY:0.33,duration:1.2,ease:"power3.out"}}, {b0 + 1.2:.3f});')
js.append(f'tl.fromTo("#{gid}b", {{scaleY:0}}, {{scaleY:0.69,duration:1.4,ease:"power3.out"}}, {b0 + 2.2:.3f});')
js.append(f'var ga={{v:0}},gb={{v:0}}; tl.fromTo(ga,{{v:0}},{{v:33,duration:1.2,ease:"power3.out",onUpdate:function(){{document.getElementById("{gid}an").textContent=Math.round(ga.v)+"%"}}}},{b0 + 1.2:.3f}); tl.fromTo(gb,{{v:0}},{{v:69,duration:1.4,ease:"power3.out",onUpdate:function(){{document.getElementById("{gid}bn").textContent=Math.round(gb.v)+"%"}}}},{b0 + 2.2:.3f});')
js.append(f'tl.to("#{gid}", {{opacity:0,duration:0.4}}, {b1 - 0.6:.3f});')
c = T['s03_groningen']['cues']
typed(c[-1][2], c[-1][0], 0, 880, 'type center accent', dur=b1 - c[-1][0], anchor='center', cps=30)

# C. Title (s04)
c0, c1 = win('s04_title')
flash(c0)
bg_video('dash_intro.mp4', c0, c1 - c0, 6.2, 0.9, dim=0.55, cls='blur')
frame_brackets(c0, c1 - c0)
typed('HOLLY STREET DESK', c0 + 0.5, 0, 360, 'title center', dur=c1 - c0 - 0.6, anchor='center', cps=18)
typed('Reads street reports the way urban researchers read streets.', c0 + 1.8, 0, 470, 'type center dimtxt', dur=c1 - c0 - 1.9, anchor='center', cps=40, caret=False)
chips = ['JIRA SERVICE MANAGEMENT', 'JIRA ASSETS', 'CONFLUENCE', 'ROVO AGENT', 'MCP', 'RUNS ON ATLASSIAN']
rowid = nid('chips')
html.append(f'<div id="{rowid}" class="clip chiprow" data-start="{c0 + 2.9:.3f}" data-duration="{c1 - c0 - 3.1:.3f}" data-track-index="7" style="z-index:26">'
            + ''.join(f'<span id="{rowid}i{i}" class="tag chip">{ch}</span>' for i, ch in enumerate(chips)) + '</div>')
for i in range(len(chips)):
    js.append(f'tl.fromTo("#{rowid}i{i}", {{opacity:0,y:10}}, {{opacity:1,y:0,duration:0.35,ease:"power2.out"}}, {c0 + 3.0 + i * 0.18:.3f});')
js.append(f'tl.to("#{rowid}", {{opacity:0,duration:0.3}}, {c1 - 0.5:.3f});')

# D. Intake (s05): portal then triage
d0, d1 = win('s05_intake')
flash(d0)
split = d0 + 7.6
rec_video('portal', d0, split - d0, 0.9, 1.85, zoom=(1.32, 960, 560))
rec_video('triage', split, d1 - split, 0.4, 0.95, zoom=(1.75, 560, 470))
tag(d0 + 0.6, split - d0 - 0.6, 64, 52, 'CITIZEN REPORT // JSM PORTAL', 'chip')
card(split + 0.9, d1 - split - 0.9, 1250, 230, 'HOLLY TRIAGE // 10 S AFTER FILING', 'Located from the sticker',
     [('Block', 'C-6 &middot; Achasan-ro', 'cy'), ('Asset', 'BEN-C6-01', 'cy'), ('Jira Assets', 'HSD-4801', 'cy'), ('Routed to', 'Central crew', 'mint')], 'cyan', 560)
captions('s05_intake')

# E. Duplicate (s06)
e0, e1 = win('s06_dupe')
rec_video('duplicate', e0, e1 - e0, 0.4, 0.9, zoom=(1.8, 600, 600))
card(e0 + 1.0, e1 - e0 - 1.0, 1250, 250, 'SECOND REPORT // SAME BENCH', 'Linked, not re-sent',
     [('Rule', 'same asset + problem, 7 days', 'cy'), ('Linked to', 'STREET-46', 'rose'), ('Reporter', 'told it is in hand', 'mint')], 'rose', 560)
captions('s06_dupe')

# F. Patterns (s07): LiDAR aerial with stats, then the app's pattern radar
f0, f1 = win('s07_patterns')
flash(f0)
fsplit = f0 + 7.2
bg_video('lidar.mp4', f0, fsplit - f0, 3.0, 1.0)
hud_corners(f0 + 0.2, fsplit - f0 - 0.3, 'PATTERN RADAR // WEEKLY RUN', '400 SIMULATED REPORTS // 6 MONTHS')
card(f0 + 0.8, fsplit - f0 - 0.9, 120, 600, 'DISORDER SPREADS // KEIZER 2008', '<span class="big rose">8&times;</span> more litter',
     [('Graffiti left up 5+ days', '3.9 litter reports / 14 d', 'rose'), ('Cleaned within 2 days', '0.5', 'cy'), ('Episodes', '15 vs 27, p &lt; 0.001', 'dim')], 'rose', 560)
card(f0 + 2.6, fsplit - f0 - 2.7, 1240, 600, 'CARE IS NOTICED // BRANAS 2018', '<span class="big mint">&minus;59%</span> reports',
     [('After cleanup + planting', '3 blocks', 'mint'), ('Other blocks, same weeks', '&minus;5%', 'dim')], 'mint', 560)
rec_video('dash_patterns', fsplit, f1 - fsplit, 0.8, 1.0, zoom=(1.2, 1100, 470))
captions('s07_patterns')

# G. Honest (s08): zoom to the shade card
g0, g1 = win('s08_honest')
rec_video('dash_patterns', g0, g1 - g0, 9.0, 1.0, zoom=(1.85, 1520, 700))
card(g0 + 1.0, g1 - g0 - 1.0, 110, 180, 'SHADE AND SEATING // WHYTE 1980', 'Not enough data yet',
     [('No-shade plazas', '1', 'amber'), ('Used for ranking', 'no', 'amber'), ('Every result shows', 'sample size + source', 'cy')], 'amber', 560)
captions('s08_honest')

# G2. Confluence (s08b): the page Holly writes
q0, q1 = win('s08b_confluence')
flash(q0)
qsplit = q0 + 3.9
rec_video('confluence', q0, qsplit - q0, 2.4, 1.0, zoom=(1.12, 1113, 520), cursor=False)
rec_video('confluence', qsplit, q1 - qsplit, 14.0, 1.9, zoom=(1.12, 1113, 520), cursor=False, instant=True)
tag(q0 + 0.5, q1 - q0 - 0.6, 64, 52, 'CONFLUENCE // WRITTEN BY THE APP', 'chip')
card(q0 + 1.2, q1 - q0 - 1.3, 40, 250, 'URBAN PATTERNS // AUTO-PUBLISHED WEEKLY', 'Every claim, with its receipts',
     [('Hypothesis', 'what the research says', 'cy'), ('Source', 'paper + year', 'cy'), ('How we check', 'test + sample size', 'cy'), ('Limits', 'said out loud', 'amber')], 'cyan', 470)
captions('s08b_confluence')

# H. Beams (s09): street-level LiDAR with rank tags pinned to the light columns
h0, h1 = win('s09_beams')
flash(h0)
hmedia, hrate = 9.6, 0.9
bg_video('lidar.mp4', h0, h1 - h0, hmedia, hrate)
hud_corners(h0 + 0.2, h1 - h0 - 0.3, "FIX ORDER // WEEK OF 14 DEC", 'SEVERITY + SPREAD RISK + WAITING TIME')
items = view['order']['items']
labels = {}
for it in items:
    if it['block'] not in labels:
        labels[it['block']] = (len(labels) + 1, f"{it['action'].upper()} &middot; {int(round(it['daysOpen']))} DAYS")
    if len(labels) == 4:
        break
for code, (rank, txt) in labels.items():
    key = f'beam_{code}'
    pid = nid('pin')
    html.append(f'<div id="{pid}" class="clip pin" data-start="{h0:.3f}" data-duration="{h1 - h0:.3f}" data-track-index="11" style="z-index:25"><div class="pdot"></div><div class="pline"></div>'
                f'<div class="plabel"><b>#{rank} {code}</b><span>{txt}</span></div></div>')
    first = True
    seen = False
    prev = None
    for k in range(0, int((h1 - h0) * 10) + 1):
        tt = h0 + k / 10
        fr = int(round((hmedia + (tt - h0) * hrate) * FPS)) + 1
        fr = min(max(fr, 1), 600)
        x, y, vis = anchors[str(fr)][key]
        rising = fr >= 330 + (rank - 1) * 10
        op = 1 if (vis and rising and 40 < x < W - 300 and 40 < y < H - 120) else 0
        if first:
            js.append(f'tl.set("#{pid}", {{x:{x:.1f},y:{y:.1f},opacity:{op}}}, {tt:.3f});'); first = False
        else:
            js.append(f'tl.to("#{pid}", {{x:{x:.1f},y:{y:.1f},opacity:{op},duration:0.1,ease:"none"}}, {tt - 0.1:.3f});')
captions('s09_beams')

# I. Approve (s10)
i0, i1 = win('s10_approve')
flash(i0)
ia = i0 + 3.6
ib = ia + 2.4
rec_video('dash_approve', i0, ia - i0, 3.4, 1.0, zoom=(1.45, 1560, 640))
rec_video('dash_approve', ia, ib - ia, 9.6, 1.0, zoom=(1.45, 1560, 640), instant=True)
rec_video('dash_approve', ib, i1 - ib, recdur['dash_approve'] - 5.2, 1.0, zoom=(1.45, 1560, 640), instant=True)
tag(i0 + 1.7, ia - i0 - 1.5, 64, 52, 'TEAM LEAD SWITCHES ONE ITEM OFF', 'amber')
tag(ia + 0.1, ib - ia - 0.1, 64, 52, 'APPROVE WITHOUT 1 &amp; SEND ROUTES', 'chip')
tag(ib + 0.3, i1 - ib - 0.3, 64, 52, 'CREW ROUTES CREATED IN JIRA // SKIPPED ITEM LEFT OUT', 'mint')
captions('s10_approve')

# J. Rovo (s11)
j0, j1 = win('s11_rovo')
flash(j0)
jsplit = j0 + 3.6
rec_video('rovo_fix', j0, jsplit - j0, 0.6, 1.7, zoom=(1.55, 1650, 700))
rec_video('rovo_fix', jsplit, j1 - jsplit, recdur['rovo_fix'] - 7.5, 1.0, zoom=(1.6, 1650, 520))
tag(j0 + 0.5, j1 - j0 - 0.6, 64, 52, 'ROVO AGENT // HOLLY', 'chip')
card(jsplit + 0.6, j1 - jsplit - 0.6, 110, 260, 'WHERE THE NUMBERS COME FROM', 'Computed by code',
     [('get-fix-order', 'ranked list + reasons', 'cy'), ('get-pattern-results', 'verdicts + sample sizes', 'cy'), ('Rovo', 'explains, never invents', 'mint')], 'cyan', 560)
captions('s11_rovo')

# K. Before / after (s12)
k0, k1 = win('s12_after')
ksplit = k0 + 3.0
rec_video('rovo_after', k0, ksplit - k0, 0.6, 1.8, zoom=(1.55, 1650, 700))
rec_video('rovo_after', ksplit, k1 - ksplit, recdur['rovo_after'] - 8.0, 1.0, zoom=(1.75, 1640, 400))
card(ksplit + 0.6, k1 - ksplit - 0.6, 110, 300, 'BEFORE / AFTER // BLOCK C-5', '<span class="big mint">4 &rarr; 2</span> reports',
     [('Window', '14 days each side', 'cy'), ('Claim', 'observational, not proof', 'amber')], 'mint', 560)
captions('s12_after')

# L. MCP (s13): a real Claude Code session calling Holly's tools through mcp.atlassian.com
l0, l1 = win('s13_mcp')
flash(l0)
bg_video('lidar.mp4', l0, l1 - l0, 0.5, 0.8, dim=0.6, cls='blur')
frame_brackets(l0, l1 - l0)
tr_path = V / 'film' / 'mcp_transcript.json'
if tr_path.exists():
    tr = json.loads(tr_path.read_text(encoding='utf-8'))
    tid = nid('term')
    lines_html, tl_js = [], []
    t_cur = T['s13_mcp']['say'] + 0.2
    for i, ln in enumerate(tr['lines']):
        lid = f'{tid}l{i}'
        kind, text = ln['kind'], ln['text']
        if kind == 'user':
            spans = ''.join(f'<span id="{lid}c{k}" style="opacity:0">{"&nbsp;" if ch == " " else ch.replace("&", "&amp;").replace("<", "&lt;")}</span>' for k, ch in enumerate(text))
            lines_html.append(f'<div id="{lid}" class="ln user"><b>&gt; </b>{spans}</div>')
            tl_js.append(f'tl.set("#{lid}", {{opacity:1}}, {t_cur:.3f});')
            for k in range(len(text)):
                tl_js.append(f'tl.set("#{lid}c{k}", {{opacity:1}}, {t_cur + 0.1 + k / 32:.3f});')
            typing_track(text, t_cur + 0.1, 32)
            t_cur += 0.1 + len(text) / 32 + 0.5
        else:
            body = ln.get('html') or text.replace('&', '&amp;').replace('<', '&lt;')
            lines_html.append(f'<div id="{lid}" class="ln {kind}">{body}</div>')
            tl_js.append(f'tl.fromTo("#{lid}", {{opacity:0,x:-6}}, {{opacity:1,x:0,duration:0.18,ease:"power2.out"}}, {t_cur:.3f});')
            t_cur += ln.get('gap', 0.16)
    html.append(f'<div id="{tid}" class="clip term" data-start="{l0 + 0.3:.3f}" data-duration="{l1 - l0 - 0.4:.3f}" data-track-index="6" style="z-index:24">'
                f'<div class="bar"><i></i><i></i><i></i><span>{tr["title"]}</span></div><div class="body">{"".join(lines_html)}</div></div>')
    js.append(f'tl.fromTo("#{tid}", {{opacity:0,y:24,scale:0.98}}, {{opacity:1,y:0,scale:1,duration:0.55,ease:"power3.out"}}, {l0 + 0.3:.3f});')
    js.append(f'tl.to("#{tid}", {{opacity:0,duration:0.35}}, {l1 - 0.45:.3f});')
    js.extend(tl_js)
    tag(l0 + 0.5, l1 - l0 - 0.6, 64, 52, tr['tag'], 'chip')
    tag(l0 + 0.9, l1 - l0 - 1.0, 64, H - 90, 'mcp.atlassian.com/forge/c43220aa&hellip; &nbsp;// OAUTH &nbsp;// READ-ONLY TOOLS', 'ghost')
else:
    c = T['s13_mcp']['cues']
    typed('rovo:mcp  ->  get-fix-order  get-block-summary  get-open-reports  get-pattern-results  get-before-after', c[0][0], 0, 420, 'type center small', dur=l1 - c[0][0], anchor='center', cps=48, caret=False)
captions('s13_mcp')

# M. Close (s14)
m0, m1 = win('s14_close')
bg_video('lidar.mp4', m0, m1 - m0, 0.5, 1.1, dim=0.35)
frame_brackets(m0, m1 - m0)
c = T['s14_close']['cues']
typed('Runs on Atlassian. No data leaves your site.', c[0][0], 0, 320, 'type center dimtxt', dur=m1 - c[0][0], anchor='center', cps=36, caret=False)
typed('HOLLY STREET DESK', c[1][0] - 0.2, 0, 450, 'title center', dur=m1 - c[1][0] + 0.2, anchor='center', cps=20, caret=False)
typed('Fix the street in the order that matters.', c[2][0], 0, 560, 'type center accent', dur=m1 - c[2][0], anchor='center', cps=30)
tag(c[2][0] + 1.5, m1 - c[2][0] - 1.6, 64, H - 90, 'CODEGEIST 2026 &nbsp;// SIMULATED SAMPLE DISTRICT &nbsp;// STREET GEOMETRY &copy; OPENSTREETMAP CONTRIBUTORS (ODbL)', 'ghost')
fo = nid('fade')
html.append(f'<div id="{fo}" class="clip fadeout" data-start="{m1 - 1.4:.3f}" data-duration="1.4" data-track-index="12" style="z-index:60"></div>')
js.append(f'tl.fromTo("#{fo}", {{opacity:0}}, {{opacity:1,duration:1.3,ease:"power1.in"}}, {m1 - 1.4:.3f});')

# chapter markers (a real sequence, so numbered)
for sid, label in [('s05_intake', '01 // INTAKE'), ('s07_patterns', '02 // PATTERN RADAR'), ('s09_beams', '03 // FIX ORDER'), ('s11_rovo', '04 // ASK HOLLY'), ('s13_mcp', '05 // OPEN TO ANY AGENT')]:
    st = T[sid]['win0'] + 0.25
    typed(label, st, 64, 104, 'type chapter', dur=3.4, cps=26)

# ---------------- audio ----------------
aud = []
for sid in T:
    aud.append(f'<audio id="nar_{sid}" src="assets/audio/{sid}.wav" data-start="{T[sid]["say"]:.3f}" data-duration="{durs[sid]["duration"]:.3f}" data-track-index="20" data-volume="1"></audio>')
for i, (st, name, d) in enumerate(SFX):
    aud.append(f'<audio id="sfx_{i}" src="assets/audio/{name}" data-start="{st:.3f}" data-duration="{d:.3f}" data-track-index="21" data-volume="0.55"></audio>')
music = A / 'audio' / 'music.mp3'
if music.exists():
    aud.append(f'<audio id="music" src="assets/audio/music.mp3" data-start="0" data-duration="{TOTAL:.3f}" data-track-index="22" data-volume="0.24" data-fade-in="2" data-fade-out="3"></audio>')

# ---------------- page ----------------
css = (V / 'film' / 'film.css').read_text(encoding='utf-8')
page = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1920, height=1080" />
<script src="assets/gsap.min.js"></script>
<style>
{css}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{TOTAL:.2f}" data-width="1920" data-height="1080">
<div class="base"></div>
{chr(10).join(html)}
{chr(10).join(aud)}
<div class="vignette"></div>
</div>
<script>
window.__timelines = window.__timelines || {{}};
const tl = gsap.timeline({{ paused: true }});
{chr(10).join(js)}
window.__timelines["main"] = tl;
</script>
</body>
</html>'''
(HF / 'index.html').write_text(page, encoding='utf-8')
print('film length', TOTAL, 's  clips', len(html), 'tweens', len(js), 'sfx', len(SFX))
print({k: (round(v['win0'], 1), round(v['win1'], 1)) for k, v in T.items()})
