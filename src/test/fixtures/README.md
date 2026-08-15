# テスト用フィクスチャ

実際にツールを動かして得た ViewModel を JSON として置く場所です。
手組みの ViewModel では再現しにくい規模・構造（深い階層、循環、多数のファイル）を
回帰テストの対象にするために使います。

## 採取手順

1. VS Code でデバッグ実行し、対象のコードでコールグラフを表示する
2. コマンドパレットから「開発者: Webview 開発者ツールを開く」を実行
3. **コンソール左上の実行コンテキストを `top` から Webview のフレームへ切り替える**
   （Webview は iframe 内で動くため、`top` のままだと Webview のスコープが見えない）
4. コンソールで次を実行する

   ```js
   copy(JSON.stringify(acquireVsCodeApi().getState().viewModel, null, 2))
   ```

   `acquireVsCodeApi()` は 1 回しか呼べないため、既に呼び出し済みでエラーになる場合は
   `persistState` が保存した状態を別経路で取得する必要がある。

5. クリップボードの JSON をこのディレクトリに保存する（例: `real-graph.json`）

## テストからの読み込み

```ts
import { loadFixture } from './helpers/fixture';

const vm = loadFixture('real-graph');
```

## 注意

- **ファイルパスと関数名が実データとして含まれます。** リポジトリを公開する場合は
  内容を確認し、必要なら匿名化してください
- 大規模なグラフほど、手組みでは再現できない構造を検証できます。サイズを絞る必要は
  ありません。ただし JSON とスナップショットがそのままリポジトリに入るため、
  描画定数を変更した際は差分が大きくなります
