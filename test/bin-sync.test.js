'use strict';

// 起動(launch)の配線スモークテスト。実物の bin/agy.js を子プロセスで起動し、
// キャッシュの miss / hit / 旧形式の不整合 / AGY_TERMUX_REFRESH / 取得失敗の挙動を確認する
// 通信は test/helpers/mock-https.js で偽物にし、実ネットワークには触れない

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const h = require('./helpers/wiring');
const { DEFAULT_URL } = require('../lib/audited-update');

const TARBALL_URL = 'https://mock.test/agy_cli_linux_arm64.tar.gz';
// 偽バイナリの大きさ(下限 10MiB を満たす)
const BIN_SIZE = 10 * 1024 * 1024 + 4096;

const roots = [];
after(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

// MOCK_ROUTES の JSON に url への応答を書く(既存の応答は残す)。既定の url は tarball
function setRoute(routesFile, route, url = TARBALL_URL) {
  const routes = fs.existsSync(routesFile) ? JSON.parse(fs.readFileSync(routesFile, 'utf8')) : {};
  routes[url] = route;
  fs.writeFileSync(routesFile, JSON.stringify(routes, null, 2));
}

// 監査済み版(DEFAULT_URL)の応答として tag_name を書く
function setAuditedRoute(routesFile, version) {
  setRoute(routesFile, { kind: 'body', body: JSON.stringify({ tag_name: version }) }, DEFAULT_URL);
}

// テストごとに独立した一時ディレクトリを作り、pinVersion の偽 tarball を持つ package を配置する
// url は pin の download_url(既定は TARBALL_URL)
function setup(name, { pkgVersion, pinVersion, url = TARBALL_URL }) {
  const root = h.makeRoot();
  roots.push(root);
  const dir = h.newDir(root, name);
  const prefix = path.join(dir, 'prefix');
  const home = path.join(dir, 'home');
  fs.mkdirSync(home, { recursive: true });

  const pkgDir = h.stdPackageDir(prefix);
  h.makePackageFromWorktree(pkgDir);
  const bin = h.makeBinary(path.join(dir, 'bin-src'), pinVersion);
  h.writePin(pkgDir, {
    version: pkgVersion,
    tagName: pinVersion,
    url,
    sha256Tar: bin.sha256Tar,
    sha256Binary: bin.sha256Binary,
  });
  h.makeFakeLoader(prefix);
  h.writeConsent(home, { download: true, compat: true });

  const routes = path.join(dir, 'routes.json');
  setRoute(routes, { kind: 'file', file: bin.tarPath }, url);

  return {
    dir,
    agy: path.join(pkgDir, 'bin', 'agy.js'),
    home,
    prefix,
    fakeBin: h.makeFakeNpm(dir),
    npmLog: path.join(dir, 'npm.log'),
    mockLog: path.join(dir, 'https.log'),
    loaderLog: path.join(dir, 'loader.log'),
    pkgDir,
    routes,
    cacheDir: path.join(home, '.agy-termux'),
  };
}

// agy を引数なしで起動する(launch 経路)。MOCK_ROUTES は常に渡す
function launch(sb, env = {}) {
  return h.runAgy(sb, [], { MOCK_ROUTES: sb.routes, ...env });
}

// agy update を起動する。MOCK_ROUTES は常に渡す
function update(sb, env = {}) {
  return h.runAgy(sb, ['update'], { MOCK_ROUTES: sb.routes, ...env });
}

// url の GET が何回呼ばれたか(既定は tarball)
function countGets(sb, url = TARBALL_URL) {
  return h.readLog(sb.mockLog).filter((l) => l === 'GET ' + url).length;
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

// 旧形式のキャッシュ(.bin)用の偽バイナリ。AGYVER の版だけが違う
function legacyBinary(version) {
  const buf = Buffer.alloc(BIN_SIZE);
  buf[0] = 0x7f;
  buf.write('ELF', 1, 'latin1');
  buf.write(`AGYVER:${version}\n`, 4, 'ascii');
  return buf;
}

test('L1 launch miss: キャッシュが無ければ取得してから loader を起動する', () => {
  const sb = setup('l1', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  const r = launch(sb);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /LOADER_RAN version=1\.3\.0 /);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'agy-1.3.0.bin')), true);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, '.version')), false);
  assert.equal(countGets(sb), 1);
  assert.match(r.stderr, /\[agy\] 1\.3\.0 のバイナリが未取得のため取得します\(初回のみ・数分かかることがあります。次回からは取得しません\)/);
});

test('L2 launch hit: キャッシュがあれば取得せず loader を起動する', () => {
  const sb = setup('l2', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  const first = launch(sb);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(countGets(sb), 1);

  const second = launch(sb);
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /LOADER_RAN version=1\.3\.0 /);
  assert.equal(countGets(sb), 1);
});

test('L3 旧形式の不整合キャッシュは使わず、旧ファイルには触れない', () => {
  const sb = setup('l3', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  fs.mkdirSync(sb.cacheDir, { recursive: true });
  const legacyBin = path.join(sb.cacheDir, '.bin');
  const legacyVersion = path.join(sb.cacheDir, '.version');
  fs.writeFileSync(legacyBin, legacyBinary('1.2.16'));
  fs.writeFileSync(legacyVersion, '1.3.0');
  const before = [sha256File(legacyBin), sha256File(legacyVersion)];

  const r = launch(sb);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /LOADER_RAN version=1\.3\.0 /);
  assert.doesNotMatch(r.stdout, /1\.2\.16/);
  assert.equal(countGets(sb), 1);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'agy-1.3.0.bin')), true);
  assert.deepEqual([sha256File(legacyBin), sha256File(legacyVersion)], before);
});

test('L4 AGY_TERMUX_REFRESH=1 は既存キャッシュがあっても取得し直す', () => {
  const sb = setup('l4', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  const first = launch(sb);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(countGets(sb), 1);

  const second = launch(sb, { AGY_TERMUX_REFRESH: '1' });
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /LOADER_RAN version=1\.3\.0 /);
  assert.equal(countGets(sb), 2);
});

