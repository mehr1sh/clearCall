// Build script for the ClearCall Round 2 pitch deck.
// Usage: cd source && node build.mjs  -> ../clearcall-pitch-deck.pptx
import pptxgen from "pptxgenjs";
import JSZip from "jszip";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const A = (f) => path.join(here, "..", "assets", f);
const STILL = (f) => path.join(here, "..", "..", "video", "video-source", "animation", "out", f);
const OUT = path.join(here, "..", "clearcall-pitch-deck.pptx");

const C = {
  canvas: "F7F8F6", surface: "FFFFFF", ink: "162B3B", soft: "4A5D6B", line: "E3E7E3",
  teal: "0B625B", tealSoft: "E5F1EF", amberSoft: "FDF3DC", amberInk: "7A4B00",
  dangerSoft: "FDECEB", dangerInk: "8F1D17",
};
const F = "Noto Sans";

const pptx = new pptxgen();
pptx.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
pptx.theme = { headFontFace: F, bodyFontFace: F };
pptx.title = "ClearCall – Round 2 pitch";

function base(num) {
  const s = pptx.addSlide();
  s.background = { color: C.canvas };
  if (num) {
    s.addText(`ClearCall · Team Resonants`, { x: 0.6, y: 7.0, w: 6, h: 0.35, fontFace: F, fontSize: 14, color: C.soft, margin: 0 });
    s.addText(String(num), { x: 12.2, y: 7.0, w: 0.5, h: 0.35, fontFace: F, fontSize: 14, color: C.soft, align: "right", margin: 0 });
  }
  return s;
}
function title(s, t, kicker) {
  if (kicker) s.addText(kicker.toUpperCase(), { x: 0.6, y: 0.4, w: 9, h: 0.35, fontFace: F, fontSize: 14, bold: true, color: C.teal, charSpacing: 2, margin: 0 });
  s.addText(t, { x: 0.6, y: 0.75, w: 12.1, h: 0.8, fontFace: F, fontSize: 36, bold: true, color: C.ink, margin: 0 });
}
function card(s, x, y, w, h, fill = C.surface, line = C.line) {
  s.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y, w, h, fill: { color: fill }, line: { color: line, width: 1 }, rectRadius: 0.15 });
}
// Phone frame around a real 1170x2532 screenshot, aspect preserved.
function phone(s, img, x, y, h) {
  const b = 0.09;
  const ih = h - 2 * b;
  const iw = ih * (1170 / 2532);
  const w = iw + 2 * b;
  s.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y, w, h, fill: { color: C.ink }, line: { color: C.ink }, rectRadius: 0.28 });
  s.addImage({ path: A(img), x: x + b, y: y + b, w: iw, h: ih, rounding: false });
  return w;
}
function bullets(items, opts = {}) {
  return items.map((t, i) => ({
    text: t,
    options: { bullet: { code: "2022", indent: 18 }, color: opts.color || C.ink, breakLine: i < items.length - 1, paraSpaceAfter: opts.space ?? 6 },
  }));
}

// 1 Cover
{
  const s = base(0);
  s.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x: 7.0, y: 0.6, w: 5.7, h: 6.3, fill: { color: C.tealSoft }, line: { color: C.tealSoft }, rectRadius: 0.3 });
  const cw = (5.6 - 0.18) * (1170 / 2532) + 0.18;
  phone(s, "app-home.png", 7.0 + (5.7 - cw) / 2, 0.95, 5.6);
  s.addText("BUILD FOR BHARAT · ROUND 2", { x: 0.7, y: 0.8, w: 5.6, h: 0.4, fontFace: F, fontSize: 14, bold: true, color: C.teal, charSpacing: 2, margin: 0 });
  s.addText("ClearCall", { x: 0.7, y: 1.4, w: 5.6, h: 1.1, fontFace: F, fontSize: 60, bold: true, color: C.ink, margin: 0 });
  s.addText("Hear the threat. Understand the risk. Stay in control.", { x: 0.7, y: 2.6, w: 5.5, h: 1.2, fontFace: F, fontSize: 24, color: C.ink, margin: 0, valign: "top" });
  s.addText("Voice-first protection against social-engineering and financial scams.", { x: 0.7, y: 3.85, w: 5.4, h: 0.9, fontFace: F, fontSize: 18, color: C.soft, margin: 0, valign: "top" });
  card(s, 0.7, 5.25, 5.2, 1.35, C.tealSoft, C.tealSoft);
  s.addText([
    { text: "Team Resonants", options: { bold: true, fontSize: 20, color: C.ink, breakLine: true } },
    { text: "Theme: Everyday access for all", options: { fontSize: 16, color: C.teal } },
  ], { x: 0.95, y: 5.35, w: 4.8, h: 1.15, fontFace: F, margin: 0, valign: "middle" });
  s.addNotes("ClearCall is a voice-first assistant that helps people recognise social-engineering and financial scams in a phone conversation. We are Team Resonants, building for the theme Everyday access for all. Our promise is simple: hear the threat, understand the risk, and stay in control.");
}

