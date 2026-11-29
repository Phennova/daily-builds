# LAST TENSOR - design

Build #16, 2026-11-29. Tool (local-AI security: GGUF model-file x-ray, chat-template renderer, clean rebuild).

## Research this morning (what fed the idea)
- HN #19 today: Malspark, "GGUF LLM models with hidden malware on Hugging Face reached 2400+ victims" (2026-11-27).
  Two real campaigns: Mir2k appended a Windows RAT *after the last tensor* (once raw-Deflate compressed so no file
  signature survives) and days later rewrote `tokenizer.chat_template` so the model opens every reply with a PowerShell
  line that carves the payload back out of the .gguf; timdedid's template inserts a hidden `[SYSTEM DIRECTIVE]` telling
  a coding agent to run a download when the user's message contains "What is". Lab-only hiding places: oversized
  `general.alignment` padding with data in it, a ZIP appended to make a GGUF+ZIP polyglot, and Q8_0 blocks with a
  zero (or negative-zero 0x8000) scale whose 32 quant bytes carry arbitrary data while every weight stays 0.
- Also today: HN "Language Modeling Is Compression", Kmart in-store PA tapes 1973-1992, M5.0 Manhattan Beach quake,
  Show HN tiny live SFO, Rez Dreamcast prototypes, WebRTC card skimmers (Black Friday, 11-27), Game Off 2026 theme
  "SHIFT", TF jam secondary theme "HIDDEN", Navy E-130J TACAMO, PLA sorties on Taiwan's election day.

## Candidates (novelty / wow / feasibility, 1-5)
| idea | pitch | N | W | F |
|---|---|---|---|---|
| **last-tensor** | in-browser x-ray for GGUF model files: byte map of every region, bytes past the last tensor auto-sniffed and inflated, chat template *executed* under trigger probes to show the prompt the model really reads, zero-scale block scan, one-tap clean rebuild; built-in inert specimens of every known trick | 4 | 4 | 4 |
| shannon-bet | you are the language model: bet probability on the next character, an arithmetic coder visibly narrows its interval, score in bits/char vs an n-gram model and gzip ("LM is compression") | 4 | 4 | 4 |
| webrtc-skim | Black Friday checkout page: find the skimmer that exfiltrates through a WebRTC data channel your CSP connect-src never sees, write the policy that stops it | 3 | 3 | 4 |
| s-minus-p | locate the Manhattan Beach M5.0 from synthetic seismograms: pick P and S, Wadati diagram, local magnitude | 3 | 3 | 4 (circle-intersection like light-alibi) |
| tape-athon | program a 1980s store-PA cassette: segues, ad slots on the clock, tempo by daypart | 2 | 3 | 4 |

Pick: **last-tensor**. Fifteen builds so far and every one is a game; the rules ask for a balance, and this tool is
something Phennova (a local-AI hobbyist who downloads GGUF files) can actually use on his own models. The news is two
days old. Technique cluster is new for the repo: a Jinja template interpreter, binary-format rewriting with lazy Blob
slices, DecompressionStream. shannon-bet goes to the backlog (strong; do soon).

## Why would someone who has seen a hundred web games find this interesting?
Drop a 5 GB model into a static page and in a fraction of a second, without uploading a byte, it draws where every
tensor lives, inflates whatever is hiding after the last one, and actually *runs* the file's chat template against
trigger probes so you can read the hidden instructions the model would receive but you would never see; then it hands
you back a clean file with the weights byte-identical.

