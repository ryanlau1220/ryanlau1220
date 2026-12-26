import { ORPCError } from "@orpc/server";
import { isVerifiedGuestbookHostname } from "../guestbook-hostnames";

export async function verifyTurnstile(
  request: Request,
  token: string,
  secret: string,
  action: string,
  hostname?: string,
) {
  const formData = new FormData();
  formData.set("secret", secret);
  formData.set("response", token);
  formData.set("idempotency_key", crypto.randomUUID());

  const visitorIp = request.headers.get("CF-Connecting-IP");
  if (visitorIp) formData.set("remoteip", visitorIp);

  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: formData,
  });

  if (!response.ok)
    throw new ORPCError("SERVICE_UNAVAILABLE", {
      message: "Verification service is temporarily unavailable.",
    });

  const result = (await response.json()) as {
    success?: boolean;
    action?: string;
    hostname?: string;
  };

  const localTest =
    secret === "1x0000000000000000000000000000000AA" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(new URL(request.url).hostname);
  if (result.success && localTest) return;

  if (
    !result.success ||
    result.action !== action ||
    !isVerifiedGuestbookHostname(hostname, request.url, result.hostname)
  ) {
    throw new ORPCError("FORBIDDEN", { message: "Verification failed. Please try again." });
  }
}
