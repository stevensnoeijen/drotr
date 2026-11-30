# REA trial (rea-agents 6.10.1, CLI via npx) — results
No analysis engine available (no Ghidra/Java, Hopper, IDA, rizin, pwntools python) -> analyze/decompile/search/trace all fail with provider_unavailable.
Worked (engine-free): audit-release-exposure, inspect-artifact (EXE), inspect-pe-imports, inspect-pe-resources, inspect-binary-hardening, inspect-byte-entropy.
Findings: DRACULA.EXE is a Win32 PE (not DOS) importing KERNEL32, USER32, GDI32, ADVAPI32, WINMM, DDRAW, DSOUND, smackw32.DLL.
Entropy: EXE 5.60, BATTLE.ART 6.77 (packed/compressed-ish pixel data), BRASOV.MAP 1.04 (sparse/structured grid), FILES.BIN 4.79.
Data formats: inspect-artifact rejects .ART and FILES.BIN ("unsupported binary format"), misclassifies .MAP as "source-map". REA has no generic custom-format decoder.
Raw outputs: *.txt in this dir.
