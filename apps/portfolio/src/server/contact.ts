import { env } from "cloudflare:workers";
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { implement, ORPCError } from "@orpc/server";
import { BodyLimitPlugin } from "@orpc/server/fetch";
import { contactPath, portfolioPublicContract } from "@workspace/api/portfolio";
import { verifyTurnstile } from "./turnstile";

const procedures = implement({ submitContact: portfolioPublicContract.submitContact }).$context<{
  request: Request;
}>();

const submitContact = procedures.submitContact.handler(async ({ input, context: { request } }) => {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    throw new ORPCError("FORBIDDEN", { message: "Contact requests must come from this site." });
  }

  const { CONTACT_EMAIL, CONTACT_RATE_LIMITER, CONTACT_FROM, CONTACT_TO, TURNSTILE_SECRET_KEY } =
    env;
  if (
    !(CONTACT_EMAIL && CONTACT_RATE_LIMITER && CONTACT_FROM && CONTACT_TO && TURNSTILE_SECRET_KEY)
  ) {
    throw new ORPCError("SERVICE_UNAVAILABLE", { message: "The contact form is unavailable." });
  }
  if (input.website?.trim()) return { success: true };
  const key = request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (!(await CONTACT_RATE_LIMITER.limit({ key })).success) {
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message: "Please wait before sending another message.",
    });
  }
  await verifyTurnstile(
    request,
    input.turnstileToken,
    TURNSTILE_SECRET_KEY,
    "portfolio-contact",
    env.VISITOR_LOG_HOSTNAME,
  );

  try {
    await CONTACT_EMAIL.send({
      from: { email: CONTACT_FROM, name: "Portfolio contact" },
      to: CONTACT_TO,
      replyTo: input.email,
      subject: "New Portfolio Contact Form Submission",
      text: `Name: ${input.name}\nReply email: ${input.email}\n\n${input.message}`,
    });
  } catch {
    // Email provider errors may contain private form data.
    console.error("Portfolio contact email delivery failed.");
    throw new ORPCError("SERVICE_UNAVAILABLE", { message: "The message could not be sent." });
  }
  return { success: true };
});

const handler = new OpenAPIHandler(procedures.router({ submitContact }), {
  plugins: [new BodyLimitPlugin({ maxBodySize: 48_000 })],
});

export async function handleContact(request: Request) {
  if (new URL(request.url).pathname !== contactPath) return;
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const result = await handler.handle(request, { context: { request } });
  if (!result.matched) return new Response(null, { status: 404 });
  const response = new Response(result.response.body, result.response);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
