/**
 * @abstract
 * 描画テスト用の DOM 環境を用意するヘルパー。
 *
 * Webview 側のモジュール（`dom.ts` など）は読み込み時点で `document.getElementById`
 * を実行するため、**モジュールを require する前に** この関数でグローバルを
 * 用意しておく必要がある。そのため描画テストでは静的 import ではなく
 * `loadRenderModules()` 経由の遅延読み込みを使う。
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { JSDOM } from 'jsdom';

/** リポジトリのルートディレクトリ（out-test/test/helpers から 3 階層上） */
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const MEDIA_DIR = path.join(REPO_ROOT, 'media');

/**
 * Webview と同じ DOM 構造・同じ dagre を用意する。
 *
 * - HTML は実際の `media/graph.html` を使う（テスト用に別途 HTML を書かない）
 * - dagre も Webview が読む `media/dagre.min.js` をそのまま評価する
 *   （npm の `dagre` ではなく実行時と同一のものを使うため）
 */
export function setupDom(): void {
  const html = fs
    .readFileSync(path.join(MEDIA_DIR, 'graph.html'), 'utf8')
    // CSS / JS の参照はテスト環境では解決できないため取り除く
    .replace(/<link[^>]*>/g, '')
    .replace(/<script[^>]*><\/script>/g, '');

  const dom = new JSDOM(html, { pretendToBeVisual: true });
  const win = dom.window as unknown as Window & typeof globalThis;

  const g = globalThis as Record<string, unknown>;
  g.window = win;
  g.document = win.document;
  g.Element = win.Element;
  g.HTMLElement = win.HTMLElement;
  g.SVGElement = win.SVGElement;
  g.Node = win.Node;
  g.dagre = loadDagre();
}

/**
 * `media/dagre.min.js` を評価して dagre オブジェクトを得る。
 *
 * Webview では `<script>` でグローバルに読み込まれるため、
 * テストでも同じソースを評価して実行時と同一の挙動にする。
 */
function loadDagre(): unknown {
  const src = fs.readFileSync(path.join(MEDIA_DIR, 'dagre.min.js'), 'utf8');
  const factory = new Function(
    'module',
    'exports',
    'window',
    'global',
    `${src}\n;return (typeof dagre !== 'undefined') ? dagre : (module.exports || exports);`
  );
  const shim: { module: { exports: unknown }; exports: unknown } = {
    module: { exports: {} },
    exports: {},
  };
  const fakeWindow: Record<string, unknown> = {};
  return (
    factory(shim.module, shim.exports, fakeWindow, fakeWindow) ??
    fakeWindow.dagre ??
    shim.module.exports
  );
}

/**
 * 描画に必要なモジュール群を読み込む。
 *
 * `setupDom()` の後に呼ぶこと。静的 import にすると
 * DOM 準備前に `dom.ts` が評価されて失敗する。
 */
export function loadRenderModules() {
  // `dom.ts` は読み込み時に getElementById で要素を掴むため、
  // DOM を作り直したらモジュールも読み込み直す必要がある。
  // require キャッシュに残っていると古い document の要素を参照し続ける。
  clearWebviewModuleCache();

  /* eslint-disable @typescript-eslint/no-var-requires */
  const viewModel = require('../../WebviewController/viewmodel/viewModel') as
    typeof import('../../WebviewController/viewmodel/viewModel');
  const settings = require('../../WebviewController/settings/settings') as
    typeof import('../../WebviewController/settings/settings');
  const renderGraph = require('../../WebviewController/renderViewport/renderGraph') as
    typeof import('../../WebviewController/renderViewport/renderGraph');
  /* eslint-enable @typescript-eslint/no-var-requires */

  // 描画は拡張機能設定を参照するため既定値を入れておく
  settings.updateExtensionOptions({
    direction: 'incoming',
    maxDepth: 0,
    showArguments: false,
    graphOrientation: 'TB',
    pngExportScale: '4x',
  });

  return { ...viewModel, ...renderGraph, ...settings };
}

/**
 * WebviewController 配下のモジュールを require キャッシュから外す。
 * DOM を作り直すたびに呼び、モジュールを新しい document で初期化させる。
 */
function clearWebviewModuleCache(): void {
  const marker = path.join('out-test', 'WebviewController');
  for (const key of Object.keys(require.cache)) {
    if (key.includes(marker)) {
      delete require.cache[key];
    }
  }
}

/** 描画後の viewport（SVG のルート）を文字列で取得する */
export function getViewportHtml(): string {
  const viewport = document.getElementById('viewport');
  if (!viewport) {
    throw new Error('viewport が見つかりません。setupDom() を呼びましたか？');
  }
  return viewport.outerHTML;
}