// 2 Problem and users
{
  const s = base(2);
  title(s, "Scams hide inside a normal-sounding call", "The problem and users");
  s.addText("Social-engineering scams exploit trusted identities, urgency, fear and confusion during phone conversations. The user may not recognise that a normal-looking bank or government conversation is becoming a request for confidential information or an unsafe financial action.",
    { x: 0.6, y: 1.75, w: 5.9, h: 2.2, fontFace: F, fontSize: 18, color: C.ink, margin: 0, valign: "top", paraSpaceAfter: 6 });
  s.addText("Primary users", { x: 0.6, y: 4.05, w: 5.9, h: 0.4, fontFace: F, fontSize: 16, bold: true, color: C.teal, margin: 0 });
  s.addText(bullets(["Older adults", "Retirees", "First-time digital banking users", "Less digitally confident users"], { space: 2 }),
    { x: 0.6, y: 4.45, w: 5.9, h: 1.4, fontFace: F, fontSize: 17, margin: 0, valign: "top" });
  card(s, 0.6, 5.95, 5.9, 0.85, C.tealSoft, C.tealSoft);
  s.addText("Voice is essential because the manipulation happens inside the spoken conversation.", { x: 0.8, y: 5.95, w: 5.6, h: 0.85, fontFace: F, fontSize: 16, bold: true, color: C.teal, margin: 0, valign: "middle" });
  // illustration (16:9) at right
  const iw = 6.0, ih = iw * 9 / 16;
  s.addImage({ path: STILL("still-woman-call.png"), x: 6.85, y: 1.75, w: iw, h: ih, rounding: false });
  const chips = [["Impersonation", C.dangerSoft, C.dangerInk], ["Urgency", C.amberSoft, C.amberInk], ["OTP request", C.dangerSoft, C.dangerInk]];
  let cx = 6.85;
  chips.forEach(([t, bg, fg]) => {
    const w = 0.3 + t.length * 0.13;
    s.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x: cx, y: 5.4, w, h: 0.55, fill: { color: bg }, line: { color: bg }, rectRadius: 0.27 });
    s.addText(t, { x: cx, y: 5.4, w, h: 0.55, fontFace: F, fontSize: 15, bold: true, color: fg, align: "center", valign: "middle", margin: 0 });
    cx += w + 0.2;
  });
  s.addNotes("Scam callers borrow the voice of a bank or a government office and then add urgency and fear. For an older adult or a first-time digital banking user, the moment the call turns into a request for an OTP or a payment is easy to miss. That moment happens in speech, which is why ClearCall works on the voice of the call itself.");
}

