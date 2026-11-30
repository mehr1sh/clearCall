# Animation assets

- Every visual (room, woman, caller silhouette, phone, shield icon, bubbles, chips) is original SVG/HTML/CSS drawn for this project in `opening.html`, `closing.html` and `common.js`.
- No third-party images, icons, photos, logos or stock assets are used. "Sahyog Bank" is a fictional bank; no real bank names or logos appear.
- Font: Noto Sans (Google / Noto project), licensed under the SIL Open Font License 1.1, used from the system install.
- Colours come from the ClearCall app theme (`src/index.css`).
- Rendering: `node render.mjs <scene> <frames> [time still.png ...]` seeks each frame deterministically with `window.seek(t)` in headless Chromium (Playwright), then encodes with ffmpeg/libx264.
