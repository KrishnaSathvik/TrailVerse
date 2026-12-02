# Defect: Context.dev concurrency limit makes the official-page reader nondeterministic

**Type:** research-layer reliability defect · **Found:** 2026-12-01, during the travel-legs before/after evaluation · **Status:** fixed in the working tree (not deployed) after the experiment. HTML is read direct-first, Context.dev serves PDFs behind a shared limiter, and the reader and fallback reason are now in telemetry. See [trailie-legs-reliability-fixes-2026-12-01.md](trailie-legs-reliability-fixes-2026-12-01.md) §3.

## Summary

With `TRAILIE_OFFICIAL_PAGE_READER=contextdev`, most official-page reads silently fall back to the direct axios reader. The evidence broker sends page reads in parallel, but the current Context.dev plan allows **one concurrent request**. Every read that overlaps another in-flight read is rejected with an HTTP 4xx rate-limit response (429). The 4xx shows in the observer as axios `ERR_BAD_REQUEST`. `readerWithFallback` then uses the direct reader.

The read still succeeds, so the user never sees an error. The problem is that **which reader served a page depends on request timing**. The two readers return materially different evidence:

| | Context.dev | Direct reader (fallback) |
|---|---|---|
| Text kept | main-content Markdown, up to 40,000 chars | regex-stripped HTML, cut at **8,000 chars** |
| PDFs | yes | no |
| Long-page rules | kept (e.g. Glacier's 21 ft vehicle limit at ~3.8k chars) | can be lost past the cut (same rule at ~13.4k chars) |

The same question can therefore get different evidence on different runs. That is a production-readiness problem as well as a problem for evaluations.

## Evidence

Observed with the read-only `scrapePage` observer, which logs path, latency, outcome and credits, never content:

| Run | Context.dev reads | Succeeded | Rejected → direct fallback | Fallback rate |
|---|---|---|---|---|
| Baseline (cd19435), web + MCP | 94 | 36 | 58 | **62%** |
| After-legs (10098cb), web + MCP | 98 | 37 | 61 | **62%** |

The aggregate rate held steady across runs, but the per-scenario mix did not. For example, Grand Canyon accessibility on web read 12 official pages in one run and 3 in the other. See [trailie-travel-legs-eval-2026-12-01.md](trailie-travel-legs-eval-2026-12-01.md), "Evidence comparability".

- Every failure was a fast 4xx (72–593 ms, median 213 ms), never a timeout. That pattern is a concurrency rejection, not slow pages.
- Successful reads had a median latency of 405 ms (p90 about 2.6 s, max 6.8 s) and cost 1 credit each.
- The observer records axios's `ERR_BAD_REQUEST`, which covers any 4xx. The 429 attribution comes from the plan's documented single-request limit and the timing pattern. The observer was kept unchanged for comparability, so it does not log the status code.
- The failures cluster in turns that read 3 or more pages, such as Grand Canyon heat safety, Grand Canyon accessibility and Olympic no-car.

## Where it happens

- `server/src/services/providers/directOfficialPageEvidenceProvider.js`: `readerWithFallback` treats *any* Context.dev error as a reason to fall back. That is correct for availability, but it also hides rate limiting.
- `server/src/services/evidenceBrokerRuntime.js` dispatches page-read requests concurrently. Nothing limits concurrency per provider.
- Telemetry reports both readers as `direct_official_page`. Only the `reader` field on the raw page tells them apart, and it doesn't reach `[Trailie model_first]` telemetry. **Without the observer this defect is invisible.**

## Options (to evaluate later, not now)

1. **Shared bounded limiter for Context.dev** (concurrency = plan limit) inside the research layer, with a short queue wait. Reads that would exceed an overall research deadline go straight to the direct reader. Risk: serialising about 6 reads at about 400 ms each adds about 2 s or more per turn. Measure that before adopting it.
2. **Improve the direct reader** first: raise the 8,000-char cut toward about 40k with safeguards. The 2026-12-01 reader audit found that most of the HTML benefit comes from this cut, not from Context.dev. Then use Context.dev only for PDFs, where it adds unique value. Far fewer concurrent calls follow.
3. **Expose the reader in telemetry** (`reader: context_dev | direct`, plus `fallbackReason`), so fallback rates are visible in production and in evals without an observer.
4. A plan upgrade. **Deferred**: don't pay to work around an architecture gap until options 1–2 are measured.

## Constraints recorded

- No change to the reader's concurrency, provider configuration or plan during the travel-legs experiment.
- Any fix must keep the "Context.dev can never make an official page unreachable" guarantee.