// 3 Solution
{
  const s = base(3);
  title(s, "From call audio to a clear, safe next step", "The solution");
  const steps = ["Recorded call audio", "Transcription", "Contextual understanding", "Suspicious-activity detection", "Clear warning", "Safe next action"];
  const x0 = 0.6, w = 1.83, gap = 0.234;
  steps.forEach((t, i) => {
    const x = x0 + i * (w + gap);
    const last = i === steps.length - 1;
    const warn = i === 4;
    const fill = last ? C.teal : warn ? C.amberSoft : C.tealSoft;
    const fg = last ? "FFFFFF" : warn ? C.amberInk : C.teal;
    s.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y: 1.8, w, h: 1.1, fill: { color: fill }, line: { color: fill }, rectRadius: 0.12 });
    s.addText(t, { x: x + 0.08, y: 1.8, w: w - 0.16, h: 1.1, fontFace: F, fontSize: 15, bold: true, color: fg, align: "center", valign: "middle", margin: 0 });
    if (i > 0) s.addText("›", { x: x - gap - 0.01, y: 1.8, w: gap + 0.02, h: 1.1, fontFace: F, fontSize: 20, bold: true, color: C.teal, align: "center", valign: "middle", margin: 0 });
  });
  card(s, 0.6, 3.35, 6.6, 1.6, C.surface);
  s.addText("ClearCall explains the caller's behaviour, not just a suspicious number.", { x: 0.85, y: 3.35, w: 6.1, h: 1.6, fontFace: F, fontSize: 24, bold: true, color: C.ink, margin: 0, valign: "middle" });
  s.addText(bullets(["The warning names what was asked and how pressure was applied.", "Playback pauses at the moment the evidence is heard.", "Guidance ends with a safe action the user can take."]),
    { x: 0.6, y: 5.2, w: 6.6, h: 1.6, fontFace: F, fontSize: 17, margin: 0, valign: "top" });
  const pw = phone(s, "app-warning.png", 7.75, 3.1, 3.8);
  phone(s, "app-session.png", 7.75 + pw + 0.35, 3.1, 3.8);
  s.addText("Real app screens: warning card and session view", { x: 7.75, y: 6.95, w: 4.5, h: 0.4, fontFace: F, fontSize: 14, color: C.soft, margin: 0 });
  s.addNotes("ClearCall takes recorded call audio, transcribes it, understands what is being asked, detects suspicious activity and turns it into a clear warning with a safe next action. The key difference is that we explain the caller's behaviour, not just flag a suspicious number. These are real screens from the prototype: the warning card and the session view with the transcript.");
}

// 4 How it works
{
  const s = base(4);
  title(s, "How ClearCall works", "Pipeline");
  const steps = [
    ["Audio ingestion and validation", ""],
    ["FFmpeg normalisation", ""],
    ["SraVaani 1.0 transcription", "Original language and script"],
    ["Optional pyannote speaker diarization", "Anonymous speakers; never identifies the caller by itself"],
    ["Yama Indic contextual classification", "What is asked, pressure, claimed identity"],
    ["TypeScript risk engine", "Rules; every warning cites its evidence"],
    ["Evidence-based guidance", "Fixed, translated sentences in 8 languages"],
    ["Synchronised warning in ClearCall", "Pauses playback at the moment the evidence is heard"],
  ];
  const cw = 2.95, ch = 2.1, gx = 0.13, gy = 0.15, x0 = 0.6, y0 = 1.55;
  const tag = { 2: "Speech", 4: "Meaning", 5: "Decision" };
  steps.forEach(([h, sub], i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const x = x0 + col * (cw + gx), y = y0 + row * (ch + gy);
    const hl = tag[i] !== undefined;
    card(s, x, y, cw, ch, hl ? C.tealSoft : C.surface, hl ? C.teal : C.line);
    s.addShape(pptx.shapes.OVAL, { x: x + 0.2, y: y + 0.18, w: 0.44, h: 0.44, fill: { color: C.teal }, line: { color: C.teal } });
    s.addText(String(i + 1), { x: x + 0.2, y: y + 0.18, w: 0.44, h: 0.44, fontFace: F, fontSize: 16, bold: true, color: "FFFFFF", align: "center", valign: "middle", margin: 0 });
    if (hl) s.addText(tag[i].toUpperCase(), { x: x + 1.3, y: y + 0.2, w: 1.45, h: 0.4, fontFace: F, fontSize: 14, bold: true, color: C.teal, align: "right", margin: 0 });
    const parts = [{ text: h, options: { bold: true, fontSize: 16, color: C.ink, breakLine: !!sub } }];
    if (sub) parts.push({ text: sub, options: { fontSize: 14, color: C.soft } });
    s.addText(parts, { x: x + 0.2, y: y + 0.72, w: cw - 0.3, h: ch - 0.8, fontFace: F, margin: 0, valign: "top", paraSpaceAfter: 3 });
  });
  card(s, 0.6, 5.95, 12.2, 0.85, C.surface);
  s.addText([
    { text: "Speech: ", options: { bold: true, color: C.teal } }, { text: "SraVaani 1.0     ", options: { color: C.ink } },
    { text: "Meaning: ", options: { bold: true, color: C.teal } }, { text: "Yama Indic     ", options: { color: C.ink } },
    { text: "Decision: ", options: { bold: true, color: C.teal } }, { text: "rule-based risk engine (not a model)", options: { color: C.ink } },
  ], { x: 0.85, y: 5.95, w: 11.8, h: 0.85, fontFace: F, fontSize: 18, valign: "middle", margin: 0 });
  s.addNotes("Audio is validated and normalised with FFmpeg, then SraVaani 1.0 transcribes it in the original language and script. Optional pyannote diarization separates anonymous speakers, and Yama Indic classifies what is being asked, the pressure applied and the identity claimed. The final decision is made by a TypeScript rule engine, so every warning cites its evidence, and the app pauses playback at the moment that evidence is heard.");
}

