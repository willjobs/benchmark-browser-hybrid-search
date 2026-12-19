# Browser-local hybrid search benchmark

**Decision: start with NumPy + SQLite FTS5 inside the existing Pyodide worker.** It meets the provisional interaction target at the tested desktop sizes, performs exact vector search, supports native lexical phrases and Boolean queries, and avoids a second SQLite runtime or a separate JavaScript index with duplicate data. Keep a separate sqlite-vec WASM adapter as a possible future optimization if demanding filtered searches become a bottleneck. Orama is viable for small indexes but its persistence overhead and native hybrid failure at 100,000 passages are material.

## Compatibility

All successful tests built the corpus in memory in a dedicated worker on ordinary localhost HTTP. The browser reported `crossOriginIsolated=false`; the server supplied no COOP or COEP headers. All measured HTTP requests were local asset retrievals. No query strings, comment bodies, vectors, or results were uploaded. GitHub Pages deployment itself was outside scope and was not tested. The prior downloader-wheel test establishes the choice of Pyodide version, but this harness did not repeat downloader execution.

| Candidate | Browser implementation and versions | License | Gate |
|---|---|---|---|
| NumPy + FTS5 | Pyodide 0.28.3 / Python 3.13.2, NumPy 2.2.5, SQLite 3.39.0 | Pyodide MPL-2.0; Python PSF; NumPy BSD-3-Clause; SQLite public domain | Pass, `ENABLE_FTS5=1` after explicit sqlite3 package load |
| sqlite-vec + FTS5 | npm `sqlite-wasm-vec@0.1.11`, SQLite 3.51.0, vec v0.1.7-alpha.2 | Wrapper Apache-2.0; sqlite-vec MIT/Apache-2.0 dual license | Pass, separate in-memory SQLite WASM; vec0 metadata-filtered cosine query and FTS5 |
| Upstream demo build | `sqlite-vec-wasm-demo@0.1.9` | MIT OR Apache | Fail, Emscripten postRun assertion on initialization; no timings treated as valid |
| Orama | `@orama/orama@3.1.18`, local OSS browser bundle | Apache-2.0 | Pass, native lexical/vector/hybrid; native hybrid fails at 100k |

The Pyodide version is deliberately the one already verified with the production downloader. It is older than the current 314.0.8 release available at the time of this benchmark. Verify again if upgrading. The current published PyPI sqlite-vec 0.1.9 wheels list macOS, Linux and Windows native architectures, with no Pyodide wheel. Upstream also has an experimental Pyodide CI path and an open support issue. The supplemental browser probe confirmed SQLite was compiled with OMIT_LOAD_EXTENSION=1 and that the Python Connection lacks both load_extension and enable_load_extension. Calling the latter raised AttributeError. Thus loading a precompiled extension into this exact Pyodide build is unavailable; the separate prebuilt browser runtime was the supported comparison path. The tested separate SQLite runtime is a third-party distribution and uses a pre-v1 extension; vet its supply chain and release policy if adopted.

LanceDB was excluded. Its browser WASM proposal explicitly limits the web client to published read-only HTTP-hosted tables. We found no maintained browser-local dynamic write path matching this workload.

### Cold runtime footprint and initialization

The following uses the local run at 1,000 passages. Bytes are unique response bodies reported by browser resource timing for runtime initialization, with the worker and common fixture code excluded. Local HTTP was uncompressed. Transfer sizes include headers and account for browser caching; both init times include a fresh worker and runtime instantiation. This is not simulated slow-network loading.

| Engine | Cold body MB | Cold transferred MB | Warm transferred MB | Cold init ms | Warm init ms |
|---|---:|---:|---:|---:|---:|
| numpy | 15.94 | 15.94 | 8.65 | 2924.7 | 2962.3 |
| vec | 2.27 | 2.28 | 0.00 | 91.9 | 73.5 |
| orama | 0.08 | 0.08 | 0.00 | 17.2 | 11.8 |

