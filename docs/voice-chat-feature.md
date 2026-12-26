# Talk to Trailie

Spoken questions about national parks, answered out loud with checked park data. The words appear on screen as Trailie says them.

## Two engines

| | GPT-Live | Realtime (backup) |
|---|---|---|
| Model | `gpt-live-1.2`, lookups by `gpt-6-luna` | `gpt-realtime-2.1` |
| Taking turns | Listens while it talks, visitors can interrupt | Microphone off while Trailie talks |
| Lookups | Run by OpenAI against our MCP server, plus web search | Run by the browser through `/api/ai/voice-tool` |
| Words on screen | Timed by OpenAI | Timed by how fast Trailie has been talking |

`VOICE_ENGINE` on the server picks who gets which. No website change is needed to switch.

| Value | Who gets GPT-Live |
|---|---|
| `preview` (default) | Admin accounts only |
| `live` | Everyone. A call that can't start uses the backup |
| `realtime` | Nobody. The quick way back |

## A call

1. `VoiceButton` opens the card and `VoiceSessionProvider` calls `useRealtimeVoice().connect(parkCode)`.
2. The browser asks for the microphone, builds a WebRTC offer and posts it to `POST /api/ai/voice-session` with the park, time zone and, if allowed, location.
3. The server checks the limits, picks the engine, places the call with OpenAI and sends back the WebRTC answer. No key ever reaches the browser.
4. A GPT-Live call that doesn't open within 12 seconds starts again once on the backup.
5. Ending the call, five quiet minutes, or moving to a page without voice closes it.

`POST /api/ai/realtime-session` is the older way in, kept for pages that were already open.

Calls are not saved. The words stay in the page until the next call.

## Lookups

GPT-Live uses `get_park_details`, `get_live_conditions`, `find_things_to_do`, `find_events`, `search_parks` and `compare_parks` from the MCP server, `get_weather` from this server, and OpenAI's web search. The backup uses the four older ones and `get_weather` (`voicePrompt.js`, `/voice-tool`).

### Weather

- `services/weatherOutlook.js` builds the forecast: OpenWeather's free feed for the first days, with the chance of rain or snow and the amount of rain, then the National Weather Service for the days after that, about a week in all. The National Weather Service is free, needs no key and only covers the U.S. If it doesn't answer, the OpenWeather days stand alone.
- Trailie gives rain amounts but no snow depths. OpenWeather doesn't say whether its snow figure is depth or water, and the National Weather Service's API gave depths far above its own forecast pages when checked on Dec 26, 2026.
- `get_weather` (`services/voiceWeather.js`) answers for any U.S. place. It is not on the public MCP server, whose tools ChatGPT and Claude have reviewed. GPT-Live reaches it at `/api/voice-lookups` with a token that ends with the call.
- Every forecast says which day it ends on. Trailie gives the days there are, then says where they end.
- `GET /api/parks/:parkCode/weather?outlook=week` is what the MCP server reads. The park pages ask without it.

A weather or alerts check that fails is said as failed. It is never an estimate and never "no alerts" (`services/voiceParkFacts.js`, and `mcp-server/server/formatters.py`).

Answers from web search show the sites they came from, which OpenAI requires.

## Words in step with the voice

- `lib/voiceLiveTranscript.js` and `lib/voiceTranscript.js` turn each engine's events into turns. A question keeps its place above its answer even when its words arrive late.
- `lib/voicePhrases.js` splits an answer into short phrases that never change once shown.
- `lib/voiceCaptions.js` decides how much of the answer to show from what has been heard so far. If the sound can't be measured, the words still appear.

GPT-Live has no "started talking" events, so who is talking is read from the sound itself.

## Limits

- 10 calls an hour for each person
- 3 calls in 24 hours without an account
- 5 minutes a call without an account, 10 with one

"1 minute left" shows for the last minute, and on GPT-Live Trailie is told to mention it. The page ends the call at its limit. The server ends it with OpenAI 15 seconds later (`services/voiceCallLimit.js`), in case the page didn't. Those server timers are lost if the server restarts during a call.

`/realtime-session` has no time limit, because the pages that use it can't warn anyone. Remove it once every page starts calls through `/voice-session`.

## Settings (server)

| Variable | Default |
|---|---|
| `VOICE_ENGINE` | `preview` |
| `VOICE_LIVE_MODEL` | `gpt-live-1.2` |
| `VOICE_LIVE_BACKEND_MODEL` | `gpt-6-luna` |
| `VOICE_MCP_URL` | the public MCP address |
| `VOICE_REALTIME_MODEL` | `gpt-realtime-2.1` |
| `VOICE_NAME` | `marin` |
| `VOICE_BARGE_IN` | off, backup only |
| `VOICE_REASONING_EFFORT` | `low`, backup only |

## Checking it

`/dev/voice-ui` shows every state with sample words and makes no calls. "Words in step (sample)" plays an answer at speaking pace.
