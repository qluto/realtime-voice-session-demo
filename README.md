# 🌟 Weekly Reflection Coaching with AI

A professional coaching experience powered by OpenAI's **gpt-realtime-2** reasoning voice model, with ICF Core Competencies for guided weekly reflection sessions.

## Features

- 🧠 **GPT-5-class reasoning voice (gpt-realtime-2)**: The coach can think before it speaks, with a selectable reasoning effort (`minimal`→`xhigh`)
- 🪄 **Deliberation Engine**: A high-effort, out-of-band reasoning loop reads the whole conversation, generates many candidate coaching moves, then *selects the best and discards the rest with reasons* — without ever stalling the live voice
- 👁️ **Visible thinking ("思考プロセス" panel)**: See which options the AI considered, which it chose, and why it set the others aside
- 🧭 **Live Conversation Compass**: The chosen move is fed straight into the live coach's instructions in real time
- 🎤 **Real-time Voice Coaching**: Natural low-latency speech-to-speech over WebRTC
- 📋 **Structured Weekly Reflection**: GROW-based guided sessions with adaptive intelligence
- 🌐 **Browser-based Experience**: No downloads required, works in modern browsers
- 🔒 **Secure & Private**: Ephemeral token authentication, no data storage
- 📊 **Usage Analytics**: Console-based token (incl. reasoning tokens) and cost logging

## Prerequisites

- Node.js (v16 or higher)
- OpenAI API key with access to the Realtime API
- Modern browser with microphone support

## Setup

1. **Clone and install dependencies:**
   ```bash
   npm install
   ```

2. **Set your OpenAI API key in .env file:**
   ```bash
   # The .env file should contain:
   OPENAI_API_KEY=sk-proj-your-key-here
   ```

3. **Start the development server:**
   ```bash
   npm run dev
   ```
   - `npm run dev:full` is available as a shortcut alias if you prefer the previous command

4. **Open your browser** and navigate to http://localhost:3000

### Optional configuration

- `OPENAI_REALTIME_MODEL` — Realtime model requested from OpenAI (defaults to `gpt-realtime-2`; must be a reasoning-capable realtime model)
- `OPENAI_REALTIME_REASONING_EFFORT` — Default live-session reasoning effort: `minimal | low | medium | high | xhigh` (defaults to `low`)
- `NEXT_PUBLIC_OPENAI_REALTIME_MODEL` / `NEXT_PUBLIC_OPENAI_REALTIME_REASONING_EFFORT` — Client-side fallbacks (inlined at build time)
- `NEXT_PUBLIC_OPENAI_DELIBERATION_EFFORT` — Effort used by the out-of-band Deliberation Engine (defaults to `high`)
- `NEXT_PUBLIC_TOKEN_ENDPOINT` — Override the token broker URL used by the browser (defaults to `/api/generate-token`)

> Want to see the "maximum thinking assistant"? Set the in-app **推論の深さ** selector to `high`/`xhigh` and `NEXT_PUBLIC_OPENAI_DELIBERATION_EFFORT=xhigh`. Spoken responses get slower, but the deliberation gets deeper. See [`docs/reasoning-deliberation-engine.md`](docs/reasoning-deliberation-engine.md).

## Deploying to Vercel

1. **Install and authenticate the Vercel CLI**
   ```bash
   npm install -g vercel
   vercel login
   ```
2. **Link the repository to a new Vercel project**
   ```bash
   vercel link
   ```
3. **Configure production environment variables**
   ```bash
   vercel env add OPENAI_API_KEY production
   # Optional overrides
   vercel env add OPENAI_API_KEY preview
   vercel env add OPENAI_API_KEY development
   vercel env add OPENAI_REALTIME_MODEL production
   ```
   The frontend automatically calls the serverless function at `/api/generate-token`, so no public token ever reaches the browser.
4. **Deploy**
   ```bash
   vercel --prod
   ```
5. **Verify**
   - Visit the deployment URL shown after the CLI finishes
   - Confirm the UI loads and "Connect" starts a session without console errors
   - Optionally assign a custom domain via the Vercel dashboard

## How to Use Your Coaching Session

1. **Prepare Your Space**: Find a quiet, private space where you can speak freely
2. **Start Session**: Click "Start Coaching Session"
3. **Allow Microphone**: Grant microphone access when prompted
4. **Begin Reflection**: Your coach will guide you through a structured 10-minute session

### Session Structure (10 minutes)

**🎯 Opening & Agenda Setting (1-2 min)**
- Welcome and creating safety
- Establishing the week's focus
- Setting intention for reflection