For this project, Pyodide and likely NumPy will already be in use for data analysis. The incremental download for this baseline is at most the measured 3.11 MB NumPy wheel and 0.57 MB SQLite wheel, and smaller if already cached or loaded. The second SQLite engine adds 2.27 MB; Orama's bundled JS adds about 78 KB. Model weights are shared across candidates and excluded from these runtime figures.

## Workload and validation

* Local benchmark on Apple M1 Pro, 10 logical cores, 32 GiB RAM, Darwin 25.6.0, Chrome 159.0.8154.108, December 19, 2026. A fresh browser context at each size and two independent worker builds except the small quality set (one). Four measured iterations of six queries across three filter scenarios after one complete warmup. Timing is via the browser's monotonic high-resolution clock. Query end-to-end is page-to-worker message and return; core measures the worker dispatch through candidate result. No production rendering or model inference in these figures.
* Counts are 1,000 passages / 336 comments, 10,000 / 3,350, 50,000 / 16,788, 100,000 / 33,461. Each seeded comment spans one to five passages. Text includes recurrent form-letter phrases, names, and varying lengths. Metadata includes topic, group and dates. The corpus and 384-float vector matrices are identical across engines. Synthetic normalized vectors have no semantic meaning and are used only in throughput tests. The small quality datasets use model-derived vectors.
* FTS5 uses the default unicode61 tokenizer and BM25 (implicit AND for whitespace phrases); Orama uses its own default English tokenizer, with exact token matching selected and fuzzy tolerance disabled. Rank-fusion experiments combine the first 100 lexical and first 100 semantic candidates using reciprocal rank fusion, constant 60, equal weights and ascending passage ID on a score tie. Return ten passages, with comment deduplication for quality analysis. Orama native hybrid separately uses its integrated score-normalization and weighting algorithm; its performance and relevance are labeled independently.
* Broad filter is topic (roughly 1/6 of passages); selective filter is group plus date (roughly 1/36 in stress data). SQLite vec0 receives metadata criteria in its KNN SQL; NumPy scores all vectors and masks before sorting and selecting; Orama receives a numeric where clause. Reference is a distinct JavaScript float-product accumulation and sort, with filters tested **before** selection. Top-k lists were checked for set recall and valid metadata, including empty-reference cases.
* Build measures ingest, engine/index construction and structured clone to the worker after fixture generation. Fixture generation is omitted from build and responsiveness measurement. The synthetic text and vectors are generated on the main thread for reproducibility; real ingest should instead generate and transfer batches in the worker. Quality inputs are generated, with no live docket downloads or API quota used.

## Local performance

All latency values in the following table are user-facing p95 milliseconds, including worker request/response transfers. Each cell is unfiltered / broad / selective. Results CSV and JSON contain the medians, core latency, sample counts, and all individual rounds. The main-thread interval sampler targeted 20 ms. It is a coarse responsiveness check, not a UI animation test.

