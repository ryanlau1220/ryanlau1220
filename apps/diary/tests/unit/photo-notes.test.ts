import { describe, expect, it } from "vitest";
import { parsePhotoCompletion, parsePhotoNotes } from "../../src/lib/photo-notes";

const notes = {
  title: "Projection maintenance",
  transcript: "Retry duplicate events safely.",
  summary: "The slide mentions idempotent retries.",
  terms: ["idempotent", "projection"],
};

describe("photo notes review", () => {
  it("keeps the transcription, interpretation and vocabulary separate", () => {
    expect(
      parsePhotoCompletion({ choices: [{ message: { content: JSON.stringify(notes) } }] }),
    ).toEqual(notes);
    expect(parsePhotoCompletion({ response: notes })).toEqual(notes);
  });

  it("rejects truncated, oversized, incomplete, and incorrectly typed suggestions", () => {
    expect(() => parsePhotoCompletion({ choices: [{ finish_reason: "length" }] })).toThrow();
    expect(() => parsePhotoCompletion({ response: "x".repeat(8501) })).toThrow();
    expect(() => parsePhotoNotes({ ...notes, transcript: "", summary: "" })).toThrow();
    expect(() => parsePhotoNotes({ ...notes, terms: [null] })).toThrow();
  });
});
