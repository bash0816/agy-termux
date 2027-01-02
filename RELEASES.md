## 1.6.7 — 2027-01-02 ✅ Current \/ 現行版

Google Antigravity CLI (agy) v1.6.7 対応。Termux 実機検証済み。
agy v1.6.7 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.6.6 — 2027-01-01 ✅

Google Antigravity CLI (agy) v1.6.6 対応。Termux 実機検証済み。
agy v1.6.6 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.6.4 — 2026-12-26 ✅

Google Antigravity CLI (agy) v1.6.4 対応。Termux 実機検証済み。
agy v1.6.4 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.6.0 — 2026-12-24 ✅

Google Antigravity CLI (agy) v1.6.0 対応。Termux 実機検証済み。
agy v1.6.0 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.5.30 — 2026-12-18 ✅

Google Antigravity CLI (agy) v1.5.30 対応。Termux 実機検証済み。
agy v1.5.30 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.5.28 — 2026-12-12 ✅

Google Antigravity CLI (agy) v1.5.28 対応。Termux 実機検証済み。
agy v1.5.28 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.5.25 — 2026-12-10 ✅

Google Antigravity CLI (agy) v1.5.25 対応。Termux 実機検証済み。
agy v1.5.25 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.5.22 — 2026-12-06 ✅

Google Antigravity CLI (agy) v1.5.22 対応。Termux 実機検証済み。
agy v1.5.22 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.5.16 — 2026-12-01 ✅

Google Antigravity CLI (agy) v1.5.16 対応。Termux 実機検証済み。
agy v1.5.16 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.5.9 — 2026-11-24 ✅

Google Antigravity CLI (agy) v1.5.9 対応。Termux 実機検証済み。
agy v1.5.9 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## Unreleased

- `agy --version`（`-v`、`-V`、`version` も同じ）は、本体が取得済みで健全なときだけ、同梱の agy 本体を実行して出力をそのまま表示します。本体が未取得・壊れている・確認できないときは、取得せずに stderr に案内を表示し、標準出力は空のまま終了コード 1 で終了します(本体の取得は `agy` を一度起動すると行われます)。従来、未取得の環境で `agy --version` が取得まで行っていた使い方は、初回は終了コード 1 になります。`AGY_TERMUX_FORCE_LATEST=1` / `AGY_TERMUX_REFRESH=1` を指定した場合は従来どおり、同意を求め、必要なら取得してから実行します。
- `agy update` は、バイナリを取得できたかどうかを含む更新の結果を終了コードで返します。バイナリが未取得のまま終わった場合は終了コード 1 で終了し、その旨を表示します。
- 修正版への最初の `agy update` は古いコードで実行されるため、上記の保証が効かない場合があります。その後 `agy --version` で確認してください。

- `agy --version` (also `-v`, `-V`, `version`) runs the bundled agy binary and prints its output as-is, but only if the binary has already been fetched and is valid. If it is missing, damaged, or cannot be checked, it does not fetch it: it prints a message to stderr, prints nothing to stdout, and exits with status 1 (run `agy` once to fetch the binary). Scripts that relied on `agy --version` fetching the binary on a fresh install now get exit status 1 the first time. With `AGY_TERMUX_FORCE_LATEST=1` or `AGY_TERMUX_REFRESH=1`, the previous behavior is kept: it asks for consent, fetches if needed, then runs.
- `agy update` returns its update result, including whether the binary was fetched, as its exit status. If the binary is still not fetched, it exits with status 1 and prints a message saying so.
- The first `agy update` to the fixed version runs the old code, so the guarantees above may not apply to that run. Check with `agy --version` afterward.

---

## 1.5.5 — 2026-11-14 ✅

Google Antigravity CLI (agy) v1.5.5 対応。Termux 実機検証済み。
agy v1.5.5 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.5.1 — 2026-11-11 ✅

Google Antigravity CLI (agy) v1.5.1 対応。Termux 実機検証済み。
agy v1.5.1 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.4.12 — 2026-11-06 ✅

Google Antigravity CLI (agy) v1.4.12 対応。Termux 実機検証済み。
agy v1.4.12 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.4.10 — 2026-10-31 ✅