| Engine | Passages | Build median ms | Lexical | Semantic | RRF hybrid | Native hybrid |
|---|---:|---:|---|---|---|---|
| numpy | 1000 | 62.8 | 1.1 / 1.3 / 1.0 | 1.8 / 1.7 / 1.7 | 2.9 / 3.0 / 2.5 | — |
| numpy | 10000 | 333.0 | 4.5 / 6.1 / 4.6 | 10.1 / 8.5 / 8.2 | 14.6 / 14.7 / 12.6 | — |
| numpy | 50000 | 1488.7 | 19.8 / 28.6 / 21.8 | 48.1 / 39.2 / 36.9 | 66.9 / 66.1 / 58.2 | — |
| numpy | 100000 | 3044.5 | 38.6 / 56.7 / 43.5 | 96.4 / 75.8 / 73.0 | 133.4 / 132.6 / 115.2 | — |
| vec | 1000 | 82.5 | 0.8 / 1.0 / 0.8 | 1.2 / 0.5 / 0.4 | 2.4 / 2.1 / 1.1 | — |
| vec | 10000 | 439.6 | 3.8 / 5.4 / 4.2 | 8.7 / 3.0 / 1.9 | 14.8 / 10.8 / 6.7 | — |
| vec | 50000 | 2034.7 | 18.2 / 26.8 / 20.6 | 42.8 / 13.6 / 8.3 | 68.5 / 51.0 / 31.5 | — |
| vec | 100000 | 4035.4 | 37.4 / 54.4 / 42.6 | 87.6 / 27.3 / 16.4 | 140.5 / 102.0 / 63.3 | — |
| orama | 1000 | 79.7 | 0.7 / 0.6 / 0.3 | 1.4 / 0.4 / 0.3 | 2.1 / 0.9 / 0.5 | 2.3 / 0.8 / 0.4 |
| orama | 10000 | 683.6 | 7.5 / 5.6 / 3.2 | 14.5 / 2.8 / 1.3 | 21.2 / 8.0 / 4.1 | 23.0 / 8.6 / 4.0 |
| orama | 50000 | 3671.9 | 73.3 / 65.8 / 50.3 | 78.6 / 14.9 / 5.6 | 149.9 / 76.8 / 55.1 | 164.9 / 79.1 / 55.3 |
| orama (native ranker run) | 100000 | 6707.0 | — | — | — | failed |
| orama (RRF-only repeat) | 100000 | 6650.5 | 235.3 / 207.9 / 181.3 | 171.5 / 40.0 / 11.3 | 395.4 / 240.9 / 192.2 | skipped |

At 10k, all three are comfortably inside the provisional 200 ms p95 target. At 100k the baseline and sqlite-vec continue to meet it on this desktop. sqlite-vec's prefiltered vector search is particularly beneficial at selective sizes, although its unfiltered RRF is comparable to NumPy at each size. Its build time is consistently higher. The baseline's vector kernel currently multiplies the entire matrix even for selective filters; a subset gather or partitioned matrix for very selective filters could improve this without new runtime dependencies.

Orama loads rapidly and selective token/vector search is fast. Its unfiltered lexical and semantic costs rise substantially at 50k. At 100k the initial build succeeded but the first warmup using the native combined ranker threw `RangeError: Maximum call stack size exceeded`. A source inspection of the built and unminified Orama package shows the normalized-score aggregation invokes `Math.max.apply` over candidate score arrays. With a low similarity threshold (-1) to make the vector candidate set comparable to exhaustive cosine search, that exceeds the argument limit at this workload. The application-level RRF repeat succeeded twice at 100k, with exact semantic recall and correct filters. At that size it still substantially exceeds the 200 ms goal on unfiltered RRF (395.4 ms), and the build takes about 6.65 s.

## Quality and provenance

The 48-passage synthetic quality corpus has 24 comments, six topics and variants. It includes names, Unicode text, template and personalized letters, and topical distractors. Quantized ONNX MiniLM embeds the documents and paraphrased queries; vectors use mean pooling and L2 normalization. The specific model revision is `751bff37182d3f1213fa05d7196b954e230abad9`, with a 22,972,370-byte quantized ONNX file SHA-256 `afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1`. The local batched embedding step for 54 synthetic texts/queries took 177 ms in the Node CPU runtime after model load, separate from the browser benchmark. Browser model inference was not measured.

Across the completed local and CI throughput and first quality runs, 1,314 independent reference comparisons all gave cosine top-10 set recall of 1.00, and there were zero filter violations in 15,030 measured queries. The small quality set is deliberately easy: judged topical comment P@10 averages 0.300 for lexical and hybrid, 0.294 for semantic; each topic only has four distinct relevant comments, so the absolute P@10 ceiling per query is low. Relevant-comment recall is 1.000 for lexical and hybrid, 0.986 for semantic, identical for all three. All common model-based comparisons are tied on this repetitive fixture; they cannot establish superiority of one ranker.

The richer 16-passage evidence fixture tests personalized form letters, opposite viewpoints, multi-topic comments, names, punctuation, and queries using vocabulary different from the passage. Its independently assigned passage relevance labels are in evidence-fixture.js, with comment-level nDCG@10 retaining the first ranked passage per comment. The result file retains returned IDs, actual excerpts, and comments for inspection.

