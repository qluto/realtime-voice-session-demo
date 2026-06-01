# gpt-realtime-2 推論コーチング設計

このドキュメントは、本アプリを **gpt-realtime-2**（OpenAI が 2026-05-08 に公開した、GPT‑5 級の推論を備えた初の音声対音声モデル）向けに大きくアップデートした設計をまとめたものです。

## 背景：gpt-realtime-2 で何が変わったか

gpt-realtime-2 は単に音声品質が上がっただけではなく、**会話のリアルタイム性を保ったまま「話す前に考える（reasoning）」** ことができます。主な新機能は次のとおりです。

- **調整可能な推論努力（`reasoning.effort`）** — `minimal | low | medium | high | xhigh`（既定 `low`）。努力を上げるほど精度が増し、レイテンシと出力（推論）トークンが増えます。
- **128K のコンテキストウィンドウ**（従来比 4 倍）。AI ならではの大量文脈の即時処理に向きます。
- **プリアンブル**（"let me check that" のような短い前置き）と並列ツール呼び出し。
- 料金は gpt-realtime と同一（音声入力 $32 / 1M、キャッシュ入力 $0.40 / 1M、出力 $64 / 1M）。**推論トークンは出力トークンとして課金**されます。

出典:
- [gpt-realtime-2 Model | OpenAI API](https://developers.openai.com/api/docs/models/gpt-realtime-2)
- [Using realtime models | OpenAI API](https://developers.openai.com/api/docs/guides/realtime-models-prompting)
- [Advancing voice intelligence with new models in the API | OpenAI](https://openai.com/index/advancing-voice-intelligence-with-new-models-in-the-api/)
- [GPT‑Realtime‑2: A Voice Model with GPT‑5‑Class Reasoning | DataCamp](https://www.datacamp.com/blog/gpt-realtime-2)

## 設計の中心：二段構えの思考

人間のコーチングに高度な推論は通常不要です。そこで本設計は、**人間らしさを保つ発話**と、**AI ならではの深い思考**を 2 つのトラックに分けます。

```
            ┌───────────────────────── 音声トラック（低レイテンシ） ─────────────────────────┐
 client ⇄  │  gpt-realtime-2 ライブコーチ（reasoning.effort = low が既定）                    │ ⇄ client
            │  ・話す前に軽く考える ・必要なときだけ短いプリアンブル ・常に温かく簡潔            │
            └───────────────────────────────────────────────────────────────────────────────┘
                          ▲ 「次の最善手」を Live Compass に注入                │ 会話イベント
                          │                                                    ▼
            ┌──────────────────── 熟考トラック（帯域外・高レイテンシ許容） ────────────────────┐
            │  DeliberationEngine：reasoning.effort = high のサイドチャネル                     │
            │  会話全文を読む → 打ち手の候補を多数生成 → 評価 → 1〜2 個を採用し残りを根拠つきで捨象 │
            └───────────────────────────────────────────────────────────────────────────────┘
```

- **音声トラック**：クライアントが実際に聞く声。`reasoning.effort` を UI から選べます（既定 `low`）。発話は 2〜3 文の温かいコーチングに保ち、推論内容や候補・スコア・JSON は決して読み上げません。
- **熟考トラック**：`DeliberationEngine` が帯域外応答（`response.create` + `conversation: "none"`）で高努力推論を回し、ライブの発話を一切止めずに「次の最善手」を選びます。これは既存の `SessionAnalyzer`（GROW 進捗採点）と同じパターンの発展形です。

## 熟考ループ（generate → evaluate → select → discard）

`DeliberationEngine` はクライアント発話のたびに（クールダウン付きで）次の構造化思考を依頼します。

1. **状況把握** — クライアントの感情・状態を一文で見立てる。
2. **候補生成** — 4 つのコーチングモード（Reflective / Discovery / Actionable / Cognitive）にまたがる打ち手を 3〜5 個生成。
3. **評価** — ICF コンピテンシー、レディネス、既出かどうか（反復回避）、リスクで各候補を採点。
4. **選択と捨象** — 最善の 1〜2 個を **採用**し、残りを **不採用理由つきで捨てる**。

返却は厳密な JSON（`lib/voice-agent/reasoning/deliberation-parser.ts` の `DELIBERATION_JSON_CONTRACT`）で、パーサが堅牢に解釈します（コードフェンスや前後の散文も除去）。

## データフロー

1. `DeliberationEngine` が JSON 結果をパースして `DeliberationResult` を得る。
2. `toDynamicContext()` が `DynamicPromptContext` に変換し、`onPlan` コールバックで `VoiceAgentController` に渡る。
3. `VoiceAgentController` が `lastDynamicContext` に保存し、`syncSessionInstructions()` でライブセッションの指示を更新。
4. `prompt-builder.ts` の **Live Conversation Compass** が選ばれたモード・問い・根拠をレンダリングし、ライブコーチがそれを「準備済みの最善手」として参照する。
   - ※この Compass 機構は以前から存在していましたが、何も供給されておらず常に既定状態でした。本アップデートで初めて配線されています。
5. 同時に、エンジンは **「思考プロセス」パネル**（右レール）へ、状況・採用手・**検討して捨てた候補**・モード別手応えを描画します。

## UI

- **推論の深さセレクタ**（設定サイドバー）：ライブ音声の `reasoning.effort` を選択（会話中はロック）。
- **思考プロセスパネル**（サポートレール）：gpt-realtime-2 が「何を検討し、何を選び、何を捨てたか」を可視化。ユーザーの「AI の思考アシスタントとしての最大限の振る舞いを見たい」という要望に応える中心的な UI です。

## 設定

| 変数 | 既定 | 説明 |
|------|------|------|
| `OPENAI_REALTIME_MODEL` | `gpt-realtime-2` | トークンブローカーが要求するモデル（推論対応の realtime モデル） |
| `OPENAI_REALTIME_REASONING_EFFORT` | `low` | サーバ側のライブ努力の既定値 |
| `NEXT_PUBLIC_OPENAI_REALTIME_MODEL` | `gpt-realtime-2` | クライアントのフォールバックモデル |
| `NEXT_PUBLIC_OPENAI_REALTIME_REASONING_EFFORT` | `low` | クライアントの既定ライブ努力 |
| `NEXT_PUBLIC_OPENAI_DELIBERATION_EFFORT` | `high` | 熟考エンジンの努力（帯域外なので深めに） |

「最大限の振る舞い」を見たい場合は、ライブセレクタを `high`/`xhigh` に、`NEXT_PUBLIC_OPENAI_DELIBERATION_EFFORT=xhigh` に設定してください（音声応答は遅くなります）。

## コスト

推論トークンは出力トークンとして課金されます（gpt-realtime-2: $64 / 1M）。努力を上げるほど、また熟考の頻度が高いほど出力トークンが増えます。`usage-tracker` はアクティブモデルの料金で計算し、`reasoning_tokens` をコンソールに表示します。

## 安全性と前提

- **帯域外エラーはライブセッションを切らない。** 進捗採点・まとめ同意・熟考の各リクエストは `progress_` / `summary_consent_` / `deliberation_` の `event_id` を持ち、それらに起因するエラーは `SessionController` が握りつぶして（熟考エンジンのみ停止し）音声接続を維持します。
- **応答単位の `reasoning` 上書き**：ライブを `low` に保ちつつ熟考を `high` で回すため、熟考リクエストの `response.create` に `reasoning.effort` を付与しています。これは gpt-realtime-2 の応答単位推論を前提とした設計です。万一 API が当該フィールドを拒否しても、上記のエラー隔離により音声は継続し、熟考プレビューのみ無効化されます。
- 熟考の出力はすべて抑制（`suppressedPurposeSet`）され、会話ログにも音声にも現れません。

## 関連ファイル

- `lib/voice-agent/config.ts` — モデル / 努力レベルの一元管理。
- `lib/voice-agent/reasoning/deliberation-parser.ts` — 純粋関数のパーサ（ユニットテスト対象）。
- `lib/voice-agent/reasoning/deliberation-engine.ts` — 帯域外の熟考ループと UI 描画。
- `lib/voice-agent/prompts/prompt-builder.ts` — 推論プレイブック + Live Compass。
- `lib/voice-agent/controllers/session-controller.ts` — エンジン配線・エラー隔離・モデル/努力の受け渡し。
- `lib/voice-agent/controllers/voice-agent-controller.ts` — 努力セレクタ・熟考プラン適用。
- `app/api/generate-token/route.ts` — `reasoning.effort` をセッションにプロビジョニング。
- `components/realtime/{ConfigSidebar,SupportRail}.tsx` — 努力セレクタと思考プロセスパネル。
