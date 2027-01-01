# glossary-match

[![CI](https://github.com/kiyohara1021/glossary-match/actions/workflows/ci.yml/badge.svg)](https://github.com/kiyohara1021/glossary-match/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/glossary-match.svg)](https://www.npmjs.com/package/glossary-match)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[English](README.md)

**[ブラウザで試す（Playground）→](https://kiyohara1021.github.io/glossary-match/)** — インストール、APIキー、アップロードは不要です。

翻訳やLLMに渡す文章から、用語集に載っている用語を見つけ出すTypeScriptライブラリ／CLIです。日本語・中国語・韓国語に対応し、同じ入力には必ず同じ結果を返します。

文章を単語に区切らず、用語集の用語をそのまま文字列として探します。日本語・中国語・韓国語などは部分一致で、英数字は単語単位で照合します。長い用語の一部として現れた短い用語は除外します。

```text
入力：黒龍討伐戦が始まる

単純な検索：    黒龍       → Black Dragon
                黒龍討伐戦 → Black Dragon Hunt

glossary-match：黒龍討伐戦 → Black Dragon Hunt
```

AIや翻訳APIには接続しないため、どの翻訳エンジンとも組み合わせられ、高速に動作します。どの用語を採用し、どの用語をなぜ除外したかもデータとして返すので、結果の確認や原因の調査も簡単です。

## 主な機能

- 形態素解析の辞書がいらない、日本語・中国語・韓国語の部分一致
- 英数字の単語単位の照合（`TAC`は`attack`に一致しない）
- 用語が重なる位置では、長い用語を優先
- 短い用語も、別の場所に単独で現れていれば採用
- 全角・半角（NFKC正規化）や大文字・小文字の違いを無視（既定の動作）
- 用語をたまたま含む長い単語を、エントリごとに`excludes`で除外
- 同じ用語を持つエントリの優先度を`priority`で指定
- 除外した理由と、用語どうしの競合を出力
- IDや用語の重複、ほかの用語を含む用語を検査するLint
- 実行時の依存パッケージなし
- TypeScript APIとCLI
- ブラウザ内だけで動くPlayground

## セットアップ

```bash
npm install glossary-match
```

Node.js 22以上が必要です。

## すぐに試す

リポジトリをクローンすれば、同梱のサンプルで試せます。

```bash
npm install
npm run build
node dist/cli.js match \
  --glossary examples/glossary.json \
  --text "黒龍討伐戦が始まる" \
  --locale en
```

出力：

```text
Terms:
- 黒龍討伐戦 → Black Dragon Hunt
  Context: A limited-time game event, not a generic dragon hunt.
Suppressed: 黒龍 (contained by 黒龍討伐戦)
```

npmからインストールした場合は、`node dist/cli.js`の代わりに`glossary-match`コマンドを使えます。

## CLI

用語を照合するには、JSON形式の用語集、照合する文章、訳語の言語（ロケール）を指定します。

```bash
glossary-match match \
  --glossary examples/glossary.json \
  --text "黒龍討伐戦が始まる" \
  --locale en
```

`--json`を追加すると、採用・除外・競合した用語とその位置をJSONで出力します。オプションは`--name=value`の形でも指定でき、本文が`--`で始まるときは`--text=--example`のように書きます。

IDや用語の重複など、用語集の問題を検査するには次を実行します。

```bash
glossary-match lint --glossary examples/glossary.json
```

終了コードは、エラーがあれば`1`、警告だけなら`0`、引数の指定に誤りがあれば`2`です。

## ライブラリとして使う

```ts
import { formatPromptSection, matchGlossary } from "glossary-match";

const result = matchGlossary("黒龍討伐戦の後、黒龍が現れた", glossary);

console.log(result.matches.map(({ entry }) => entry.id));
// ["black-dragon", "black-dragon-hunt"]

console.log(formatPromptSection(result, "en"));
```

一致した位置を示す`start`と`end`は、`result.normalizedText`内のUTF-16オフセットです。NFKC正規化で文字列の長さが変わることがあるため、元の文章ではなく正規化後の文字列を基準にしています。

このパッケージはESMです。CommonJSからも、Node.js 22.12以降なら`require("glossary-match")`で読み込めます。それより前の22.xでは`await import("glossary-match")`を使ってください。

### 用語を含む別の単語を除外する

日本語などは部分一致で照合するため、`タイル`は`スタイル`の中にも一致します。このような単語は`excludes`に書きます。

```json
{
  "id": "tile",
  "aliases": ["タイル"],
  "translations": { "en": "Tile" },
  "excludes": ["スタイル"]
}
```

`スタイル`だけの文には一致しなくなり、同じ文の別の場所にある`タイル`には一致します。除外した箇所は`result.excluded`で確認できます。`excludes`はそのエントリだけに効き、正規化と単語境界の扱いは用語と同じです。

### 同じ用語を持つエントリの優先度を決める

複数のエントリがまったく同じ範囲に一致するときは、残したいエントリに`priority`を書きます。既定値は`0`です。

```json
{
  "entries": [
    { "id": "officer", "aliases": ["幹部"], "translations": { "en": "Officer" }, "priority": 10 },
    { "id": "executive", "aliases": ["幹部"], "translations": { "en": "Executive" } }
  ]
}
```

`幹部`は`officer`だけに一致します。`executive`は`reason: "lower-priority"`として`result.suppressed`に入り、代わりに採用された一致は`containedBy`で確認できます。最も高い優先度のエントリが複数あるときは、すべて残して`conflicts`で報告します。優先度が高くても、短い用語が長い用語より優先されることはありません。また、一部だけが重なる用語どうしには`priority`は働きません。

### 照合オプション

照合方法はオプションで変更できます。

```ts
matchGlossary(text, glossary, {
  normalization: "NFKC",      // NFC、NFD、NFKC、NFKD、false
  caseSensitive: false,
  includeTranslations: true,   // translationsの訳語も照合の対象にする
  boundaryMode: "auto",        // "substring"ならすべて部分一致
});
```

## 照合仕様

1. 既定では入力文と用語をUnicode NFKCで正規化し、大文字・小文字を区別せず比較します。
2. `aliases`に加えて`translations`の訳語も、既定で照合の対象になります。同じエントリ内で、正規化すると同じになる用語は1つにまとめます。
3. 日本語・中国語・韓国語・アラビア語などは、単語の区切りを考慮せず、部分一致で検索します。用語は正規表現として解釈しません。
4. 用語の先頭や末尾がラテン文字・数字の場合、そのすぐ隣にもラテン文字・数字が続いていれば、別の単語の一部とみなして一致させません。
5. 同じエントリの`excludes`に書いた単語の中に完全に含まれる一致は、以降の処理の前に除外します。
6. 長い用語の一致に完全に含まれる、短い用語の一致を除外します。短い用語が別の場所に単独で現れていれば、そちらは残します。
7. 複数のエントリがまったく同じ範囲に一致した場合、`priority`が最も高いエントリが1つだけなら、それを残してほかを除外します。
8. 異なるエントリが同じ範囲に一致した場合（`kind: "same-span"`）と、一部だけ重なって一致した場合（`kind: "overlap"`。例：`ABC`の中の`AB`と`BC`）は、どちらかを自動で選ぶことはせず、両方を残して`conflicts`で報告します。`same-span`が残るのは、最も高い優先度が同点のときだけです。`overlap`の範囲は、関わる一致すべてを覆う範囲です。

ある用語が別の用語を含む場合、Lintはエラーではなく`nested-alias`の警告を出します。意図して登録することもあるため、照合では長い用語が優先されることを知らせるだけにしています。

複数のエントリが同じ用語を持つ場合は`duplicate-alias`として警告します。ただし、`priority`で1つに決まる場合は警告しません。

エントリの用語をどれも含まない`excludes`は、`ineffective-exclude`として警告します。

照合では既定で訳語も用語として扱うため、Lintも訳語を同じように検査します。`includeTranslations: false`で照合する場合は、`lintGlossary`にも同じオプションを渡してください。同じエントリの中で`aliases`と訳語が同じでも、警告はしません。

## 分かち書きをしない理由

ゲーム名・商品名・専門用語は、一般的な形態素解析器の辞書に載っていないことがよくあります。そのため、分かち書きをすると、一語として扱いたい固有名詞が途中で区切られてしまうおそれがあります。

このツールは、用語集に書かれた用語だけを手がかりに照合し、意味の近い言い換えは推測しません。例えば、用語集の`撃退`は`撃退する`に部分一致しますが、`追い払う`を同義語とは判断しません。

## できないこと

- 翻訳そのものや、OpenAI・DeepLなど外部APIへの接続
- 形態素解析、分かち書き、同義語や文脈の推測
- 競合する用語の優先順位を、文脈や意味から判断すること（用語集に書かれた`priority`の数値だけで決めます）
- YAML・CSV用語集の読み込み（CLIが読み込めるのはJSONだけです）
- エディタ拡張の提供

外部通信は行わず、APIキーや環境変数も必要ありません。

## 開発

```bash
npm install
npm run typecheck
npm test
npm run build
npm run check
npm pack --dry-run
```

Node.js 22以上をサポートします。CIではNode.js 22・24を使い、`npm ci`と`npm run check`を実行します。

変更を提案する前に[CONTRIBUTING.md](CONTRIBUTING.md)をご確認ください。脆弱性と思われる問題を見つけた場合は、[SECURITY.md](SECURITY.md)に従って非公開で報告してください。

## ライセンス

[MIT](LICENSE)
