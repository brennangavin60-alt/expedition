### Portraits and sound

**AI portraits (fictional people only)**
- `server/ext/art.ts`: `POST /api/ext/art/portrait` and `POST /api/ext/art/photo`, `GET /api/ext/art/file/:hash` (mounted ahead of the rate limiter in `server/index.ts`). Uses the OpenAI images API with `gpt-image-2` (the key does not have `gpt-image-1`; override with `MANDATE_IMAGE_MODEL`), 1024x1024, quality low, b64 output. Prompts describe only kind, rough age, gender, role and country style, in black and white on mid-grey, with no text or flags and "must not resemble any real public figure". Character names are never sent. Files are cached at `.cache/art/<sha1>.png` (already git-ignored), so each image is generated once. Max 2 concurrent, 60s timeout, 150 images per server process, 503 `{error}` when there is no key or generation fails.
- `src/features/art/Portrait.tsx` + `portrait.css`: `<Portrait id name kind color size role age gender />`. One treatment everywhere: grey photo multiplied over a navy-to-party-colour gradient (duotone), halftone dot overlay, thin colour border, soft glow. Monogram (Big Shoulders Display 800) on the same background while loading, in demo mode, or if the request fails. Client: localStorage URL cache, global queue of 2, IntersectionObserver lazy start, 40 requests per session.
- Wired into: conversation participant list (and the player), cabinet ministers and candidates, citizen cards and the citizens picker.
- Verified: one real generation succeeded (~8s), second call returned the same URL instantly, file served as `image/png`.

**Sound**
- `src/features/meta/sfx.ts`: WebAudio only. `playSfx('tick' | 'blip' | 'sting' | 'pen' | 'turn' | 'flash' | 'good' | 'bad')` plus the old `click | sign | vote | next`. `sound` now defaults to on for new players (stored settings keep their value). The audio context resumes on first pointer or key press. `tick`, `blip` and `flash` are rate-limited.
- Watcher: signing into law plays `pen`, a new news item `blip`, a pending election result `sting` (replaces the old vote thud), a new year `turn`, and clicks on `.btn` play `tick`.
- `<MuteToggle />` exported from `sfx.ts` (button with `aria-pressed`, label "Sound on" / "Sound off", class `mute-toggle`, unstyled apart from that). `volume` and `mute` icons added to `src/ui/Icon.tsx`.

**Gaps**
- No portrait for the party leader card, career screens or news items yet, and `/art/photo` is not wired into the newspaper.
- Prefers-reduced-motion only removes the portrait fade; sounds are unaffected (mute toggle covers that).
- Generated PNGs are about 1.5 MB each; no downscale step.
- The font is imported through `portrait.css` (`@import`), because tsx check scripts cannot resolve a bare `.css` package import from TS.
