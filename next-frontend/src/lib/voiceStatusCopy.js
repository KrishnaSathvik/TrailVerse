import { deriveVoiceActivity, getContextualToolLabel } from './voiceActivity';

/** @deprecated Prefer getContextualToolLabel from voiceActivity */
export function getToolLabel(toolName, args) {
  return getContextualToolLabel(toolName, args || {});
}

/**
 * Centralized status label used by dock/immersive.
 * Prefer useVoiceActivity for visual + anti-flicker timers.
 */
export function getVoiceStatusText({
  status,
  isToolCalling,
  toolCallInfo,
  toolName,
  toolArgs,
  toolStartedAt,
  isTrailieSpeaking,
  userMuted,
  permissionDenied,
  authRequired,
  responsePending,
  thinkingStartedAt,
  bargeInEnabled,
  now,
}) {
  return deriveVoiceActivity({
    status,
    isTrailieSpeaking,
    isToolCalling,
    toolName: toolName || toolCallInfo || null,
    toolArgs: toolArgs || null,
    toolStartedAt: toolStartedAt || null,
    userMuted,
    permissionDenied,
    authRequired,
    responsePending: Boolean(responsePending),
    thinkingStartedAt: thinkingStartedAt || null,
    bargeInEnabled: Boolean(bargeInEnabled),
    now: now || Date.now(),
  }).label;
}

/** Plain words for a call that failed, ended or hit a problem while still open. */
export function getVoiceErrorText(error, { stopped = true } = {}) {
  const text = String(error || '');
  if (/microphone permission/i.test(text)) return 'Your microphone is blocked. Allow it in your browser settings, then try again.';
  if (/device not found/i.test(text)) return 'No microphone was found. Connect one, then try again.';
  if (/inactivity/i.test(text)) return 'The call ended because it was quiet for a while.';
  if (/rate limit/i.test(text)) return 'You’ve started the most calls allowed in an hour. Please try again later.';
  if (/time limit/i.test(text)) return 'The call ended at its time limit.';
  if (/call ended/i.test(text)) return 'The call ended. Try again to start a new one.';
  if (!stopped) return 'Something went wrong with that answer. Please ask again.';
  return 'Trailie can’t connect right now. Check your internet, then try again.';
}

export function getSuggestedPrompts({ parkCode, pagePath }) {
  if (parkCode) {
    return [
      'What should I not miss here?',
      'Any closures or alerts?',
      'Best hikes for beginners?',
    ];
  }
  if (pagePath?.startsWith('/events')) {
    return [
      'Events at Grand Canyon this week?',
      'Ranger programs at Yellowstone?',
      'Any stargazing events in Utah?',
    ];
  }
  if (pagePath?.startsWith('/compare')) {
    return [
      'Compare Zion and Grand Canyon',
      'Which has better hiking, Glacier or Yellowstone?',
      'Yosemite vs Sequoia for families?',
    ];
  }
  return [
    'What parks are near me?',
    'Best parks to visit right now?',
    'Top parks for first-timers?',
  ];
}
