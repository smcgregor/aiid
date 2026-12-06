/**
 * Errors raised by other parties' scripts running in our pages, not by the
 * site. Sentry drops any browser event whose message matches one of these.
 * SEE: src/utils/sentry.js
 */
export const SENTRY_IGNORED_ERRORS: RegExp[] = [
  // Widely attributed to Microsoft's email link scanner, which opens the links
  // in delivered emails, including the AIID's notification and briefing emails,
  // in its own browser and rejects a promise with this value. It arrives in
  // bursts from Azure addresses within the hour after each email goes out.
  // SEE: Sentry AIID-3D
  /Object Not Found Matching Id:\d+, MethodName:\w+, ParamCount:\d+/,
];
