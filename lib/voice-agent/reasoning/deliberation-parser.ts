import {
  coachingModeOrder,
  coachingModeGuides,
  type CoachingMode
} from '../utils/prompt-presets.ts'
import { type DynamicPromptContext } from '../prompts/prompt-builder.ts'

// The deliberation engine asks gpt-realtime-2 to think hard about the next
// coaching move and return this structured verdict. Keeping the contract here
// (next to the parser) keeps the prompt and the parser in sync.
export const DELIBERATION_JSON_CONTRACT = `{
  "situation": string,            // 一文での状況の見立て（日本語）
  "summary": string,              // ここまでの会話の要点（1〜2文、日本語）
  "candidates": [                 // 検討した打ち手の候補（3〜5件）
    {
      "mode": "reflective" | "discovery" | "actionable" | "cognitive",
      "move": string,             // 打ち手の要約（日本語）
      "question": string,         // 実際に投げかける問い（日本語）
      "expectedEffect": string,   // 期待される効果（日本語）
      "risk": string,             // リスクや懸念（日本語）
      "score": number,            // 0〜1の有望度
      "verdict": "selected" | "discarded",
      "discardReason": string     // 不採用の理由（採用時は空文字）
    }
  ],
  "selected": {
    "mode": "reflective" | "discovery" | "actionable" | "cognitive",
    "questions": [string],        // 次に使う問い（1〜2個）
    "rationale": string,          // なぜこの打ち手が最善か（日本語）
    "coachFocus": string          // コーチが次に置くべき焦点（日本語）
  },
  "confidence": {                 // 各モードの手応え（0〜1）
    "reflective": number,
    "discovery": number,
    "actionable": number,
    "cognitive": number
  }
}`

export type CandidateVerdict = 'selected' | 'discarded'

export interface DeliberationCandidate {
  mode: CoachingMode | null
  move: string
  question: string
  expectedEffect: string
  risk: string
  score: number
  verdict: CandidateVerdict
  discardReason: string
}

export interface DeliberationResult {
  situation: string
  summary: string
  selectedMode: CoachingMode | null
  selectedQuestions: string[]
  rationale: string
  coachFocus: string
  candidates: DeliberationCandidate[]
  confidence: Partial<Record<CoachingMode, number>>
}

function clamp01(value: unknown): number {
  const numeric = typeof value === 'number' ? value : parseFloat(String(value))
  if (Number.isNaN(numeric)) return 0
  return Math.max(0, Math.min(1, numeric))
}

function asText(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

export function matchCoachingMode(value: unknown): CoachingMode | null {
  if (typeof value !== 'string') return null
  const normalized = value.toLowerCase().replace(/[^a-z]/g, '')
  if (normalized.includes('reflect')) return 'reflective'
  if (normalized.includes('discover')) return 'discovery'
  if (normalized.includes('action')) return 'actionable'
  if (normalized.includes('cognit')) return 'cognitive'
  return null
}

// Pull the first balanced JSON object out of a model response that may be
// wrapped in prose or ```json fences.
export function extractJsonObject(text: string): string | null {
  if (!text) return null
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenceMatch ? fenceMatch[1] : text

  const start = candidate.indexOf('{')
  if (start === -1) return null

  let depth = 0
  let inString = false
  let escaped = false
  for (let index = start; index < candidate.length; index += 1) {
    const char = candidate[index]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (char === '\\') {
        escaped = true
      } else if (char === '"') {
        inString = false
      }
      continue
    }
    if (char === '"') {
      inString = true
    } else if (char === '{') {
      depth += 1
    } else if (char === '}') {
      depth -= 1
      if (depth === 0) {
        return candidate.slice(start, index + 1)
      }
    }
  }
  return null
}

function normalizeCandidate(raw: any): DeliberationCandidate | null {
  if (!raw || typeof raw !== 'object') return null
  const move = asText(raw.move ?? raw.label ?? raw.title)
  const question = asText(raw.question ?? raw.prompt)
  if (!move && !question) return null

  const verdictRaw = asText(raw.verdict ?? raw.decision).toLowerCase()
  const verdict: CandidateVerdict = verdictRaw === 'selected' || verdictRaw === 'select' ? 'selected' : 'discarded'

  return {
    mode: matchCoachingMode(raw.mode),
    move,
    question,
    expectedEffect: asText(raw.expectedEffect ?? raw.expected_effect ?? raw.effect),
    risk: asText(raw.risk ?? raw.concern),
    score: clamp01(raw.score ?? raw.confidence),
    verdict,
    discardReason: asText(raw.discardReason ?? raw.discard_reason ?? raw.reason)
  }
}

function normalizeConfidence(raw: any): Partial<Record<CoachingMode, number>> {
  const confidence: Partial<Record<CoachingMode, number>> = {}
  if (!raw || typeof raw !== 'object') return confidence
  coachingModeOrder.forEach((mode) => {
    if (raw[mode] !== undefined) {
      confidence[mode] = clamp01(raw[mode])
    }
  })
  return confidence
}

export function parseDeliberationResult(text: string): DeliberationResult | null {
  const jsonText = extractJsonObject(text)
  if (!jsonText) return null

  let parsed: any
  try {
    parsed = JSON.parse(jsonText)
  } catch (error) {
    console.warn('Failed to parse deliberation JSON:', error)
    return null
  }
  if (!parsed || typeof parsed !== 'object') return null

  const rawCandidates: any[] = Array.isArray(parsed.candidates) ? parsed.candidates : []
  const candidates: DeliberationCandidate[] = rawCandidates
    .map(normalizeCandidate)
    .filter((candidate): candidate is DeliberationCandidate => candidate !== null)

  const selected = parsed.selected && typeof parsed.selected === 'object' ? parsed.selected : {}
  const selectedFromCandidate = candidates.find((candidate) => candidate.verdict === 'selected') ?? null

  const selectedMode =
    matchCoachingMode(selected.mode) ?? selectedFromCandidate?.mode ?? null

  const rawQuestions: any[] = Array.isArray(selected.questions) ? selected.questions : []
  const selectedQuestions = rawQuestions.map(asText).filter((question) => question.length > 0)

  if (selectedQuestions.length === 0 && selectedFromCandidate?.question) {
    selectedQuestions.push(selectedFromCandidate.question)
  }

  return {
    situation: asText(parsed.situation),
    summary: asText(parsed.summary),
    selectedMode,
    selectedQuestions,
    rationale: asText(selected.rationale) || selectedFromCandidate?.expectedEffect || '',
    coachFocus: asText(selected.coachFocus ?? selected.coach_focus) || selectedFromCandidate?.move || '',
    candidates,
    confidence: normalizeConfidence(parsed.confidence)
  }
}

// Bridge the deliberation verdict into the live coach's prompt context. The
// prompt-builder already renders this into the "Live Conversation Compass".
export function toDynamicContext(result: DeliberationResult): DynamicPromptContext {
  return {
    mode: result.selectedMode ?? undefined,
    summary: result.summary || undefined,
    rationale: result.rationale || undefined,
    coachFocus: result.coachFocus || undefined,
    questions: result.selectedQuestions.length > 0 ? result.selectedQuestions : undefined,
    confidence: Object.keys(result.confidence).length > 0 ? result.confidence : undefined
  }
}

export function describeMode(mode: CoachingMode | null): string {
  if (!mode) return '未分類'
  return coachingModeGuides[mode].label
}
