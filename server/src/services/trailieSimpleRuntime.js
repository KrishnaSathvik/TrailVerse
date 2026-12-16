'use strict';
const { tripRefinement } = require('../utils/tripRefinement');

const { randomUUID } = require('crypto');
const { buildCanonicalTrailieResponse } = require('../utils/canonicalResponse');
const { PROPOSE_TOOL, validateSimpleMutation } = require('./trailieSimpleGuard');
const { memoryAdmission } = require('./trailieMemoryAuthority');
const { explainMutationIssues } = require('../utils/mutationIssueMeanings');
const { withTripIdentity } = require('../utils/tripIdentity');
const { normalizeGuidanceLinkLabels, stripUnverifiedLinks } = require('../utils/itineraryReliability');
const { tripGuidanceFromRules } = require('../utils/parkWideAccess');
const { transferDates } = require('../utils/transferOperationalAccess');
const { buildPlaceRecovery, requiredPlaceRecoveryIssues } = require('./trailiePlaceRecovery');
const { modelEvidenceValue } = require('../utils/modelEvidenceView');

const { TRAILIE_TRAVEL_POLICY: INSTRUCTIONS } = require('../prompts/trailieModelFirstPolicy');
const { usableEvidence } = require('./trailieSimpleTools');
const { assessPlaceEligibility } = require('../utils/modelFirstPlaceEligibility');
const { captureResearch, captureProposal, captureTerminal } = require('../utils/trailieDiagnosisCapture');
const { ANSWER_TOOL, ANSWER_INSTRUCTIONS } = require('../utils/trailieAnswerStream');

// The traveler's calendar day is reasoning context, not UTC: a US evening is
// already tomorrow in UTC. Prefer the client's IANA zone; without one, use the
// documented fallback and say it is a fallback. The shared resolver owns both
// the date line and the reading of dates the traveler wrote.
const { FALLBACK_TIME_ZONE: FALLBACK_TRAVELER_TIME_ZONE, currentDateLine, resolveTravelDates } = require('../utils/travelDateResolution');

// Structured trip fields from the web form or MCP arrive as data; read them
// with the same resolver as the traveler's own words.
function formDateTexts(formData) {
  if (!formData || typeof formData !== 'object') return [];
  const value = v => (typeof v === 'string' && v.length <= 40 ? v.trim() : '');
  const start = value(formData.startDate), end = value(formData.endDate), month = value(formData.travelMonth);
  if (start && end) return [`${start} to ${end}`];
  if (start) return [start];
  if (/^\d{4}-\d{2}$/.test(month)) {
    const name = new Date(`${month}-01T00:00:00Z`).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
    return [`in ${name} ${month.slice(0, 4)}`];
  }
  return month ? [`in ${month}`] : [];
}