Google Antigravity CLI (agy) v1.4.10 対応。Termux 実機検証済み。
agy v1.4.10 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.4.9 — 2026-10-30 ✅

Google Antigravity CLI (agy) v1.4.9 対応。Termux 実機検証済み。
agy v1.4.9 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.4.8 — 2026-10-29 ✅

Google Antigravity CLI (agy) v1.4.8 対応。Termux 実機検証済み。
agy v1.4.8 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.4.7 — 2026-10-24 ✅

Google Antigravity CLI (agy) v1.4.7 対応。Termux 実機検証済み。
agy v1.4.7 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.4.5 — 2026-10-23 ✅

Google Antigravity CLI (agy) v1.4.5 対応。Termux 実機検証済み。
agy v1.4.5 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.4.4 — 2026-10-23 ✅

Google Antigravity CLI (agy) v1.4.4 対応。Termux 実機検証済み。
agy v1.4.4 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.3.3 — 2026-10-22 ✅

Google Antigravity CLI (agy) v1.3.3 対応。Termux 実機検証済み。
agy v1.3.3 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.3.2 — 2026-10-15 ✅

Google Antigravity CLI (agy) v1.3.2 対応。Termux 実機検証済み。
agy v1.3.2 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.3.1 — 2026-10-14 ✅

Google Antigravity CLI (agy) v1.3.1 対応。Termux 実機検証済み。
agy v1.3.1 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.3.0 — 2026-10-12 ✅

Google Antigravity CLI (agy) v1.3.0 対応。Termux 実機検証済み。
agy v1.3.0 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.2.16 — 2026-10-05 ✅

Google Antigravity CLI (agy) v1.2.16 対応。Termux 実機検証済み。
agy v1.2.16 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.2.14 — 2026-10-01 ✅

Google Antigravity CLI (agy) v1.2.14 対応。Termux 実機検証済み。
agy v1.2.14 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.2.12 — 2026-09-29 ✅

Google Antigravity CLI (agy) v1.2.12 対応。Termux 実機検証済み。
agy v1.2.12 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.2.11 — 2026-09-25 ✅

Google Antigravity CLI (agy) v1.2.11 対応。Termux 実機検証済み。
agy v1.2.11 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.2.10 — 2026-09-25 ✅

Google Antigravity CLI (agy) v1.2.10 対応。Termux 実機検証済み。
agy v1.2.10 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.2.9 — 2026-09-24 ✅

Google Antigravity CLI (agy) v1.2.9 対応。Termux 実機検証済み。
agy v1.2.9 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.2.3 — 2026-09-16 ✅

Google Antigravity CLI (agy) v1.2.3 対応。Termux 実機検証済み。
agy v1.2.3 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.2.2 — 2026-09-13 ✅

Google Antigravity CLI (agy) v1.2.2 対応。Termux 実機検証済み。
agy v1.2.2 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.2.1 — 2026-09-12 ✅

Google Antigravity CLI (agy) v1.2.1 対応。Termux 実機検証済み。
agy v1.2.1 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.28 — 2026-09-10 ✅

Google Antigravity CLI (agy) v1.1.28 対応。Termux 実機検証済み。
agy v1.1.28 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.27 — 2026-09-06 ✅

Google Antigravity CLI (agy) v1.1.27 対応。Termux 実機検証済み。
agy v1.1.27 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.26 — 2026-09-05 ✅

Google Antigravity CLI (agy) v1.1.26 対応。Termux 実機検証済み。
agy v1.1.26 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.24 — 2026-09-04 ✅

Google Antigravity CLI (agy) v1.1.24 対応。Termux 実機検証済み。
agy v1.1.24 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.23 — 2026-09-02 ✅

Google Antigravity CLI (agy) v1.1.23 対応。Termux 実機検証済み。
agy v1.1.23 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.22 — 2026-08-28 ✅

Google Antigravity CLI (agy) v1.1.22 対応。Termux 実機検証済み。
agy v1.1.22 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.20 — 2026-08-26 ✅

