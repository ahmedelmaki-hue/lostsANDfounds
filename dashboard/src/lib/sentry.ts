import * as Sentry from '@sentry/react';
import { scrub, scrubPath } from './scrub';

/**
 * Error reports of the dashboard (sentry.io). Off without VITE_SENTRY_DSN. The staff see names, numbers
 * and conversations here, so there is no screen recording and no trail of clicks and requests: only the
 * error, where in the code, and on which page.
 */
const PARTS = new Set(['EventFilters', 'FunctionToString', 'BrowserApiErrors', 'GlobalHandlers', 'LinkedErrors', 'Dedupe', 'HttpContext']);

export function onlyTheError(event: Sentry.ErrorEvent): Sentry.ErrorEvent {
  const trace = event.contexts?.trace;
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
    contexts: trace && { trace: { trace_id: trace.trace_id, span_id: trace.span_id } },
    request: event.request?.url ? { url: scrubPath(event.request.url) } : undefined,
  };
}

const dsn = import.meta.env.VITE_SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: import.meta.env.PROD ? 'production' : 'development',
    maxBreadcrumbs: 0,
    integrations: (all) => all.filter((i) => PARTS.has(i.name)),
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
    } satisfies Sentry.ExhaustiveDataCollection,
    beforeSend: onlyTheError,
    beforeSendLog: () => null,
    beforeSendMetric: () => null,
  });
}

/** For createRoot: errors while drawing a page do not reach the window by themselves. */
export const reactErrors = dsn
  ? { onUncaughtError: Sentry.reactErrorHandler((e) => console.error(e)), onCaughtError: Sentry.reactErrorHandler((e) => console.error(e)), onRecoverableError: Sentry.reactErrorHandler() }
  : {};