| Engine | Lexical nDCG@10 | Semantic nDCG@10 | RRF nDCG@10 | Native hybrid nDCG@10 |
|---|---:|---:|---:|---:|
| NumPy + FTS5 | 0.305 | 0.984 | 0.960 | — |
| sqlite-vec + FTS5 | 0.305 | 0.984 | 0.960 | — |
| Orama | 0.273 | 0.984 | 0.960 | 0.960 |

The second quality corpus makes the benefit of semantic search clear. Lexical query terms intentionally differ from some relevant text, so lexical search misses four of the six scenarios on all candidates. Semantic and RRF retrieve all or almost all relevant comments. RRF slightly reduces nDCG versus pure semantic in this particular suite because a lexical distractor can move up; the small sample does not warrant changing fusion weights. The quality results should be used for regression, with additional human judgments on real docket-like queries required before optimizing rank weights.

Evidence regressions:

- All engines returned personalized letter passage 2, the only reference to Elena Ortiz, when filtering group 9. Its group representative passage 1 would have hidden that evidence.
- All engines returned passage 13 from a three-topic comment when filtering the privacy topic and searching for home addresses. The unrelated air and water passages from the same comment were not returned.
- FTS5 token phrases correctly returned the case-insensitive name, no nonexistent match, and the three expected Boolean NOT hits. Its default Unicode tokenizer treats hyphenation as a token separator and folds diacritics. Therefore a quote of drinking water also returns drinking-water, and Jose Garcia also returns José García. Those are correct **token-phrase** semantics but differ from literal journalistic evidence lookup.
- Orama's fallback is a case-insensitive substring scan over filtered original texts, independent of its native tokenizer. It passed all seven literal regression queries, including exclusion of the hyphenated and accent-folded variants. The fallback has no native Boolean grammar, and substring boundaries require further checks for strict whole-word matching.
- Both SQLite backends should use their FTS mode for token/Boolean queries and a separate original-text literal verifier for exact evidence (explicit accent, Unicode normalization, case, punctuation and word-boundary options). The verifier must examine all eligible candidates, with filtering before top-k; use a full filtered scan if FTS tokenization would otherwise cause false negatives. Preserve actual original matched passage and offsets for citations. This distinction should be visible in UI search mode semantics.

## Persistence and memory

All successful save operations were immediately reloaded into a new engine instance or SQLite connection in the same worker, and then queried against the reference. The NumPy snapshot figure combines SQLite serialized bytes and the raw float32 matrix; tested reload time is for the SQLite connection only, with matrix and metadata still in worker memory. A real full restart requires also persisting and reconstructing matrix, passage mapping, and metadata arrays. sqlite-vec uses its exported database bytes and SQLite deserialize, with the extension registered in the new connection. Its database still needs the application's passage-to-comment mapping, alongside the snapshot. Orama saves its own structure plus documents to JSON and loads that JSON into a fresh DB. This measured JSON representation includes stored vector documents and index vectors and is not an optimized binary plugin format.

| Engine | Passages | Saved MB | Reload ms | Max main-thread interval ms |
|---|---:|---:|---:|---:|
| numpy | 1000 | 2.05 | 2.0 | 21.4 |
| numpy | 10000 | 20.19 | 1.9 | 42.8 |
| numpy | 50000 | 101.73 | 3.4 | 99.4 |
| numpy | 100000 | 201.83 | 6.2 | 225.4 |
| vec | 1000 | 2.26 | 2.3 | 21.2 |
| vec | 10000 | 21.14 | 4.3 | 34.3 |
| vec | 50000 | 104.05 | 10.8 | 114.2 |
| vec | 100000 | 206.77 | 19.5 | 227.0 |
| orama | 1000 | 10.62 | 31.1 | 21.7 |
| orama | 10000 | 161.75 | 388.0 | 37.1 |
| orama | 50000 | failed | — | 123.0 |
| orama (RRF-only repeat) | 100000 | failed | — | 238.3 |