test('L5 REFRESH で取得に失敗したら救済せず非ゼロで終了し、既存ファイルを壊さず tmp を残さない', () => {
  const sb = setup('l5', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  const first = launch(sb);
  assert.equal(first.status, 0, first.stderr);
  const target = path.join(sb.cacheDir, 'agy-1.3.0.bin');
  const before = sha256File(target);

  setRoute(sb.routes, { kind: 'corrupt' });
  const r = launch(sb, { AGY_TERMUX_REFRESH: '1' });
  assert.notEqual(r.status, 0);
  assert.doesNotMatch(r.stdout, /LOADER_RAN/);
  assert.equal(sha256File(target), before);
  assert.deepEqual(h.listDir(sb.cacheDir).filter((n) => n.endsWith('.tmp')), []);
});

test('F1 流れ1: 旧形式キャッシュがあり版が監査済み版より新しいとき、update は版別ファイルを取得し、旧ファイルは掃除する', () => {
  const sb = setup('f1', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  setAuditedRoute(sb.routes, '1.2.16');
  fs.mkdirSync(sb.cacheDir, { recursive: true });
  const legacyBin = path.join(sb.cacheDir, '.bin');
  const legacyVersion = path.join(sb.cacheDir, '.version');
  fs.writeFileSync(legacyBin, legacyBinary('1.2.16'));
  fs.writeFileSync(legacyVersion, '1.3.0');
  // prune は直近 10 分以内に書かれたファイルを消さないため、旧形式の名前は 1 日前の mtime にしておく
  const oldTime = new Date(Date.now() - 24 * 60 * 60 * 1000);
  fs.utimesSync(legacyBin, oldTime, oldTime);
  fs.utimesSync(legacyVersion, oldTime, oldTime);

  const r = update(sb);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /使用中の 1\.3\.0 は、公開されている監査済み版 \(1\.2\.16\) より新しいため、更新はしません\(ダウングレードもしません\)/);
  assert.doesNotMatch(r.stdout, /Already on latest audited version/);
  // 旧形式だけで版別キャッシュが無いので「同期が必要」となり、update は取得して結果を示す。
  // 取得に成功すると afterSuccess の掃除で旧形式の .bin / .version は削除される。rm の案内は出ない
  assert.match(r.stdout, /\[agy\] バイナリを 1\.3\.0 に取得しました/);
  assert.equal(countGets(sb), 1);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'agy-1.3.0.bin')), true);
  assert.equal(fs.existsSync(legacyBin), false);
  assert.equal(fs.existsSync(legacyVersion), false);
  assert.doesNotMatch(r.stdout, /rm -f -- /);
  assert.deepEqual(h.readLog(sb.npmLog), []);

  // 2 回目の update は、有効なキャッシュがあるので取得せず、状態だけを示す
  const again = update(sb);
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /\[agy\] バイナリは取得済みです \(1\.3\.0\)/);
  assert.equal(countGets(sb), 1);
});

test('F2 流れ2: update で版が上がると、新しいパッケージの pin で新しい版を取得して起動する', () => {
  const OLD_URL = 'https://mock.test/agy-1.2.14.tar.gz';
  const NEW_URL = 'https://mock.test/agy-1.3.0.tar.gz';
  const sb = setup('f2', { pkgVersion: '1.2.14', pinVersion: '1.2.14', url: OLD_URL });

  // 新しいパッケージ(版 1.3.0)を用意する
  const newPkg = h.makePackageFromWorktree(path.join(sb.dir, 'new-pkg'));
  const newBin = h.makeBinary(path.join(sb.dir, 'bin-130'), '1.3.0');
  h.writePin(newPkg, {
    version: '1.3.0',
    tagName: '1.3.0',
    url: NEW_URL,
    sha256Tar: newBin.sha256Tar,
    sha256Binary: newBin.sha256Binary,
  });
  setRoute(sb.routes, { kind: 'file', file: newBin.tarPath }, NEW_URL);
  setAuditedRoute(sb.routes, '1.3.0');

  // (a) 旧版で起動する
  const first = launch(sb);
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /LOADER_RAN version=1\.2\.14 /);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'agy-1.2.14.bin')), true);
  assert.equal(countGets(sb, OLD_URL), 1);

  // (b) update で 1.3.0 に上げる
  const r = update(sb, { MOCK_NPM_VIEW: '1.3.0', FAKE_NPM_NEW_PKG: newPkg });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /1\.2\.14 → 1\.3\.0 に更新します/);
  assert.match(r.stdout, /\[agy\] 1\.2\.14 → 1\.3\.0 に更新しました/);
  assert.match(r.stderr, /1\.3\.0 のバイナリを取得します\(初回のみ・数分かかることがあります。次回からは取得しません\)/);
  assert.deepEqual(h.readLog(sb.npmLog), [
    'view @bash0816/agy-termux@latest version',
    `install -g --prefix ${sb.prefix} @bash0816/agy-termux@1.3.0`,
  ]);
  const pkgJson = JSON.parse(fs.readFileSync(path.join(sb.prefix, 'lib', 'node_modules', '@bash0816', 'agy-termux', 'package.json'), 'utf8'));
  assert.equal(pkgJson.version, '1.3.0');
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'agy-1.3.0.bin')), true);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'agy-1.2.14.bin')), true);
  assert.equal(countGets(sb, NEW_URL), 1);

  // (c) 新版で起動する。取得は増えない
  const second = launch(sb);
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /LOADER_RAN version=1\.3\.0 /);
  assert.equal(countGets(sb, NEW_URL), 1);
});

// 新しいパッケージ(版 version)を用意し、url の応答と pin を書く。戻り値は新パッケージの pkgDir
function makeNewPkg(sb, name, version, url) {
  const newPkg = h.makePackageFromWorktree(path.join(sb.dir, name));
  const bin = h.makeBinary(path.join(sb.dir, name + '-bin'), version);
  h.writePin(newPkg, {
    version,
    tagName: version,
    url,
    sha256Tar: bin.sha256Tar,
    sha256Binary: bin.sha256Binary,
  });
  setRoute(sb.routes, { kind: 'file', file: bin.tarPath }, url);
  return newPkg;
}

// キャッシュ内の全ファイルの sha256(ファイル名 → sha)
function cacheShas(sb) {
  return Object.fromEntries(fs.readdirSync(sb.cacheDir).map((f) => [f, sha256File(path.join(sb.cacheDir, f))]));
}

