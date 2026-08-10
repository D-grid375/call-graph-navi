import {
  handleRedoClick,
  handleUndoClick,
} from '../buttonInteraction/historyButton';

/**
 * window の keydown ハンドラ。
 * ctrl+zでUndo、ctrl+yでRedo。拡張機能設定によるキー変更には対応していない。
 *
 * このハンドラだけは他の window ハンドラと違い、
 * **キャプチャフェーズ**で登録する必要がある（`startup.ts` 側で第 3 引数に `true` を指定）。
 *
 * 理由は、ブラウザが持つ入力欄の Undo / Redo が「フォーカスの有無に関わらず、
 * ページ内で最後に編集された入力欄」に対して働くため。
 * 通常のバブリングフェーズで受けると、グラフの Undo を実行しても
 * 検索ボックスの入力内容まで一緒に巻き戻り、フォーカスも検索ボックスへ奪われてしまう。
 * `preventDefault()` はこの経路を抑止できないため、
 * キャプチャフェーズでイベントを捕まえて `stopPropagation()` で入力欄へ届く前に止めている。
 *
 * @param event DOM の `keydown` イベント
 */
export function handleWindowKeyDownForRedoUndo(event: KeyboardEvent): void {
  // 検索ボックス等の入力中は、入力文字の取り消しを優先する（伝播も止めない）
  if (isTextInputTarget(event)) {
    return;
  }

  if (event.ctrlKey && event.key === 'z') {
    suppressBrowserUndoRedo(event);
    handleUndoClick();
  } else if ((event.ctrlKey && event.key === 'y')||(event.ctrlKey && event.shiftKey && event.key === 'Z')) {
    suppressBrowserUndoRedo(event);
    handleRedoClick();
  }
}

/**
 * イベントの発生元がテキスト入力要素かを判定する。
 *
 * 入力要素は `Ctrl+Z` によるブラウザ標準の入力取り消しを持つため、
 * グラフの Undo / Redo を実行せず標準動作に委ねる。
 */
function isTextInputTarget(event: KeyboardEvent): boolean {
  const target = event.target;
  if (!(target instanceof Element)) {
    return false;
  }
  return target.closest('input, textarea') !== null;
}

/**
 * ブラウザ標準の Undo / Redo が入力欄に届かないよう抑止する。
 *
 * `stopPropagation()` はキャプチャフェーズで呼ぶことに意味があり、
 * これによりイベントが検索ボックスへ到達する前に伝播が打ち切られる。
 */
function suppressBrowserUndoRedo(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
}
