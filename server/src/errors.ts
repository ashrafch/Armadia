/** The provider understood the request and declined it. */
export class RefusedError extends Error {}
/** The feature has no API key on this server. */
export class NotConfiguredError extends Error {}
/** The provider is overloaded or rate limited: trying later can work. */
export class BusyError extends Error {}
/** Any other provider failure. The message reaches the logs, so it never quotes requests or answers. */
export class ProviderError extends Error {}