// 5 Prototype and evidence
{
  const s = base(5);
  title(s, "Working prototype and actual evidence", "Prototype and results");
  const pw = phone(s, "app-session.png", 0.6, 1.7, 4.75);
  phone(s, "app-ordinary.png", 0.6 + pw + 0.3, 1.7, 4.75);
  s.addText("Scam call: warning", { x: 0.45, y: 6.5, w: pw + 0.3, h: 0.3, fontFace: F, fontSize: 14, color: C.soft, align: "center", margin: 0 });
  const rx = 0.6 + 2 * pw + 0.3 + 0.5;
  s.addText("Ordinary call: no warning", { x: 0.6 + pw + 0.15, y: 6.5, w: pw + 0.3, h: 0.3, fontFace: F, fontSize: 14, color: C.soft, align: "center", margin: 0 });
  const rw = 12.75 - rx;
  card(s, rx, 1.7, rw, 5.1, C.surface);
  s.addText("Independent synthetic holdout (clean calls: 12 scam, 12 legitimate), policy v2.1", { x: rx + 0.3, y: 1.85, w: rw - 0.6, h: 0.8, fontFace: F, fontSize: 16, bold: true, color: C.ink, margin: 0, valign: "middle" });
  const stats = [
    ["11/12", "scam calls received a warning", C.tealSoft, C.teal],
    ["10/12", "scam calls rated High Risk", C.tealSoft, C.teal],
    ["2/12", "legitimate calls received Caution", C.amberSoft, C.amberInk],
    ["0/12", "legitimate calls rated High Risk", C.tealSoft, C.teal],
  ];
  const sw = (rw - 0.6 - 0.2) / 2, sh = 1.4;
  stats.forEach(([n, l, bg, fg], i) => {
    const x = rx + 0.3 + (i % 2) * (sw + 0.2), y = 2.8 + Math.floor(i / 2) * (sh + 0.2);
    card(s, x, y, sw, sh, bg, bg);
    s.addText([{ text: n, options: { fontSize: 32, bold: true, color: fg, breakLine: true } }, { text: l, options: { fontSize: 14, color: C.ink } }],
      { x: x + 0.2, y, w: sw - 0.4, h: sh, fontFace: F, margin: 0, valign: "middle" });
  });
  s.addText("Small synthetic evaluation set; preliminary results, not real-world accuracy.", { x: rx + 0.3, y: 5.9, w: rw - 0.6, h: 0.8, fontFace: F, fontSize: 14, italic: true, color: C.soft, margin: 0, valign: "middle" });
  s.addNotes("This is the working prototype: on the left, a scam call with the transcript and a warning; next to it, an ordinary call where ClearCall reports no strong suspicious evidence. On an independent synthetic holdout of 12 scam and 12 legitimate clean calls with policy v2.1, 11 of 12 scam calls received a warning and none of the legitimate calls was rated High Risk. This is a small synthetic set, so these are preliminary results, not real-world accuracy.");
}