test('M1 移行: 旧 npm 基準コード(6e47c7a)から update しても、更新後の最初の launch で 1 回だけ取得する', () => {
  const OLD_URL = 'https://mock.test/agy-1.2.14.tar.gz';
  const NEW_URL = 'https://mock.test/agy-1.3.0.tar.gz';
  const sb = setup('m1', { pkgVersion: '1.2.14', pinVersion: '1.2.14', url: OLD_URL });

  // pkgDir の中身を旧コード(6e47c7a)に置き換え、旧版 fixture で pin と OLD_URL の応答を書き直す
  for (const name of ['bin', 'lib', 'config', 'package.json']) {
    fs.rmSync(path.join(sb.pkgDir, name), { recursive: true, force: true });
  }
  h.makePackageFromGit('6e47c7a', sb.pkgDir);
  const oldBin = h.makeBinary(path.join(sb.dir, 'bin-old'), '1.2.14');
  setRoute(sb.routes, { kind: 'file', file: oldBin.tarPath }, OLD_URL);
  h.writePin(sb.pkgDir, {
    version: '1.2.14',
    tagName: '1.2.14',
    url: OLD_URL,
    sha256Tar: oldBin.sha256Tar,
    sha256Binary: oldBin.sha256Binary,
  });
  const newPkg = makeNewPkg(sb, 'new-pkg', '1.3.0', NEW_URL);

  // (a) 旧版で起動する
  const first = launch(sb);
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /LOADER_RAN version=1\.2\.14 /);

  // (b) update で 1.3.0 に上げる。旧コードはバイナリを取得しない(R9)
  const r = update(sb, { MOCK_NPM_VIEW: '1.3.0', FAKE_NPM_NEW_PKG: newPkg });
  assert.equal(r.status, 0, r.stderr);
  const pkgJson = JSON.parse(fs.readFileSync(path.join(sb.pkgDir, 'package.json'), 'utf8'));
  assert.equal(pkgJson.version, '1.3.0');
  assert.equal(countGets(sb, NEW_URL), 0);
  const afterUpdate = cacheShas(sb);

  // (c) 新版で起動する。更新後の最初の起動で 1 回だけ取得し、既存のキャッシュには触れない
  const second = launch(sb);
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /LOADER_RAN version=1\.3\.0 /);
  assert.equal(countGets(sb, NEW_URL), 1);
  const afterLaunch = cacheShas(sb);
  for (const [f, sha] of Object.entries(afterUpdate)) {
    assert.equal(afterLaunch[f], sha, `キャッシュ ${f} が変わった`);
  }

  // (d) もう一度起動しても取得は増えない
  const third = launch(sb);
  assert.equal(third.status, 0, third.stderr);
  assert.equal(countGets(sb, NEW_URL), 1);
});

test('M2 移行: 監査済み版基準コード(102ab9a)から update しても、更新後の最初の launch で 1 回だけ取得する', () => {
  const OLD_URL = 'https://mock.test/agy-1.2.14.tar.gz';
  const NEW_URL = 'https://mock.test/agy-1.3.0.tar.gz';
  const sb = setup('m2', { pkgVersion: '1.2.14', pinVersion: '1.2.14', url: OLD_URL });

  // pkgDir の中身を監査済み版(102ab9a)に置き換え、旧版 fixture で pin と OLD_URL の応答を書き直す
  for (const name of ['bin', 'lib', 'config', 'package.json']) {
    fs.rmSync(path.join(sb.pkgDir, name), { recursive: true, force: true });
  }
  h.makePackageFromGit('102ab9a', sb.pkgDir);
  const oldBin = h.makeBinary(path.join(sb.dir, 'bin-old'), '1.2.14');
  setRoute(sb.routes, { kind: 'file', file: oldBin.tarPath }, OLD_URL);
  h.writePin(sb.pkgDir, {
    version: '1.2.14',
    tagName: '1.2.14',
    url: OLD_URL,
    sha256Tar: oldBin.sha256Tar,
    sha256Binary: oldBin.sha256Binary,
  });
  const newPkg = makeNewPkg(sb, 'new-pkg', '1.3.0', NEW_URL);
  setAuditedRoute(sb.routes, '1.3.0');

  // (a) 旧版で起動する
  const first = launch(sb);
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /LOADER_RAN version=1\.2\.14 /);

  // (b) update で 1.3.0 に上げる。監査済み版コードもバイナリを取得しない
  const r = update(sb, { MOCK_NPM_VIEW: '1.3.0', FAKE_NPM_NEW_PKG: newPkg });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /1\.2\.14 → 1\.3\.0 に更新します/);
  assert.match(r.stdout, /更新完了/);
  const pkgJson = JSON.parse(fs.readFileSync(path.join(sb.pkgDir, 'package.json'), 'utf8'));
  assert.equal(pkgJson.version, '1.3.0');
  assert.equal(countGets(sb, NEW_URL), 0);
  const afterUpdate = cacheShas(sb);

  // (c) 新版で起動する。更新後の最初の起動で 1 回だけ取得し、既存のキャッシュには触れない
  const second = launch(sb);
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /LOADER_RAN version=1\.3\.0 /);
  assert.equal(countGets(sb, NEW_URL), 1);
  const afterLaunch = cacheShas(sb);
  for (const [f, sha] of Object.entries(afterUpdate)) {
    assert.equal(afterLaunch[f], sha, `キャッシュ ${f} が変わった`);
  }

  // (d) もう一度起動しても取得は増えない
  const third = launch(sb);
  assert.equal(third.status, 0, third.stderr);
  assert.equal(countGets(sb, NEW_URL), 1);
});

test('E1 版が変わらない update は未取得を同期する: 取得失敗は exit 1、取得経路が直った後は launch で起動する', () => {
  const sb = setup('e1', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  setAuditedRoute(sb.routes, '1.3.0');
  const original = JSON.parse(fs.readFileSync(sb.routes, 'utf8'))[TARBALL_URL];
  setRoute(sb.routes, { kind: 'corrupt' });

  // (a) 未取得(missing)なので update は同期する。取得経路が壊れていれば失敗して exit 1 になり、版別ファイルも一時ファイルも残らない
  const r = update(sb);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /ダウンロードしたファイルの検証に失敗しました/);
  assert.equal(countGets(sb), 1);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'agy-1.3.0.bin')), false);
  const tmps = fs.existsSync(sb.cacheDir) ? fs.readdirSync(sb.cacheDir).filter((f) => f.endsWith('.tmp')) : [];
  assert.deepEqual(tmps, []);

  // (b) 取得経路が直った後は、launch が取得して起動する
  setRoute(sb.routes, original);
  const second = launch(sb);
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /LOADER_RAN version=1\.3\.0 /);
});

