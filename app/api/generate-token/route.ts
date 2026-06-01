import { NextResponse, type NextRequest } from 'next/server'
import {
  DEFAULT_REALTIME_MODEL,
  DEFAULT_LIVE_REASONING_EFFORT,
  normalizeReasoningEffort
} from '@/lib/voice-agent/config'

const REALTIME_TOKEN_URL = 'https://api.openai.com/v1/realtime/client_secrets'

const realtimeModel = process.env.OPENAI_REALTIME_MODEL || DEFAULT_REALTIME_MODEL
const defaultReasoningEffort = normalizeReasoningEffort(
  process.env.OPENAI_REALTIME_REASONING_EFFORT,
  DEFAULT_LIVE_REASONING_EFFORT
)

export async function POST(request: NextRequest) {
  let apiKey: string | undefined
  let requestedEffort: unknown

  try {
    const body = await request.json()
    apiKey = body.apiKey
    requestedEffort = body.reasoningEffort
  } catch (error) {
    return NextResponse.json({
      error: 'Invalid request body'
    }, {
      status: 400,
      headers: {
        'Cache-Control': 'no-store'
      }
    })
  }

  if (!apiKey || typeof apiKey !== 'string' || apiKey.trim() === '') {
    return NextResponse.json({
      error: 'API key is required in request body'
    }, {
      status: 400,
      headers: {
        'Cache-Control': 'no-store'
      }
    })
  }

  // The browser may request a reasoning effort; fall back to the server default
  // (and reject anything that isn't a recognised effort level).
  const reasoningEffort = normalizeReasoningEffort(requestedEffort, defaultReasoningEffort)

  try {
    const upstreamResponse = await fetch(REALTIME_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        session: {
          type: 'realtime',
          model: realtimeModel,
          // gpt-realtime-2 reasons before it speaks; effort tunes the
          // latency-vs-deliberation tradeoff for the live voice turn.
          reasoning: {
            effort: reasoningEffort
          }
        }
      })
    })

    const data = await upstreamResponse.json()

    if (!upstreamResponse.ok || !data?.value) {
      const message = data?.error?.message || 'Failed to generate ephemeral token'
      return NextResponse.json({
        error: message,
        details: data
      }, {
        status: upstreamResponse.status || 500,
        headers: {
          'Cache-Control': 'no-store'
        }
      })
    }

    return NextResponse.json({
      token: data.value,
      expiresAt: data.expires_at ?? null,
      model: realtimeModel,
      reasoningEffort
    }, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store'
      }
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    return NextResponse.json({
      error: 'Network error while requesting token',
      details: message
    }, {
      status: 500,
      headers: {
        'Cache-Control': 'no-store'
      }
    })
  }
}

export function GET() {
  return NextResponse.json({
    error: 'Method not allowed'
  }, {
    status: 405,
    headers: {
      Allow: 'POST',
      'Cache-Control': 'no-store'
    }
  })
}