**🔍 Deep Reflection (4-5 min)**
- Exploring experiences, patterns, emotions
- Powerful questions about energy, challenges, growth
- Space for processing and discovery

**💡 Insight Synthesis (2-3 min)**
- Identifying key learnings and themes
- Articulating discoveries about yourself
- Connecting patterns to values and growth

**⚡ Forward Integration (2-3 min)**
- Applying insights to future actions
- Setting intentions for the coming week
- Creating specific, meaningful commitments

**🙏 Closing (1 min)**
- Acknowledging your reflection work
- Appreciating your commitment to growth

**Note:** Your coach follows ICF Core Competencies, focusing on YOUR wisdom and insights rather than giving advice.

## Usage Tracking

Usage statistics are logged to the browser console every 10 seconds during an active session:

- **Detailed Metrics**: Requests, input/output/total tokens, and cost breakdowns at a glance
- **Cached Input Monitoring**: Cached token usage highlighted directly in the console output
- **Token Breakdown**: Separate text vs audio token counts for deeper insight

### Console Output Example
```
🔍 OpenAI API Usage Statistics
📊 Requests: 3
📥 Input Tokens: 1,247
📤 Output Tokens: 892
🔢 Total Tokens: 2,139
📋 Input Token Details:
  Request 1: {text_tokens: 292, audio_tokens: 229, cached_tokens: 0}
    📝 Text Tokens: 292
    🎵 Audio Tokens: 229
  Request 2: {text_tokens: 89, audio_tokens: 156, cached_tokens: 128}
    🚀 Cached Input Tokens: 128
    📝 Text Tokens: 89
    🎵 Audio Tokens: 156
🧠 Reasoning Tokens: 64 (billed as output tokens)
🎯 Token Type Breakdown:
  📝 Text Tokens: 381
  🎵 Audio Tokens: 385
💰 Cost Breakdown (gpt-realtime-2 pricing):
  💸 Input Cost: $0.0358 (1,119 tokens @ $32.00/1M)
  🚀 Cached Input Cost: $0.0001 (128 tokens @ $0.40/1M)
  📤 Output Cost: $0.0571 (892 tokens @ $64.00/1M)
  🔢 Total Cost: $0.0930
  💰 Cache Savings: $0.0040 (4.1% saved)
```

## 💰 Cost Calculation Features

The application provides real-time cost analysis based on official OpenAI pricing:

- **Live Cost Tracking**: Real-time cost calculation during conversations
- **Pricing Models**: Support for gpt-realtime-2, gpt-realtime, gpt-4o-realtime-preview, and gpt-4o-mini-realtime-preview
- **Cache Savings**: Calculate savings from cached input tokens
- **Cost Breakdown**: Detailed breakdown of input, cached input, and output costs
- **Token Type Analysis**: Separate tracking of text tokens vs audio tokens
- **Enhanced Details**: Support for latest OpenAI API response format with detailed token breakdowns
- **Percentage Savings**: Shows how much you save by using cached inputs

### Supported Models & Pricing (per 1M tokens)
| Model | Input | Cached Input | Output |
|-------|-------|--------------|--------|
| gpt-realtime-2 | $32.00 | $0.40 | $64.00 |
| gpt-realtime | $32.00 | $0.40 | $64.00 |
| gpt-4o-realtime-preview | $40.00 | $2.50 | $80.00 |
| gpt-4o-mini-realtime-preview | $10.00 | $0.30 | $20.00 |

> For gpt-realtime-2, reasoning tokens are billed as **output** tokens, so a higher reasoning effort increases output token usage.

## Manual Token Generation

If you prefer to generate tokens manually:

```bash
curl -X POST https://api.openai.com/v1/realtime/client_secrets \
  -H "Authorization: Bearer $OPENAI_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "session": {
      "type": "realtime",
      "model": "gpt-realtime-2",
      "reasoning": { "effort": "low" }
    }
  }'
```

## Security Notes

- Ephemeral tokens are temporary and should be regenerated frequently
- Never expose your main OpenAI API key in the browser
- In production, implement server-side token generation

## Troubleshooting

- **"Invalid ephemeral token"**: Make sure the token starts with "ek_" and is recently generated
- **Microphone not working**: Check browser permissions and ensure HTTPS/localhost
- **Connection fails**: Verify your OpenAI API key has Realtime API access

## Architecture

- **Frontend**: Next.js + React + TypeScript with DOM orchestration helpers
- **Voice Processing**: OpenAI Agents SDK with WebRTC transport
- **Styling**: Modern CSS with dark/light mode support