test('E2 更新後の版が想定と異なる: 取得せずに失敗する', () => {
  const OLD_URL = 'https://mock.test/agy-1.2.14.tar.gz';
  const NEW_URL = 'https://mock.test/agy-1.3.0.tar.gz';
  const sb = setup('e2', { pkgVersion: '1.2.14', pinVersion: '1.2.14', url: OLD_URL });
  const newPkg = makeNewPkg(sb, 'new-pkg', '1.2.99', NEW_URL);
  setAuditedRoute(sb.routes, '1.3.0');

  // (a) 旧版で一度起動する
  const first = launch(sb);
  assert.equal(first.status, 0, first.stderr);

  // (b) latest は 1.3.0 だが、入ったパッケージは 1.2.99。想定と違うので失敗する
  const r = update(sb, { MOCK_NPM_VIEW: '1.3.0', FAKE_NPM_NEW_PKG: newPkg });
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /更新後のパッケージの版が想定 \(1\.3\.0\) と異なります \(実際 1\.2\.99\)/);
  assert.match(r.stderr, /npm install -g --prefix .* @bash0816\/agy-termux@1\.3\.0 を実行してください/);
  assert.equal(countGets(sb, NEW_URL), 0);
});

test('E3 更新先に binary-cache.js が無い: 警告を出して失敗(終了コード1)し、取得はしない', () => {
  const OLD_URL = 'https://mock.test/agy-1.2.14.tar.gz';
  const NEW_URL = 'https://mock.test/agy-1.3.0.tar.gz';
  const sb = setup('e3', { pkgVersion: '1.2.14', pinVersion: '1.2.14', url: OLD_URL });

  // binary-cache.js を含まない版(102ab9a)のパッケージを新パッケージにする
  const newPkg = path.join(sb.dir, 'new-pkg');
  h.makePackageFromGit('102ab9a', newPkg);
  const newBin = h.makeBinary(path.join(sb.dir, 'new-bin'), '1.3.0');
  h.writePin(newPkg, {
    version: '1.3.0',
    tagName: '1.3.0',
    url: NEW_URL,
    sha256Tar: newBin.sha256Tar,
    sha256Binary: newBin.sha256Binary,
  });
  setRoute(sb.routes, { kind: 'file', file: newBin.tarPath }, NEW_URL);
  setAuditedRoute(sb.routes, '1.3.0');

  // (a) 更新先に同期機能が無いので、バイナリは取得せず、標準出力と標準エラーに案内を出して exit 1 にする
  const r = update(sb, { MOCK_NPM_VIEW: '1.3.0', FAKE_NPM_NEW_PKG: newPkg });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /\[agy\] パッケージを 1\.2\.14 → 1\.3\.0 に更新しました/);
  assert.match(r.stderr, /バイナリ: このバージョンには同期機能が無いため同期していません/);
  assert.match(r.stderr, /AGY_TERMUX_REFRESH=1 agy を実行してください/);
  assert.doesNotMatch(r.stdout, /バイナリを 1\.3\.0 に更新しました/);
  assert.equal(countGets(sb, NEW_URL), 0);
  assert.deepEqual(h.readLog(sb.npmLog), [
    'view @bash0816/agy-termux@latest version',
    `install -g --prefix ${sb.prefix} @bash0816/agy-termux@1.3.0`,
  ]);
});

test('E4 引き継ぎ先の同期が失敗: 取得に失敗して終了し、パッケージは更新済みのまま残る', () => {
  const OLD_URL = 'https://mock.test/agy-1.2.14.tar.gz';
  const NEW_URL = 'https://mock.test/agy-1.3.0.tar.gz';
  const sb = setup('e4', { pkgVersion: '1.2.14', pinVersion: '1.2.14', url: OLD_URL });

  const newPkg = makeNewPkg(sb, 'new-pkg', '1.3.0', NEW_URL);
  setAuditedRoute(sb.routes, '1.3.0');
  // 新しい pin の tar への応答を消す(通信エラー相当)
  const routes = JSON.parse(fs.readFileSync(sb.routes, 'utf8'));
  delete routes[NEW_URL];
  fs.writeFileSync(sb.routes, JSON.stringify(routes));

  // (a) 旧版で起動する
  const first = launch(sb);
  assert.equal(first.status, 0, first.stderr);

  // (b) update は失敗する。パッケージは 1.3.0 に更新済み
  const r = update(sb, { MOCK_NPM_VIEW: '1.3.0', FAKE_NPM_NEW_PKG: newPkg });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /バイナリ: 取得に失敗しました/);
  const pkgJson = JSON.parse(fs.readFileSync(path.join(sb.prefix, 'lib', 'node_modules', '@bash0816', 'agy-termux', 'package.json'), 'utf8'));
  assert.equal(pkgJson.version, '1.3.0');
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'agy-1.3.0.bin')), false);
});

test('E5 未取得の update は同意がなければ取得しない: 同意を取れない(非 TTY)なら exit 1、取得もしない', () => {
  const sb = setup('e5', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  setAuditedRoute(sb.routes, '1.3.0');
  // setup は consent を書くので、ここで消す
  fs.rmSync(path.join(sb.cacheDir, '.consent'), { force: true });

  // 未取得(missing)なので update は同期する。同意の入力が得られないため、取得せずに失敗する
  const r = update(sb);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /同意の入力がありません/);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'agy-1.3.0.bin')), false);
  assert.equal(countGets(sb), 0);
});

test('E7 引き継ぎ先の子が正しい結果を書いた後に signal で終了: 結果は採用せず、完了を確認できない行にする', () => {
  const OLD_URL = 'https://mock.test/agy-1.2.14.tar.gz';
  const NEW_URL = 'https://mock.test/agy-1.3.0.tar.gz';
  const sb = setup('e6', { pkgVersion: '1.2.14', pinVersion: '1.2.14', url: OLD_URL });

  const newPkg = makeNewPkg(sb, 'new-pkg', '1.3.0', NEW_URL);
  setAuditedRoute(sb.routes, '1.3.0');
  // 新版の子は正しい 1 行の結果を fd 3 に書いてから、自分自身を SIGKILL で止める
  fs.writeFileSync(
    path.join(newPkg, 'bin', 'agy.js'),
    [
      "const fs = require('fs');",
      "fs.writeSync(3, JSON.stringify({ status: 'synced', tag: '1.3.0', deleted: { count: 0, bytes: 0 } }) + '\\n');",
      "process.kill(process.pid, 'SIGKILL');",
      '',
    ].join('\n'),
  );

  // (a) 旧版で起動する
  const first = launch(sb);
  assert.equal(first.status, 0, first.stderr);

  // (b) update は非 0 で終わる。正しい JSON は採用されず、signal の原因として表示される
  const r = update(sb, { MOCK_NPM_VIEW: '1.3.0', FAKE_NPM_NEW_PKG: newPkg });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /バイナリ: 取得が完了したか確認できませんでした\(signal SIGKILL\)/);
  assert.match(r.stdout, /パッケージを 1\.2\.14 → 1\.3\.0 に更新しました/);
  assert.doesNotMatch(r.stdout, /^\[agy\] 1\.2\.14 → 1\.3\.0 に更新しました$/m);
});

