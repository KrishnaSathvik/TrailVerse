'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { applyVoiceTranscriptEvent } from '@/lib/voiceTranscript';
import { applyLiveTranscriptEvent, attachSources, sourcesFrom } from '@/lib/voiceLiveTranscript';
import { createCaptionPacer, estimatedMarks, learnSpeed } from '@/lib/voiceCaptions';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === 'production'
    ? 'https://trailverse.onrender.com/api'
    : 'http://localhost:5001/api');

const IDLE_TIMEOUT_MS = 5 * 60 * 1000;
const MIC_COOLDOWN_MS = 1200;
const MIN_SPEECH_MS = 500;
const ICE_WAIT_MS = 2500;
const OPEN_WAIT_MS = 12000;
const AUDIBLE_LEVEL = 0.05; // louder than line noise
const HANGOVER_MS = 500; // a gap between words is not the end of speech
const STOPPED_WAIT_MS = 45000; // the longest answer we wait for the "voice stopped" event
const STARTED_WAIT_MS = 3000; // an answer that hasn't been heard by now has no sound
const ANSWER_WAIT_MS = 4000; // after the last lookup, how long "Thinking" may stay
const WARN_BEFORE_MS = 60000; // the last minute of a call is announced
const CLOSE_GRACE_MS = 300; // lets the goodbye reach OpenAI before the line drops

/** Resolves once the browser has gathered its network addresses, which the offer must carry. */
function gatherAddresses(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ICE_WAIT_MS);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState !== 'complete') return;
      clearTimeout(timer);
      resolve();
    });
  });
}

/** Loudness from 0 to 1 of what an analyser hears right now. */
function loudness(analyser) {
  if (!analyser) return 0;
  const data = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteTimeDomainData(data);
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const v = (data[i] - 128) / 128;
    sum += v * v;
  }
  return Math.min(1, Math.sqrt(sum / data.length) * 3.2);
}

// Cache geolocation at module level — only request once per page session
let cachedLocation = null;
let locationRequested = false;

async function getCachedLocation() {
  if (cachedLocation) return cachedLocation;
  if (locationRequested) return null;
  if (!navigator.geolocation) return null;

  locationRequested = true;
  try {
    cachedLocation = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), 2000);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          clearTimeout(timer);
          resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        },
        () => {
          clearTimeout(timer);
          resolve(null);
        },
        { timeout: 2000, maximumAge: 600000 }
      );
    });
    return cachedLocation;
  } catch (_) {
    return null;
  }
}

/**
 * One Talk to Trailie call. The server picks the engine (server/src/config/voiceConfig.js):
 * GPT-Live, which listens while it talks, or Realtime, the backup, which takes turns.
 * Either way the words on screen follow the voice (lib/voiceCaptions.js).
 *
 * Hook states: idle → connecting → connected → speaking → listening → error
 * UI chrome must NOT own this hook — mount once in VoiceSessionProvider.
 */