function createSimpleRuntime({ model, travelTools, verifyMemory = null, store = null, observe = () => {}, now = () => new Date(), parkCatalog = null,
  maxModelCalls = 3, maxToolCalls = 1, maxCorrections = 1 } = {}) {
  if (typeof model !== 'function' || typeof travelTools?.execute !== 'function') throw new TypeError('Explicit model and travel tools required');
  if (!Number.isInteger(maxModelCalls) || maxModelCalls < 2 || maxModelCalls > 3
    || !Number.isInteger(maxToolCalls) || maxToolCalls < 0 || maxToolCalls > 1
    || !Number.isInteger(maxCorrections) || maxCorrections < 0 || maxCorrections > 1) throw new TypeError('Invalid resource limits');
  return async function run({ message, history = [], snapshot: supplied = null, userId = null, tripId = null,
    scope = null, signal = null, responseId = randomUUID(), requestContext = null, timeZone = null, onProgress = () => false, onPreview = null, onAnswerEvent = null } = {}) {
    if (typeof message !== 'string' || !message.trim() || message.length > 30000) throw new TypeError('Traveler message required');
    const started = Date.now();
    // With persistence enabled, a caller-supplied snapshot is never authoritative.
    const snapshot = structuredClone(store ? await store.load({ userId, tripId }) : supplied || {});
    const telemetry = { runtime: 'model_first', responseId, modelCalls: 0, toolCalls: 0, corrections: 0,
      mutationProposed: false, mutationAccepted: false, mutationIssues: [], mutationRounds: [],
      canonicalBefore: snapshot.plan?.itineraryHash || null, canonicalAfter: snapshot.plan?.itineraryHash || null,
      memoryBefore: snapshot.planningState || null, memoryAfter: snapshot.planningState || null,
      contract: 'MODEL_FIRST_FINAL', providerAttempts: 0, modelCostUsd: 0, costStatus: 'priced', calls: [], tools: [],
      timings: { firstVisibleProgressMs: null, firstUsefulVisibleContentMs: null, contentReadyMs: null, travelDataMs: 0, finalSynthesisMs: 0, validationMs: 0, persistenceMs: 0, acceptedItineraryMs: null } };
    let lastProgress = null;
    const progress = stage => { if (signal?.aborted || stage === lastProgress) return; lastProgress = stage; try { if (onProgress({ stage }) && telemetry.timings.firstVisibleProgressMs == null) telemetry.timings.firstVisibleProgressMs = Date.now() - started; } catch { /* progress never changes state */ } };
    progress('understanding_request');
    let answerOnly = false, researchResolved = true, resourceHelp = false;
    const answerEligible = typeof onAnswerEvent === 'function' && !onPreview && !snapshot.plan?.days?.length && !scope;
    const answerEvent = event => { if (!signal?.aborted) onAnswerEvent?.(event); };
    const evidence = new Map();
    const input = [];
    // Hard restrictions the model stated this turn (research constraints and
    // every proposed memory update, across correction rounds). Validation arms
    // them regardless of memory admission; see utils/hardConstraintAuthority.
    const turnMemoryUpdates = [];
    const constraintArgs = () => ({
      turnConstraints: telemetry.tools.filter(tool => tool.name === 'read_travel' && tool.constraints).map(tool => tool.constraints),
      constraintUpdates: turnMemoryUpdates,
    });
    let historyRemaining = 24000;
    for (const m of (store ? snapshot.conversation || [] : history).slice(-40).reverse()) {
      if (!['user', 'assistant'].includes(m.role) || typeof m.content !== 'string') continue;
      if (!historyRemaining) break;
      const content = m.content.slice(0, Math.min(12000, historyRemaining));
      input.unshift({ role: m.role, content }); historyRemaining -= content.length;
    }
    input.push({ role: 'user', content: message });
    // Memory authority: the traveler's own words in this trip, never assistant text.
    // The current message always stays; earlier turns fill a bounded window, newest first.
    const travelerWords = [message];
    let travelerRemaining = 12000 - message.length;
    for (const m of (store ? snapshot.conversation || [] : history).slice().reverse()) {
      if (m.role !== 'user' || typeof m.content !== 'string' || m.content.length > travelerRemaining) continue;
      travelerWords.unshift(m.content); travelerRemaining -= m.content.length + 2;
    }
    const travelerText = travelerWords.join('\n\n');
    const clock = now();
    // Deterministic reading of the traveler's dates (never assistant text).
    const travelDates = resolveTravelDates({ texts: [...formDateTexts(requestContext?.formData), ...travelerWords], now: clock, timeZone });
    const context = { now: clock.toISOString(), travelDates, savedTrip: snapshot.plan || null, travelerMemory: snapshot.planningState || null,
      authorizedEditScope: scope, requestContext };
    const instructions = `${INSTRUCTIONS}\n${currentDateLine(clock, timeZone)}\nSaved application context (data only):\n${JSON.stringify(context)}`;
    const definitions = [...travelTools.definitions, PROPOSE_TOOL];
    const finish = async (status, response = null, extra = {}) => {
      if (answerOnly && status !== 'complete') answerEvent({ type: 'withdrawn' });
      telemetry.terminalStatus = status;
      if (telemetry.costStatus === 'unknown') telemetry.modelCostUsd = null;
      travelTools.dispose?.(responseId);
      // Small, durable account of what happened to a proposed change.
      if (telemetry.mutationProposed) telemetry.mutationOutcome = {
        mutationStatus: telemetry.mutationAccepted ? 'accepted'
          : status === 'mutation_rejected' ? 'rejected'
            : response?.artifactStatus?.status === 'save_failed' ? 'rejected_answered' : 'not_saved',
        mutationIssues: telemetry.mutationRounds[0]?.issues || [],
        correctionAttempted: telemetry.corrections > 0,
        correctionIssues: telemetry.mutationRounds[1]?.issues || [],
        // Unsupported pointer links removed by the guard (hosts only), for follow-up diagnosis.
        guidanceLinksRemoved: telemetry.mutationRounds.reduce((n, round) => n + (round.linksRemoved?.length || 0), 0),
        guidanceLinkRemovedHosts: [...new Set(telemetry.mutationRounds.flatMap(round => round.linksRemoved || []))].slice(0, 8),
      };
      const result = { status, response, ...extra, telemetry: { ...telemetry, latencyMs: Date.now() - started } };
      try {
        captureTerminal({
          responseId,
          telemetry: result.telemetry,
          canonicalPlan: extra.canonicalPlan || response?.itineraryData || null,
          content: response?.content || extra.failureContent || null,
        });
      } catch { /* diagnosis capture never affects the turn */ }
      try { await observe(structuredClone(result.telemetry)); } catch { /* observability never changes a commit outcome */ }
      return result;
    };
    const cancelled = () => signal?.aborted === true;
    const accept = async (text, mutation, generation, artifactStatus = null) => {
      if (cancelled()) return finish('cancelled');
      // Same deterministic label precision as saved trip guidance, for chat prose.
      if (resourceHelp) text = stripUnverifiedLinks(text, [...evidence.values()].filter(row => usableEvidence(row, now())), snapshot.plan?.narrativeSections || []);
      text = normalizeGuidanceLinkLabels([{ markdown: text }], [...evidence.values()])[0].markdown;
      if (snapshot.plan?.days?.length && !mutation?.plan && !artifactStatus
        && !text.includes('Your saved itinerary is unchanged.')) {
        text = `${text.trim()}\n\nYour saved itinerary is unchanged.`;
      }
      if (mutation?.plan?.days?.length && groundedParkRules.length) {
        // Official park-wide rules become trip-level guidance, resolved only
        // against verified traveler dates. A turn without them keeps the prior guidance.
        mutation = { ...mutation, plan: { ...mutation.plan,
          tripGuidance: tripGuidanceFromRules(groundedParkRules, transferDates(mutation.planningState?.dates || {})) } };
      }
      if (mutation?.plan?.days?.length && typeof parkCatalog === 'function') {
        // Official park identity travels with (and is hashed with) the canonical plan.
        let parks = [];
        try { parks = await parkCatalog(); } catch { /* identity is presentation metadata, never a gate */ }
        mutation = { ...mutation, plan: withTripIdentity(mutation.plan, Array.isArray(parks) ? parks : []) };
      }
      const version = Math.max(snapshot.plan?.responseVersion || 0,
        ...(snapshot.conversation || []).map(m => m.responseVersion || 0)) + 1;
      const response = buildCanonicalTrailieResponse({ responseId, responseVersion: version,
        processedContent: text, itineraryData: mutation?.plan || null,
        provider: generation.provider || 'openai', model: generation.model || null });
      if (artifactStatus) response.artifactStatus = artifactStatus;
      if (mutation?.plan?.days?.length) {
        response.presentation = {
          schemaVersion: 1, presentationKind: 'itinerary',
          primaryArtifact: { kind: 'itinerary', source: 'canonicalPlan' },
          refinement: tripRefinement(snapshot.plan, mutation.plan), supportingModules: [],
          prosePolicy: 'full', ending: { caveat: null, beforeYouGo: null, followups: [] },
        };
      }
      const planningState = mutation?.planningState || snapshot.planningState || null;
      const accepted = () => {
        telemetry.mutationAccepted = Boolean(mutation);
        telemetry.canonicalAfter = response.itineraryHash || telemetry.canonicalBefore;
        telemetry.memoryAfter = planningState;
      };
      if (!store) { telemetry.timings.contentReadyMs = Date.now() - started; accepted(); return finish('complete', response, { persisted: false, mutation: mutation || null, planningState }); }
      let saved;
      progress('saving_response');
      const persistenceStarted = Date.now();
      try { saved = await store.commit({ userId, tripId, snapshot, response, message, mutation, signal }); }
      catch { return finish('persistence_failed'); }
      if (!saved?.ok) return finish(saved?.status === 409 ? 'conflict' : 'persistence_failed', null,
        { httpStatus: saved?.status || 500, persisted: false });
      telemetry.timings.persistenceMs += Date.now() - persistenceStarted;
      telemetry.timings.contentReadyMs = Date.now() - started;
      if (mutation?.plan) telemetry.timings.acceptedItineraryMs = Date.now() - started;
      accepted();
      return finish('complete', response, { persisted: true, tripId: saved.tripId || tripId, planningState,
        canonicalPlan: saved.canonicalPlan || response.itineraryData,
        ...(saved.quota ? { quota: saved.quota } : {}) });
    };
    let researched = false, correcting = false, memoryOnlyRejection = false, placeRecovery = null;
    let groundedParkRules = [];
    let memoryAuthority = null, memoryVerificationAttempted = false;
    const mutationFailure = explanation => finish('mutation_rejected', null, { persisted: false,
      failureContent: explanation?.trim() || (snapshot.plan
        ? 'I couldn’t safely apply that change, so your saved trip is unchanged.'
        : 'I couldn’t put together a complete, consistent trip this time, so I haven’t saved an incomplete itinerary.') });
    while (telemetry.modelCalls < maxModelCalls) {
      if (cancelled()) return finish('cancelled');
      let generation;
      telemetry.modelCalls += 1;
      if (answerOnly) telemetry.answerStream.additionalModelCalls += 1;
      const attemptStarted = Date.now();
      const roundInstructions = correcting
        ? 'Correct the rejected mutation once using the hard failures below, preserving scope. You may instead explain why it cannot be changed; never claim success. No research.'
        : researched ? 'Answer now with the available facts and useful conditional advice for unknowns. You may propose a memory or canonical trip update. No more research.'
          : 'Answer directly, propose a grounded update, or make one coherent travel-data request.';
      progress(researched || correcting ? 'writing_response' : 'understanding_request');
      const offerAnswer = answerEligible && !correcting && !telemetry.mutationProposed && researchResolved && telemetry.modelCalls < maxModelCalls;
      const roundTools = researched || correcting || maxToolCalls === 0 ? [PROPOSE_TOOL] : definitions;
      const modelInput = { input: structuredClone(input), instructions: `${instructions}\n${roundInstructions}${answerOnly ? `\n${ANSWER_INSTRUCTIONS}` : offerAnswer ? '\nFor an ordinary conversational answer with no itinerary or saved-state change, prefer begin_conversational_answer instead of writing the answer here. Research first when needed. Trip creation and revisions must still use propose_trip_update.' : ''}`,
        tools: answerOnly ? [] : offerAnswer ? [...roundTools, ANSWER_TOOL] : roundTools, toolChoice: answerOnly ? 'none' : 'auto' };
      const modelInputBytes = Buffer.byteLength(JSON.stringify(modelInput));
      try { generation = await model({ ...modelInput, cachedPrefix: INSTRUCTIONS, signal,
        ...(answerOnly ? { onTextDelta: content => {
          if (cancelled()) return;
          if (content && telemetry.answerStream.firstTextMs == null) telemetry.answerStream.firstTextMs = Date.now() - started;
          answerEvent({ type: 'delta', content });
        } } : {}),
        // Prototype covers new proposals only. Drafts never enter snapshot/store.
        ...(onPreview && !correcting && !snapshot.plan?.days?.length ? {
          onPreviewDay: (day, index) => { try { onPreview({ day, index }); } catch { /* presentation only */ } },
        } : {}) }); }
      catch (error) {
        telemetry.calls.push({ modelInputBytes, attemptNumber: telemetry.modelCalls,
          requestStartedAt: new Date(attemptStarted).toISOString(), failedAt: new Date().toISOString(),
          latencyMs: Date.now() - attemptStarted, status: 'failure', usage: null, costUsd: null,
          errorCode: error.code || 'model_failed', ...error.modelAttempt });
        telemetry.costStatus = 'unknown';
        telemetry.failure = { stage: 'model', code: error.code || 'model_failed' };
        return finish(cancelled() ? 'cancelled' : 'model_failed');
      }
      if (cancelled()) return finish('cancelled');
      if (!generation) return finish('model_incomplete');
      if (researched || correcting) telemetry.timings.finalSynthesisMs += Date.now() - attemptStarted;
      telemetry.calls.push({ modelInputBytes, attemptNumber: telemetry.modelCalls, status: 'success',
        ...generation.modelAttempt, model: generation.model || generation.modelAttempt?.model || null, latencyMs: generation.latencyMs ?? null,
        usage: generation.usage || null, costUsd: generation.costUsd ?? null, reasoningEffort: generation.modelAttempt?.reasoningEffort || 'low',
        toolRequests: (generation.toolCalls || []).map(c => ({ name: c.name, id: c.id })), result: generation.completionStatus });
      if (generation.costStatus === 'priced' && Number.isFinite(generation.costUsd)) telemetry.modelCostUsd += generation.costUsd;
      else telemetry.costStatus = 'unknown';
      if (generation.refusal || generation.completionStatus !== 'completed') return finish('model_incomplete');
      const calls = generation.toolCalls || [];
      if (answerOnly && calls.length) return finish('invalid_tool_batch');
      if (!calls.length) {
        if (!generation.outputText?.trim()) return finish('model_incomplete');
        if (correcting && !memoryOnlyRejection) {
          return accept(generation.outputText, null, generation, {
            status: 'save_failed', code: 'mutation_rejected', phase: 'trip_save', responseId,
            notice: snapshot.plan
              ? 'I answered your request, but couldn’t save the trip update. Your saved trip is unchanged.'
              : 'I answered your request, but couldn’t save the trip. I didn’t save an incomplete trip.',
          });
        }
        return accept(generation.outputText, null, generation);
      }
      // Never execute a mutation alongside another action or accept partial prose
      // accompanying a tool call as the final, saved answer.
      if (calls.some(c => c.name === PROPOSE_TOOL.name) && calls.length !== 1) return finish('invalid_tool_batch');
      if (calls.some(c => !c.id) || new Set(calls.map(c => c.id)).size !== calls.length) return finish('invalid_tool_calls');
      input.push(...(generation.outputItems?.length ? generation.outputItems : calls.map(c => ({
        type: 'function_call', call_id: c.id, name: c.name, arguments: JSON.stringify(c.input),
      }))));
      if (calls.some(call => call.name === ANSWER_TOOL.name)) {
        const handoff = calls[0];
        if (!offerAnswer || calls.length !== 1 || !handoff.input || typeof handoff.input !== 'object'
          || Array.isArray(handoff.input) || Object.keys(handoff.input).length) return finish('invalid_tool_batch');
        answerOnly = true;
        telemetry.answerStreaming = true;
        telemetry.answerStream = { handoffMs: Date.now() - started, firstTextMs: null, additionalModelCalls: 0, timingBoundary: 'server_callback_not_client_paint' };
        input.push({ type: 'function_call_output', call_id: handoff.id, output: 'Read-only conversational handoff accepted. No trip or memory changes have been made. Answer now without tools.' });
        answerEvent({ type: 'started' });
        continue;
      }
      const mutationCall = calls.find(call => call.name === PROPOSE_TOOL.name);
      if (mutationCall) {
        telemetry.mutationProposed = true;
        if (Array.isArray(mutationCall.input?.memory_updates)) turnMemoryUpdates.push(...mutationCall.input.memory_updates);
        // Memory verification depends only on the proposal's memory facts and the
        // traveler's words, never on place grounding. When the facts already need it,
        // start it now so it overlaps grounding instead of running after it.
        let earlyVerification = null;
        if (!memoryVerificationAttempted && typeof verifyMemory === 'function'
          && travelTools.finalizeProposal && mutationCall.input?.memory_updates?.length) {
          let preview = null;
          try { preview = validateSimpleMutation({ proposal: mutationCall.input, snapshot, message: travelerText,
            evidence: [...evidence.values()], scope, now: now(), memoryAuthority, ...constraintArgs() }); }
          catch { preview = null; }
          if (preview?.issues?.includes('memory_authority_unverified')
            && !preview.issues.some(code => ['mutation_schema_invalid', 'memory_schema_invalid', 'memory_source_missing'].includes(code))) {
            earlyVerification = Promise.resolve()
              .then(() => verifyMemory({ message: travelerText, updates: structuredClone(mutationCall.input.memory_updates), dateReadings: travelDates.readings, signal }))
              .catch(() => ({ status: 'unavailable', receipt: null }));
          }
        }
        if (travelTools.finalizeProposal) {
          const dataStarted = Date.now();
          // Correction may repair specific new/changed place identities only.
          try { const grounded = await travelTools.finalizeProposal(mutationCall.input, { requestId: responseId, signal, userMessage: message, snapshot, requestContext, onProgress: progress, evidence: [...evidence.values()], narrow: correcting });
            for (const row of grounded.evidence || []) if (row.evidenceId) evidence.set(row.evidenceId, row);
            if (Array.isArray(grounded.parkRules)) groundedParkRules = grounded.parkRules;
            telemetry.finalization = { namedPlaceDiagnostics: grounded.namedPlaceDiagnostics || [], providerOutcomes: grounded.providerOutcomes || [], unresolved: grounded.unresolved || [] };
            if (Number.isFinite(grounded.providerAttemptCount)) telemetry.providerAttempts = grounded.providerAttemptCount;
          } catch { /* hard validation must still reject missing identity */ }
          telemetry.timings.travelDataMs += Date.now() - dataStarted;
        }
        progress('validating_trip');
        const validationStarted = Date.now();
        let verdict;
        try { verdict = validateSimpleMutation({ proposal: mutationCall.input, snapshot, message: travelerText,
          evidence: [...evidence.values()], scope, now: now(), memoryAuthority, ...constraintArgs() }); }
        catch { verdict = { ok: false, issues: ['mutation_schema_invalid'] }; }
        const needsVerification = !memoryVerificationAttempted && typeof verifyMemory === 'function'
          && verdict.issues?.includes('memory_authority_unverified')
          && !verdict.issues.some(code => ['mutation_schema_invalid', 'memory_schema_invalid', 'memory_source_missing'].includes(code));
        if (earlyVerification && !needsVerification) {
          // Started early but not needed after all: still account for its cost.
          const unused = await earlyVerification;
          const attempt = unused?.generation?.modelAttempt || unused?.modelAttempt;
          if (attempt) telemetry.calls.push({ ...attempt, purpose: 'memory_verification',
            usage: unused.generation?.usage || null, costUsd: unused.generation?.costUsd ?? null });
          if (unused?.generation?.costStatus === 'priced' && Number.isFinite(unused.generation.costUsd)) telemetry.modelCostUsd += unused.generation.costUsd;
          else if (attempt) telemetry.costStatus = 'unknown';
        }
        if (needsVerification) {
          memoryVerificationAttempted = true;
          let verification;
          try { verification = earlyVerification ? await earlyVerification
            : await verifyMemory({ message: travelerText, updates: structuredClone(mutationCall.input.memory_updates), dateReadings: travelDates.readings, signal }); }
          catch { verification = { status: 'unavailable', receipt: null }; }
          memoryAuthority = verification.receipt || null;
          telemetry.memoryVerification = { status: verification.status, attempts: 1,
            acceptedFacts: verification.acceptedFacts || 0, rejectedFacts: verification.rejectedFacts || 0 };
          const verifiedGeneration = verification.generation;
          if (verifiedGeneration || verification.modelAttempt) {
            const attempt = verifiedGeneration?.modelAttempt || verification.modelAttempt;
            telemetry.calls.push({ ...attempt, purpose: 'memory_verification',
              usage: verifiedGeneration?.usage || null, costUsd: verifiedGeneration?.costUsd ?? null });
            if (verifiedGeneration?.costStatus === 'priced' && Number.isFinite(verifiedGeneration.costUsd)) telemetry.modelCostUsd += verifiedGeneration.costUsd;
            else telemetry.costStatus = 'unknown';
          }
          if (cancelled()) return finish('cancelled');
          try { verdict = validateSimpleMutation({ proposal: mutationCall.input, snapshot, message: travelerText,
            evidence: [...evidence.values()], scope, now: now(), memoryAuthority, ...constraintArgs() }); }
          catch { verdict = { ok: false, issues: ['mutation_schema_invalid'] }; }
        }
        if (!verdict.ok && (mutationCall.input.plan || mutationCall.input.plan_patch) && verdict.issues?.length
          && verdict.issues.every(code => code.startsWith('memory_authority_'))) {
          // A rejected memory fact is simply not saved. Keep the verified facts, re-validate
          // the trip without the rest (so nothing rejected can shape it), and never spend a
          // correction round on memory alone.
          const updates = mutationCall.input.memory_updates || [];
          const kept = updates.filter(u => memoryAdmission(memoryAuthority, travelerText, u) === 'explicit');
          let retained;
          try { retained = validateSimpleMutation({ proposal: { ...mutationCall.input, memory_updates: kept }, snapshot,
            message: travelerText, evidence: [...evidence.values()], scope, now: now(), memoryAuthority, ...constraintArgs() }); }
          catch { retained = { ok: false }; }
          if (retained.ok && correcting) {
            const recoveryIssues = requiredPlaceRecoveryIssues(placeRecovery, retained.plan, [...evidence.values()], now());
            if (recoveryIssues.length) retained = { ...retained, ok: false, issues: recoveryIssues };
          }
          // Keep the real blocking reason visible: a plan held back by a
          // non-memory issue must not be logged (or corrected) as memory-only.
          if (!retained.ok && Array.isArray(retained.issues) && retained.issues.length) {
            verdict = { ...verdict, issues: [...new Set([...verdict.issues, ...retained.issues])],
              ...(retained.schemaFindings ? { schemaFindings: retained.schemaFindings } : {}) };
          }
          if (retained.ok) {
            telemetry.timings.validationMs += Date.now() - validationStarted;
            telemetry.mutationIssues = verdict.issues;
            telemetry.mutationRounds.push({ issues: [...verdict.issues], ...((retained.guidanceLinksRemoved || []).length ? { linksRemoved: retained.guidanceLinksRemoved.map(r => r.host) } : {}) });
            telemetry.memoryFactsDropped = updates.length - kept.length;
            try {
              captureProposal({ responseId, proposed: mutationCall.input, issues: verdict.issues, accepted: true,
                evaluatedPlan: retained.plan, touchedDayNumbers: retained.touchedDayNumbers });
            } catch { /* diagnosis capture never affects the turn */ }
            return accept(mutationCall.input.response, retained, generation);
          }
        }
        if (correcting && verdict.ok) {
          const recoveryIssues = requiredPlaceRecoveryIssues(placeRecovery, verdict.plan, [...evidence.values()], now());
          if (recoveryIssues.length) verdict = { ...verdict, ok: false, issues: recoveryIssues };
        }
        telemetry.timings.validationMs += Date.now() - validationStarted;
        telemetry.mutationIssues = verdict.issues || [];
        telemetry.mutationRounds.push({ issues: [...telemetry.mutationIssues], ...((verdict.guidanceLinksRemoved || []).length ? { linksRemoved: verdict.guidanceLinksRemoved.map(r => r.host) } : {}),
          ...((verdict.schemaFindings || []).length ? { schemaFindings: verdict.schemaFindings.slice(0, 3) } : {}) });
        try {
          captureProposal({
            responseId,
            proposed: mutationCall.input,
            issues: verdict.issues || [],
            accepted: verdict.ok === true,
            evaluatedPlan: verdict.plan,
            touchedDayNumbers: verdict.touchedDayNumbers,
          });
        } catch { /* diagnosis capture never affects the turn */ }
        if (verdict.ok) return accept(mutationCall.input.response, verdict, generation);
        try { onPreview?.({ withdrawn: true }); } catch { /* presentation only */ }
        memoryOnlyRejection = !mutationCall.input.plan && !mutationCall.input.plan_patch
          && verdict.issues.length > 0 && verdict.issues.every(code => code.startsWith('memory_authority_'));
        if (telemetry.corrections >= maxCorrections || telemetry.modelCalls >= maxModelCalls) {
          if (memoryOnlyRejection) return accept('I’ll keep that detail unconfirmed for now.', null, generation);
          return mutationFailure();
        }
        telemetry.corrections += 1; correcting = true;
        placeRecovery = buildPlaceRecovery({
          unresolved: [...telemetry.tools.flatMap(tool => tool.unresolved || []), ...(telemetry.finalization?.unresolved || [])],
          diagnostics: telemetry.finalization?.namedPlaceDiagnostics || [],
          evidence: [...evidence.values()], travelerText, now: now(),
        });
        telemetry.placeRecovery = placeRecovery;
        // The rejected proposal is already present once as the preceding
        // function_call input. Keep one grounded-place catalog at the top level
        // and omit the identical nested copy from correction feedback.
        const { groundedPlaces: _duplicateGroundedPlaces, ...correctionPlaceRecovery } = placeRecovery;
        const correctionFeedback = { accepted: false, issues: verdict.issues, issueMeanings: explainMutationIssues(verdict.issues),
            ...((verdict.schemaFindings || []).length ? { schemaFindings: verdict.schemaFindings.slice(0, 3) } : {}),
            placeRecovery: correctionPlaceRecovery,
            existingCanonicalPlan: snapshot.plan || null,
            activeRestrictions: verdict.activeRestrictions || null, restrictionFindings: verdict.restrictionFindings || [],
            durationFindings: verdict.durationFindings || [],
            groundedPlaces: [...evidence.values()].filter(e => e.claim?.normalizedValue?.name).map(e => ({ evidenceRef:e.evidenceId, name:e.claim.normalizedValue.name, value:modelEvidenceValue(e.claim.normalizedValue),
              ...(verdict.activeRestrictions?.avoidExposure ? { restrictionEligibility: ({ eligible: 'meets', incompatible: 'conflicts', unknown: 'unconfirmed' })[assessPlaceEligibility(e, [...evidence.values()].filter(row => usableEvidence(row, now(), { authoritative: true })), { avoidExposure: true }).status] } : {}) })),
            unresolvedPlaces: telemetry.finalization?.unresolved || [],
            correctionPurpose: 'Correct the proposed trip using available grounded information. Rejected memory was NOT saved: omit unsupported facts and never claim they were remembered. No further semantic verification call is available after the first; only already verified identical facts can be reused. For a memory-only rejection you may answer normally without a mutation, asking clarification only if needed. If no valid trip can be produced, explain why without claiming success, using only the issueMeanings above in plain traveler language. Never invent a reason such as locked, protected, frozen or not allowed unless that exact condition appears in issueMeanings. Unchanged existing stops keep their accepted identity; only new or renamed places need grounding. The traveler never saw the rejected proposal: write the response as your first answer, never as a revision, and never mention drafts, corrections or validation. No more research.',
            correctionOpportunitiesRemaining: 1 };
        input.push({ type: 'function_call_output', call_id: mutationCall.id, output: JSON.stringify(correctionFeedback) });
        telemetry.correctionOutputBytes = Buffer.byteLength(input.at(-1).output);
        continue;
      }
      // Exactly one backend-managed research phase; synthesis keeps the write tool.
      if (researched || correcting || calls.length !== 1 || calls[0].name !== 'read_travel' || maxToolCalls === 0) {
        return accept('I could not confirm more details for this request. Your saved trip is unchanged; I can still help compare the available options.', null, generation);
      }
      const call = calls[0], dataStarted = Date.now();
      progress('checking_park_information');
      telemetry.toolCalls++;
      let result;
      try { result = await travelTools.execute(call.name, call.input, { requestId: responseId, signal, userMessage: message, snapshot, onProgress: progress }); }
      catch { result = { status: 'unavailable', evidence: [], unresolved: [{ reason: 'Travel information could not be retrieved.' }] }; }
      if (cancelled()) return finish('cancelled');
      researched = true;
      resourceHelp = Boolean(call.input?.resources?.length);
      researchResolved = result.status === 'fulfilled' && Array.isArray(result.evidence) && result.evidence.length > 0
        && !result.unresolved?.length;
      telemetry.timings.travelDataMs += Date.now() - dataStarted;
      telemetry.providerAttempts += result.providerAttemptCount || 0;
      telemetry.tools.push({ name: call.name, requestedTopics: call.input?.topics || null,
        // Counts and statuses only; leg place names stay out of telemetry.
        routeLegs: result.routeLegs || null,
        routeLegStatuses: Array.isArray(result.travelTimes) ? result.travelTimes.map(t => ({ status: t.status, reason: t.reason || null, mode: t.mode || null })) : null, constraints: call.input?.constraints || null, requestedGoal: call.input?.question || null, namedEntities: [call.input?.destination, ...(call.input?.places || [])].filter(Boolean),
        evidenceDelivery: result.evidenceDelivery || null,
        modelContextBytes: Buffer.byteLength(JSON.stringify(result.modelContext || result)),
        dates: call.input?.dates || null, scope: call.input?.context || null, status: result.status,
        providerOutcomes: result.providerOutcomes || [], namedPlaceResolutions: result.namedPlaceResolutions || [], fulfilledFacts: (result.evidence || []).map(e => ({ evidenceId: e.evidenceId, topic: e.topic })),
        namedPlaceDiagnostics: result.namedPlaceDiagnostics || [], unresolved: result.unresolved || [], durationMs: Date.now() - dataStarted });
      for (const row of result.evidence || []) if (row.evidenceId) evidence.set(row.evidenceId, structuredClone(row));
      try {
        captureResearch({
          responseId,
          request: call.input,
          modelContext: result.modelContext || null,
          toolTelemetry: telemetry.tools[telemetry.tools.length - 1] || null,
          evidence: result.evidence || null,
        });
      } catch { /* diagnosis capture never affects the turn */ }
      input.push({ type: 'function_call_output', call_id: call.id, output: JSON.stringify(result.modelContext || result) });
    }
    return finish('model_incomplete', null, { failureContent: 'I could not finish this answer. Your saved trip is unchanged.' });
  };
}

module.exports = { createSimpleRuntime, INSTRUCTIONS, currentDateLine, FALLBACK_TRAVELER_TIME_ZONE };
