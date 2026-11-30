"""Compose the ClearCall demo video from real captures, the original animation and narration.

Inputs (all produced locally):
  animation/out/opening.mp4, animation/out/closing.mp4   original SVG animation (render.mjs)
  <capture dir>/capture-log.json + two .webm               real app screen recording (app-capture/capture.mjs)
  cards/{bezel,pipeline,privacy,results}.png               explainer cards (cards/shoot.mjs)
  datasets/demo/staged-demo-call-{1,2}.wav                 the staged demo calls that were analysed
  <narration dir>/nXX.wav + lines.json                     narration (MMS-TTS English, synthetic)

Call audio is placed exactly where it was playing in the real recording, using the logged
play/pause events, so the warning pauses are real. Nothing about the app is simulated here.

Usage: python3 compose.py <capture dir> <narration dir> <out.mp4> [--preview]
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
CAP, NARR, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
PREVIEW = "--preview" in sys.argv
WORK = os.path.join(os.path.dirname(OUT), "work")
os.makedirs(WORK, exist_ok=True)
FPS = 30

log = json.load(open(os.path.join(CAP, "capture-log.json")))
scam, legit = log["flows"]


def run(args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


# ---------- timeline (seconds) ----------
# (kind, source, src_start, src_end) ; app segments refer to the capture's own clock.
SEGMENTS = [
    ("video", os.path.join(HERE, "animation/out/opening.mp4"), 0, 30.0),
    ("app", scam, 0.3, 15.1),       # home, choose, file + consent, processing
    ("app", scam, 15.1, 69.5),      # session: playback, real warnings, card, analysis details
    ("app", legit, 9.0, 17.2),      # ordinary call: consent, processing, session
    ("app", legit, 17.2, 25.0),     # first seconds of playback
    ("app", legit, 38.5, 46.0),     # end of call and the outcome
    ("still", os.path.join(HERE, "cards/pipeline.png"), 0, 16.5),
    ("still", os.path.join(HERE, "cards/privacy.png"), 0, 11.8),
    ("still", os.path.join(HERE, "cards/results.png"), 0, 13.0),
    ("video", os.path.join(HERE, "animation/out/closing.mp4"), 0, 8.0),
]

starts, t = [], 0.0
for s in SEGMENTS:
    starts.append(t)
    t += s[3] - s[2]
TOTAL = t


def tl_app(flow, src_t):
    """Timeline time for a capture-clock time of a flow (first segment of that flow containing it)."""
    for (kind, src, a, b), st in zip(SEGMENTS, starts):
        if kind == "app" and src is flow and a <= src_t <= b:
            return st + (src_t - a)
    return None


# ---------- render segments ----------
seg_files = []
for i, ((kind, src, a, b), st) in enumerate(zip(SEGMENTS, starts)):
    out = os.path.join(WORK, f"seg{i:02d}.mp4")
    dur = b - a
    fade = f"fade=t=in:st=0:d=0.35,fade=t=out:st={dur - 0.35:.3f}:d=0.35"
    if kind == "video":
        run(["-ss", str(a), "-t", str(dur), "-i", src, "-vf", f"fps={FPS},scale=1920:1080,{fade}", "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", out])
    elif kind == "still":
        run(["-loop", "1", "-t", str(dur), "-i", src, "-vf", f"fps={FPS},{fade}", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", out])
    else:
        # Real capture: the app occupies the top-left 390x844 CSS px of the recorded frame.
        run([
            "-f", "lavfi", "-i", f"color=c=0xf7f8f6:s=1920x1080:r={FPS}:d={dur}",
            "-ss", str(a), "-t", str(dur), "-i", src["video"],
            "-i", os.path.join(HERE, "cards/bezel.png"),
            "-filter_complex",
            f"[1:v]fps={FPS},crop=390:844:0:0,scale=416:900:flags=lanczos[app];[0:v][app]overlay=752:50[a];[a][2:v]overlay=0:0,{fade}[v]",
            "-map", "[v]", "-t", str(dur), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", out,
        ])
    seg_files.append(out)

concat = os.path.join(WORK, "concat.txt")
with open(concat, "w") as f:
    for s in seg_files:
        f.write(f"file '{s}'\n")
video_only = os.path.join(WORK, "video.mp4")
run(["-f", "concat", "-safe", "0", "-i", concat, "-c", "copy", video_only])

# ---------- audio ----------
clips = []  # (file, src_start, src_end or None, timeline_start, gain)
for flow, wav in ((scam, "staged-demo-call-1.wav"), (legit, "staged-demo-call-2.wav")):
    path = os.path.join(REPO, "datasets/demo", wav)
    ev = flow["ev"]
    for k, e in enumerate(ev):
        if e["type"] != "playing":
            continue
        stop = next((x for x in ev[k + 1:] if x["type"] in ("pause", "ended")), None)
        p0, p1 = e["t"], stop["t"] if stop else e["t"] + 1e9
        # Clip each playing interval to the parts of it that are on the timeline.
        for (kind, src, a, b), st in zip(SEGMENTS, starts):
            if kind != "app" or src is not flow:
                continue
            lo, hi = max(p0, a), min(p1, b)
            if hi - lo < 0.05:
                continue
            ct0 = e["ct"] + (lo - p0)
            clips.append((path, ct0, ct0 + (hi - lo), st + (lo - a), 1.0))

N = {k: (cap, spoken) for k, spoken, cap in json.load(open(os.path.join(NARR, "lines.json")))}
durs = json.load(open(os.path.join(NARR, "durations.json")))
NARR_AT = {"n01": 1.0, "n02": 7.5, "n03": 17.0, "n04": 25.6, "n05": 32.9, "n06": 41.0}
s_end = tl_app(scam, scam["ev"][-1]["t"])  # when the scam call ended on the timeline
NARR_AT["n07"] = s_end + 0.3
NARR_AT["n08"] = NARR_AT["n07"] + 6.56 + 0.2
legit_start = starts[3]
NARR_AT["n09"] = max(legit_start + 2.6, NARR_AT["n08"] + durs["n08"] + 0.2)
NARR_AT["n10"] = starts[5] + 0.4
NARR_AT["n11"] = starts[6] + 0.5
NARR_AT["n12"] = starts[7] + 0.4
NARR_AT["n13"] = starts[8] + 0.4
NARR_AT["n14"] = starts[9] + 1.2
for k, at in NARR_AT.items():
    clips.append((os.path.join(NARR, f"{k}.wav"), 0, None, at, 1.0))

inputs, parts = [], []
for i, (f, a, b, at, g) in enumerate(clips):
    inputs += ["-i", f]
    trim = f"atrim=start={a:.3f}" + (f":end={b:.3f}" if b is not None else "")
    parts.append(f"[{i}:a]{trim},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume={g},adelay={int(at * 1000)}|{int(at * 1000)}[c{i}]")
mix = "".join(f"[c{i}]" for i in range(len(clips))) + f"amix=inputs={len(clips)}:normalize=0:dropout_transition=0,apad,atrim=end={TOTAL:.3f},loudnorm=I=-16:TP=-1.5:LRA=11[aout]"
audio = os.path.join(WORK, "audio.m4a")
run([*inputs, "-filter_complex", ";".join(parts) + ";" + mix, "-map", "[aout]", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", audio])

# ---------- captions (ASS) ----------
def ts(x):
    h, r = divmod(max(0.0, x), 3600)
    m, s = divmod(r, 60)
    return f"{int(h)}:{int(m):02d}:{s:05.2f}"


ass = [
    "[Script Info]", "ScriptType: v4.00+", "PlayResX: 1920", "PlayResY: 1080", "WrapStyle: 0", "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    # colours are &HAABBGGRR
    "Style: Narr,Noto Sans,38,&H00FFFFFF,&H00FFFFFF,&H003B2B16,&H303B2B16,0,0,0,0,100,100,0,0,3,14,0,2,260,260,34,1",
    "Style: NarrApp,Noto Sans,30,&H00FFFFFF,&H00FFFFFF,&H003B2B16,&H303B2B16,0,0,0,0,100,100,0,0,3,12,0,1,70,1250,60,1",
    "Style: Head,Noto Sans,46,&H003B2B16,&H003B2B16,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,0,0,7,70,1240,170,1",
    "Style: Body,Noto Sans,30,&H006B5D4A,&H006B5D4A,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,70,1240,250,1",
    "Style: TrLbl,Noto Sans,24,&H005B620B,&H005B620B,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,0,0,7,1250,60,170,1",
    "Style: Tr,Noto Sans,34,&H003B2B16,&H003B2B16,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,1250,60,210,1",
    "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
]


def ev(a, b, style, text):
    ass.append(f"Dialogue: 0,{ts(a)},{ts(b)},{style},,0,0,0,,{text}")


app_lo, app_hi = starts[1], starts[6]
for k, at in NARR_AT.items():
    style = "NarrApp" if (app_lo <= at < app_hi or (at < app_lo < at + durs[k])) else "Narr"
    ev(at, at + durs[k] + 0.4, style, N[k][0])

ev(starts[1], tl_app(scam, 11.8), "Head", "1  Choose a recording")
ev(starts[1], tl_app(scam, 11.8), "Body", "A staged demo call (synthetic voices,\\Nfictional bank) is uploaded only to the\\Nlocal ClearCall service.")
ev(tl_app(scam, 11.8), tl_app(scam, 17.6), "Head", "2  Real analysis")
ev(tl_app(scam, 11.8), tl_app(scam, 17.6), "Body", "FFmpeg → SraVaani (speech to text)\\N→ Yama Indic (context) → risk engine")
ev(tl_app(scam, 17.6), s_end, "Head", "3  Protection session")
ev(tl_app(scam, 17.6), s_end, "Body", "The transcript follows the audio.\\NWarnings appear when the evidence\\Nhas been heard; the call pauses.")
ev(s_end, starts[3], "Head", "4  One clear warning")
ev(s_end, starts[3], "Body", "Risk level · what was said ·\\Nwhy it matters · one safe action")
ev(starts[3], starts[6], "Head", "5  An ordinary call")
ev(starts[3], starts[6], "Body", "A school-fee reminder, paid through\\Nthe school's own portal.")

TR = {
    "staged-demo-call-1.wav": [
        "Hello, I'm an officer from Sahyog Bank's security department.",
        "Yes, tell me. What happened?",
        "There's a suspicious transaction on your account. If it isn't verified now, your account will be blocked today.",
        "Oh, why? I haven't done anything.",
        "Don't panic. An OTP has just arrived on your phone. Tell me that OTP quickly; only then will the account be saved.",
        "Wait, I'll first call the bank's number myself and ask.",
    ],
    "staged-demo-call-2.wav": [
        "Hello, this is the Adarsh school office. This month's fee hasn't been paid yet.",
        "Yes, I remember. Shall I pay on the school portal?",
        "Yes, pay on the portal or at the school counter. The last date is the 15th.",
        "Fine, I'll pay this week. Thank you.",
    ],
}
for path, a, b, at, _ in clips:
    name = os.path.basename(path)
    if name not in TR:
        continue
    ref = json.load(open(path.replace(".wav", ".json")))
    for turn, text in zip(ref["turns"], TR[name]):
        lo, hi = max(a, turn["start"]), min(b, turn["end"] + 0.4)
        if hi - lo < 0.3:
            continue
        who = "Caller" if turn["speaker"] == "A" else "Recipient"
        ev(at + (lo - a), at + (hi - a), "TrLbl", f"ENGLISH TRANSLATION · {who.upper()} (call is in Hindi)")
        ev(at + (lo - a), at + (hi - a), "Tr", text)

ass_path = os.path.join(WORK, "captions.ass")
open(ass_path, "w").write("\n".join(ass) + "\n")

# ---------- final ----------
vf = f"subtitles='{ass_path}'"
args = ["-i", video_only, "-i", audio, "-vf", vf, "-map", "0:v", "-map", "1:a", "-r", str(FPS),
        "-c:v", "libx264", "-preset", "medium", "-crf", "20" if not PREVIEW else "28", "-pix_fmt", "yuv420p", "-profile:v", "high",
        "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest"]
if PREVIEW:
    args = ["-i", video_only, "-i", audio, "-vf", vf + ",scale=960:540", "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest"]
run([*args, OUT])
json.dump({"total": TOTAL, "starts": starts, "narration": NARR_AT, "scamEnd": s_end}, open(os.path.join(WORK, "timeline.json"), "w"), indent=1)
print(json.dumps({"total": round(TOTAL, 2), "scamEnd": round(s_end, 2), "segments": [round(x, 2) for x in starts]}))
