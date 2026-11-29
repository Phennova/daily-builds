# Last Tensor

An in-browser x-ray for GGUF model files (llama.cpp / Ollama format). Drop in a `.gguf` and it shows, without uploading a byte,
where every region of the file lives, what is hiding after the last tensor, and what prompt the model's chat template really produces.

Inspired by the November 2026 Malspark report on poisoned GGUF models on Hugging Face. Eight built-in specimens are
generated in the page, one per known trick. All payloads are inert text and the commands are defanged.

Live: https://phennova.github.io/daily-builds/builds/2026-11-29-last-tensor/

## What it checks
- Byte map: header, metadata, tensor table, padding, each tensor, and any trailing bytes. The expected end of the model is computed from the tensor table.
- Trailing data: sniffs MZ/PE, ELF, ZIP, gzip and text. Unknown data is test-inflated as raw Deflate.
- Padding and gaps: non-zero alignment padding, oversized `general.alignment`, overlapping or misaligned tensors.
- Chat template: static rules plus a Jinja interpreter that renders the template for probe conversations ("hello", "What is ...", tool calls, date probes, custom text). It shows what the template writes that you did not.
- Dead blocks: Q8_0/Q4_0 blocks with a zero or negative-zero scale that still carry bytes.
- Clean rebuild: writes a new GGUF with the same tensors byte for byte and the trailing data removed, as a Blob download. A chosen template can be replaced.
- Report: copy as Markdown or download JSON.

## Limits
- Static analysis plus a template renderer. It does not run the model. Safetensors and pickle files are not covered.
- A clean verdict means no known trick was found, not a guarantee.
- The Jinja interpreter covers the subset real chat templates use. It matches Python jinja2 on 83 reference renders.
- Tested in headless Edge and against two real files. Not tested on iOS Safari. Very large files rely on `Blob.slice`, and the deep scan on a multi-GB file is untested.

## Tests
    node tests/run.js                 # 179 checks (GGUF reader/writer, audit, Jinja vs jinja2 references)
    node tests/run.js model.gguf ...  # audit + tensor-identical rebuild of real files
    index.html?selftest               # in-page: all 8 specimens must be detected (prints SELFTEST PASS 8/8)
    python tests/make_refs.py         # regenerate the jinja2 reference renders (needs jinja2)

Zero dependencies, zero network requests.
