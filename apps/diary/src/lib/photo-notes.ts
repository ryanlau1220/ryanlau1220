export const PHOTO_NOTES_LIMITS = {
  title: 120,
  transcript: 5000,
  summary: 1500,
  terms: 10,
} as const;

export interface PhotoNotes {
  title: string;
  transcript: string;
  summary: string;
  terms: string[];
}

export interface PhotoReview extends PhotoNotes {
  photoId: string;
  reviewedAt: number;
}

export function parsePhotoNotes(value: unknown): PhotoNotes {
  if (!value || typeof value !== "object") throw new Error("Photo notes must be an object.");
  const data = value as Record<string, unknown>;
  const readText = (key: "title" | "transcript" | "summary") => {
    const raw = data[key];
    if (typeof raw !== "string" || raw.length > PHOTO_NOTES_LIMITS[key]) {
      throw new Error(`Photo notes contain invalid ${key} text.`);
    }
    return raw.trim();
  };
  const termList = data.terms;
  if (
    !Array.isArray(termList) ||
    termList.length > PHOTO_NOTES_LIMITS.terms ||
    !termList.every((term) => typeof term === "string" && term.length <= 80)
  ) {
    throw new Error("Photo notes contain invalid technical terms.");
  }
  const notes = {
    title: readText("title"),
    transcript: readText("transcript"),
    summary: readText("summary"),
    terms: [...new Set(termList.map((term) => term.trim()).filter(Boolean))],
  };
  if (!(notes.transcript || notes.summary)) throw new Error("Enter a transcript or summary.");
  return notes;
}

/** Workers AI can return the completion in either its native or OpenAI-compatible envelope. */
export function parsePhotoCompletion(result: unknown): PhotoNotes {
  const output = result as {
    response?: unknown;
    choices?: { message?: { content?: unknown }; finish_reason?: string }[];
  };
  const choice = output?.choices?.[0];
  if (choice?.finish_reason === "length") throw new Error("Photo extraction was truncated.");
  const content = output?.response ?? choice?.message?.content;
  if (typeof content === "string") {
    if (content.length > 8500) throw new Error("Photo extraction exceeded the output limit.");
    return parsePhotoNotes(JSON.parse(content.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "")));
  }
  return parsePhotoNotes(content);
}