test('E8 引き継ぎ先の子が結果を書かずに exit 0 で終了: 完了を確認できないので exit 1 にする', () => {
  const OLD_URL = 'https://mock.test/agy-1.2.14.tar.gz';
  const NEW_URL = 'https://mock.test/agy-1.3.0.tar.gz';
  const sb = setup('e8', { pkgVersion: '1.2.14', pinVersion: '1.2.14', url: OLD_URL });

  const newPkg = makeNewPkg(sb, 'new-pkg', '1.3.0', NEW_URL);
  setAuditedRoute(sb.routes, '1.3.0');
  // 新版の子は fd 3 に何も書かずに exit 0 で終わる
  fs.writeFileSync(path.join(newPkg, 'bin', 'agy.js'), 'process.exit(0);\n');

  // (a) 旧版で起動する
  const first = launch(sb);
  assert.equal(first.status, 0, first.stderr);

  // (b) update は結果が無いので取得の完了を確認できず、終了コード 0 でも失敗扱いにする
  const r = update(sb, { MOCK_NPM_VIEW: '1.3.0', FAKE_NPM_NEW_PKG: newPkg });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /バイナリ: 取得が完了したか確認できませんでした\(exit 0\)/);
  assert.match(r.stdout, /パッケージを 1\.2\.14 → 1\.3\.0 に更新しました/);
});

test('E9 引き継ぎ先の子が正しい結果を書いた後に exit 1 で終了: 結果が有効なら採用し、終了コードは子の値で決めない', () => {
  const OLD_URL = 'https://mock.test/agy-1.2.14.tar.gz';
  const NEW_URL = 'https://mock.test/agy-1.3.0.tar.gz';
  const sb = setup('e9', { pkgVersion: '1.2.14', pinVersion: '1.2.14', url: OLD_URL });

  const newPkg = makeNewPkg(sb, 'new-pkg', '1.3.0', NEW_URL);
  setAuditedRoute(sb.routes, '1.3.0');
  // 新版の子は正しい 1 行の結果を fd 3 に書いてから、exit 1 で終わる
  fs.writeFileSync(
    path.join(newPkg, 'bin', 'agy.js'),
    [
      "const fs = require('fs');",
      "fs.writeSync(3, JSON.stringify({ status: 'synced', tag: '1.3.0', deleted: { count: 0, bytes: 0 } }) + '\\n');",
      'process.exit(1);',
      '',
    ].join('\n'),
  );

  // (a) 旧版で起動する
  const first = launch(sb);
  assert.equal(first.status, 0, first.stderr);

  // (b) 結果が有効なので、その内容で終わる。子の終了コードは判定に使わない
  const r = update(sb, { MOCK_NPM_VIEW: '1.3.0', FAKE_NPM_NEW_PKG: newPkg });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /1\.2\.14 → 1\.3\.0 に更新しました/);
  assert.doesNotMatch(r.stderr, /確認できませんでした/);
});

// installed 経路の fd 3 で、引き継ぎ先の子が書いた結果 childResult(オブジェクト)を採用するか確かめる共通手順
function runInstalledWithChildResult(name, childResult) {
  const OLD_URL = 'https://mock.test/agy-1.2.14.tar.gz';
  const NEW_URL = 'https://mock.test/agy-1.3.0.tar.gz';
  const sb = setup(name, { pkgVersion: '1.2.14', pinVersion: '1.2.14', url: OLD_URL });

  const newPkg = makeNewPkg(sb, 'new-pkg', '1.3.0', NEW_URL);
  setAuditedRoute(sb.routes, '1.3.0');
  // 新版の子は childResult を 1 行の JSON で fd 3 に書いてから exit 0 で終わる
  fs.writeFileSync(
    path.join(newPkg, 'bin', 'agy.js'),
    [
      "const fs = require('fs');",
      `fs.writeSync(3, JSON.stringify(${JSON.stringify(childResult)}) + '\\n');`,
      'process.exit(0);',
      '',
    ].join('\n'),
  );

  // (a) 旧版で起動する
  const first = launch(sb);
  assert.equal(first.status, 0, first.stderr);

  // (b) 旧版から新版へ更新する
  return update(sb, { MOCK_NPM_VIEW: '1.3.0', FAKE_NPM_NEW_PKG: newPkg });
}

test('F1 installed 経路: 結果の tag が空の current は採用せず、完了を確認できない行にする', () => {
  const r = runInstalledWithChildResult('f1', { status: 'current', tag: '', deleted: { count: 0, bytes: 0 } });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /バイナリ: 取得が完了したか確認できませんでした\(tag mismatch\)/);
  assert.doesNotMatch(r.stdout, /^\[agy\] 1\.2\.14 → 1\.3\.0 に更新しました$/m);
});

test('F2 installed 経路: 結果の tag が期待版 (1.3.0) と異なる synced は採用せず、完了を確認できない行にする', () => {
  const r = runInstalledWithChildResult('f2', { status: 'synced', tag: '9.9.9', deleted: { count: 0, bytes: 0 } });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /バイナリ: 取得が完了したか確認できませんでした\(tag mismatch\)/);
  assert.doesNotMatch(r.stdout, /^\[agy\] 1\.2\.14 → 1\.3\.0 に更新しました$/m);
});

test('F3 installed 経路: tag が空の skipped は従来どおり exit 1 で、tag mismatch 扱いにしない', () => {
  const r = runInstalledWithChildResult('f3', { status: 'skipped', reason: 'consent_declined', tag: '', deleted: { count: 0, bytes: 0 } });
  assert.equal(r.status, 1, r.stderr);
  assert.doesNotMatch(r.stderr, /tag mismatch/);
});

test('F4 installed 経路: tag が空の error は従来どおり exit 1 で、tag mismatch 扱いにしない', () => {
  const r = runInstalledWithChildResult('f4', { status: 'error', tag: '', deleted: { count: 0, bytes: 0 } });
  assert.equal(r.status, 1, r.stderr);
  assert.doesNotMatch(r.stderr, /tag mismatch/);
});

