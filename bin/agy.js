#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const INSTALL_DIR = path.join(os.homedir(), '.agy-termux');
const CONSENT_FILE = path.join(INSTALL_DIR, '.consent');

const { createConsent } = require('../lib/consent');
const consent = createConsent({ file: CONSENT_FILE, fs, stdin: process.stdin, stderr: process.stderr });
// 同意の拒否・入力なしのときに出す文言(取得を始める前に止まった場合で共通に使う)
const MSG_DOWNLOAD_DECLINED = '[agy] 同意されなかったため、バイナリは取得しません。取得するには、もう一度 agy を実行して同意してください';
const MSG_COMPAT_DECLINED = '[agy] 互換調整に同意されなかったため、バイナリは取得しません。取得するには、もう一度 agy を実行して同意してください';
const MSG_NO_INPUT = '[agy] 同意の入力がありません。端末から agy を実行してください';

// agy の版は major.minor.patch(先頭ゼロなしの 10 進数)。npm のコマンドに入れる版は、この形式のものだけにする
const STRICT_VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

// このパッケージ自身の版(読めないときは undefined)
function ownPackageVersion() {
  try { return require('../package.json').version; } catch { return undefined; }
}

// 通常の --version(FORCE_LATEST / REFRESH なし)で本体の版を表示できないときの案内(stderr に出す行)。state は missing / invalid / unknown
function renderVersionUnavailable(state, tag, pkgVersion) {
  if (state === 'missing') {
    return [
      `[agy] 本体 ${tag} は未取得のため、版を表示できません(異常ではありません)。`,
      '  agy を一度起動すると取得します(約91MB・初回のみ・数分かかることがあります)。',
    ];
  }
  if (state === 'invalid') {
    return [
      `[agy] 取得済みの本体 ${tag} を確認できないため、版を表示できません(壊れている、または読めない可能性があります)。`,
      '  agy を起動すると取得し直します。起動で失敗した場合は、そこに表示される原因に従ってください。',
    ];
  }
  const reinstall = typeof pkgVersion === 'string' && STRICT_VERSION_RE.test(pkgVersion)
    ? `  パッケージが壊れている可能性があります。npm install -g @bash0816/agy-termux@${pkgVersion} で入れ直してください。`
    : '  パッケージが壊れている可能性があります。インストールしている版を指定して npm で入れ直してください。';
  return [
    '[agy] 固定版の設定または互換性情報を確認できないため、版を表示できません。',
    reinstall,
    '  入れ直しても続く場合は agy を起動すると、同意のあとに詳細が表示されることがあります。',
  ];
}

// bin/agy.js は "<prefix>/lib/node_modules/@bash0816/agy-termux/bin/agy.js" に配置される
// (npmのグローバルインストールの標準レイアウト)。ここから4階層上がprefixになる。
// 純粋な文字列パス計算のみ行うため、テストではfsアクセスなしで検証できる。
function computePrefixFromRealFilePath(realFilePath) {
  const packageRoot = path.resolve(path.dirname(realFilePath), '..');
  const candidatePrefix = path.resolve(packageRoot, '..', '..', '..', '..');
  const expectedPackageRoot = path.join(candidatePrefix, 'lib', 'node_modules', '@bash0816', 'agy-termux');
  if (path.resolve(expectedPackageRoot) !== packageRoot) {
    return null;
  }
  return candidatePrefix;
}

function detectOwnPrefix() {
  // fs.realpathSync(__filename) を基点にすることで、symlink経由の起動でも実体のパスで判定する。
  const realFile = fs.realpathSync(__filename);
  return computePrefixFromRealFilePath(realFile);
}