Orama JSON serialization failed consistently in Chrome at both 50k and 100k with `RangeError: Invalid string length`. At 10k, the JSON is already about 162 MB, compared with 20–21 MB for the pair of SQLite implementations. A binary format or chunking with tested incremental restore might address this but was beyond the simple adapter. The same-worker experiment measures the engine's deserialization cost only. A separate IndexedDB browser-restart experiment below tests complete snapshot write and recovery with passage metadata.

Worker execution generally kept the main thread responsive at smaller sizes. The interval reached 167–238 ms for the large 100k workloads, due in part to large structured clone messages and the synchronous reference oracle on the main thread. Production code should generate embeddings in the worker and use transfers/batches; avoid cloning entire vectors or computing the reference oracle on the UI thread. The fixture-generation time was outside this check and browser/UI rendering was not measured.

A separate non-timing run used fresh Chrome instances, sampled browser process IDs with CDP SystemInfo.getProcessInfo, and summed their RSS via ps ~every 100 ms while initializing, building and executing five RRF queries. The idle baseline includes Chrome and an empty harness page. Peak includes browser processes, the main-thread generated corpus, worker runtime and data copies, and transient memory. Shared resident pages may be double-counted and short spikes missed; this is not a precise measure of worker memory or physical memory pressure. Snapshot operations were excluded from this separate run.

| Engine | Passages | Idle MB | Approximate peak MB | Peak-minus-idle MB |
|---|---:|---:|---:|---:|
| numpy | 1000 | 652 | 948 | 297 |
| numpy | 10000 | 653 | 1119 | 465 |
| numpy | 50000 | 637 | 1626 | 989 |
| numpy | 100000 | 652 | 2438 | 1786 |
| vec | 1000 | 639 | 749 | 110 |
| vec | 10000 | 648 | 842 | 194 |
| vec | 50000 | 649 | 1229 | 580 |
| vec | 100000 | 642 | 1690 | 1049 |
| orama | 1000 | 651 | 715 | 64 |
| orama | 10000 | 641 | 904 | 263 |
| orama | 50000 | 648 | 1490 | 842 |
| orama | 100000 | 640 | 2228 | 1588 |

The memory figures are large even for the baseline. Large dataset construction has multiple copies of the vectors and text in the current harness. In production, the worker should own those buffers and reuse the downloader's existing Pyodide runtime. At 100k passages a 384-dimensional float32 matrix alone is 153.6 MB. The peak RSS measurements are a reason to test a staged/batched ingestion path and mobile devices before committing to the highest size.

### Recovery after browser restart

A fresh temporary Chrome profile saved the full snapshot (including mapping rows and, for NumPy, the embedding matrix) to IndexedDB. The entire browser was closed and reopened with the same profile, new worker and same localhost origin. Each candidate recovered without reindexing and reproduced the lexical, semantic and RRF result IDs at 1k and 10k. Restore timings exclude runtime initialization but include reading IndexedDB, structured cloning to a fresh worker, and reconstruction. Write timings include exporting and storing the complete snapshot. Payload bytes are the sum of serialized components, excluding database overhead.

| Engine | Passages | Full payload MB | Write ms | Restart restore ms | Result IDs identical |
|---|---:|---:|---:|---:|---|
| numpy | 1000 | 2.44 | 24.3 | 29.3 | yes |
| numpy | 10000 | 24.11 | 107.9 | 237.7 | yes |
| vec | 1000 | 2.65 | 14.8 | 10.5 | yes |
| vec | 10000 | 25.06 | 108.0 | 59.7 | yes |
| orama | 1000 | 18.36 | 359.5 | 134.6 | yes |
| orama | 10000 | 184.29 | 2680.4 | 1088.5 | yes |

The original sqlite-vec 10k restart attempt failed in the third-party wrapper allocator, which acquired a heap view before growing WASM memory. Reallocating first and then acquiring a current heap view fixed recovery on the two-size repeat. The initial failure and retry are retained. Orama’s restart payload is larger than its post-query JSON snapshot at the same size because this separate run exports the fresh index before query warmup and includes the original passage mapping. Both paths encounter the high serialized storage cost. This test used an explicit IndexedDB snapshot for each engine, so recovery does not depend on COOP/COEP or an OPFS VFS.

