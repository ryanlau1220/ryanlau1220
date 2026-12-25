import type { InferContractRouterInputs } from "@orpc/contract";
import { call } from "@orpc/server";
import { createServerFn } from "@tanstack/react-start";
import type { diaryAppContract } from "@workspace/api/diary";
import {
  createEntryProcedure,
  deleteEntryProcedure,
  deletePhotoProcedure,
  extractPhotoReviewProcedure,
  loadAnalyticsTokenProcedure,
  loadDiaryProcedure,
  loadEntryMetaProcedure,
  loadLoginStateProcedure,
  loadPhotoReviewProcedure,
  loadSiteUrlProcedure,
  publishEntryProcedure,
  retryPublicationProcedure,
  signOutProcedure,
  storePhotoReviewProcedure,
  unpublishEntryProcedure,
  updateEntryProcedure,
  uploadPhotoProcedure,
} from "./diary.server";
import { LIMITS } from "./lib/diary";

type Inputs = InferContractRouterInputs<typeof diaryAppContract>;

export const loadDiary = createServerFn({ method: "GET" }).handler(() =>
  call(loadDiaryProcedure, undefined),
);

export const loadAnalyticsToken = createServerFn({ method: "GET" }).handler(() =>
  call(loadAnalyticsTokenProcedure, undefined),
);

export const loadSiteUrl = createServerFn({ method: "GET" }).handler(() =>
  call(loadSiteUrlProcedure, undefined),
);

export const loadEntryMeta = createServerFn({ method: "GET" })
  .validator((slug: Inputs["loadEntryMeta"]) => String(slug).slice(0, LIMITS.slug))
  .handler(({ data }) => call(loadEntryMetaProcedure, data));

export const loadLoginState = createServerFn({ method: "GET" }).handler(() =>
  call(loadLoginStateProcedure, undefined),
);

export const createEntry = createServerFn({ method: "POST" })
  .validator((data: Inputs["createEntry"]) => data)
  .handler(({ data }) => call(createEntryProcedure, data));

export const updateEntry = createServerFn({ method: "POST" })
  .validator((data: Inputs["updateEntry"]) => data)
  .handler(({ data }) => call(updateEntryProcedure, data));

export const publishEntry = createServerFn({ method: "POST" })
  .validator((data: Inputs["publishEntry"]) => data)
  .handler(({ data }) => call(publishEntryProcedure, data));

export const unpublishEntry = createServerFn({ method: "POST" })
  .validator((data: Inputs["unpublishEntry"]) => data)
  .handler(({ data }) => call(unpublishEntryProcedure, data));

export const retryPublication = createServerFn({ method: "POST" })
  .validator((data: Inputs["retryPublication"]) => data)
  .handler(({ data }) => call(retryPublicationProcedure, data));

export const deleteEntry = createServerFn({ method: "POST" })
  .validator((data: Inputs["deleteEntry"]) => data)
  .handler(({ data }) => call(deleteEntryProcedure, data));

export const uploadPhoto = createServerFn({ method: "POST" })
  .validator((data: Inputs["uploadPhoto"]) => data)
  .handler(({ data }) => call(uploadPhotoProcedure, data));

export const deletePhoto = createServerFn({ method: "POST" })
  .validator((data: Inputs["deletePhoto"]) => data)
  .handler(({ data }) => call(deletePhotoProcedure, data));

export const loadPhotoReview = createServerFn({ method: "GET" })
  .validator((data: Inputs["loadPhotoReview"]) => data)
  .handler(({ data }) => call(loadPhotoReviewProcedure, data));

export const extractPhotoReview = createServerFn({ method: "POST" })
  .validator((data: Inputs["extractPhotoReview"]) => data)
  .handler(({ data }) => call(extractPhotoReviewProcedure, data));

export const storePhotoReview = createServerFn({ method: "POST" })
  .validator((data: Inputs["storePhotoReview"]) => data)
  .handler(({ data }) => call(storePhotoReviewProcedure, data));

export const signOut = createServerFn({ method: "POST" }).handler(() =>
  call(signOutProcedure, undefined),
);