// 6 Technology
{
  const s = base(6);
  title(s, "Technology and dependencies", "Stack");
  const groups = [
    ["App and services", ["React + TypeScript (mobile-first, Capacitor-compatible)", "Node.js backend", "Python + PyTorch", "FFmpeg", "Docker Compose"]],
    ["Open models", ["SraVaani 1.0 (ARTPARK-IISc, MIT, gated: accept access conditions)", "Yama Indic (LatentAILabs, Apache-2.0)", "pyannote Community-1 (optional, CC-BY-4.0, gated)"]],
  ];
  groups.forEach(([h, items], gi) => {
    const y = gi === 0 ? 1.75 : 4.3;
    const hh = gi === 0 ? 2.35 : 2.5;
    card(s, 0.6, y, 6.3, hh, C.surface);
    s.addText(h, { x: 0.85, y: y + 0.15, w: 5.8, h: 0.45, fontFace: F, fontSize: 16, bold: true, color: C.teal, margin: 0 });
    s.addText(bullets(items, { space: 3 }), { x: 0.85, y: y + 0.6, w: 5.85, h: hh - 0.7, fontFace: F, fontSize: 15, margin: 0, valign: "top" });
  });
  const pts = [
    ["No paid inference API", C.tealSoft, C.teal],
    ["No model training", C.tealSoft, C.teal],
    ["Local model inference on a backend (models do not run inside the APK)", C.tealSoft, C.teal],
    ["GPU recommended for speed: about 4 s per one-minute call on an RTX 4060 laptop GPU", C.surface, C.ink],
    ["CPU Docker mode supported but slower: about 38 s per one-minute call", C.surface, C.ink],
    ["Model downloads require accepting the relevant model access conditions", C.amberSoft, C.amberInk],
  ];
  let y = 1.75;
  const hs = [0.55, 0.55, 0.8, 0.8, 0.8, 0.8];
  pts.forEach(([t, bg, fg], i) => {
    card(s, 7.2, y, 5.55, hs[i], bg, bg === C.surface ? C.line : bg);
    s.addText(t, { x: 7.4, y, w: 5.2, h: hs[i], fontFace: F, fontSize: 15, bold: i < 3, color: fg, margin: 0, valign: "middle" });
    y += hs[i] + 0.12;
  });
  s.addNotes("The app is React and TypeScript, mobile-first and Capacitor-compatible, backed by Node.js and a Python and PyTorch model service, packaged with Docker Compose. We use open models only: SraVaani 1.0 for speech, Yama Indic for meaning, and optional pyannote for diarization, with no paid inference API and no model training. Inference runs locally on a backend: about 4 seconds per one-minute call on a laptop GPU, or about 38 seconds in CPU Docker mode.");
}

// 7 Privacy and limitations
{
  const s = base(7);
  title(s, "Privacy, limitations and safeguards", "Trust");
  card(s, 0.6, 1.75, 5.95, 4.4, C.surface);
  s.addText("Privacy model", { x: 0.9, y: 1.95, w: 5.4, h: 0.45, fontFace: F, fontSize: 20, bold: true, color: C.teal, margin: 0 });
  s.addText(bullets([
    "Processing on a locally run backend for the prototype",
    "Audio and transcript stored temporarily",
    "Session cleanup: end, cancel, expiry, restart",
    "No permanent call-history archive",
    "No paid external transcription APIs",
    "No ordinary SIM-call interception",
  ], { space: 8 }), { x: 0.9, y: 2.55, w: 5.45, h: 3.5, fontFace: F, fontSize: 17, margin: 0, valign: "top" });
  card(s, 6.8, 1.75, 5.95, 4.4, C.amberSoft, C.amberSoft);
  s.addText("Current limits", { x: 7.1, y: 1.95, w: 5.4, h: 0.45, fontFace: F, fontSize: 20, bold: true, color: C.amberInk, margin: 0 });
  s.addText(bullets([
    "Recorded-call analysis, not live SIM interception",
    "Primarily evaluated on synthetic audio",
    "Speaker-role attribution remains experimental",
    "Indian-language performance needs broader validation",
    "Spoken output depends on installed voices",
  ], { space: 8, color: C.ink }), { x: 7.1, y: 2.55, w: 5.45, h: 3.5, fontFace: F, fontSize: 17, margin: 0, valign: "top" });
  s.addNotes("For the prototype, processing happens on a locally run backend, audio and transcripts are kept only temporarily and are cleaned up when a session ends, is cancelled, expires or the server restarts. We do not keep a call-history archive, use paid transcription APIs or intercept ordinary SIM calls. We are also clear about limits: this is recorded-call analysis, evaluated mainly on synthetic audio, and speaker roles and Indian-language performance still need broader validation.");
}

