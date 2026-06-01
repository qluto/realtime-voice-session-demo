import { RealtimeSession } from '@openai/agents/realtime'
import {
  coachingModeOrder,
  coachingModeGuides,
  type CoachingMode
} from '../utils/prompt-presets.ts'
import { type DynamicPromptContext } from '../prompts/prompt-builder.ts'
import { type ReasoningEffort, getReasoningEffortOption } from '../config.ts'
import {
  parseDeliberationResult,
  toDynamicContext,
  describeMode,
  DELIBERATION_JSON_CONTRACT,
  type DeliberationResult,
  type DeliberationCandidate
} from './deliberation-parser.ts'

export const DELIBERATION_PURPOSE = 'deliberation'
export const DELIBERATION_EVENT_PREFIX = 'deliberation_'

type TranscriptEntry = {
  role: 'client' | 'coach'
  text: string
}

export interface DeliberationEngineControls {
  panel: HTMLElement | null
  status: HTMLElement | null
  effortBadge: HTMLElement | null
  situation: HTMLElement | null
  selected: HTMLElement | null
  candidates: HTMLElement | null
  confidence: HTMLElement | null
}

interface DeliberationEngineOptions {
  session: RealtimeSession
  controls: DeliberationEngineControls
  effort: ReasoningEffort
  sessionContext: string
  onPlan: (context: DynamicPromptContext | null) => void
}