export default function useRealtimeVoice() {
  const [status, setStatus] = useState('idle');
  const [transcript, setTranscript] = useState([]);
  const [isTrailieSpeaking, setIsTrailieSpeaking] = useState(false);
  const [isToolCalling, setIsToolCalling] = useState(false);
  const [toolName, setToolName] = useState(null);
  const [toolArgs, setToolArgs] = useState(null);
  const [toolStartedAt, setToolStartedAt] = useState(null);
  /** @deprecated prefer toolName — kept for older UI consumers */
  const [toolCallInfo, setToolCallInfo] = useState(null);
  const [responsePending, setResponsePending] = useState(false);
  const [thinkingStartedAt, setThinkingStartedAt] = useState(null);
  const [error, setError] = useState(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [userMuted, setUserMuted] = useState(false);
  const [bargeInEnabled, setBargeInEnabled] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [permissionDenied, setPermissionDenied] = useState(false);
  /** The call's time limit once it matters: { minutes, guest, over }, or null. */
  const [timeLimit, setTimeLimit] = useState(null);

  const pcRef = useRef(null);
  const dcRef = useRef(null);
  const streamRef = useRef(null);
  const audioRef = useRef(null);
  const handlerRef = useRef(null);
  const connectRef = useRef(null);
  const connectGenRef = useRef(0);
  const toolTokenRef = useRef(null);
  const userMutedRef = useRef(false);
  const bargeInRef = useRef(false);
  const activeFnCallRef = useRef(null);
  const micCooldownRef = useRef(null);
  const responseActiveRef = useRef(false);
  const speechStartRef = useRef(null);
  const idleTimerRef = useRef(null);
  const analyserRef = useRef(null);
  const analyserCtxRef = useRef(null);
  const analyserRafRef = useRef(null);
  const remoteAnalyserRef = useRef(null);
  const levelSourceRef = useRef('none'); // mic | remote | none
  const engineRef = useRef('realtime'); // live | realtime
  const turnsRef = useRef([]); // everything said so far; `transcript` is what is shown of it
  const pacerRef = useRef(createCaptionPacer());
  const speedRef = useRef(15); // characters a second, learned from each answer
  const playingRef = useRef(null); // Realtime: the answer being heard now, { responseId, startedAt }
  const heardResponsesRef = useRef(new Set()); // Realtime: answers heard to the end
  const answerOverRef = useRef(false); // Realtime: OpenAI is done, the voice may still be talking
  const stoppedTimerRef = useRef(null);
  const toolsRunningRef = useRef(0);
  const limitRef = useRef(null); // { seconds, guest, endsAt, timers }
  const waitUntilRef = useRef(0); // GPT-Live: when an answer that never came stops being "Thinking"
  const sourcesRef = useRef([]); // web sources that arrived before their answer
  const heardRef = useRef({ mic: 0, remote: 0 }); // when each side was last audible
  const shownRef = useRef({ turns: null, shown: 0, activity: '' });

  const bumpIdleTimer = useCallback(() => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(() => {
      if (!pcRef.current) return;
      connectGenRef.current += 1;
      stopAnalyser();
      cleanupMedia();
      setIsTrailieSpeaking(false);
      setIsToolCalling(false);
      setToolName(null);
      setToolArgs(null);
      setToolStartedAt(null);
      setToolCallInfo(null);
      setResponsePending(false);
      setThinkingStartedAt(null);
      setUserMuted(false);
      userMutedRef.current = false;
      setError('Voice session ended after inactivity. Tap Retry to reconnect.');
      setStatus('error');
    }, IDLE_TIMEOUT_MS);
  }, []);

  function stopAnalyser() {
    if (analyserRafRef.current) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    analyserRef.current = null;
    remoteAnalyserRef.current = null;
    if (analyserCtxRef.current) {
      try {
        analyserCtxRef.current.close();
      } catch (_) {}
      analyserCtxRef.current = null;
    }
    levelSourceRef.current = 'none';
    setAudioLevel(0);
  }

  /** What to show of the call: every turn in full, except the answer being spoken. */
  function showTranscript(now) {
    const turns = turnsRef.current;
    const live = engineRef.current === 'live';
    let index = turns.length - 1;
    while (index >= 0 && turns[index].role !== 'assistant') index -= 1;
    const turn = index >= 0 ? turns[index] : null;
    const text = turn?.text || '';
    const playing = playingRef.current;
    const own = Boolean(playing) && (!turn?.responseId || playing.responseId === turn.responseId);
    const shown = pacerRef.current.step({
      now,
      audible: live ? now - heardRef.current.remote < HANGOVER_MS : own,
      // Realtime says when an answer starts and stops being heard.
      finished: !live && Boolean(turn) && (heardResponsesRef.current.has(turn.responseId) || Boolean(turn.incomplete)),
      waiting: !live && Boolean(playing) && !own,
      turn: turn && {
        id: turn.id || `assistant-${index}`,
        text,
        marks: live ? turn.marks : estimatedMarks(text, speedRef.current),
        updatedAt: turn.updatedAt,
        done: !live && !turn.streaming,
        ownClock: !live,
      },
    });
    if (turns === shownRef.current.turns && shown === shownRef.current.shown) return;
    shownRef.current.turns = turns;
    shownRef.current.shown = shown;
    setTranscript(
      turns
        .map((t, i) => (i === index ? { ...t, text: text.slice(0, shown), streaming: shown < text.length } : t))
        .filter((t) => t.text.trim())
    );
  }

  /** GPT-Live sends no "started" or "stopped" events, so who is talking comes from the sound itself. */
  function showWhoTalks(now) {
    const trailie = now - heardRef.current.remote < HANGOVER_MS;
    const visitor = !trailie && !userMutedRef.current && now - heardRef.current.mic < HANGOVER_MS;
    const activity = trailie ? 'speaking' : visitor ? 'listening' : 'connected';
    levelSourceRef.current = trailie ? 'remote' : 'mic';
    if (waitUntilRef.current && now > waitUntilRef.current) {
      waitUntilRef.current = 0;
      setResponsePending(false);
      setThinkingStartedAt(null);
    }
    if (activity === shownRef.current.activity) return;
    shownRef.current.activity = activity;
    setIsTrailieSpeaking(trailie);
    setStatus(activity);
    if (trailie) {
      waitUntilRef.current = 0;
      setResponsePending(false);
      setThinkingStartedAt(null);
    }
    if (trailie) bumpIdleTimer();
  }

  function startAnalyserLoop() {
    if (analyserRafRef.current) return;
    const tick = () => {
      const now = Date.now();
      const mic = loudness(analyserRef.current);
      const remote = loudness(remoteAnalyserRef.current);
      if (mic > AUDIBLE_LEVEL) heardRef.current.mic = now;
      if (remote > AUDIBLE_LEVEL) heardRef.current.remote = now;

      const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      const level = prefersReduced || levelSourceRef.current === 'none' ? 0 : levelSourceRef.current === 'remote' ? remote : mic;
      setAudioLevel((prev) => {
        const next = prev * 0.6 + level * 0.4;
        return next < 0.001 ? 0 : next;
      });

      if (dcRef.current?.readyState === 'open') {
        if (engineRef.current === 'live') showWhoTalks(now);
        showTranscript(now);
      }
      analyserRafRef.current = requestAnimationFrame(tick);
    };
    analyserRafRef.current = requestAnimationFrame(tick);
  }

  function attachMicAnalyser(stream) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = analyserCtxRef.current || new Ctx();
      analyserCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      startAnalyserLoop();
    } catch (_) {
      // Visualization is optional
    }
  }

  function attachRemoteAnalyser(mediaStream) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx || !mediaStream) return;
      const ctx = analyserCtxRef.current || new Ctx();
      analyserCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(mediaStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      remoteAnalyserRef.current = analyser;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      startAnalyserLoop();
    } catch (_) {}
  }

  function cleanupMedia() {
    // Whatever Trailie had said is worth reading, even if the call ends mid-sentence.
    if (turnsRef.current.length) setTranscript(turnsRef.current.filter((t) => t.text.trim()).map((t) => ({ ...t, streaming: false })));
    const pc = pcRef.current;
    const dc = dcRef.current;
    const goodbye = engineRef.current === 'live' && dc?.readyState === 'open';
    if (pc) {
      pc.onconnectionstatechange = null;
      pc.ontrack = null;
    }
    if (dc) {
      dc.onopen = null;
      dc.onmessage = null;
      try {
        if (goodbye) dc.send(JSON.stringify({ type: 'session.close' }));
      } catch (_) {}
    }
    const hangUp = () => {
      try {
        dc?.close();
        pc?.close();
      } catch (_) {}
    };
    if (goodbye) setTimeout(hangUp, CLOSE_GRACE_MS);
    else hangUp();
    dcRef.current = null;
    pcRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.srcObject = null;
      if (audioRef.current.parentNode) audioRef.current.parentNode.removeChild(audioRef.current);
      audioRef.current = null;
    }
    activeFnCallRef.current = null;
    responseActiveRef.current = false;
    toolTokenRef.current = null;
    playingRef.current = null;
    answerOverRef.current = false;
    toolsRunningRef.current = 0;
    waitUntilRef.current = 0;
    limitRef.current?.timers?.forEach(clearTimeout);
    limitRef.current = null;
    if (stoppedTimerRef.current) {
      clearTimeout(stoppedTimerRef.current);
      stoppedTimerRef.current = null;
    }
    if (micCooldownRef.current) {
      clearTimeout(micCooldownRef.current);
      micCooldownRef.current = null;
    }
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }

  function cleanup() {
    stopAnalyser();
    cleanupMedia();
  }

  /** The call ended without the visitor ending it. */
  function endedWith(message) {
    connectGenRef.current += 1;
    const limit = limitRef.current;
    const outOfTime = Boolean(limit?.endsAt) && Date.now() >= limit.endsAt;
    cleanup();
    setIsTrailieSpeaking(false);
    clearToolActivity();
    setResponsePending(false);
    setThinkingStartedAt(null);
    setTimeLimit(outOfTime ? { minutes: limit.seconds / 60, guest: limit.guest, over: true } : null);
    setError(outOfTime ? 'Time limit reached' : message);
    setStatus('error');
  }

  /** Starts the clock once the call is open. The server ends the call too, a little later. */
  function startClock() {
    const limit = limitRef.current;
    if (!limit || limit.endsAt) return;
    const ms = limit.seconds * 1000;
    limit.endsAt = Date.now() + ms;
    limit.timers = [
      setTimeout(() => setTimeLimit({ minutes: limit.seconds / 60, guest: limit.guest, over: false }), ms - WARN_BEFORE_MS),
      setTimeout(() => endedWith('Time limit reached'), ms),
    ];
  }

  useEffect(() => {
    return () => {
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- unmount-only teardown
  }, []);

  function setMicTracksEnabled(enabled) {
    if (!streamRef.current) return;
    // User mute always wins over auto mute/unmute during speaking
    const next = Boolean(enabled) && !userMutedRef.current;
    streamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
  }

  function markResponsePending() {
    responseActiveRef.current = true;
    setResponsePending(true);
    setThinkingStartedAt(Date.now());
  }

  function clearToolActivity() {
    setIsToolCalling(false);
    setToolName(null);
    setToolArgs(null);
    setToolStartedAt(null);
    setToolCallInfo(null);
  }

  function showTool(name, args) {
    setIsToolCalling(true);
    setToolName(name);
    setToolArgs(args && typeof args === 'object' ? args : {});
    setToolStartedAt(Date.now());
    setToolCallInfo(name);
  }

  async function executeFunctionCall(callId, fnName, fnArgs) {
    const gen = connectGenRef.current;
    toolsRunningRef.current += 1;
    showTool(fnName, fnArgs);
    if (!bargeInRef.current) setMicTracksEnabled(false);

    let output;
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (toolTokenRef.current) {
        headers.Authorization = `Bearer ${toolTokenRef.current}`;
        headers['X-TrailVerse-Voice-Token'] = toolTokenRef.current;
      }

      const res = await fetch(`${API_URL}/ai/voice-tool`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          tool: fnName,
          args: fnArgs,
          toolToken: toolTokenRef.current || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      output = res.ok
        ? data.result || data.error || 'No data returned'
        : data.error || `Tool failed (${res.status})`;
    } catch (err) {
      console.error('[Voice] Function call execution failed:', err.message);
      output = `This lookup failed: ${err.message}`;
    }

    if (connectGenRef.current !== gen) return; // the call ended meanwhile
    toolsRunningRef.current -= 1;
    const dc = dcRef.current;
    if (dc && dc.readyState === 'open') {
      dc.send(
        JSON.stringify({
          type: 'conversation.item.create',
          item: {
            type: 'function_call_output',
            call_id: callId,
            output: typeof output === 'string' ? output : JSON.stringify(output),
          },
        })
      );
    }
    // Several lookups for one question: answer once, when the last one is in.
    if (toolsRunningRef.current > 0) return;
    if (dc && dc.readyState === 'open') {
      markResponsePending();
      dc.send(JSON.stringify({ type: 'response.create' }));
    }
    // Leave Checking as soon as the lookup finishes; Thinking covers the wait for audio.
    clearToolActivity();
  }

  /** Realtime: Trailie's turn is over once OpenAI is done and the voice has stopped. */
  function endAnswer() {
    if (stoppedTimerRef.current) clearTimeout(stoppedTimerRef.current);
    stoppedTimerRef.current = null;
    answerOverRef.current = false;
    responseActiveRef.current = false;
    playingRef.current = null;
    setResponsePending(false);
    setThinkingStartedAt(null);
    setIsTrailieSpeaking(false);
    clearToolActivity();
    levelSourceRef.current = 'mic';
    bumpIdleTimer();

    if (micCooldownRef.current) clearTimeout(micCooldownRef.current);
    micCooldownRef.current = setTimeout(() => {
      micCooldownRef.current = null;
      setMicTracksEnabled(true);
      setStatus('connected');
    }, bargeInRef.current ? 200 : MIC_COOLDOWN_MS);
  }

  /** Realtime: the browser has played an answer to its end, or it was cut off. */
  function voiceStopped() {
    const playing = playingRef.current;
    if (!playing) return;
    playingRef.current = null;
    heardResponsesRef.current.add(playing.responseId);
    const spoken = turnsRef.current
      .filter((t) => t.role === 'assistant' && t.responseId === playing.responseId && !t.incomplete)
      .reduce((sum, t) => sum + t.text.length, 0);
    speedRef.current = learnSpeed(speedRef.current, spoken, Date.now() - playing.startedAt);
    setIsTrailieSpeaking(false);
    levelSourceRef.current = 'mic';
    if (answerOverRef.current) endAnswer();
  }

  /** GPT-Live runs the lookups itself and reports each step; this shows what is being checked. */
  function showLiveStep(event) {
    const item = event?.item;
    const lookup = item?.type === 'mcp_call' || item?.type === 'web_search_call';
    if (event?.type === 'response.output_item.added' && lookup) {
      showTool(item.type === 'web_search_call' ? 'web_search' : item.name, {});
    } else if (event?.type === 'response.mcp_call_arguments.done') {
      try {
        setToolArgs(JSON.parse(event.arguments || '{}'));
      } catch (_) {}
    } else if (event?.type === 'response.output_item.done') {
      if (lookup) clearToolActivity();
      sourcesRef.current = [...sourcesRef.current, ...sourcesFrom(item)];
      addSources();
    } else if (['response.completed', 'response.failed', 'response.incomplete'].includes(event?.type)) {
      clearToolActivity();
      waitUntilRef.current = Date.now() + ANSWER_WAIT_MS;
    }
  }

  /** Web pages behind an answer go under it, or wait for it to start. */
  function addSources() {
    const turns = attachSources(turnsRef.current, sourcesRef.current);
    if (!turns) return;
    turnsRef.current = turns;
    sourcesRef.current = [];
  }

  const connect = useCallback(
    async (parkCode = null, { backup = false } = {}) => {
      const gen = ++connectGenRef.current;
      const stale = () => connectGenRef.current !== gen;
      // A GPT-Live call that can't open goes to the backup once: the server never answers that with GPT-Live.
      const neverOpened = () => Boolean(dcRef.current) && dcRef.current.readyState !== 'open';
      const startBackup = () => connectRef.current(parkCode, { backup: true });

      try {
        cleanup();
        engineRef.current = 'realtime'; // until the server says otherwise
        setStatus('connecting');
        setError(null);
        setAuthRequired(false);
        setPermissionDenied(false);
        setTimeLimit(null);
        turnsRef.current = [];
        sourcesRef.current = [];
        heardResponsesRef.current = new Set();
        pacerRef.current = createCaptionPacer();
        heardRef.current = { mic: 0, remote: 0 };
        shownRef.current = { turns: null, shown: 0, activity: '' };
        setTranscript([]);
        setIsTrailieSpeaking(false);
        clearToolActivity();
        setResponsePending(false);
        setThinkingStartedAt(null);
        setUserMuted(false);
        userMutedRef.current = false;

        const userLocation = await getCachedLocation();
        if (stale()) return;

        const pc = new RTCPeerConnection();
        pcRef.current = pc;

        const audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        audioEl.playsInline = true;
        audioEl.setAttribute('playsinline', '');
        if (typeof audioEl.setSinkId === 'function') {
          try {
            await audioEl.setSinkId('default');
          } catch (_) {}
          if (stale()) return;
        }
        audioRef.current = audioEl;
        audioEl.style.display = 'none';
        document.body.appendChild(audioEl);

        pc.ontrack = (event) => {
          const remoteStream = event.streams[0];
          audioEl.srcObject = remoteStream;
          audioEl.play().catch(() => {});
          attachRemoteAnalyser(remoteStream);
        };

        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
        } catch (mediaErr) {
          if (mediaErr?.name === 'NotAllowedError' || mediaErr?.name === 'PermissionDeniedError') {
            setPermissionDenied(true);
            throw new Error('Microphone permission denied. Allow mic access to talk to Trailie.');
          }
          throw mediaErr;
        }
        if (stale()) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
        attachMicAnalyser(stream);

        const dc = pc.createDataChannel('oai-events');
        dcRef.current = dc;

        dc.onopen = () => {
          if (!stale()) {
            setStatus('connected');
            bumpIdleTimer();
            startClock();
          }
        };

        dc.onmessage = (e) => {
          if (handlerRef.current) handlerRef.current(e.data);
        };

        await pc.setLocalDescription(await pc.createOffer());
        await gatherAddresses(pc);
        if (stale()) return;

        const body = { sdp: pc.localDescription.sdp };
        if (backup) body.backup = true;
        if (parkCode) body.parkCode = parkCode;
        // IANA zone so voice reads "today" on the traveler's calendar; the server validates it.
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (timeZone) body.timeZone = timeZone;
        if (userLocation?.lat && userLocation?.lng) {
          body.lat = userLocation.lat;
          body.lng = userLocation.lng;
        }
        const headers = { 'Content-Type': 'application/json' };
        const token =
          typeof localStorage !== 'undefined' &&
          (localStorage.getItem('token') || sessionStorage.getItem('token'));
        if (token) headers.Authorization = `Bearer ${token}`;

        const res = await fetch(`${API_URL}/ai/voice-session`, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
        });
        if (stale()) return;

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          if (errData.authRequired) {
            setAuthRequired(true);
            setStatus('error');
            setError(errData.error || 'Sign up to continue using Trailie Voice.');
            cleanup();
            return;
          }
          throw new Error(errData.error || `Failed to create session (${res.status})`);
        }

        const sessionData = await res.json();
        const live = sessionData.engine === 'live';
        engineRef.current = live ? 'live' : 'realtime';
        toolTokenRef.current = sessionData.toolToken || null;
        limitRef.current = sessionData.limit ? { ...sessionData.limit } : null;
        const bargeIn = Boolean(sessionData.voiceMeta?.bargeIn);
        bargeInRef.current = bargeIn;
        setBargeInEnabled(bargeIn);

        if (stale()) return;

        await pc.setRemoteDescription({ type: 'answer', sdp: sessionData.sdp });
        startAnalyserLoop();

        if (live) {
          setTimeout(() => {
            if (!stale() && neverOpened()) startBackup();
          }, OPEN_WAIT_MS);
        }

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
            if (live && neverOpened()) startBackup();
            else endedWith('Connection lost');
          }
        };
      } catch (err) {
        if (stale()) return;
        console.error('[Voice] Connection error:', err.message);
        if (engineRef.current === 'live' && dcRef.current) {
          startBackup();
          return;
        }
        setStatus('error');
        setError(err.message || 'Connection error');
        cleanup();
      }
    },
    [bumpIdleTimer]
  );
  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  const disconnect = useCallback(() => {
    connectGenRef.current += 1;
    cleanup();
    setStatus('idle');
    setIsTrailieSpeaking(false);
    clearToolActivity();
    setResponsePending(false);
    setThinkingStartedAt(null);
    setUserMuted(false);
    userMutedRef.current = false;
    setTimeLimit(null);
    setPermissionDenied(false);
    setError(null);
    setAuthRequired(false);
  }, []);

  const setMuted = useCallback((muted) => {
    const next = Boolean(muted);
    userMutedRef.current = next;
    setUserMuted(next);
    if (!streamRef.current) return;
    if (next) {
      streamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = false;
      });
      return;
    }
    const blockWhileSpeaking =
      !bargeInRef.current && (responseActiveRef.current || Boolean(micCooldownRef.current));
    streamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !blockWhileSpeaking;
    });
  }, []);

  const toggleMute = useCallback(() => {
    setMuted(!userMutedRef.current);
  }, [setMuted]);

  handlerRef.current = function handleDataChannelMessage(raw) {
    try {
      const event = JSON.parse(raw);

      switch (event.type) {
        // ---- GPT-Live ----
        case 'session.input_transcript.delta':
        case 'session.output_transcript.delta': {
          bumpIdleTimer();
          turnsRef.current = applyLiveTranscriptEvent(turnsRef.current, event);
          if (sourcesRef.current.length) addSources();
          break;
        }

        case 'session.delegation.created': {
          setResponsePending(true);
          setThinkingStartedAt(Date.now());
          waitUntilRef.current = 0;
          break;
        }

        case 'response.event': {
          showLiveStep(event.event);
          break;
        }

        case 'session.closed': {
          endedWith(event.reason === 'connection_lost' ? 'Connection lost' : 'Call ended');
          break;
        }

        // ---- Realtime, the backup ----
        case 'input_audio_buffer.speech_started': {
          bumpIdleTimer();
          if (userMutedRef.current) break;

          if (bargeInRef.current && responseActiveRef.current) {
            // Cancel in-flight assistant audio for natural interruption
            const dc = dcRef.current;
            if (dc && dc.readyState === 'open') {
              try {
                dc.send(JSON.stringify({ type: 'response.cancel' }));
              } catch (_) {}
            }
            responseActiveRef.current = false;
            setIsTrailieSpeaking(false);
            if (audioRef.current) {
              try {
                audioRef.current.pause();
                // Resume element for next response
                audioRef.current.play().catch(() => {});
              } catch (_) {}
            }
            if (stoppedTimerRef.current) clearTimeout(stoppedTimerRef.current);
            stoppedTimerRef.current = null;
            answerOverRef.current = false;
            voiceStopped();
          } else if (responseActiveRef.current) {
            break;
          }

          if (!bargeInRef.current && streamRef.current?.getAudioTracks()[0]?.enabled === false) break;
          if (micCooldownRef.current) break;
          speechStartRef.current = Date.now();
          levelSourceRef.current = 'mic';
          setStatus('listening');
          break;
        }

        case 'input_audio_buffer.speech_stopped': {
          if (responseActiveRef.current && !bargeInRef.current) break;
          if (!userMutedRef.current && !micCooldownRef.current) {
            setStatus('connected');
          }
          break;
        }

        case 'input_audio_buffer.committed': {
          turnsRef.current = applyVoiceTranscriptEvent(turnsRef.current, event);
          const speechDuration = speechStartRef.current ? Date.now() - speechStartRef.current : 0;
          speechStartRef.current = null;

          const micEnabled = streamRef.current?.getAudioTracks()[0]?.enabled !== false;
          // Barge-in off: never create a response from speech while Trailie is still answering.
          if (
            speechDuration > MIN_SPEECH_MS &&
            micEnabled &&
            !userMutedRef.current &&
            !micCooldownRef.current &&
            !responseActiveRef.current
          ) {
            const dc = dcRef.current;
            if (dc && dc.readyState === 'open') {
              markResponsePending();
              dc.send(JSON.stringify({ type: 'response.create' }));
            }
          }
          break;
        }

        case 'conversation.item.done':
        case 'conversation.item.input_audio_transcription.delta':
        case 'conversation.item.input_audio_transcription.completed':
        case 'response.output_audio_transcript.delta':
        case 'response.output_audio_transcript.done':
        case 'response.output_text.delta':
        case 'response.output_text.done':
        case 'response.cancelled': {
          turnsRef.current = applyVoiceTranscriptEvent(turnsRef.current, event);
          break;
        }

        case 'output_audio_buffer.started': {
          bumpIdleTimer();
          playingRef.current = { responseId: event.response_id || null, startedAt: Date.now() };
          if (answerOverRef.current) {
            clearTimeout(stoppedTimerRef.current);
            stoppedTimerRef.current = setTimeout(endAnswer, STOPPED_WAIT_MS);
          }
          setIsTrailieSpeaking(true);
          clearToolActivity();
          setResponsePending(false);
          setThinkingStartedAt(null);
          setStatus('speaking');
          levelSourceRef.current = 'remote';
          if (!bargeInRef.current) {
            setMicTracksEnabled(false);
          }
          break;
        }

        case 'output_audio_buffer.stopped':
        case 'output_audio_buffer.cleared': {
          voiceStopped();
          break;
        }

        case 'response.output_item.added': {
          // Incomplete function_call items must NOT enter Checking — wait for args + execute.
          if (event.item?.type === 'function_call' && event.item?.name) {
            if (!bargeInRef.current) setMicTracksEnabled(false);
            // Hold Thinking while arguments stream in.
            if (!responseActiveRef.current) markResponsePending();
            activeFnCallRef.current = {
              call_id: event.item.call_id,
              name: event.item.name,
              arguments: '',
            };
          }
          break;
        }

        case 'response.function_call_arguments.delta': {
          if (activeFnCallRef.current && event.delta) {
            activeFnCallRef.current.arguments += event.delta;
          }
          break;
        }

        case 'response.function_call_arguments.done': {
          const fnCall = activeFnCallRef.current;
          if (fnCall) {
            let fnArgs = {};
            try {
              fnArgs = JSON.parse(event.arguments || fnCall.arguments || '{}');
            } catch (_) {}
            activeFnCallRef.current = null;
            executeFunctionCall(fnCall.call_id, fnCall.name, fnArgs);
          }
          break;
        }

        case 'response.done': {
          turnsRef.current = applyVoiceTranscriptEvent(turnsRef.current, event);
          // A lookup is under way: Trailie's turn goes on with its result.
          const output = event.response?.output || [];
          if (activeFnCallRef.current || toolsRunningRef.current || output.some((item) => item.type === 'function_call')) break;

          // The words are ready before the voice has said them. Wait for the voice.
          const id = event.response?.id || null;
          const spoken = event.response?.status === 'completed' && output.some((item) => item.type === 'message');
          if (playingRef.current || (spoken && !heardResponsesRef.current.has(id))) {
            answerOverRef.current = true;
            if (stoppedTimerRef.current) clearTimeout(stoppedTimerRef.current);
            stoppedTimerRef.current = setTimeout(endAnswer, playingRef.current ? STOPPED_WAIT_MS : STARTED_WAIT_MS);
          } else {
            endAnswer();
          }
          break;
        }

        case 'error': {
          const msg = event.error?.message || '';
          if (engineRef.current === 'live') {
            // A call that can't go on is closed with its own event.
            console.warn('[Voice] GPT-Live:', msg);
            break;
          }
          if (msg.includes('active response') || msg.includes('already has') || msg.includes('cancelled')) {
            console.warn('[Voice] Non-fatal:', msg);
            break;
          }
          console.error('[Voice] API error:', event.error);
          setError(msg || 'An error occurred');
          break;
        }

        default:
          break;
      }
    } catch (_) {
      // ignore non-JSON
    }
  };

  const micActive =
    status !== 'idle' &&
    status !== 'error' &&
    status !== 'connecting' &&
    !userMuted &&
    Boolean(streamRef.current);

  return {
    status,
    transcript,
    isTrailieSpeaking,
    isToolCalling,
    toolName,
    toolArgs,
    toolStartedAt,
    toolCallInfo,
    responsePending,
    thinkingStartedAt,
    error,
    authRequired,
    permissionDenied,
    timeLimit,
    userMuted,
    bargeInEnabled,
    audioLevel,
    micActive,
    connect,
    disconnect,
    setMuted,
    toggleMute,
  };
}
