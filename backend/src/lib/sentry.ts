import 'dotenv/config';
import * as Sentry from '@sentry/node';
import { scrub, scrubPath } from './scrub.js';

/**
 * Error reports (sentry.io). Off without SENTRY_DSN. Everything the server logs with console.error is
 * reported, crashes too. Only the error leaves: what failed, where in the code, and on which path.
 * Sentry collects request bodies, addresses and AI texts by itself, so each is switched off, and the
 * report is built again from the few fields that are allowed (`onlyTheError`).
 */

/** The parts of the library in use. New ones that an update adds stay off. */
const PARTS = new Set(['EventFilters', 'FunctionToString', 'LinkedErrors', 'Dedupe', 'Http', 'RequestData', 'OnUncaughtException', 'ContextLines', 'Context']);

export function onlyTheError(event: Sentry.ErrorEvent): Sentry.ErrorEvent {
  const { runtime, os, trace } = event.contexts ?? {};
  // "[queue] sweep … failed:" says which part of the server it was.
  const logged = event.extra?.arguments;
  const part = Array.isArray(logged) && typeof logged[0] === 'string' ? /^\[([a-z -]+)\]/.exec(logged[0])?.[1] : undefined;
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    release: event.release,
    environment: event.environment,
    sdk: event.sdk,
    debug_meta: event.debug_meta,
    fingerprint: event.fingerprint,
    message: event.message && scrub(event.message),
    exception: event.exception && {
      values: event.exception.values?.map((e) => ({
        type: e.type,
        value: e.value && scrub(e.value),
        mechanism: e.mechanism && { type: e.mechanism.type, handled: e.mechanism.handled },
        stacktrace: e.stacktrace && { frames: e.stacktrace.frames?.map(({ vars: _vars, ...frame }) => frame) },
      })),
    },
    contexts: { ...(runtime && { runtime }), ...(os && { os }), ...(trace && { trace: { trace_id: trace.trace_id, span_id: trace.span_id } }) },
    request: event.request?.url ? { method: event.request.method, url: scrubPath(event.request.url) } : undefined,
    tags: part ? { part } : undefined,
  };
}

if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    // Render sets both.
    environment: process.env.RENDER ? 'production' : 'development',
    release: process.env.RENDER_GIT_COMMIT,
    includeServerName: false,
    maxBreadcrumbs: 0,
    tracePropagationTargets: [], // nothing is added to the requests to other services
    integrations: (all) => [
      ...all.filter((i) => PARTS.has(i.name)),
      // As without Sentry: the process ends, and Render starts it again.
      Sentry.onUnhandledRejectionIntegration({ mode: 'strict' }),
      Sentry.captureConsoleIntegration({ levels: ['error'] }),
    ],
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      frameContextLines: 5,
    } satisfies Sentry.ExhaustiveDataCollection, // a new kind of data fails the build until it is decided here
    beforeSend: onlyTheError,
    beforeSendLog: () => null,
    beforeSendMetric: () => null,
  });
}
