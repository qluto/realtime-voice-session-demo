import { describe, expect, it } from 'vitest'
import {
  parseDeliberationResult,
  toDynamicContext,
  extractJsonObject,
  matchCoachingMode
} from './deliberation-parser.ts'

const wellFormed = `Here is my analysis:
\`\`\`json
{
  "situation": "クライアントは達成感と疲労の間で揺れている",
  "summary": "今週は大きな納品を終えたが消耗している",
  "candidates": [
    {
      "mode": "reflective",
      "move": "感情を承認して安心の場をつくる",
      "question": "今、一番ほっとしているのはどんな瞬間ですか？",
      "expectedEffect": "感情の言語化が進む",
      "risk": "問題解決に進みにくい",
      "score": 0.82,
      "verdict": "selected",
      "discardReason": ""
    },
    {
      "mode": "actionable",
      "move": "次の一歩をすぐ決める",
      "question": "来週まず何をしますか？",
      "expectedEffect": "前進感が出る",
      "risk": "感情を置き去りにする",
      "score": 0.41,
      "verdict": "discarded",
      "discardReason": "まだ感情の整理が先で、行動を急ぐと安全性を損なう"
    }
  ],
  "selected": {
    "mode": "reflective",
    "questions": ["今、一番ほっとしているのはどんな瞬間ですか？"],
    "rationale": "消耗のサインが強く、まず受け止めが必要",
    "coachFocus": "感情の承認と休息の許可"
  },
  "confidence": { "reflective": 0.82, "discovery": 0.3, "actionable": 0.41, "cognitive": 0.2 }
}
\`\`\``

describe('parseDeliberationResult', () => {
  it('parses a fenced, prose-wrapped deliberation payload', () => {
    const result = parseDeliberationResult(wellFormed)
    expect(result).not.toBeNull()
    if (!result) return

    expect(result.situation).toContain('揺れている')
    expect(result.candidates).toHaveLength(2)
    expect(result.selectedMode).toBe('reflective')
    expect(result.selectedQuestions[0]).toContain('ほっとしている')
    expect(result.coachFocus).toContain('承認')

    const discarded = result.candidates.find((candidate) => candidate.verdict === 'discarded')
    expect(discarded?.mode).toBe('actionable')
    expect(discarded?.discardReason).toContain('感情の整理')
    expect(discarded?.score).toBeCloseTo(0.41)

    expect(result.confidence.reflective).toBeCloseTo(0.82)
  })

  it('falls back to the selected candidate when the selected block is missing', () => {
    const text = JSON.stringify({
      situation: 's',
      candidates: [
        { mode: 'discovery', move: 'm', question: 'q1', score: 0.7, verdict: 'selected', discardReason: '' }
      ]
    })
    const result = parseDeliberationResult(text)
    expect(result?.selectedMode).toBe('discovery')
    expect(result?.selectedQuestions).toEqual(['q1'])
  })

  it('returns null for input without JSON', () => {
    expect(parseDeliberationResult('no json here')).toBeNull()
  })

  it('clamps scores and confidence into 0..1', () => {
    const text = JSON.stringify({
      candidates: [{ mode: 'cognitive', move: 'm', question: 'q', score: 9, verdict: 'discarded', discardReason: 'r' }],
      confidence: { reflective: -2 }
    })
    const result = parseDeliberationResult(text)
    expect(result?.candidates[0].score).toBe(1)
    expect(result?.confidence.reflective).toBe(0)
  })
})

describe('toDynamicContext', () => {
  it('maps a deliberation result into prompt context', () => {
    const result = parseDeliberationResult(wellFormed)
    expect(result).not.toBeNull()
    if (!result) return

    const context = toDynamicContext(result)
    expect(context.mode).toBe('reflective')
    expect(context.questions?.[0]).toContain('ほっとしている')
    expect(context.confidence?.reflective).toBeCloseTo(0.82)
    expect(context.rationale).toContain('消耗')
  })
})

describe('extractJsonObject', () => {
  it('extracts a balanced object embedded in prose', () => {
    const extracted = extractJsonObject('prefix {"a": {"b": 1}} suffix')
    expect(extracted).toBe('{"a": {"b": 1}}')
  })

  it('ignores braces inside strings', () => {
    const extracted = extractJsonObject('{"text": "a } b"}')
    expect(extracted).toBe('{"text": "a } b"}')
  })
})

describe('matchCoachingMode', () => {
  it('normalizes fuzzy mode labels', () => {
    expect(matchCoachingMode('Reflective')).toBe('reflective')
    expect(matchCoachingMode('discovery-mode')).toBe('discovery')
    expect(matchCoachingMode('ACTION')).toBe('actionable')
    expect(matchCoachingMode('cognition')).toBe('cognitive')
    expect(matchCoachingMode('unknown')).toBeNull()
  })
})
