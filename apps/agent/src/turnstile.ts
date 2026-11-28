type TurnstileApi = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let script: Promise<TurnstileApi> | undefined;
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!script)
    script = new Promise<TurnstileApi>((resolve, reject) => {
      const element = document.createElement("script");
      element.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      element.async = true;
      element.onload = () => {
        if (window.turnstile) resolve(window.turnstile);
        else {
          element.remove();
          reject(new Error("Turnstile is missing"));
        }
      };
      element.onerror = () => {
        element.remove();
        reject(new Error("Turnstile failed to load"));
      };
      document.head.append(element);
    }).catch((error) => {
      script = undefined;
      throw error;
    });
  return script;
}

export type Verifier = {
  /** Resolve with a fresh single-use token, waiting for the challenge if none is ready. */
  token: (signal: AbortSignal) => Promise<string>;
};

/**
 * Keep one Turnstile token ready so verification rarely delays a question. The widget stays
 * hidden unless Cloudflare needs the visitor to interact with it.
 */
export function createVerifier(container: HTMLElement, sitekey: string): Verifier {
  let ready: string | undefined;
  let waiting: { resolve: (token: string) => void; reject: (error: Error) => void }[] = [];
  let failure: Error | undefined;
  let widget: string | undefined;
  let api: TurnstileApi | undefined;
  let initializing = false;
  const fail = (error: Error) => {
    failure = error;
    for (const waiter of waiting.splice(0)) waiter.reject(error);
  };
  const initialize = () => {
    if (initializing) return;
    initializing = true;
    loadTurnstile()
      .then((turnstile) => {
        api = turnstile;
        widget = turnstile.render(container, {
          sitekey,
          action: "chat",
          appearance: "interaction-only",
          theme: "dark",
          callback: (token: string) => {
            failure = undefined;
            const waiter = waiting.shift();
            if (!waiter) {
              ready = token;
              return;
            }
            waiter.resolve(token);
            if (widget) turnstile.reset(widget);
          },
          "expired-callback": () => {
            ready = undefined;
          },
          "error-callback": () => {
            ready = undefined;
            fail(new Error("Verification failed. Please try again."));
          },
        });
        initializing = false;
      })
      .catch(() => {
        api = undefined;
        widget = undefined;
        initializing = false;
        fail(new Error("Verification could not load. Check your connection and try again."));
      });
  };
  initialize();
  return {
    token(signal) {
      if (signal.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
      if (ready) {
        const token = ready;
        ready = undefined;
        // Tokens are single-use, so start the next challenge in the background.
        if (api && widget) api.reset(widget);
        return Promise.resolve(token);
      }
      if (failure && api && widget) {
        failure = undefined;
        api.reset(widget);
      } else if (failure) {
        failure = undefined;
        initialize();
      }
      return new Promise<string>((resolve, reject) => {
        const waiter = {
          resolve: (token: string) => {
            signal.removeEventListener("abort", abort);
            resolve(token);
          },
          reject: (error: Error) => {
            signal.removeEventListener("abort", abort);
            reject(error);
          },
        };
        const abort = () => {
          waiting = waiting.filter((item) => item !== waiter);
          reject(new DOMException("Aborted", "AbortError"));
        };
        signal.addEventListener("abort", abort, { once: true });
        waiting.push(waiter);
      });
    },
  };
}

let shared: Promise<Verifier> | undefined;
/** The page's verifier, created on first use with the site key the Worker serves. */
export function pageVerifier(
  container: HTMLElement | null,
  signal?: AbortSignal,
): Promise<Verifier> {
  if (signal?.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
  if (!shared)
    shared = fetch("/api/config")
      .then((response) => response.json())
      .then((config: { turnstileSiteKey?: unknown }) => {
        if (typeof config?.turnstileSiteKey !== "string" || !config.turnstileSiteKey || !container)
          throw new Error("The agent is not available right now.");
        return createVerifier(container, config.turnstileSiteKey);
      })
      .catch((error: unknown) => {
        shared = undefined;
        throw error instanceof Error && error.message.startsWith("The agent")
          ? error
          : new Error("Couldn't reach the agent. Check your connection and try again.");
      });
  if (!signal) return shared;
  // A visitor may stop before configuration arrives. Cancel their wait without
  // aborting the shared initialization used by the next request.
  return new Promise((resolve, reject) => {
    const abort = () => reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", abort, { once: true });
    shared!.then(
      (verifier) => {
        signal.removeEventListener("abort", abort);
        resolve(verifier);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      },
    );
  });
}