const DELIBERATION_COOLDOWN = 12_000
const MAX_TRANSCRIPTS = 60
const MIN_TRANSCRIPTS_TO_START = 2

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export class DeliberationEngine {
  private session: RealtimeSession
  private controls: DeliberationEngineControls
  private effort: ReasoningEffort
  private sessionContext: string
  private onPlan: (context: DynamicPromptContext | null) => void
  private transcripts: TranscriptEntry[] = []
  private processedEventIds = new Set<string>()
  private pending = false
  private pendingEventId: string | null = null
  private lastRequestedAt = 0
  private disposed = false
  private engineDisabled = false

  constructor(options: DeliberationEngineOptions) {
    this.session = options.session
    this.controls = options.controls
    this.effort = options.effort
    this.sessionContext = options.sessionContext
    this.onPlan = options.onPlan
    this.resetUi()
  }

  handleTransportEvent(event: any) {
    if (this.disposed || this.engineDisabled) return
    const type = event?.type
    if (!type) return

    if (type === 'session.created') {
      this.handleSessionCreated()
      return
    }

    if (type === 'conversation.item.input_audio_transcription.completed') {
      this.recordTranscript('client', event.transcript, event)
      return
    }

    if (type === 'conversation.item.created' || type === 'conversation.item.added') {
      const item = event.item
      if (!item) return
      const role = item.role === 'user' ? 'client' : 'coach'
      this.recordTranscript(role, this.extractTextFromItem(item), event)
      return
    }

    // Spoken coach turns surface here (voice mode); text-mode turns arrive via
    // conversation.item.* above. We deliberately do NOT listen to
    // response.output_text.* so our own background JSON never enters the buffer.
    if (type === 'response.output_audio_transcript.done' || type === 'response.audio_transcript.done') {
      this.recordTranscript('coach', event.transcript, event)
      return
    }

    if (type === 'response.done') {
      this.handleResponseDone(event)
    }
  }

  // Allows SessionController to flag that one of our background requests was
  // rejected by the API so we can stop sending further passes (without ever
  // tearing down the live session).
  disableFromError(reason: string) {
    if (this.disposed || this.engineDisabled) return
    this.engineDisabled = true
    this.pending = false
    this.pendingEventId = null
    console.warn('🧠 Deliberation engine disabled:', reason)
    this.setStatus('この環境では推論プレビューを利用できません', 'idle')
  }

  dispose() {
    this.disposed = true
    this.transcripts = []
    this.processedEventIds.clear()
    this.pending = false
    this.pendingEventId = null
  }

  private handleSessionCreated() {
    this.transcripts = []
    this.processedEventIds.clear()
    this.pending = false
    this.pendingEventId = null
    this.lastRequestedAt = 0
    this.renderEffortBadge()
    if (this.controls.panel) {
      this.controls.panel.classList.remove('hidden')
      this.controls.panel.style.display = 'block'
    }
    this.setStatus('会話の文脈を蓄積しています…', 'idle')
  }

  private recordTranscript(role: 'client' | 'coach', rawText: unknown, event: any) {
    if (!rawText || typeof rawText !== 'string') return
    const text = rawText.trim()
    if (!text) return
    // Defensive: never ingest our own structured output as conversation.
    if (text.startsWith('{') && text.includes('"candidates"')) return

    const eventId = this.getEventId(event)
    if (eventId) {
      if (this.processedEventIds.has(eventId)) return
      this.processedEventIds.add(eventId)
    }

    const last = this.transcripts[this.transcripts.length - 1]
    if (last && last.role === role && last.text === text) return

    this.transcripts.push({ role, text })
    if (this.transcripts.length > MAX_TRANSCRIPTS) {
      this.transcripts.splice(0, this.transcripts.length - MAX_TRANSCRIPTS)
    }

    if (role === 'client') {
      this.scheduleDeliberation()
    }
  }

  private scheduleDeliberation() {
    if (this.disposed || this.engineDisabled) return
    if (this.pending) return
    if (this.transcripts.length < MIN_TRANSCRIPTS_TO_START) return
    const now = Date.now()
    if (now - this.lastRequestedAt < DELIBERATION_COOLDOWN) return

    this.pending = true
    this.lastRequestedAt = now
    this.pendingEventId = `${DELIBERATION_EVENT_PREFIX}${now}`
    this.setStatus('🧠 次の一手を熟考しています…', 'thinking')

    const prompt = this.buildDeliberationPrompt()
    try {
      this.session.transport.sendEvent({
        event_id: this.pendingEventId,
        type: 'response.create',
        response: {
          conversation: 'none',
          metadata: { purpose: DELIBERATION_PURPOSE },
          output_modalities: ['text'],
          // gpt-realtime-2 supports per-response reasoning overrides: the live
          // voice stays fast while this side channel thinks hard.
          reasoning: { effort: this.effort },
          instructions: this.buildDeliberationInstructions(),
          input: [
            {
              type: 'message',
              role: 'user',
              content: [{ type: 'input_text', text: prompt }]
            }
          ]
        }
      })
    } catch (error) {
      console.error('Failed to request deliberation:', error)
      this.pending = false
      this.pendingEventId = null
      this.setStatus('待機中', 'idle')
    }
  }

  private handleResponseDone(event: any) {
    const response = event?.response
    if (!response) return
    const purpose = response.metadata?.purpose || response.metadata?.Purpose
    if (purpose !== DELIBERATION_PURPOSE) return

    this.pending = false
    this.pendingEventId = null

    if (response.status && response.status !== 'completed') {
      // The model could not complete this background pass; leave the last plan
      // in place and try again on the next turn.
      this.setStatus('熟考を一時保留しました（次のターンで再試行）', 'idle')
      return
    }

    const text = this.extractTextFromResponse(response)
    if (!text) {
      this.setStatus('待機中', 'idle')
      return
    }

    const result = parseDeliberationResult(text)
    if (!result) {
      this.setStatus('待機中', 'idle')
      return
    }

    this.renderResult(result)
    try {
      this.onPlan(toDynamicContext(result))
    } catch (error) {
      console.error('Failed to apply deliberation plan:', error)
    }
  }

  private buildDeliberationInstructions(): string {
    const modeLines = coachingModeOrder
      .map((mode) => `- ${coachingModeGuides[mode].label} (${mode}): ${coachingModeGuides[mode].description}`)
      .join('\n')

    return `You are the silent DELIBERATION ENGINE behind a live ICF-style voice coach. You NEVER speak to the client and your output is never read aloud.

Your job is to think hard about the single best next coaching move while the live coach keeps the conversation flowing. Use the full conversation context.

Process:
1. Read the situation and the client's emotional state precisely.
2. Generate 3-5 DISTINCT candidate next moves spanning the four coaching modes:
${modeLines}
3. Evaluate each candidate against ICF Core Competencies, the client's readiness, what has already been explored (avoid repetition), and risk.
4. SELECT the single strongest move (or two complementary questions) and mark the others as discarded, each with an explicit reason it was set aside.

Keep every human-readable field in Japanese, concrete, and concise. The coaching itself should stay human and warm — your reasoning is invisible scaffolding, not a lecture.

Respond with ONLY a valid JSON object matching this contract (no prose, no code fences):
${DELIBERATION_JSON_CONTRACT}`
  }

  private buildDeliberationPrompt(): string {
    const transcript = this.transcripts
      .slice(-30)
      .map((entry) => `${entry.role === 'client' ? 'Client' : 'Coach'}: ${entry.text}`)
      .join('\n')

    return `${this.sessionContext}

これまでの会話:
${transcript}

上記を踏まえ、コーチが次に取るべき最善の一手を吟味し、契約どおりのJSONのみで返してください。`
  }

  // ---- rendering -----------------------------------------------------------

  private renderResult(result: DeliberationResult) {
    this.setStatus('最新の熟考結果', 'ready')
    this.renderEffortBadge()

    if (this.controls.situation) {
      this.controls.situation.textContent = result.situation || 'クライアントの状況を見立て中です。'
    }

    this.renderSelected(result)
    this.renderCandidates(result.candidates)
    this.renderConfidence(result.confidence)
  }

  private renderSelected(result: DeliberationResult) {
    const el = this.controls.selected
    if (!el) return
    const modeLabel = describeMode(result.selectedMode)
    const questions = result.selectedQuestions.map((q) => `<li>${escapeHtml(q)}</li>`).join('')
    const rationale = result.rationale ? `<p class="deliberation-rationale">${escapeHtml(result.rationale)}</p>` : ''
    const focus = result.coachFocus
      ? `<p class="deliberation-focus"><span>焦点:</span> ${escapeHtml(result.coachFocus)}</p>`
      : ''

    el.innerHTML = `
      <div class="deliberation-selected-head">
        <span class="deliberation-chip">採用</span>
        <span class="deliberation-selected-mode">${escapeHtml(modeLabel)}</span>
      </div>
      ${questions ? `<ul class="deliberation-questions">${questions}</ul>` : ''}
      ${rationale}
      ${focus}
    `
  }

  private renderCandidates(candidates: DeliberationCandidate[]) {
    const el = this.controls.candidates
    if (!el) return
    if (candidates.length === 0) {
      el.innerHTML = ''
      return
    }

    const rows = candidates
      .map((candidate) => {
        const selected = candidate.verdict === 'selected'
        const modeLabel = describeMode(candidate.mode)
        const score = Math.round(candidate.score * 100)
        const detail = selected
          ? candidate.expectedEffect
          : candidate.discardReason || candidate.expectedEffect
        const detailLabel = selected ? '効果' : '見送り理由'
        const detailHtml = detail
          ? `<p class="deliberation-candidate-reason"><span>${detailLabel}:</span> ${escapeHtml(detail)}</p>`
          : ''
        const question = candidate.question
          ? `<p class="deliberation-candidate-question">「${escapeHtml(candidate.question)}」</p>`
          : ''
        return `
          <li class="deliberation-candidate ${selected ? 'is-selected' : 'is-discarded'}">
            <div class="deliberation-candidate-head">
              <span class="deliberation-candidate-mode">${escapeHtml(modeLabel)}</span>
              <span class="deliberation-candidate-verdict">${selected ? '採用' : '見送り'} · ${score}%</span>
            </div>
            <p class="deliberation-candidate-move">${escapeHtml(candidate.move)}</p>
            ${question}
            ${detailHtml}
          </li>
        `
      })
      .join('')

    el.innerHTML = `<p class="deliberation-section-label">検討した選択肢（${candidates.length}件）</p><ul class="deliberation-candidate-list">${rows}</ul>`
  }

  private renderConfidence(confidence: Partial<Record<CoachingMode, number>>) {
    const el = this.controls.confidence
    if (!el) return
    const keys = Object.keys(confidence) as CoachingMode[]
    if (keys.length === 0) {
      el.innerHTML = ''
      return
    }

    const bars = coachingModeOrder
      .filter((mode) => confidence[mode] !== undefined)
      .map((mode) => {
        const value = Math.round((confidence[mode] ?? 0) * 100)
        return `
          <div class="deliberation-confidence-row">
            <span class="deliberation-confidence-label">${escapeHtml(coachingModeGuides[mode].label)}</span>
            <div class="deliberation-confidence-track"><div class="deliberation-confidence-fill" style="width:${value}%"></div></div>
            <span class="deliberation-confidence-value">${value}%</span>
          </div>
        `
      })
      .join('')

    el.innerHTML = `<p class="deliberation-section-label">モード別の手応え</p>${bars}`
  }

  private renderEffortBadge() {
    if (!this.controls.effortBadge) return
    const option = getReasoningEffortOption(this.effort)
    this.controls.effortBadge.textContent = `推論: ${option.label.split(' ')[0]}`
  }

  private setStatus(message: string, state: 'idle' | 'thinking' | 'ready') {
    const el = this.controls.status
    if (!el) return
    el.textContent = message
    el.dataset.state = state
  }

  private resetUi() {
    if (this.controls.panel) {
      this.controls.panel.classList.add('hidden')
      this.controls.panel.style.display = 'none'
    }
    if (this.controls.situation) this.controls.situation.textContent = ''
    if (this.controls.selected) this.controls.selected.innerHTML = ''
    if (this.controls.candidates) this.controls.candidates.innerHTML = ''
    if (this.controls.confidence) this.controls.confidence.innerHTML = ''
    this.renderEffortBadge()
  }

  // ---- shared helpers (mirrors SessionAnalyzer extraction) -----------------

  private extractTextFromItem(item: any): string {
    if (!item) return ''
    if (typeof item.content === 'string') return item.content
    if (Array.isArray(item.content)) {
      return item.content
        .map((part: any) => (typeof part === 'string' ? part : part?.text ?? part?.transcript ?? ''))
        .filter((value: string) => Boolean(value && value.trim()))
        .join(' ')
    }
    if (item.content?.text) return item.content.text
    if (item.content?.transcript) return item.content.transcript
    return ''
  }

  private extractTextFromResponse(response: any): string | null {
    if (!response) return null
    const texts: string[] = []

    if (Array.isArray(response.output)) {
      for (const item of response.output) {
        if (!item) continue
        if (typeof item === 'string') {
          texts.push(item)
          continue
        }
        if (typeof item.text === 'string') texts.push(item.text)
        if (Array.isArray(item.content)) {
          item.content.forEach((part: any) => {
            if (typeof part === 'string') texts.push(part)
            else if (typeof part?.text === 'string') texts.push(part.text)
            else if (typeof part?.value === 'string') texts.push(part.value)
          })
        }
      }
    }

    if (!texts.length) {
      if (Array.isArray(response.output_text)) {
        texts.push(...response.output_text.filter((value: any) => typeof value === 'string'))
      } else if (typeof response.output_text === 'string') {
        texts.push(response.output_text)
      }
    }

    const combined = texts.join(' ').trim()
    return combined || null
  }

  private getEventId(event: any): string | null {
    if (!event) return null
    if (typeof event.event_id === 'string') return event.event_id
    if (typeof event.id === 'string') return event.id
    if (typeof event.item_id === 'string') return event.item_id
    if (event.response?.id) return `response_${event.response.id}`
    return null
  }
}