## Cross-browser confirmation

The GitHub Actions [matrix run](https://github.com/willjobs/benchmark-browser-hybrid-search/actions/runs/50543516164) executed Chromium, Firefox and WebKit on Ubuntu runners, with no failures in the 48-passage quality corpus and both 1k and 10k stress sizes. All supported engines built fresh worker indexes and completed query checks, snapshot/restore and cosine/filter correctness. The runners used different CPUs, so timings are within-run comparisons and do not rank browsers. WebKit is a useful compatibility signal but does not substitute for testing Safari on an Apple device.

| Browser (runner CPU) | Engine | 10k RRF unfiltered p95 ms | 10k RRF selective p95 ms |
|---|---|---:|---:|
| chromium 161.0.8219.4 (AMD EPYC 9V74 80-Core Processor) | numpy | 7.1 | 7.2 |
| chromium 161.0.8219.4 (AMD EPYC 9V74 80-Core Processor) | vec | 9.6 | 4.6 |
| chromium 161.0.8219.4 (AMD EPYC 9V74 80-Core Processor) | orama | 10.2 | 1.4 |
| firefox 162.0.1 (AMD EPYC 7763 64-Core Processor) | numpy | 9.0 | 8.0 |
| firefox 162.0.1 (AMD EPYC 7763 64-Core Processor) | vec | 11.0 | 6.0 |
| firefox 162.0.1 (AMD EPYC 7763 64-Core Processor) | orama | 27.0 | 8.0 |
| webkit 27.2 (Intel(R) Xeon(R) 6975P-C) | numpy | 7.0 | 6.0 |
| webkit 27.2 (Intel(R) Xeon(R) 6975P-C) | vec | 8.0 | 5.0 |
| webkit 27.2 (Intel(R) Xeon(R) 6975P-C) | orama | 17.0 | 3.0 |

## Integration recommendation

**Default:** Python-side implementation with FTS5 and NumPy inside Pyodide, invoked through the existing browser worker. Use SQLite integer row IDs linked to immutable application passage and comment IDs, keep normalized embeddings as contiguous float32 matrices and metadata arrays, and keep RRF and aggregation explicit. Native Python can use the same search code and schemas (subject to runtime SQLite compatibility). There is no need to make the search implementation part of the downloader package's public API or force users who only need download functionality to install NumPy. The search adapter may start in an optional Python search module in the application, with a thin worker-side TypeScript wrapper; later move it into the Python package if the same API is required by native consumers.

**Fallback / optimization:** if measurements from larger real-world dockets show selective-filter latency or memory pressure is decisive, evaluate the sqlite-vec adapter with a reviewed, maintained WASM distribution. The measurements indicate substantially faster selective query performance at 50–100k and lower standalone RSS than the current NumPy harness. The tradeoff is a second runtime, duplicate SQLite state, a distinct native/Pyodide integration path and pre-v1 extension API. Consider a NumPy subset-gather optimization and batched ingestion first. Orama has a compelling tiny startup footprint and quick selective searches, especially for a standalone JS application. For this Pyodide-based application it would add a separate data/index representation, strict evidence scanning, storage work, and an integrated ranker workaround. Those costs outweigh its small-data speed advantage.

A small worker transport interface could be expressed as follows. The engine must return exact matches for filters, preserve source passage identity, and rank passages before the comment aggregation. The outer adapter should return the best eligible matching passage per comment along with additional matched passages when requested, and continue fetching ranked candidate pages until ten distinct comments or exhaustion.

```ts
type Passage = {
  passageId: string;
  commentId: string;
  text: string;
  start: number; // byte or character units explicitly specified by ingest
  end: number;
  topicId?: string;
  groupId?: string;
  submittedAt: string;
  embedding: Float32Array;
};
type Filters = { topicIds?: string[]; groupIds?: string[]; from?: string; to?: string };
type SearchRequest = {
  mode: "lexical" | "exact" | "semantic" | "hybrid";
  text: string;
  vector?: Float32Array;
  filters?: Filters;
  limit: number;
};
type SearchHit = {
  commentId: string;
  passageId: string;
  score: number;
  excerpt: string;
  spans: { start: number; end: number }[];
};
interface SearchBackend {
  build(passages: AsyncIterable<Passage>): Promise<void>;
  search(request: SearchRequest): Promise<SearchHit[]>;
  serialize(): Promise<Uint8Array>;
  restore(snapshot: Uint8Array): Promise<void>;
}
```

The runtime API should treat lexical token/Boolean matching as distinct from exact original-text matching and let the caller choose. Validate filter/date semantics and result IDs in a shared contract test. The browser worker owns transient index state and persistent storage (e.g. an IndexedDB snapshot with schema, model and dataset version); the Python module owns ranking and candidate retrieval, with no browser UI or storage dependencies.

### Limitations

- This measures synthetic in-memory construction and search on one capable desktop and Linux lab runners. The stress test vectors are random, not a realistic semantic distribution. Synthetic passages are mostly limited to six topics and heavy repetition; real dockets can have much longer documents, skewed terms and metadata, and substantially more complex filtering. Quality tests are small and binary judged.
- The timing harness uses six deterministic query vectors, two builds, and four repetitions per query per size. Reported p95s are empirical and sensitive to JIT, garbage collection, scheduling, and hardware. The candidate pool is fixed at 100 for application RRF. Orama native fusion may process larger candidate sets. A quality ranking comparison should expand judgments and tune candidate pool with held-out data.
- The current query adapter returns top passages then deduplicates for analysis; it does not over-fetch to guarantee exactly ten distinct comments. Score spans and full pagination are not implemented. The proposed production interface includes these semantics.
- The browser workers used ordinary localhost and no external requests during index or query. GitHub Actions used localhost on the runner. The separate IndexedDB restart run establishes recovery on local Chrome through 10k; deployed Pages origin, mobile Safari, actual offline startup, eviction and browser quota limits remain untested.
- Pyodide 0.28.3 and NumPy 2.2.5 and the separate prebuilt sqlite-vec runtime are pinned to specific versions; new Pyodide/SQLite/Orama releases may change behavior. We did not compile any custom WASM runtimes. The upstream demo's failure and Orama native ranker failure are retained as machine-readable gate results.
- RSS is an approximate Chrome process measurement only. Browser-specific peak worker memory and platform memory pressure behavior remain unknown; restart latency is measured on Chrome only through 10k.

## Reproduction and sources

- [Local main run](results.json), [CSV](results.csv), [100k Orama RRF repeat](orama-rrf-100k.json), [CSV](orama-rrf-100k.csv).
- [Demo initialization failure](upstream-demo-gate.json), [evidence tests and Pyodide extension gate](evidence-results.json), [RSS samples](memory-results.json), [restart recovery](persistence-results.json), [sqlite-vec restart retry](persistence-vec-retry.json).
- [Chromium CI](ci-results/benchmark-chromium/results-chromium.json), [Firefox CI](ci-results/benchmark-firefox/results-firefox.json), [WebKit CI](ci-results/benchmark-webkit/results-webkit.json).
- [Harness instructions](README.md), [Pyodide 0.28.3 loading/deployment](https://pyodide.org/en/0.28.3/usage/downloading-and-deploying.html), [SQLite FTS5 documentation](https://www.sqlite.org/fts5.html), [SQLite-vec releases](https://github.com/asg017/sqlite-vec/releases), [SQLite-vec Pyodide support issue](https://github.com/asg017/sqlite-vec/issues/135), [SQLite-vec publication on PyPI](https://pypi.org/project/sqlite-vec/), [separate SQLite WASM wrapper](https://github.com/yangbooom/sqlite-wasm-vec), [Orama OSS documentation](https://docs.orama.com/docs/orama-js/search), [RRF paper](https://cormack.uwaterloo.ca/cormack/cormacksigir09-rrf.pdf), [LanceDB browser proposal](https://github.com/lancedb/lancedb/discussions/3329), [MiniLM model revision](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9).