test('F5 installed 経路: 結果の tag が v 付き (v1.3.0) で期待版 (1.3.0) と一致する current は、正規化して一致とみなし成功にする', () => {
  const r = runInstalledWithChildResult('f5', { status: 'current', tag: 'v1.3.0', deleted: { count: 0, bytes: 0 } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /1\.2\.14 → 1\.3\.0 に更新しました/);
  assert.doesNotMatch(r.stderr, /確認できませんでした/);
});

test('F6 installed 経路: 結果の tag が正規化後も期待版 (1.3.0) と一致しない (v9.9.9) current は採用せず、完了を確認できない行にする', () => {
  const r = runInstalledWithChildResult('f6', { status: 'current', tag: 'v9.9.9', deleted: { count: 0, bytes: 0 } });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /バイナリ: 取得が完了したか確認できませんでした\(tag mismatch\)/);
  assert.doesNotMatch(r.stdout, /^\[agy\] 1\.2\.14 → 1\.3\.0 に更新しました$/m);
});

test('F7 installed 経路: 結果の tag が空白だけの形式不正な current は採用せず、完了を確認できない行にする', () => {
  const r = runInstalledWithChildResult('f7', { status: 'current', tag: ' ', deleted: { count: 0, bytes: 0 } });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /バイナリ: 取得が完了したか確認できませんでした\(tag mismatch\)/);
  assert.doesNotMatch(r.stdout, /^\[agy\] 1\.2\.14 → 1\.3\.0 に更新しました$/m);
});

test('E6 未取得の update は loader が無ければ取得しない: glibc の案内を出して exit 1、取得もしない', () => {
  const sb = setup('e6', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  setAuditedRoute(sb.routes, '1.3.0');
  fs.rmSync(path.join(sb.prefix, 'glibc', 'lib', 'ld-linux-aarch64.so.1'), { force: true });

  // 未取得(missing)なので update は同期する。同期の前に loader の確認が入り、無ければ案内を出して失敗する
  const r = update(sb);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /glibc が必要です/);
  assert.match(r.stderr, /pkg install glibc-repo/);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'agy-1.3.0.bin')), false);
  assert.equal(countGets(sb), 0);
  assert.doesNotMatch(r.stdout, /手動で削除できる/);
});


// キャッシュ(~/.agy-termux)に掃除の対象と対象外のファイルを置く。mtime は今から何日前かで指定する
function seedCache(sb) {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const files = [
    // 掃除の対象: 直前の版より前の版別ファイルと、古い一時ファイル
    ['agy-1.0.0.bin', 50],
    ['agy-1.1.0.bin', 40],
    ['agy-1.2.0.bin', 30],
    ['agy-1.2.14.bin.99999999.abcd1234.tmp', 2],
    // 残す: 直前の版、旧形式、unverified、完全一致しない名前、新しい一時ファイル
    ['agy-1.2.14.bin', 10],
    ['.bin', 0],
    ['.version', 0],
    ['unverified/agy-9.9.9.bin', 0],
    ['agy-foo.bin', 0],
    ['agy-1.2.14.bin.99999998.abcd1234.tmp', 0],
  ];
  fs.mkdirSync(path.join(sb.cacheDir, 'unverified'), { recursive: true });
  for (const [name, daysAgo] of files) {
    const file = path.join(sb.cacheDir, name);
    fs.writeFileSync(file, 'x');
    const t = new Date(now - daysAgo * DAY_MS);
    fs.utimesSync(file, t, t);
  }
}

// キャッシュディレクトリ以下の全ファイルを名前順で返す。サブディレクトリ内は <dir>/<名前> の形にする
function listCache(sb) {
  const out = [];
  const walk = (dir, prefix) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.isDirectory()) walk(path.join(dir, ent.name), prefix + ent.name + '/');
      else out.push(prefix + ent.name);
    }
  };
  if (fs.existsSync(sb.cacheDir)) walk(sb.cacheDir, '');
  return out.sort();
}

test('P1 未取得の update は同期して取得する: 1 回取得し、版別でも一時でもないファイルは残す', () => {
  const sb = setup('p1', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  setAuditedRoute(sb.routes, '1.3.0');
  seedCache(sb);
  const seeded = listCache(sb);

  // seedCache に agy-1.3.0.bin は無い(未取得)ので、update は同期して 1.3.0 を取得する。
  // 成功時の掃除(旧版の削除)は同期経路(syncBinary → prune)の既存挙動で、launch と共通。ここでは断定しない。
  const r = update(sb);
  assert.equal(r.status, 0, r.stderr);
  // 「バイナリ」の状態行は 1 行だけで、取得結果の行であること
  const stateLines = r.stdout.split('\n').filter((l) => l.startsWith('[agy] バイナリ'));
  assert.equal(stateLines.length, 1, r.stdout);
  assert.match(stateLines[0], /^\[agy\] バイナリを 1\.3\.0 に取得しました/);
  assert.equal(countGets(sb), 1);
  const after = listCache(sb);
  assert.ok(after.includes('agy-1.3.0.bin'), JSON.stringify(after));
  // 版別バイナリ名でも一時名でもないもの(設定・別名・unverified)は消えないこと
  for (const name of seeded.filter((n) => !/^agy-\d+\.\d+\.\d+\.bin$/.test(n) && !/\.tmp$/.test(n))) {
    assert.ok(after.includes(name), `${name} が消えた: ${JSON.stringify(after)}`);
  }
});

test('P2 launch は掃除しない: 取得しても既存の版別ファイルは消さない', () => {
  const sb = setup('p2', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  setAuditedRoute(sb.routes, '1.3.0');
  seedCache(sb);
  const seeded = listCache(sb);

  const r = launch(sb);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(listCache(sb), [...seeded, 'agy-1.3.0.bin'].sort());
});

test('P3 未取得の update は同意が無ければ取得しない: 同意の入力を求めて exit 1、既存ファイルは消さない', () => {
  const sb = setup('p3', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  setAuditedRoute(sb.routes, '1.3.0');
  seedCache(sb);
  const seeded = listCache(sb);
  fs.rmSync(path.join(sb.cacheDir, '.consent'), { force: true });

  // 1.3.0 は未取得なので同期するが、同意が取れない(非 TTY)ため取得せず exit 1 で止まる
  const r = update(sb);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /同意の入力がありません/);
  assert.equal(countGets(sb), 0);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, '.consent')), false);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'agy-1.3.0.bin')), false);
  assert.deepEqual(listCache(sb), seeded.filter((f) => f !== '.consent'));
});

