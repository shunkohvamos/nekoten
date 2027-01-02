# ぺんてん！

踏むと抜ける六角タイル4層アリーナで、ペンギン12羽が最後の1羽を競うブラウザゲーム。
4桁の部屋番号で友達と対戦でき、ペンギンは11種から選べる。

## 構成

- `index.html` — 画面と圧縮済みCSS。Three.jsとゲーム本体は別ファイルで読み込む
- `assets/three-r186.js` — Three.js r186（アドオン込みバンドル。更新時はキャッシュが効くようファイル名に版数入り）
- `assets/game.js` — ゲーム本体（空白・構文圧縮済み）
- `assets/game.src.js` — ゲーム本体の読みやすい原本。編集はこちら
- `assets/models.js` — 背景小物のGLB（base64）。タイトル表示後に遅延読み込み
- `assets/style.src.css` — CSSの原本。編集はこちら

## 再生成

```sh
bun build assets/game.src.js --minify-whitespace --minify-syntax --target=browser --outfile=assets/game.js
bun build assets/style.src.css --minify --outfile=/tmp/style.min.css
# /tmp/style.min.css の中身を index.html の <style> へ差し替える
```
