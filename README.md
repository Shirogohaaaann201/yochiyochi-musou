# よちよち無双（仮）

1〜2歳児くらいの幼児が、おもちゃ相手に無駄にスタイリッシュなアクションを決めるブラウザゲーム試作です（Canvas 2D描画・Web Audioシンセ音、ロゴ／アイコンのみ軽量アセット使用）。

## 遊ぶ（公開URL）

- **メイン（全部盛り版・ランキング対応）**: https://yochiyochi-musou.shirogohaaaann.workers.dev/ （ミラー: https://shirogohaaaann201.github.io/yochiyochi-musou/ ）
- 旧 `/v2.html` へアクセスした場合も自動的に `/` へリダイレクトされます

## 操作

- スマホ・マウス：画面左半分タップ／右半分タップ
- PC：`←` / `→` キー（`A` / `D` キーも対応）
- タイトル・リザルト：`Space` / `Enter` でも開始・リトライ可能
- 右上のアイコンでサウンドのオン／オフを切り替えられます

## ファイル構成

- `index.html` — メイン（全部盛り版：1曲のまま加速・過剰化するチップチューン／ディスコFEVER、だるま・クッション・忍びウサギ・同時ペア、色×表裏ビート、4ページ図解モーダル、むそう限定・瞬獄殺フィニッシュ、きめ文字ずかん・★レア決め文字・黄金おむつ・称号・シェア画像カード・タイトルミニデモ・オンラインランキング）
- `wrangler.jsonc` / `src/worker.js` / `schema.sql` — Cloudflare Workers + D1（`yochiyochi-ranking`）オンラインランキング API（`/api/ranking`, `/api/health`）。`.assetsignore` で公開アセットから除外済み
- `v2.html` — 旧URL・ブックマーク・既存PWA互換用のリダイレクト（`./` へ移動）
- `.gitignore` / `.assetsignore` — ローカル生素材や試作退避ファイル等をリポジトリ・Cloudflareアップロードから除外
- `manifest.webmanifest` / `sw.js` / `favicon.ico` / `icons/` — PWA設定・ネットワーク優先Service Worker・正方形ロゴから生成したホーム画面アイコン（`icon-192.png`, `icon-512.png`, `icon-512-maskable.png`, `apple-touch-icon.png`）＆顔寄りファビコン（`favicon.ico`, `icons/favicon-32.png`）
- `assets/` — 軽量化済み画像アセット（`title_logo.webp`: タイトルロゴ、`logo_stamp.webp`: リザルト＆シェアカード用スタンプ、`ogp.jpg`: SNSリンクカード用 1200×630、`cover_square.jpg`: 外部投稿・SNSアイコン用 1024×1024 正方形カバー）
- `licenses/YujiBoku-OFL.txt` — 埋め込みフォント「Yuji Boku」のSIL Open Font License 1.1全文

## ホーム画面に追加（PWA）

スマホでトップページ（`/`）を開き、ブラウザの共有メニュー／設定から「ホーム画面に追加」（Android は「アプリをインストール」）を行うと、アドレスバーなしの全画面で起動できます。Service Worker はネットワーク優先なので、更新後もオンライン時は最新版が反映されます。

## 使用フォント・ライセンス

`index.html` のキメ演出およびシェア画像カードには、以下の筆文字フォントをサブセット化（WOFF2 → Base64埋め込み・外部通信なし）して使用しています。

- **Yuji Boku（佑字 朴）** Regular 400
- Copyright 2021 The Yuji Project Authors (https://github.com/Kinutafontfactory/Yuji)
- ライセンス: **SIL Open Font License 1.1**（[`licenses/YujiBoku-OFL.txt`](licenses/YujiBoku-OFL.txt)）

### サブセット対象文字（`FINISH_CATALOG` 全22種＋`RANKS` 5種＋タイトル「よちよち無双」＋真・神・計46文字）

```text
ぁあいぅうえおかがくこさそただちっつとなねばぱぶぷぼぽまみむゃやよんー双完整済無真神終閃！？
```

### 決め文字・ランク・タイトル文字を追加したときのサブセット再生成手順

`index.html` の `FINISH_CATALOG`・`RANKS`・タイトル文字・演出漢字に新しい文字を追加した場合、以下の手順でサブセットを作り直してください（Python + `fontTools` + `brotli` が必要）。

1. `YujiBoku-Regular.ttf`（[google/fonts `ofl/yujiboku`](https://github.com/google/fonts/tree/main/ofl/yujiboku) など）を用意する
2. 必要パッケージを導入する: `pip install fonttools brotli`
3. `index.html` の `FINISH_CATALOG`・`RANKS`・追加文字列から重複なしの文字一覧を抽出し、WOFF2 サブセットを生成して Base64 化する:

```python
import base64, re
from fontTools import subset

src = open('index.html', encoding='utf-8').read()
m_cat = re.search(r'const FINISH_CATALOG = \[(.*?)\];', src, re.S)
m_ranks = re.search(r'const RANKS = \[(.*?)\];', src, re.S)
texts = re.findall(r"text:\s*'([^']+)'", m_cat.group(1))
ranks = re.findall(r"name:\s*'([^']+)'", m_ranks.group(1))
char_str = ''.join(sorted(set(''.join(texts) + ''.join(ranks) + 'よちよち無双真神')))

opts = subset.Options()
opts.flavor = 'woff2'
opts.desubroutinize = True
opts.hinting = False
opts.layout_features = ['kern', 'liga', 'ccmp']

font = subset.load_font('YujiBoku-Regular.ttf', opts)
sub = subset.Subsetter(opts)
sub.populate(text=char_str)
sub.subset(font)
subset.save_font(font, 'YujiBoku-subset.woff2', opts)

b64 = base64.b64encode(open('YujiBoku-subset.woff2', 'rb').read()).decode('ascii')
print('chars:', len(char_str), char_str)
print('b64_len:', len(b64))
```

4. 生成された Base64 文字列で `index.html` 内の `@font-face` の `src: url(data:font/woff2;base64,...)` を差し替え、あわせて直前コメントの文字一覧・文字数と本 README の一覧を更新する
