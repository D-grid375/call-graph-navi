import { svg } from '../dom/dom';
import {
  getTransform,
  setTransform,
} from '../transformView/transformView';

let isPanning = false;
let panStart = { x: 0, y: 0 };
let panOriginal = { x: 0, y: 0 };

/**
 * viewport 要素上での mousedown ハンドラ。
 * ノードやファイルヘッダの × ボタン上でのパン開始を抑止し、
 * クリック動作（選択・ファイル閉じ）を優先させる。
 *
 * @param event DOM の `mousedown` イベント
 */
export function handleViewportMouseDown(event: MouseEvent): void {
  // ノード上でのパン開始を抑止（通常クリックで選択動作を優先）
  const target = event.target as Element | null;
  if (target?.closest('.func-node, .file-remove-button, .node-remove-button')) {
    event.stopPropagation();
  }
}

/**
 * SVG 上での mousedown ハンドラ。
 * パン開始位置と現在の変換を記録し、パン状態に入る。
 *
 * @param event DOM の `mousedown` イベント
 */
export function handleSvgMouseDown(event: MouseEvent): void {
  isPanning = true;
  panStart = { x: event.clientX, y: event.clientY };
  const t = getTransform();
  panOriginal = { x: t.x, y: t.y };
}

/**
 * window の mousemove ハンドラ。
 * パン中であればマウス移動量を開始位置に加えて現在の変換を更新し、SVG に反映する。
 *
 * @param event DOM の `mousemove` イベント
 */
export function handleWindowMouseMove(event: MouseEvent): void {
  if (!isPanning) {
    return;
  }
  const t = getTransform();
  setTransform({
    x: panOriginal.x + (event.clientX - panStart.x),
    y: panOriginal.y + (event.clientY - panStart.y),
    scale: t.scale,
  });
}

/**
 * window の mouseup ハンドラ。
 * パン状態を終了する。
 */
export function handleWindowMouseUp(): void {
  isPanning = false;
}

/**
 * SVG 上での wheel ハンドラ。
 * - 横スクロール（`deltaX`）: 横パン
 * - 縦スクロール（`deltaY`）: ズーム
 *
 * @param event DOM の `wheel` イベント
 */
export function handleSvgWheel(event: WheelEvent): void {
  event.preventDefault();

  if (event.deltaX !== 0) {
    panBy(event.deltaX, 0);
  }
  if (event.deltaY !== 0) {
    zoomAt(event, event.deltaY);
  }
}

/**
 * 表示をスクロール量だけパンする（スクロール方向にグラフ内容を送る）。
 *
 * @param dx 横方向のスクロール量（wheel の deltaX）
 * @param dy 縦方向のスクロール量（wheel の deltaY）
 */
function panBy(dx: number, dy: number): void {
  const t = getTransform();
  setTransform({ x: t.x - dx, y: t.y - dy, scale: t.scale });
}

/**
 * マウスカーソル位置を中心にズームする。
 * `deltaY` の符号で `scale` を 0.9 / 1.1 倍し、ズーム倍率を [0.1, 5.0] にクランプした上で
 * `x`/`y` を補正して、カーソル直下の点を固定する。
 *
 * @param event DOM の `wheel` イベント（カーソル位置の取得に使用）
 * @param deltaY ズーム方向を決めるスクロール量（正 = 縮小、負 = 拡大）
 */
function zoomAt(event: WheelEvent, deltaY: number): void {
  const delta = deltaY > 0 ? 0.9 : 1.1;
  const rect = svg.getBoundingClientRect();
  const mx = event.clientX - rect.left;
  const my = event.clientY - rect.top;
  const t = getTransform();
  const newScale = Math.max(0.1, Math.min(5, t.scale * delta));
  const factor = newScale / t.scale;

  setTransform({
    x: mx - (mx - t.x) * factor,
    y: my - (my - t.y) * factor,
    scale: newScale,
  });
}