test('P4 未取得の update は取得に失敗したら exit 1: 一時ファイルを残さず、既存ファイルも消さない', () => {
  const sb = setup('p4', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  setAuditedRoute(sb.routes, '1.3.0');
  seedCache(sb);
  const seeded = listCache(sb);
  setRoute(sb.routes, { kind: 'corrupt' });

  // 1.3.0 は未取得なので同期し、取得が検証で失敗して exit 1 になる
  const r = update(sb);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /ダウンロードしたファイルの検証に失敗しました/);
  assert.equal(countGets(sb), 1);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'agy-1.3.0.bin')), false);
  // 失敗で新しい一時ファイルを残さない(seed 済みの一時ファイルはそのまま)
  const tmps = fs.readdirSync(sb.cacheDir).filter((f) => f.endsWith('.tmp'));
  assert.deepEqual(tmps, seeded.filter((f) => f.endsWith('.tmp')));
  assert.deepEqual(listCache(sb), seeded);
});

test('FL1 FORCE_LATEST は別名前空間: 最新版は unverified/ に取得し、通常の pin の版別ファイルには触れない', () => {
  const sb = setup('fl1', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  setRoute(sb.routes, { kind: 'body', body: JSON.stringify({ tag_name: 'v1.3.5', assets: [{ name: 'agy_cli_linux_arm64.tar.gz', browser_download_url: 'https://mock.test/latest-1.3.5.tar.gz' }] }) }, 'https://api.github.com/repos/google-antigravity/antigravity-cli/releases/latest');
  const bin135 = h.makeBinary(path.join(sb.dir, 'bin-135'), '1.3.5');
  setRoute(sb.routes, { kind: 'file', file: bin135.tarPath }, 'https://mock.test/latest-1.3.5.tar.gz');

  const a = launch(sb, { AGY_TERMUX_FORCE_LATEST: '1' });
  assert.equal(a.status, 0, a.stderr);
  assert.match(a.stdout, /LOADER_RAN version=1\.3\.5/);
  assert.match(a.stderr, /AGY_TERMUX_FORCE_LATEST/);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'unverified', 'agy-1.3.5.bin')), true);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'agy-1.3.5.bin')), false);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'agy-1.3.0.bin')), false);
  const unverifiedSha = sha256File(path.join(sb.cacheDir, 'unverified', 'agy-1.3.5.bin'));

  const b = launch(sb);
  assert.equal(b.status, 0, b.stderr);
  assert.match(b.stdout, /LOADER_RAN version=1\.3\.0 /);
  assert.equal(fs.existsSync(path.join(sb.cacheDir, 'agy-1.3.0.bin')), true);
  assert.equal(sha256File(path.join(sb.cacheDir, 'unverified', 'agy-1.3.5.bin')), unverifiedSha);
});