// バイナリ同期(lib/binary-cache.js の syncBinary)に渡す依存を組み立てる
// require は呼び出し時に行い、起動時の読み込みを避ける
async function buildSyncDeps() {
  const bc = require('../lib/binary-cache');
  const { fetchPinnedMeta, downloadBinary } = require('../lib/downloader');
  const meta = await fetchPinnedMeta();
  const prefix = process.env.PREFIX || '/data/data/com.termux/files/usr';
  const isPatch = bc.needsPatch();
  // プロセス生存確認。ESRCH のときだけ「存在しない」と判定し、それ以外は unknown として残す
  const killPid = (pid) => {
    try { process.kill(pid, 0); return 'alive'; } catch (e) { return e && e.code === 'ESRCH' ? 'esrch' : 'unknown'; }
  };
  // 同意は保存済みの同意ファイルで判定する。未保存の互換調整は、取得の直前に gateCompat で確認する(拒否・入力なしは不許可)
  const onPhase = (label) => process.stderr.write('[agy] ' + (label === '取得します...' ? meta.tagName + ' のバイナリを取得します(初回のみ・数分かかることがあります。次回からは取得しません)' : label) + '\n');
  return {
    meta,
    dir: INSTALL_DIR,
    isPatch,
    hasConsent: (key) => consent.hasConsent(key),
    fsDeps: fs,
    loaderExists: () => fs.existsSync(path.join(prefix, 'glibc', 'lib', 'ld-linux-aarch64.so.1')),
    confirmCompat: async () => (await consent.gateCompat()) === 'granted',
    onPhase,
    progress: true,
    install: async (file) => {
      await bc.installBinary({
        download: downloadBinary,
        patch: (buf) => require('../lib/patcher').applyVA39Patch(buf),
        fs,
        pid: process.pid,
        randomHex: () => require('crypto').randomBytes(4).toString('hex'),
        onPhase,
        progress: true,
      }, { meta, isPatch, unverified: false, file });
    },
    prune: (pinTag) => bc.prune({
      readdirSync: fs.readdirSync,
      statSync: fs.statSync,
      unlinkSync: fs.unlinkSync,
      killPid,
      now: Date.now,
    }, { dir: INSTALL_DIR, pinTag }),
    listManualCleanup: () => bc.listManualCleanup({
      readdirSync: fs.readdirSync,
      statSync: fs.statSync,
    }, { dir: INSTALL_DIR }),
    out: () => {},
    err: () => {},
  };
}

// 起動前の確認(loader・同意・互換調整)。同意の入力は端末から行う
async function preflight() {
  const prefix = process.env.PREFIX || '/data/data/com.termux/files/usr';
  const loader = path.join(prefix, 'glibc', 'lib', 'ld-linux-aarch64.so.1');
  if (!fs.existsSync(loader)) return { ok: false, status: 'error', reason: 'loader' };
  // 取得に必要な同意(download・互換調整)を一括で確認する
  const gate = await consent.ensureFetchConsent({ isPatch: require('../lib/binary-cache').needsPatch() });
  if (gate.ok) return { ok: true };
  if (gate.result === 'no_input') return { ok: false, status: 'error', reason: 'no_input' };
  return { ok: false, status: 'skipped', reason: gate.stage === 'download' ? 'consent_declined' : 'compat_declined' };
}

// 確認を通してからバイナリを同期する。確認で止まった場合は結果オブジェクトで返す
async function syncWithGates() {
  const pre = await preflight();
  if (!pre.ok) {
    return { status: pre.status, reason: pre.reason, detail: '', tag: '', deleted: { count: 0, bytes: 0 } };
  }
  return require('../lib/binary-cache').syncBinary(await buildSyncDeps());
}

// 行の配列を標準出力・標準エラーへ出す(stream が 'err' なら標準エラー)
function printLines(lines) {
  for (const l of lines) {
    if (l.stream === 'err') console.error(l.text);
    else console.log(l.text);
  }
}

// 例外から結果に載せる情報を作る(同名の項目だけをコピーし、無い項目は省略する)
function errorInfo(e) {
  const info = {};
  for (const k of ['code', 'httpStatus', 'errno', 'path', 'stage']) {
    if (e && e[k] !== undefined) info[k] = e[k];
  }
  info.detail = (e && e.message) || String(e);
  return info;
}

