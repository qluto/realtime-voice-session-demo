// Central configuration for the gpt-realtime-2 powered coaching experience.
//
// gpt-realtime-2 (released 2026-05-08) is OpenAI's first speech-to-speech model
// with GPT-5-class reasoning. It exposes a `reasoning.effort` control so we can
// trade latency for deliberation depth, a 128K context window, and per-response
// reasoning overrides we use for out-of-band "deliberation" passes.

export type ReasoningEffort = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh'

export const REASONING_EFFORTS: ReasoningEffort[] = ['minimal', 'low', 'medium', 'high', 'xhigh']

export const DEFAULT_REALTIME_MODEL = 'gpt-realtime-2'

// Live voice session: keep latency low by default, per OpenAI's guidance that
// `low` balances responsiveness with light reasoning for back-and-forth voice.
export const DEFAULT_LIVE_REASONING_EFFORT: ReasoningEffort = 'low'

// The deliberation engine runs out-of-band (it never blocks the spoken turn),
// so it can afford to think hard about which coaching move to play next.
export const DEFAULT_DELIBERATION_REASONING_EFFORT: ReasoningEffort = 'high'

export function isReasoningEffort(value: unknown): value is ReasoningEffort {
  return typeof value === 'string' && (REASONING_EFFORTS as string[]).includes(value)
}

export function normalizeReasoningEffort(
  value: unknown,
  fallback: ReasoningEffort = DEFAULT_LIVE_REASONING_EFFORT
): ReasoningEffort {
  return isReasoningEffort(value) ? value : fallback
}

export interface ReasoningEffortOption {
  id: ReasoningEffort
  label: string
  description: string
}

// Labels surfaced in the UI selector. Ordered from fastest to most deliberate.
export const reasoningEffortOptions: ReasoningEffortOption[] = [
  {
    id: 'minimal',
    label: 'Minimal — 最速応答',
    description: '推論をほぼ行わず最小レイテンシで即応します。相槌中心の軽い対話向け。'
  },
  {
    id: 'low',
    label: 'Low — 標準（推奨）',
    description: '低レイテンシを保ちつつ要所で軽く推論するバランス型。音声コーチングの既定値です。'
  },
  {
    id: 'medium',
    label: 'Medium — 熟考',
    description: '話す前に少し考え、文脈の取り違えを減らします。わずかな遅延と引き換えに精度が上がります。'
  },
  {
    id: 'high',
    label: 'High — 深い推論',
    description: '話す前にしっかり思考します。複雑な状況の整理に強い反面、音声応答の遅延が増えます。'
  },
  {
    id: 'xhigh',
    label: 'xHigh — 最大思考',
    description: 'gpt-realtime-2 の推論を最大化します。最高精度ですが音声応答は明確に遅くなります。'
  }
]

export function getReasoningEffortOption(effort: ReasoningEffort): ReasoningEffortOption {
  return (
    reasoningEffortOptions.find((option) => option.id === effort) ??
    reasoningEffortOptions.find((option) => option.id === DEFAULT_LIVE_REASONING_EFFORT)!
  )
}

// Client-side fallbacks. The token broker (`/api/generate-token`) is authoritative
// for the model/effort actually provisioned on the ephemeral session; these values
// are only used before the broker responds or if it omits the field.
export const CLIENT_REALTIME_MODEL =
  process.env.NEXT_PUBLIC_OPENAI_REALTIME_MODEL || DEFAULT_REALTIME_MODEL

export const CLIENT_DEFAULT_LIVE_REASONING_EFFORT: ReasoningEffort = normalizeReasoningEffort(
  process.env.NEXT_PUBLIC_OPENAI_REALTIME_REASONING_EFFORT,
  DEFAULT_LIVE_REASONING_EFFORT
)

export const CLIENT_DELIBERATION_REASONING_EFFORT: ReasoningEffort = normalizeReasoningEffort(
  process.env.NEXT_PUBLIC_OPENAI_DELIBERATION_EFFORT,
  DEFAULT_DELIBERATION_REASONING_EFFORT
)
