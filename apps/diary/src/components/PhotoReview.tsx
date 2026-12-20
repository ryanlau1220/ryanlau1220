import { useEffect, useRef, useState } from "react";
import { extractPhotoReview, loadPhotoReview, storePhotoReview } from "../diary.functions";
import type { DiaryPhoto } from "../lib/diary";
import { PHOTO_NOTES_LIMITS, type PhotoNotes } from "../lib/photo-notes";

const blank = { title: "", transcript: "", summary: "", terms: "" };

export function PhotoReview({
  photo,
  onClose,
  onUseSummary,
}: {
  photo: DiaryPhoto;
  onClose: () => void;
  onUseSummary: (notes: PhotoNotes) => void;
}) {
  const [fields, setFields] = useState(blank);
  const [reviewedAt, setReviewedAt] = useState<number | null>(null);
  const [generated, setGenerated] = useState(false);
  const [activity, setActivity] = useState<"loading" | "extracting" | "saving" | null>("loading");
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void loadPhotoReview({ data: photo.id, signal: controller.signal })
      .then((saved) => {
        if (saved) {
          setFields({ ...saved, terms: saved.terms.join(", ") });
          setReviewedAt(saved.reviewedAt);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("The saved review could not be loaded.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setActivity(null);
      });
    return () => {
      controller.abort();
      pending.current?.abort();
    };
  }, [photo.id]);

  const extract = async () => {
    const controller = new AbortController();
    pending.current = controller;
    setError(null);
    setActivity("extracting");
    try {
      const suggestion = await extractPhotoReview({ data: photo.id, signal: controller.signal });
      if (controller.signal.aborted) return;
      setFields({ ...suggestion, terms: suggestion.terms.join(", ") });
      setGenerated(true);
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : "Extraction failed. Try again.");
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setActivity(null);
      }
    }
  };

  const save = async (useSummary: boolean) => {
    setError(null);
    setActivity("saving");
    try {
      const saved = await storePhotoReview({
        data: {
          photoId: photo.id,
          notes: {
            ...fields,
            terms: fields.terms
              .split(",")
              .map((term) => term.trim())
              .filter(Boolean),
          },
          expected: reviewedAt,
          generated,
        },
      });
      setReviewedAt(saved.reviewedAt);
      setGenerated(false);
      if (useSummary) onUseSummary(saved);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The review could not be saved.");
    } finally {
      setActivity(null);
    }
  };

  const label = "block font-story text-base text-ink-soft";
  return (
    <fieldset className="mt-6 space-y-4 rounded-xl border border-dashed border-amber-900/40 p-4">
      <legend className="font-story text-xl text-ink">Photo notes</legend>
      <div className="flex flex-wrap items-center gap-3">
        <img className="max-h-28 rounded" src={photo.url} alt={photo.alt} />
        {activity === "extracting" ? (
          <button type="button" className="quiet-button" onClick={() => pending.current?.abort()}>
            Cancel extraction
          </button>
        ) : (
          <button
            type="button"
            className="quiet-button"
            disabled={!!activity}
            onClick={() => void extract()}
          >
            Extract text and suggest a summary
          </button>
        )}
        <button
          type="button"
          className="quiet-button"
          disabled={activity === "saving"}
          onClick={onClose}
        >
          Close photo notes
        </button>
      </div>
      <p className="font-story text-sm text-ink-soft" aria-live="polite">
        {activity === "extracting"
          ? "Reading the photo…"
          : activity === "loading"
            ? "Loading photo notes…"
            : "Photo reviews are private. Check the transcription against the image before saving."}
      </p>
      <label className={label}>
        Suggested title
        <input
          className="journal-field"
          value={fields.title}
          maxLength={PHOTO_NOTES_LIMITS.title}
          disabled={!!activity}
          onChange={(event) => setFields({ ...fields, title: event.target.value })}
        />
      </label>
      <label className={label}>
        Transcribed text
        <textarea
          className="journal-field"
          rows={6}
          value={fields.transcript}
          maxLength={PHOTO_NOTES_LIMITS.transcript}
          disabled={!!activity}
          onChange={(event) => setFields({ ...fields, transcript: event.target.value })}
        />
      </label>
      <label className={label}>
        Suggested summary
        <textarea
          className="journal-field"
          rows={3}
          value={fields.summary}
          maxLength={PHOTO_NOTES_LIMITS.summary}
          disabled={!!activity}
          onChange={(event) => setFields({ ...fields, summary: event.target.value })}
        />
      </label>
      <label className={label}>
        Technical terms (comma separated)
        <input
          className="journal-field"
          value={fields.terms}
          maxLength={810}
          disabled={!!activity}
          onChange={(event) => setFields({ ...fields, terms: event.target.value })}
        />
      </label>
      {error ? (
        <p className="font-story text-wax" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="quiet-button"
          disabled={!!activity || (!fields.transcript.trim() && !fields.summary.trim())}
          onClick={() => void save(false)}
        >
          Save private review
        </button>
        <button
          type="button"
          className="quiet-button"
          disabled={!!activity || !fields.summary.trim()}
          onClick={() => void save(true)}
        >
          Save review and add summary to draft
        </button>
      </div>
      {reviewedAt ? <p className="font-story text-sm text-ink-soft">Review saved.</p> : null}
    </fieldset>
  );
}