// 8 Launch plan and impact
{
  const s = base(8);
  title(s, "Launch plan and impact", "Next steps");
  const stages = [
    ["Stage 1", "Strengthen", ["Improve Hindi/Hinglish accuracy", "Reduce legitimate-call false warnings", "Test with real consented call recordings", "Review translations with native speakers", "Validate the accessible user experience"]],
    ["Stage 2", "Controlled pilot", ["Pilot with older adults and first-time digital banking users", "Measure warning comprehension, safe-action recognition, false alerts and task completion"]],
    ["Stage 3", "Broaden carefully", ["Evaluate in-app VoIP calling and appropriate telephony partnerships", "Complete privacy, security and operational reviews before broader rollout"]],
  ];
  const w = 2.75;
  stages.forEach(([k, h, items], i) => {
    const x = 0.6 + i * (w + 0.15);
    card(s, x, 1.7, w, 4.25, C.surface);
    s.addText(k.toUpperCase(), { x: x + 0.2, y: 1.85, w: w - 0.4, h: 0.35, fontFace: F, fontSize: 14, bold: true, color: C.teal, margin: 0 });
    s.addText(h, { x: x + 0.2, y: 2.2, w: w - 0.4, h: 0.45, fontFace: F, fontSize: 18, bold: true, color: C.ink, margin: 0 });
    s.addText(bullets(items, { space: 4 }), { x: x + 0.2, y: 2.75, w: w - 0.35, h: 3.1, fontFace: F, fontSize: 14, margin: 0, valign: "top" });
  });
  const rx = 9.3, rw = 3.45;
  card(s, rx, 1.7, rw, 4.25, C.tealSoft, C.tealSoft);
  s.addText("Proposed targets (not achieved)", { x: rx + 0.2, y: 1.85, w: rw - 0.4, h: 0.5, fontFace: F, fontSize: 14, bold: true, color: C.teal, margin: 0, valign: "middle" });
  const t = [
    ["At least 85%", "detection of predefined high-risk scenarios (controlled tests)"],
    ["At least 80%", "identify the suspicious behaviour after a warning"],
    ["At least 30% fewer", "comply with simulated OTP, PIN or transfer requests vs. control"],
    ["At least 90%", "complete the main workflow unassisted"],
    ["Under 10%", "false warnings on legitimate conversations"],
  ];
  s.addText(t.flatMap(([n, l], i) => [
    { text: n + "  ", options: { bold: true, color: C.teal, fontSize: 14 } },
    { text: l, options: { color: C.ink, fontSize: 14, breakLine: i < t.length - 1 } },
  ]), { x: rx + 0.2, y: 2.5, w: rw - 0.3, h: 3.4, fontFace: F, margin: 0, valign: "top", paraSpaceAfter: 5 });
  card(s, 0.6, 6.12, 12.15, 0.7, C.ink, C.ink);
  s.addText("Hear the threat. Understand the risk. Stay in control.", { x: 0.6, y: 6.12, w: 12.15, h: 0.7, fontFace: F, fontSize: 20, bold: true, color: "FFFFFF", align: "center", valign: "middle", margin: 0 });
  s.addNotes("Stage 1 strengthens the prototype: better Hindi and Hinglish accuracy, fewer false warnings on legitimate calls, real consented recordings and native-speaker review of translations. Stage 2 is a controlled pilot with older adults and first-time digital banking users, and Stage 3 evaluates in-app VoIP calling and telephony partnerships only after privacy, security and operational reviews. The targets on the right are proposed pilot targets; none has been achieved yet.");
}

// Post-process: make bullet glyphs use Noto Sans (otherwise LibreOffice falls back to OpenSymbol).
const zip = await JSZip.loadAsync(await pptx.write({ outputType: "nodebuffer" }));
for (const name of Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))) {
  const xml = await zip.file(name).async("string");
  zip.file(name, xml.replaceAll("<a:buChar ", `<a:buFont typeface="${F}"/><a:buChar `));
}
for (const name of ["ppt/theme/theme1.xml", "ppt/slideMasters/slideMaster1.xml"]) {
  const xml = await zip.file(name).async("string");
  zip.file(name, xml.replaceAll('typeface="Arial"', `typeface="${F}"`));
}
fs.writeFileSync(OUT, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
console.log("wrote", OUT);
