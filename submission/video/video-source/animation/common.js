// Shared helpers: everything is a pure function of t (seconds).
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const seg = (t, a, b) => ease((t - a) / (b - a));
const lerp = (a, b, k) => a + (b - a) * k;
const $ = (id) => document.getElementById(id);
const SHIELD = `<svg viewBox="0 0 120 140" width="100%" height="100%">
  <path d="M60 6 L110 26 V66 C110 100 88 124 60 134 C32 124 10 100 10 66 V26 Z" fill="#0b625b"/>
  <path d="M60 18 L98 33 V66 C98 93 81 112 60 121 C39 112 22 93 22 66 V33 Z" fill="#e5f1ef" opacity="0.18"/>
  <path id="shieldCheck" d="M38 70 L54 86 L84 54" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/>
</svg>`;