Google Antigravity CLI (agy) v1.1.20 対応。Termux 実機検証済み。
agy v1.1.20 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.19 — 2026-08-24 ✅

Google Antigravity CLI (agy) v1.1.19 対応。Termux 実機検証済み。
agy v1.1.19 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.18 — 2026-08-23 ✅

Google Antigravity CLI (agy) v1.1.18 対応。Termux 実機検証済み。
agy v1.1.18 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.17 — 2026-08-22 ✅

Google Antigravity CLI (agy) v1.1.17 対応。Termux 実機検証済み。
agy v1.1.17 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.14 — 2026-08-20 ✅

Google Antigravity CLI (agy) v1.1.14 対応。Termux 実機検証済み。
agy v1.1.14 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.13 — 2026-08-16 ✅

upstream google-antigravity/antigravity-cli@1.1.13 追従。

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.12 — 2026-08-14 ✅

Google Antigravity CLI (agy) v1.1.12 対応。Termux 実機検証済み。
agy v1.1.12 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.10 — 2026-08-05 ✅

Google Antigravity CLI (agy) v1.1.10 対応。Termux 実機検証済み。
agy v1.1.10 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.9 — 2026-08-02 ✅

Google Antigravity CLI (agy) v1.1.9 対応。Termux 実機検証済み。
agy v1.1.9 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.8 — 2026-07-31 ✅

Google Antigravity CLI (agy) v1.1.8 対応。Termux 実機検証済み。
agy v1.1.8 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.7 — 2026-07-27 ✅

Google Antigravity CLI (agy) v1.1.7 対応。Termux 実機検証済み。
agy v1.1.7 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.6 — 2026-07-25 ✅

Google Antigravity CLI (agy) v1.1.6 対応。Termux 実機検証済み。
agy v1.1.6 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.5 — 2026-07-23 ✅

Google Antigravity CLI (agy) v1.1.5 対応。Termux 実機検証済み。
agy v1.1.5 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.4 — 2026-07-19 ✅

Google Antigravity CLI (agy) v1.1.4 対応。Termux 実機検証済み。
agy v1.1.4 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.3 — 2026-07-17 ✅

Google Antigravity CLI (agy) v1.1.3 対応。Termux 実機検証済み。
agy v1.1.3 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.2 — 2026-07-15 ✅

Google Antigravity CLI (agy) v1.1.2 対応。Termux 実機検証済み。
agy v1.1.2 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.1 — 2026-07-14 ✅

Google Antigravity CLI (agy) v1.1.1 対応。Termux 実機検証済み。
agy v1.1.1 support. Verified on Termux (Android ARM64).

`agy update` コマンドのバージョン比較ロジックを堅牢化。
Improved robustness of the `agy update` version comparison logic.

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.1.0 — 2026-07-09 ✅

Google Antigravity CLI (agy) v1.1.0 対応。Termux 実機検証済み。
agy v1.1.0 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.0.16 — 2026-07-04 ✅

Google Antigravity CLI (agy) v1.0.16 対応。Termux 実機検証済み。
agy v1.0.16 support. Verified on Termux (Android ARM64).

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.0.14 — 2026-07-01 ✅

upstream google-antigravity/antigravity-cli 1.0.14 追従。faccessat2 syscall による SIGSYS クラッシュを LD_PRELOAD shim で修正し、バージョンpin化により今後の破壊的変更の即時波及を防止。

```sh
npm install -g @bash0816/agy-termux
```

---

# Releases: @bash0816/agy-termux

---

## 1.0.12 — 2026-06-27 ✅

Google Antigravity CLI (agy) v1.0.12 対応。Termux 実機検証済み。

agy v1.0.12 support. Verified on Termux (Android ARM64).

- 安定性・互換性の改善 / Stability and compatibility improvements
- README / NOTICE.md 整備、npm 公開 / Added bilingual README, NOTICE.md, published to npm

```sh
npm install -g @bash0816/agy-termux
```

---

## 1.0.10-1 — 2026-06-23 (internal validation / 内部検証版)

Termux Android ARM64 互換性対応。npm 未公開の技術検証版。

Termux Android ARM64 compatibility support. Internal validation only, not published to npm.

---