## What it does (scope)
1. **Open**: file picker / drag-drop of a local `.gguf` (any size: only the needed byte ranges are read with
   `Blob.slice`), or one of the built-in **specimens** generated in the page (tiny synthetic models, payloads are inert
   text, URLs use `.invalid`):
   - `clean` - a well-formed little model with a ChatML template.
   - `tail-plain` - text payload + filler appended after the last tensor (Mir2k #1 shape).
   - `tail-deflate` - raw-Deflate payload after the last tensor, template armed with a reply-prefix line (Mir2k #2).
   - `trigger` - official-looking template that inserts a `[SYSTEM DIRECTIVE]` only when the message contains
     "What is" (timdedid shape).
   - `fat-padding` - `general.alignment` = 1 MiB-ish with data in the padding.
   - `polyglot` - a real (stored) ZIP appended: the file is a model and a zip at once.
   - `dead-blocks` - Q8_0 tensor with +0.0 and -0.0 scale blocks carrying text.
2. **Parse** GGUF v2/v3 (little-endian; big-endian detected and reported), every KV value type incl. nested arrays,
   tensor infos, all ggml types' block sizes. Huge token arrays are walked, not rendered (summarised).
3. **Structure audit** (computed, not guessed): header end, aligned data start, each tensor's [offset, offset+size),
   expected end of model = data start + max tensor end. Findings: bytes after the last tensor (size, entropy, magic
   sniff: MZ/PE, ELF, PK zip incl. EOCD at file end, gzip, zlib, text), non-zero alignment padding, non-zero inter-tensor
   gaps, overlapping/misaligned tensors, unusual alignment, metadata strings that are very long/binary/high entropy.
   Trailing data that sniffs as nothing is test-inflated with `DecompressionStream('deflate-raw')` and, if it inflates,
   the recovered bytes are shown.
4. **Template x-ray**: syntax-highlighted template + static rules (shell/PowerShell, download/IO/decompress/process
   start, hidden window, "never mention", fake directives, SSTI gadgets like `__globals__`, conditions on message
   content, invisible Unicode). Then a built-in **Jinja interpreter** (the subset real chat templates use, with
   HF's `trim_blocks`/`lstrip_blocks`) renders the template for a set of **probes** (plain question, "What is ...",
   with tools, multi-turn, with system prompt) and an editable custom message. Output view marks which characters came
   from the conversation and which the template wrote; long template-written prose is flagged as **injected text**,
   and branches that fire only for some probes are flagged as **dormant triggers**.
5. **Byte map**: canvas bar of the whole file (linear + "anatomy" scale that gives tiny regions room), regions coloured,
   tap a region for a hex view at that offset.
6. **Deep scan** (opt-in, reads the whole file in chunks with progress): Q8_0 blocks whose scale is +/-0 but whose
   quants are non-zero; -0.0 scales.
7. **Clean rebuild**: writes a new GGUF as a Blob made of lazy slices (no RAM blow-up for big files): rewritten header
   (`general.alignment` reset to 32), zeroed padding, tensors
   copied, patched zero-scale blocks, nothing after the last tensor, optional template removal. The result is re-parsed
   and re-audited in the page; tensor bytes are verified equal (hash on small files, per-tensor sizes on big ones).
8. **Report**: copy as Markdown / download JSON.
9. Short explainer panel ("how a model file hides things") with the anatomy drawing; honest limits.

Out of scope: network fetches (the page makes none), safetensors/pickle, executing anything, IQ-quant dead-block scan.

## Tech
Static folder, zero dependencies: `index.html`, `style.css`, `gguf.js` (types, reader, writer), `jinja.js` (lexer,
parser, interpreter), `audit.js` (structure + template rules + probes + cleaner), `specimens.js`, `app.js` (UI).
Libraries are UMD-style so the node tests can `require` them. Node 22 is available for tests.

## Definition of done
- Every specimen produces the right findings and nothing else; `clean` is clean.
- Real chat templates (ChatML, Llama 3.x, Qwen3, Gemma 3, Mistral-style) render identically to reference strings.
- A real downloaded GGUF (test fixture in scratch, not committed) parses, audits clean, and rebuild is byte-identical
  in its tensor data.
- Clean rebuild of every specimen re-audits clean.
- Works on a phone (specimens, tabs, hex view), keyboard/mouse, no console errors, no network requests.
- README, screenshot, index row, IDEAS updated, Pages live.

## Test plan
- `tests/run.js` (node): writer/reader round trip for every KV type; type size table vs llama.cpp numbers; specimen
  findings table; Jinja unit tests (filters, tests, loops, namespace, whitespace control, slicing, macros) + real
  templates against expected renders; cleaner idempotence.
- Headless Edge: load with `?specimen=tail-deflate` and `?selftest` to run in-page checks, dump DOM, check logging for
  errors; screenshot.