test('U1 update は REFRESH/FORCE_LATEST を無視する: 既存の pin 版を再取得せず、最新版 API も呼ばない', () => {
  const sb = setup('u1', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  setAuditedRoute(sb.routes, '1.3.0');
  const seed = launch(sb);
  assert.equal(seed.status, 0, seed.stderr);
  assert.equal(countGets(sb), 1);

  // REFRESH=1 だけを指定した update: 既存の pin 版を再取得せず、状態だけを表示する
  const rRefresh = update(sb, { AGY_TERMUX_REFRESH: '1' });
  assert.equal(rRefresh.status, 0, rRefresh.stderr);
  assert.match(rRefresh.stdout, /\[agy\] バイナリは取得済みです \(1\.3\.0\)/);
  assert.equal(countGets(sb), 1);
  assert.equal(h.readLog(sb.mockLog).some((l) => l.includes('api.github.com')), false);

  // FORCE_LATEST=1 だけを指定した update: update の判定は FORCE_LATEST の影響を受けないため、有効なキャッシュは状態だけを表示する
  const rLatest = update(sb, { AGY_TERMUX_FORCE_LATEST: '1' });
  assert.equal(rLatest.status, 0, rLatest.stderr);
  assert.match(rLatest.stdout, /\[agy\] バイナリは取得済みです \(1\.3\.0\)/);
  assert.equal(countGets(sb), 1);
  assert.equal(h.readLog(sb.mockLog).some((l) => l.includes('api.github.com')), false);
});

// VA39 の同期テスト用。bin-launch-ensure.test.js の同名ヘルパーを複製している(バイナリ共有のため require しない)
const VA39_BIN_SIZE = 10 * 1024 * 1024 + 4096;

function readPinConfig(pkgDir) {
  return JSON.parse(fs.readFileSync(path.join(pkgDir, 'config', 'agy-verified-versions.json'), 'utf8'));
}

function writePinConfig(pkgDir, obj) {
  fs.writeFileSync(path.join(pkgDir, 'config', 'agy-verified-versions.json'), JSON.stringify(obj, null, 2) + '\n');
}

// 指定サイズで ELF の先頭が合う偽の va39 キャッシュを置く
function writeFakeVa39Cache(sb, tag, size = VA39_BIN_SIZE) {
  const { cachePaths } = require('../lib/binary-cache');
  const file = cachePaths({ dir: sb.cacheDir, tag, isPatch: true, unverified: false }).file;
  fs.mkdirSync(sb.cacheDir, { recursive: true });
  const buf = Buffer.alloc(size);
  buf[0] = 0x7f;
  buf.write('ELF', 1, 'latin1');
  fs.writeFileSync(file, buf);
  return file;
}

// 有効な小さい期待値(サイズ VA39_BIN_SIZE の main 1 区間)を pin に書く
function writeValidVa39Expectation(sb) {
  const cfg = readPinConfig(sb.pkgDir);
  cfg.va39_patched_size = VA39_BIN_SIZE;
  cfg.va39_patch_breakdown = [
    { kind: 'main', offset: 0, size: VA39_BIN_SIZE, counts: { ...cfg.va39_patch_counts } },
  ];
  writePinConfig(sb.pkgDir, cfg);
}

// sha256 の期待値を欠き、サイズだけ書いた不正な VA39 期待値にする
function writeInvalidVa39Expectation(sb) {
  const cfg = readPinConfig(sb.pkgDir);
  delete cfg.va39_patched_sha256;
  cfg.va39_patched_size = VA39_BIN_SIZE;
  writePinConfig(sb.pkgDir, cfg);
}

test('SY1 VA39 の期待値が不正なら、同版の agy update は偽キャッシュを採用せず、同期の段階で停止理由を示し、取得も掃除もしない', () => {
  const sb = setup('sy1', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  setAuditedRoute(sb.routes, '1.3.0');
  writeInvalidVa39Expectation(sb);
  const cachePath = writeFakeVa39Cache(sb, '1.3.0');
  const before = sha256File(cachePath);

  // invalid は同期に回るが、期待値が不足しているため preflight で停止する(取得しない・キャッシュも変えない)
  const r = update(sb, { MOCK_VA_BITS: '39' });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout + r.stderr, /検証済みの期待値が不足しているため、起動を停止しました/, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout, /取得済みです/, r.stdout + r.stderr);
  assert.equal(countGets(sb), 0, r.stdout + r.stderr);
  assert.equal(sha256File(cachePath), before, r.stdout + r.stderr);
});

test('SY2 VA39 の期待値が不正なら、同期専用の経路(update --sync-binary-only)も error で非ゼロ終了し、取得しない', () => {
  const sb = setup('sy2', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  setAuditedRoute(sb.routes, '1.3.0');
  writeInvalidVa39Expectation(sb);
  const cachePath = writeFakeVa39Cache(sb, '1.3.0');
  const before = sha256File(cachePath);

  const r = h.runAgy(sb, ['update', '--sync-binary-only'], { MOCK_ROUTES: sb.routes, MOCK_VA_BITS: '39' });
  assert.notEqual(r.status, 0, r.stdout + r.stderr);
  assert.equal(countGets(sb), 0, r.stdout + r.stderr);
  assert.equal(sha256File(cachePath), before, r.stdout + r.stderr);
});

test('SY3 VA39 の pin が有効で、偽キャッシュのサイズと ELF が一致すれば、同期は current で取得しない(回帰)', () => {
  const sb = setup('sy3', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  setAuditedRoute(sb.routes, '1.3.0');
  writeValidVa39Expectation(sb);
  writeFakeVa39Cache(sb, '1.3.0');

  const r = update(sb, { MOCK_VA_BITS: '39' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(countGets(sb), 0, r.stdout + r.stderr);
});

test('SY4 VA39 の pin が有効でも、サイズが違うキャッシュは『取得済み』にならず、update は同期して取得し直す(互換調整の失敗で exit 1)', () => {
  const sb = setup('sy4', { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  setAuditedRoute(sb.routes, '1.3.0');
  writeValidVa39Expectation(sb);
  writeFakeVa39Cache(sb, '1.3.0', VA39_BIN_SIZE + 1);

  // invalid は同期に回る。取得は 1 回行われ、fixture の binary は互換調整を通らないため exit 1 になる
  const r = update(sb, { MOCK_VA_BITS: '39' });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout + r.stderr, /1\.3\.0 のバイナリを取得します/, r.stdout + r.stderr);
  assert.match(r.stdout + r.stderr, /互換調整を適用できないバイナリです/, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout, /取得済みです/, r.stdout + r.stderr);
  assert.equal(countGets(sb), 1, r.stdout + r.stderr);
});

// FORCE_LATEST 用の fixture(FL1 と同じ): pin は 1.3.0、最新版 API は 1.3.5 の偽 tarball を返す
const LATEST_API_URL = 'https://api.github.com/repos/google-antigravity/antigravity-cli/releases/latest';
const LATEST_TARBALL_URL = 'https://mock.test/latest-1.3.5.tar.gz';

function setupForceLatest(name) {
  const sb = setup(name, { pkgVersion: '1.3.0', pinVersion: '1.3.0' });
  setRoute(sb.routes, { kind: 'body', body: JSON.stringify({ tag_name: 'v1.3.5', assets: [{ name: 'agy_cli_linux_arm64.tar.gz', browser_download_url: LATEST_TARBALL_URL }] }) }, LATEST_API_URL);
  const bin135 = h.makeBinary(path.join(sb.dir, 'bin-135'), '1.3.5');
  setRoute(sb.routes, { kind: 'file', file: bin135.tarPath }, LATEST_TARBALL_URL);
  return sb;
}

// E5 と同じ作りの偽 loader: 1 回目は自分の成果物を消して失敗し、2 回目以降は正常に起動する。counter のパスを返す
function writeHealingLoader(sb) {
  const counter = path.join(sb.dir, 'loader-count');
  const loaderFile = path.join(sb.prefix, 'glibc', 'lib', 'ld-linux-aarch64.so.1');
  fs.writeFileSync(loaderFile, [
    `#!${process.execPath}`,
    "const fs = require('node:fs');",
    'const args = process.argv.slice(2);',
    "const bin = args[args.indexOf('--library-path') + 2];",
    'const counter = process.env.COUNTER_FILE;',
    'const n = fs.existsSync(counter) ? Number(fs.readFileSync(counter, "utf8")) : 0;',
    'fs.writeFileSync(counter, String(n + 1));',
    'if (n === 0) { fs.rmSync(bin); process.stderr.write("vanished\\n"); process.exit(1); }',
    "console.log('LOADER_RAN version=1.3.5 path=' + bin);",
    'process.exit(0);',
    '',
  ].join('\n'));
  fs.chmodSync(loaderFile, 0o755);
  return counter;
}

test('FL2 FORCE_LATEST=1 の --version は従来どおり自己回復する', () => {
  const sb = setupForceLatest('fl2');
  const counter = writeHealingLoader(sb);
  const r = h.runAgy(sb, ['--version'], { MOCK_ROUTES: sb.routes, AGY_TERMUX_FORCE_LATEST: '1', COUNTER_FILE: counter });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /キャッシュが入れ替わったため、取得し直して起動します/);
  assert.equal(fs.readFileSync(counter, 'utf8'), '2');
});

test('FL3 REFRESH=1 と FORCE_LATEST=1 の --version は従来どおり自己回復する', () => {
  const sb = setupForceLatest('fl3');
  const counter = writeHealingLoader(sb);
  const r = h.runAgy(sb, ['--version'], { MOCK_ROUTES: sb.routes, AGY_TERMUX_FORCE_LATEST: '1', AGY_TERMUX_REFRESH: '1', COUNTER_FILE: counter });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /キャッシュが入れ替わったため、取得し直して起動します/);
  assert.equal(fs.readFileSync(counter, 'utf8'), '2');
});
