# VTune Instruction Stall Inspector

A self-contained web viewer for VTune `EuStallSampling` per-instruction exports.

## What it shows

- Kernel/hot-loop sample totals
- Stall-reason breakdown (SBID, Synchronization, Dist/Acc, Pipe, Send, ...)
- Samples by instruction class
- Address-level stall-density map
- Sortable/filterable instruction table with per-reason counts
- **Live GRF** column: unique `rN` base registers live before each instruction
- **▲ Biggest** / **▼ Smaller** hotspot jumps within the current filter
- **Dependencies gutter**: Nsight-style vertical lanes and large filled
  arrowheads pointing to the producer row
- **Waits on** list in the detail panel with clickable producers
- Detail panel with full SASS and per-reason bars

The preloaded dataset is the FMHA BF16 forward result on the Intel Arc Pro B70:

- Kernel: `XeFMHAFwdKernel<...>`
- Workload: batch 1, 12 heads, seq 75,600, hdim 128
- VTune 2026.3 `gpu-hotspots` + `source-analysis=stall-sampling`
- 1,956 instructions, 722 in the hot loop
- 209,599 hot-loop samples
- Top instruction: `0x19cd0` `sync.bar 0x0` (9.0%, Synchronization)

## Hosted app

`https://yiliu30.github.io/xsight/`

Open it like `ui.perfetto.dev`: load the page once, then point it at your own
result. The hosted app is fully static and client-side, so files you open never
leave the browser and there is no backend to upload to.

GitHub Pages serves `main` directly (no build step, `.nojekyll` set), so a push
to `main` is the deploy.

## Open a local result

- Drop a `stall_asm.csv` anywhere on the page.
- Drop a folder that contains `stall_asm.csv` or `fmha_stall_asm.js`.
- Click **Open VTune folder** and select the result directory.
- Click **Open stall_asm.csv** to select a single export.

No upload is performed; the browser reads the selected files locally.

The folder picker looks for `stall_asm.csv`, `fmha_stall_asm.csv`, or
`fmha_stall_asm.js`. It does not yet parse the binary `.vtune`
SQLite/`.lzm` result directly; export `stall_asm.csv` into the result folder
first (see below). If only `sqlite-db/dicer.db` is found, the app says so.

## Run

The app is static. From this directory:

```bash
python3 -m http.server 8765
```

Then open `http://localhost:8765/`.

`index.html` also works from `file://` because the dataset is embedded as
`data/fmha_stall_asm.js`; no fetch is required.

## Privacy

All parsing happens in the browser. The app has no backend and makes no
requests with your opened files.

## Theme

Light theme by default. Use the `◐ Dark` button to switch; the choice is stored
in `localStorage`.

## Live GRF

The Live GRF column is computed from SASS def/use and control-flow liveness:

```text
live_in = use ∪ (live_out - def)
```

It counts unique `rN` base registers only (not `acc`, `f`, `cr`, `sr`, or `a`).
The analysis is conservative. The bundled FMHA hot loop ranges from 20 to 193
live GRF, with the peak at `0x19bf0 dpas.8x8` (193). Loaded `stall_asm.csv`
files get the same computation when they contain `Block N:` labels and
branch targets.

## Hotspot jumps

`▲ Biggest` selects the highest non-zero sample count in the current filter.
`▼ Smaller` selects the next strictly lower sample count, not the absolute
minimum. With nothing selected it goes to the second-largest hotspot; at the
bottom it wraps to the biggest. Both buttons scroll the table row and
address-map bar into view and expand the row limit when needed.

## Dependency arrows

Selecting an instruction draws Nsight-style arrows from its source producers to
the consumer when the producer is in the address map. The `Waits on` list gives
the exact producer address, register/predicate, and instruction; clicking a
producer jumps to it.

The **Stalls per instruction** table has a dedicated **Dependencies** gutter at
the right edge. A consumer row connects into a vertical lane, the lane runs to
the producer row, and a large filled triangular head lands on the producer.
Red arrows are SBID dependencies; violet arrows are other dependencies. When
the producer is outside the visible table, the gutter shows a clickable
`◀ ext 0x... rN` marker; clicking it relaxes filters / row limit so the
producer is visible.

The gutter follows the current table sort. Sort by **Address** for local,
short dependency lanes; sorting by **Samples** shows hotspot rank, so arrows
can span many rows.

Producers are resolved from:

- source `rN` registers (nearest definition),
- predicate producers (`cmp` → `sel`/branch),
- explicit `I@n` / `A@n` / `F@n` SASS dependencies.

In the address map, a producer before the hot-loop range is anchored at the
left edge and labeled `ext 0x...`. In the gutter, the same case is a clickable
`◀ ext` marker. Scoreboard-token waits such as `$11` with no resolvable
register/predicate producer show no arrow and say so.

## Load another VTune export

Use **Load stall_asm.csv**. The app accepts the tab-delimited CSV produced by:

```bash
vtune -report hotspots -r <result-dir> \
  -source-object "computing-task=<full kernel name>" \
  -group-by address \
  -format csv -csv-delimiter tab \
  -limit 100000 \
  -report-output stall_asm.csv
```

Get the full kernel name first:

```bash
vtune -report hotspots -r <result-dir> -group-by computing-task \
  -format csv -csv-delimiter tab -report-output kernels.csv
```

The collection itself is:

```bash
vtune -collect gpu-hotspots \
  -knob gpu-profiling-mode=source-analysis \
  -knob source-analysis=stall-sampling \
  -knob computing-tasks-of-interest='*<Kernel>*' \
  -knob target-gpu=<domain>:<bus>:<dev>.<fn> \
  -result-dir <result-dir> \
  -- <workload>
```

On B70/Xe2 the `xe` observation stream requires root + `--privileged`;
`CAP_PERFMON` alone was not enough. On CRI/Xe3P the skill documents
`CAP_PERFMON` as sufficient.

## Data files

- `data/fmha_stall_asm.js` — preloaded viewer dataset
- `data/fmha_stall_asm.csv` — source VTune `stall_asm.csv` export
- `data/fmha_stall_pc_by_task.csv` — computing-task report for the full name
- `scripts/build_data.py` — regenerate the JS dataset from the CSV
- `docs/source-arrow-sample.html` — arrow-style alignment sample
- `assets/app.js`, `assets/styles.css`, `index.html` — the static viewer

Regenerate the embedded dataset:

```bash
python3 scripts/build_data.py
```

## Attribution

Workflow based on the `cri-vtune-gpu-profiling` skill; the key detail is
`-source-object "computing-task=<full kernel name>"` for per-instruction stalls.