// 同期を実行し、例外は結果オブジェクト(status 'error')に変換して返す
async function syncResultOrError() {
  try {
    return await syncWithGates();
  } catch (e) {
    return {
      status: 'error',
      reason: (e && typeof e.code === 'string' && e.code) || 'E_UNKNOWN',
      detail: (e && e.message) || String(e),
      tag: '',
      deleted: { count: 0, bytes: 0 },
      error: errorInfo(e),
    };
  }
}

// 親へ結果を fd 3 に 1 行の JSON で渡す。書込みの失敗は無視する
function writeResultFd(result) {
  try { fs.writeSync(3, JSON.stringify(result) + '\n'); } catch {}
}

async function main() {
  const args = process.argv.slice(2);
  // --version / -v / -V / version は本体の --version として扱い、版は本体の出力を返す
  const versionMode = ['--version', '-v', '-V', 'version'].includes(args[0]);
  if (versionMode) args[0] = '--version';

  // --self-check[=<nonce>][ --deep]: 同意・ネットワーク・書き込みより前に返す自己診断
  if (args[0] === '--self-check' || (typeof args[0] === 'string' && args[0].startsWith('--self-check='))) {
    const { runSelfCheck } = require('../lib/self-check');
    const nonce = args[0].includes('=') ? args[0].slice(args[0].indexOf('=') + 1) : undefined;
    const deep = args[1] === '--deep';
    const r = runSelfCheck({ pkgRoot: path.resolve(__dirname, '..'), nonce, deep, cacheDir: INSTALL_DIR });
    if (r.ok) {
      if (r.line) console.log(r.line);
      process.exit(0);
    }
    console.error('[agy] self-check failed: ' + r.problems.join(', '));
    process.exit(1);
  }

  if (['update','--update','upgrade'].includes(args[0])) {
    // 判定ロジックは lib/audited-update.js に分離(監査済み版を基準にする)
    const { spawnSync } = require('child_process');
    const { renderFinal, renderUnknownResult, parseResult, cacheStateLine } = require('../lib/render-final');
    const { runSyncChild } = require('../lib/run-sync-child');
    // 更新後の新しいコードから呼ばれる同期専用の経路。更新判定は行わない
    if (args[1] === '--sync-binary-only') {
      const resultFd = args.includes('--result-fd=3');
      const result = await syncResultOrError();
      if (resultFd) {
        // 親へ結果を渡す。最終行は出さない(進捗は標準エラーに出ている)
        writeResultFd(result);
        process.exit(result.status === 'error' ? 1 : result.status === 'skipped' ? 10 : 0);
      }
      const rf = renderFinal({ installed: false, result });
      printLines(rf.lines);
      process.exit(rf.code);
    }
    const { runUpdate, createDeps, normalizeTag } = require('../lib/audited-update');
    const pkg = require('../package.json');
    const r = await runUpdate(createDeps({
      spawnSync,
      realpathSync: fs.realpathSync,
      filename: __filename,
      https: require('https'),
      env: process.env,
      out: (m) => console.log(m),
      err: (m) => console.error(m),
      computePrefix: computePrefixFromRealFilePath,
      pkgVersion: pkg.version,
      notifiedFile: path.join(INSTALL_DIR, '.notified'),
      preflight,
    }));
    // 起動前の確認(loader・同意・互換調整)で止まった場合
    if (r.preflight) {
      const rf = renderFinal({ installed: false, result: { status: r.preflight.status, reason: r.preflight.reason, detail: '', tag: '', deleted: { count: 0, bytes: 0 } } });
      printLines(rf.lines);
      process.exit(rf.code);
    }
    if (r.code !== 0) process.exit(r.code);
    // 版が変わっていない(install されなかった)場合
    if (!r.installed) {
      // 監査済み版は新しいが公開待ちで見送った場合は、更新できていないことを毎回示す(詳細な通知は未通知のときだけ出る)
      if (r.outcome === 'deferred') {
        console.log('[agy] 更新候補 ' + r.aud + ' がありますが、公開状況の確認が取れていないため見送り中です(使用中: ' + r.from + ')');
      }
      // いまのキャッシュの状態を調べる。update は FORCE_LATEST の影響を受けないため、その変数を外した env で判定する
      let ins;
      try {
        const { inspectPinned } = require('../lib/binary-cache');
        const { readPinnedMeta } = require('../lib/downloader');
        const envNoLatest = { ...process.env };
        delete envNoLatest.AGY_TERMUX_FORCE_LATEST;
        ins = inspectPinned({ readPinnedMeta, installDir: INSTALL_DIR, env: envNoLatest });
      } catch {
        ins = { state: 'unknown', tag: null };
      }
      // 有効なキャッシュがあれば、通信・同意・起動前の確認は行わず、状態だけを示して終了する
      if (ins.state === 'ok') {
        console.log(cacheStateLine(ins.state, ins.tag));
        process.exit(0);
      }
      // missing / invalid / unknown は同期する(同意・loader の確認を経て取得し、結果を示す)
      const result = await syncResultOrError();
      const rf = renderFinal({ installed: false, result });
      printLines(rf.lines);
      process.exit(rf.code);
    }
    // 更新後の package.json をディスクから読み直す(require のキャッシュは使わない)
    let newVer;
    try {
      newVer = JSON.parse(fs.readFileSync(path.join(r.pkgDir, 'package.json'), 'utf8')).version;
    } catch { newVer = undefined; }
    if (newVer !== r.aud) {
      const prefixDir = path.resolve(r.pkgDir, '..', '..', '..', '..');
      console.error('[agy] 更新後のパッケージの版が想定 (' + r.aud + ') と異なります (実際 ' + newVer + ')。npm install -g --prefix ' + prefixDir + ' @bash0816/agy-termux@' + r.aud + ' を実行してください');
      process.exit(1);
    }
    // 旧版には binary-cache.js が無いので、同期は行わず案内だけ出す
    if (!fs.existsSync(path.join(r.pkgDir, 'lib', 'binary-cache.js'))) {
      console.log('[agy] パッケージを ' + r.from + ' → ' + r.aud + ' に更新しました');
      console.error('[agy] バイナリ: このバージョンには同期機能が無いため同期していません。版が一致しない場合は AGY_TERMUX_REFRESH=1 agy を実行してください');
      process.exit(1);
    }
    // 新しいコードに同期を任せる。結果は fd 3 で受け取る
    const c = await runSyncChild({
      execPath: process.execPath,
      script: path.join(r.pkgDir, 'bin', 'agy.js'),
      args: ['update', '--sync-binary-only', '--result-fd=3'],
    });
    // error または signal で終わった子の出力は、正しい JSON でも採用しない
    const parsed = c.error || c.signal ? null : parseResult(c.text);
    // current / synced は、結果の tag が監査済み版 (r.aud) と一致するものだけ採用する
    const tagMismatch = parsed !== null && (parsed.status === 'current' || parsed.status === 'synced') && (normalizeTag(parsed.tag) === null || normalizeTag(parsed.tag) !== normalizeTag(r.aud));
    const result = tagMismatch ? null : parsed;
    const rf = result
      ? renderFinal({ installed: true, from: r.from, to: r.to, result })
      : renderUnknownResult({ from: r.from, to: r.to, cause: tagMismatch ? 'tag mismatch' : c.error ? (c.error.code || c.error.message) : c.signal ? 'signal ' + c.signal : 'exit ' + c.code });
    printLines(rf.lines);
    process.exit(rf.code);
  }
  const prefix = process.env.PREFIX || '/data/data/com.termux/files/usr';
  const loader = path.join(prefix, 'glibc', 'lib', 'ld-linux-aarch64.so.1');
  if (!fs.existsSync(loader)) {
    console.error('[agy] glibc loader が見つかりません。');
    console.error('  pkg install glibc-repo && pkg install glibc'); process.exit(1);
  }
  // 通常の --version(FORCE_LATEST / REFRESH なし)は、固定版の本体が手元に無いときに取得しない。
  // 本体が取得済みで健全なときだけ本体の --version を実行し、それ以外は stderr に案内して終了コード 1(stdout は空)。
  // 同意ゲートより前に判定する(通信・同意・取得判定はしない)。設定の読み込み失敗(require 時の例外を含む)は unknown として扱う
  const plainVersion = versionMode && process.env.AGY_TERMUX_FORCE_LATEST !== '1' && process.env.AGY_TERMUX_REFRESH !== '1';
  let pinnedOk = false;
  if (plainVersion) {
    let pinned;
    try {
      const { inspectPinned } = require('../lib/binary-cache');
      const { readPinnedMeta } = require('../lib/downloader');
      pinned = inspectPinned({ readPinnedMeta, installDir: INSTALL_DIR });
    } catch {
      pinned = { state: 'unknown', tag: null };
    }
    if (pinned.state !== 'ok') {
      renderVersionUnavailable(pinned.state, pinned.tag, ownPackageVersion()).forEach((l) => console.error(l));
      process.exit(1);
    }
    pinnedOk = true;
  }
  if (!pinnedOk) {
    const g = await consent.gateDownload();
    if (g === 'declined') { console.error(MSG_DOWNLOAD_DECLINED); process.exit(versionMode ? 1 : 0); }
    if (g === 'no_input') { console.error(MSG_NO_INPUT); process.exit(1); }
  }

  const { fetchLatestMeta, fetchPinnedMeta, downloadBinary } = require('../lib/downloader');
  const { describeFailure } = require('../lib/errors');
  const bc = require('../lib/binary-cache');
  const glibcLib = path.join(prefix, 'glibc', 'lib');
  const isPatch = bc.needsPatch();

  const useLatest = process.env.AGY_TERMUX_FORCE_LATEST === '1';
  const forceRefresh = process.env.AGY_TERMUX_REFRESH === '1';
  if (useLatest) {
    process.stderr.write('[agy] AGY_TERMUX_FORCE_LATEST: 検証されていない最新版を使用します（自己責任）\n');
    process.stderr.write('[agy] 最新リリース情報を取得中...\n');
  }
  // 取得(メタ情報・バイナリ)で投げられた例外は、原因別の行で表示して終了する
  const failAndExit = (err) => {
    const lines = describeFailure(errorInfo(err));
    lines.forEach((l, i) => console.error(i === 0 ? '[agy] ' + l : l));
    process.exit(1);
  };
  let meta;
  try {
    meta = useLatest ? await fetchLatestMeta() : await fetchPinnedMeta();
  } catch (err) {
    failAndExit(err);
  }
  const { tagName, downloadUrl, sha256Tar, sha256Binary } = meta;

  // VA39 pin の入口検査。キャッシュを採用する前に、期待値が有効でなければここで止める(キャッシュの有無に関わらず検査する)
  try { bc.assertVa39Entry(meta, { isPatch, unverified: useLatest }); } catch (err) { failAndExit(err); }

  // 版付きのキャッシュ先(検証済みは agy-<tag>.<ext>、FORCE_LATEST は unverified/ 配下)
  const { file: tmp } = bc.cachePaths({ dir: INSTALL_DIR, tag: tagName, isPatch, unverified: useLatest });
  // VA39 pin は期待サイズも要求する。キャッシュの健全性チェック(サイズ + ELFマジックバイト)。壊れている場合は再取得させる
  const expectedSize = isPatch && !useLatest ? meta.expectation.va39_patched_size : undefined;
  // 'ok' | 'missing' | 'invalid'。取得の予告に理由を出すため状態を保持する
  const cacheState = bc.inspectFile({ fs, file: tmp, expectedSize });
  const cacheHit = !forceRefresh && cacheState === 'ok';
  // 通常の --version は、再検査で本体が無い・壊れていたとき(最初の検査後に入れ替わった場合)も取得に進まない
  if (plainVersion && !cacheHit) {
    renderVersionUnavailable(cacheState, tagName, ownPackageVersion()).forEach((l) => console.error(l));
    process.exit(1);
  }

  // バイナリを取得して配置する。取得の前に予告を出す(取得の進捗はダウンロード側が出す)
  const install = async (reason) => {
    // 取得の直前に同意を確認する(download・互換調整)。拒否・入力なしのときは取得しない。
    // 自己回復('self_heal')もここを通るので、互換調整が未同意なら取得しない
    const gate = await consent.ensureFetchConsent({ isPatch });
    if (!gate.ok) {
      if (gate.result === 'no_input') { console.error(MSG_NO_INPUT); process.exit(1); }
      console.error(gate.stage === 'download' ? MSG_DOWNLOAD_DECLINED : MSG_COMPAT_DECLINED);
      process.exit(versionMode ? 1 : 0);
    }
    // 取得の理由を示す。自己回復('self_heal')は直前に専用の行を出しているので、ここでは出さない
    const preface = {
      refresh: `AGY_TERMUX_REFRESH=1 のため、${tagName} のバイナリを取得し直します`,
      missing: `${tagName} のバイナリが未取得のため取得します(初回のみ・数分かかることがあります。次回からは取得しません)`,
      invalid: `${tagName} のバイナリが壊れているか期待と異なるため取得し直します`,
    }[reason];
    if (preface) process.stderr.write('[agy] ' + preface + '\n');
    // 取得前に既存キャッシュは消さない。配置は一時ファイル経由の rename で行う
    await bc.installBinary({
      download: downloadBinary,
      patch: (buf) => require('../lib/patcher').applyVA39Patch(buf),
      fs,
      pid: process.pid,
      randomHex: () => require('crypto').randomBytes(4).toString('hex'),
      onPhase: (label) => process.stderr.write('[agy] ' + label + '\n'),
      progress: true,
    }, { meta, isPatch, unverified: useLatest, file: tmp });
  };

  const { spawn } = require('child_process');
  // loader を 1 回起動して終了を待つ。spawn の直前に標準入力を止める
  const runLoader = () => new Promise((resolve) => {
    process.stdin.pause();
    const child = spawn(loader, ['--library-path', glibcLib, tmp, ...args], {
      stdio: 'inherit',
      env: Object.assign({}, process.env, {
        LD_PRELOAD: path.join(__dirname, "..", "lib", "native", "sigsys_shim.so"),
        SSL_CERT_FILE: path.join(prefix, 'etc', 'tls', 'cert.pem'),
        GODEBUG: 'netdns=cgo',
      }),
    });
    child.on('exit', (code, signal) => resolve({ code, signal }));
    child.on('error', err => {
      console.error(`[agy] ${err.message}`);
      process.exit(1);
    });
  });
  // 必要なら取得してから loader を起動する
  const launchOnce = async (needInstall, reason) => {
    if (needInstall) {
      try { await install(reason); } catch (err) { failAndExit(err); }
    }
    return runLoader();
  };

  // 自己回復は launch 全体で 1 回だけ。キャッシュの実体が消えていた場合に限り、取得し直して起動する
  let recovered = false;
  let r = await launchOnce(!cacheHit, forceRefresh ? 'refresh' : cacheState);
  if (!r.signal && r.code !== 0 && !fs.existsSync(tmp) && !recovered && !plainVersion) {
    recovered = true;
    process.stderr.write('[agy] キャッシュが入れ替わったため、取得し直して起動します...\n');
    r = await launchOnce(true, 'self_heal');
  }
  process.exit(r.signal ? 1 : (r.code ?? 0));
}
if (require.main === module) {
  main().catch(err => {
    const lines = require('../lib/errors').describeFailure(errorInfo(err));
    lines.forEach((l, i) => console.error(i === 0 ? '[agy] ' + l : l));
    process.exit(1);
  });
}

module.exports = { computePrefixFromRealFilePath, detectOwnPrefix, buildSyncDeps, preflight, syncWithGates };
