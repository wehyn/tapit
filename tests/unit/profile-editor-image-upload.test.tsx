import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const mutation = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ updatedAt: 2, draftRevision: 1, imageRevision: 4 }),
);
const router = vi.hoisted(() => ({ push: vi.fn() }));
const authToken = vi.hoisted(() => vi.fn(() => "test-token"));
const fetchMock = vi.hoisted(() => vi.fn());
const useUncustomizedProfile = vi.hoisted(() => ({ current: false }));
const useInvalidCustomization = vi.hoisted(() => ({ current: false }));
const profileRevisions = vi.hoisted(() => ({ draft: 0, image: 3, media: 3 }));

vi.mock("@/lib/demo/mode", () => ({ isLocalDemoMode: () => false }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("convex/react", () => ({
  useAction: () => vi.fn(),
  useMutation: () => mutation,
  useQuery: () => ({
    hasCardOwnerFeatures: true,
    _id: "profile-1",
    _creationTime: 1,
    ownerId: "customer-1",
    scope: "default",
    status: "draft",
    draftRevision: profileRevisions.draft,
    imageRevision: profileRevisions.image,
    mediaRevision: profileRevisions.media,
    draft: {
      name: "Mara Velasquez",
      slug: "mara-velasquez",
      customization: useUncustomizedProfile.current
        ? undefined
        : {
            preset: useInvalidCustomization.current ? "custom" : "warm-studio",
            accent: "coral",
            typeScale: "comfortable",
            linkTreatment: "filled",
            contentOrder: "links-first",
            ...(useInvalidCustomization.current
              ? {
                  customColors: {
                    canvas: "#ffffff",
                    surface: "#ffffff",
                    ink: "#cccccc",
                    accent: "#315fe4",
                  },
                }
              : {}),
          },
      theme: useInvalidCustomization.current ? "custom" : undefined,
      imageStorageId: "storage-old",
      imageUrl: "https://image.test/old",
      media: useInvalidCustomization.current
        ? undefined
        : {
            heroHeight: 320,
            autoplay: true,
            background: {
              assetId: "media-old",
              altText: "Existing backdrop",
              positionX: 50,
              positionY: 50,
            },
            slideshow: [],
          },
      links: [
        {
          id: "site",
          label: "Site",
          destination: "https://example.com",
          enabled: true,
          icon: "link",
        },
      ],
    },
    updatedAt: 1,
  }),
}));
vi.mock("@convex-dev/auth/react", () => ({ useAuthToken: authToken }));
vi.mock("@/lib/profile-image", async () => {
  const actual = await vi.importActual<typeof import("@/lib/profile-image")>("@/lib/profile-image");
  return {
    ...actual,
    prepareProfileImageCrop: vi.fn().mockResolvedValue({
      blob: new Blob(["cropped"], { type: "image/jpeg" }),
      contentType: "image/jpeg",
      width: 384,
    }),
  };
});
vi.mock("@/components/forms/ProfileImageCropDialog", () => ({
  ProfileImageCropDialog: ({
    onApply,
    onCancel,
  }: {
    onApply: (crop: { x: number; y: number; size: number }) => void;
    onCancel: () => void;
  }) => (
    <div role="dialog">
      <button onClick={() => onApply({ x: 0, y: 0, size: 100 })} type="button">
        Apply crop
      </button>
      <button onClick={onCancel} type="button">
        Cancel
      </button>
    </div>
  ),
}));

import { ProfileEditor } from "@/components/forms/ProfileEditor";
import { DraftSaveProvider } from "@/components/layout/DraftSaveContext";

beforeEach(() => {
  useUncustomizedProfile.current = false;
  useInvalidCustomization.current = false;
  profileRevisions.draft = 0;
  profileRevisions.image = 3;
  profileRevisions.media = 3;
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://preview-123.convex.cloud");
  vi.stubEnv("NEXT_PUBLIC_CONVEX_SITE_URL", "https://preview-123.convex.site");
  mutation.mockClear();
  fetchMock.mockReset().mockResolvedValue(
    new Response(
      JSON.stringify({
        storageId: "storage-1",
        imageUrl: "https://image.test/1",
        imageRevision: 4,
        draftRevision: 1,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
});

it("uploads the selected crop in one authenticated request with the image revision", async () => {
  render(<ProfileEditor />);
  const file = new File(["source"], "profile.jpg", { type: "image/jpeg" });

  fireEvent.change(screen.getByLabelText("Profile photo or logo"), { target: { files: [file] } });
  await screen.findByRole("dialog");
  fireEvent.click(screen.getByRole("button", { name: "Apply crop" }));

  await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  expect(fetchMock).toHaveBeenCalledWith(
    "https://preview-123.convex.site/profile-image-upload",
    expect.objectContaining({
      method: "POST",
      body: expect.any(Blob),
      headers: {
        Authorization: "Bearer test-token",
        "Content-Type": "image/jpeg",
        "X-Image-Revision": "3",
        "X-Draft-Revision": "0",
        "X-Profile-Id": "profile-1",
      },
    }),
  );
  expect(mutation).not.toHaveBeenCalled();
});

it("keeps the existing image when the upload fails", async () => {
  fetchMock.mockResolvedValueOnce(new Response("Temporary upload failure", { status: 503 }));
  render(<ProfileEditor />);
  for (const image of screen.getAllByRole("img", { name: "Mara Velasquez profile" }))
    expect(image).toHaveAttribute("src", "https://image.test/old");

  fireEvent.change(screen.getByLabelText("Profile photo or logo"), {
    target: { files: [new File(["source"], "profile.jpg", { type: "image/jpeg" })] },
  });
  await screen.findByRole("dialog");
  fireEvent.click(screen.getByRole("button", { name: "Apply crop" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Temporary upload failure");
  for (const image of screen.getAllByRole("img", { name: "Mara Velasquez profile" }))
    expect(image).toHaveAttribute("src", "https://image.test/old");
  expect(screen.getByRole("dialog")).toBeVisible();
});

it("warns before leaving when profile fields are dirty", () => {
  render(<ProfileEditor />);
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Unsaved name" } });

  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
});

it("does not warn before leaving a clean profile draft", () => {
  render(<ProfileEditor />);

  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
});

it("offers explicit recovery after a revision conflict without retrying on the stale revision", async () => {
  useInvalidCustomization.current = true;
  mutation.mockRejectedValueOnce(
    new Error("The profile draft changed while you were editing. Refresh and try again."),
  );
  render(
    <DraftSaveProvider>
      <ProfileEditor />
    </DraftSaveProvider>,
  );
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "My local edit" } });
  fireEvent.click(screen.getByRole("link", { name: "Open Customize" }));
  fireEvent.click(await screen.findByRole("button", { name: "Stay here" }));

  expect(
    await screen.findByRole("button", { name: "Discard my edits and load the latest draft" }),
  ).toBeVisible();
  expect(mutation).toHaveBeenCalledWith(expect.objectContaining({ expectedDraftRevision: 0 }));
  fireEvent.click(
    screen.getByRole("button", { name: "Discard my edits and load the latest draft" }),
  );
  await waitFor(() => expect(screen.getByLabelText("Name")).toHaveValue("Mara Velasquez"));
  expect(mutation).toHaveBeenCalledOnce();
});

it("saves a new edit with current revisions after discarding a conflicting draft", async () => {
  useInvalidCustomization.current = true;
  mutation.mockRejectedValueOnce(
    new Error("The profile draft changed while you were editing. Refresh and try again."),
  );
  const { rerender } = render(
    <DraftSaveProvider>
      <ProfileEditor />
    </DraftSaveProvider>,
  );
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "My local edit" } });
  fireEvent.click(screen.getByRole("link", { name: "Open Customize" }));
  fireEvent.click(await screen.findByRole("button", { name: "Stay here" }));

  const discardButton = await screen.findByRole("button", {
    name: "Discard my edits and load the latest draft",
  });
  profileRevisions.draft = 8;
  profileRevisions.image = 6;
  profileRevisions.media = 7;
  rerender(
    <DraftSaveProvider>
      <ProfileEditor />
    </DraftSaveProvider>,
  );
  fireEvent.click(discardButton);
  await waitFor(() => expect(screen.getByLabelText("Name")).toHaveValue("Mara Velasquez"));

  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Recovered edit" } });
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

  await waitFor(() => expect(mutation).toHaveBeenCalledTimes(2));
  expect(mutation).toHaveBeenLastCalledWith(
    expect.objectContaining({
      expectedDraftRevision: 8,
      expectedImageRevision: 6,
      expectedMediaRevision: 7,
      draft: expect.objectContaining({ name: "Recovered edit" }),
    }),
  );
  expect(
    await screen.findByText("Draft saved. Visitors still see the last published version."),
  ).toBeVisible();
});

it("uploads live profile media with the media revision and strips URLs before saving", async () => {
  fetchMock.mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        assetId: "media-1",
        url: "https://image.test/media-1",
        previewUrl: "https://image.test/media-1-preview",
        mediaRevision: 4,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ),
  );
  render(<ProfileEditor view="customize" />);

  fireEvent.click(screen.getByRole("tab", { name: "Layout" }));
  fireEvent.change(screen.getByLabelText("Upload background image"), {
    target: { files: [new File(["background"], "background.png", { type: "image/png" })] },
  });
  const altField = await screen.findByLabelText("Background image description");
  fireEvent.change(altField, { target: { value: "Studio backdrop" } });

  await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  expect(fetchMock).toHaveBeenCalledWith(
    "https://preview-123.convex.site/profile-media-upload",
    expect.objectContaining({
      method: "POST",
      body: expect.any(File),
      headers: {
        Authorization: "Bearer test-token",
        "Content-Type": "image/png",
        "X-Media-Revision": "3",
        "X-Media-Target": "background",
        "X-Profile-Id": "profile-1",
      },
    }),
  );

  await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await waitFor(() => expect(mutation).toHaveBeenCalled());
  expect(mutation).toHaveBeenLastCalledWith(
    expect.objectContaining({
      expectedDraftRevision: 0,
      expectedImageRevision: 3,
      expectedMediaRevision: 4,
      profileId: "profile-1",
      draft: expect.objectContaining({
        media: {
          heroHeight: 320,
          autoplay: true,
          background: {
            assetId: "media-1",
            altText: "Studio backdrop",
            positionX: 50,
            positionY: 50,
          },
          slideshow: [],
        },
      }),
    }),
  );
  const savedDraft = mutation.mock.calls.at(-1)?.[0].draft;
  expect(JSON.stringify(savedDraft)).not.toContain("image.test/media-1");
});

it("serializes live slideshow uploads and saves the latest media revision", async () => {
  useUncustomizedProfile.current = true;
  const resolveUploads: Array<(response: Response) => void> = [];
  fetchMock.mockImplementation(
    () =>
      new Promise<Response>((resolve) => {
        resolveUploads.push(resolve);
      }),
  );
  render(<ProfileEditor view="customize" />);

  fireEvent.click(screen.getByRole("tab", { name: "Layout" }));
  const slideshowInput = screen.getByLabelText("Upload slideshow images");
  fireEvent.change(slideshowInput, {
    target: { files: [new File(["first"], "first.png", { type: "image/png" })] },
  });
  await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

  fireEvent.change(slideshowInput, {
    target: { files: [new File(["second"], "second.png", { type: "image/png" })] },
  });
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Remove slideshow upload second.png" })).toBeVisible();
  fireEvent.click(screen.getByRole("tab", { name: "Theme" }));
  fireEvent.click(screen.getByLabelText("Moss"));
  expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
  fireEvent.click(screen.getByRole("tab", { name: "Layout" }));
  expect(screen.getByText("Uploading", { exact: true })).toBeVisible();
  expect(screen.getByText("Waiting", { exact: true })).toBeVisible();
  expect(fetchMock).toHaveBeenCalledOnce();
  expect((fetchMock.mock.calls[0]?.[1] as RequestInit).body).toBeInstanceOf(File);
  expect(((fetchMock.mock.calls[0]?.[1] as RequestInit).body as File).name).toBe("first.png");

  const resolveFirstUpload = resolveUploads[0];
  if (!resolveFirstUpload) throw new Error("Expected the first deferred upload request.");
  resolveFirstUpload(
    new Response(
      JSON.stringify({
        assetId: "media-1",
        url: "https://image.test/media-1",
        previewUrl: "https://image.test/media-1-preview",
        mediaRevision: 4,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ),
  );
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect((fetchMock.mock.calls[1]?.[1] as RequestInit).body).toBeInstanceOf(File);
  expect(((fetchMock.mock.calls[1]?.[1] as RequestInit).body as File).name).toBe("second.png");
  expect(fetchMock.mock.calls[1]?.[1]).toEqual(
    expect.objectContaining({
      headers: expect.objectContaining({ "X-Media-Revision": "4" }),
    }),
  );

  const resolveSecondUpload = resolveUploads[1];
  if (!resolveSecondUpload) throw new Error("Expected the second deferred upload request.");
  const saveDraftButton = screen.getByRole("button", { name: "Save draft" });
  expect(saveDraftButton).toBeDisabled();
  resolveSecondUpload(
    new Response(
      JSON.stringify({
        assetId: "media-2",
        url: "https://image.test/media-2",
        previewUrl: "https://image.test/media-2-preview",
        mediaRevision: 5,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ),
  );
  await waitFor(
    () =>
      expect(
        saveDraftButton,
        "Save draft did not re-enable after the second slideshow upload completed.",
      ).toBeEnabled(),
    { timeout: 5_000 },
  );
  expect(screen.getByText("Image 2 of 2")).toBeVisible();
  fireEvent.click(saveDraftButton);

  await waitFor(() => expect(mutation).toHaveBeenCalled());
  expect(mutation).toHaveBeenLastCalledWith(
    expect.objectContaining({
      expectedMediaRevision: 5,
      draft: expect.objectContaining({
        media: expect.objectContaining({
          slideshow: [
            expect.objectContaining({ assetId: "media-1" }),
            expect.objectContaining({ assetId: "media-2" }),
          ],
        }),
      }),
    }),
  );
});

it("keeps existing media after a failed upload", async () => {
  fetchMock.mockResolvedValueOnce(new Response("Temporary media failure", { status: 503 }));
  render(<ProfileEditor view="customize" />);

  fireEvent.click(screen.getByRole("tab", { name: "Layout" }));
  fireEvent.change(screen.getByLabelText("Upload background image"), {
    target: { files: [new File(["background"], "background.png", { type: "image/png" })] },
  });

  expect(await screen.findByRole("alert")).toHaveTextContent("Temporary media failure");
  expect(screen.getByLabelText("Background image description")).toHaveValue("Existing backdrop");
});

it("revokes a failed background preview when replacing it but keeps the active preview", async () => {
  const createObjectUrl = vi
    .spyOn(URL, "createObjectURL")
    .mockReturnValueOnce("blob:failed-background")
    .mockReturnValueOnce("blob:active-background");
  const revokeObjectUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  fetchMock
    .mockResolvedValueOnce(new Response("Temporary media failure", { status: 503 }))
    .mockImplementationOnce(() => new Promise<Response>(() => undefined));
  const { unmount } = render(<ProfileEditor view="customize" />);

  fireEvent.click(screen.getByRole("tab", { name: "Layout" }));
  const backgroundInput = screen.getByLabelText("Upload background image");
  fireEvent.change(backgroundInput, {
    target: { files: [new File(["failed"], "failed-background.png", { type: "image/png" })] },
  });
  expect(await screen.findByRole("alert")).toHaveTextContent("Temporary media failure");

  fireEvent.change(backgroundInput, {
    target: {
      files: [new File(["replacement"], "replacement-background.png", { type: "image/png" })],
    },
  });
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(createObjectUrl).toHaveBeenCalledTimes(2);
  expect(revokeObjectUrl).toHaveBeenCalledExactlyOnceWith("blob:failed-background");
  expect(revokeObjectUrl).not.toHaveBeenCalledWith("blob:active-background");

  unmount();
  expect(revokeObjectUrl).toHaveBeenCalledWith("blob:active-background");
  createObjectUrl.mockRestore();
  revokeObjectUrl.mockRestore();
});

it("passes the current media revision when publishing", async () => {
  render(<ProfileEditor />);

  fireEvent.click(screen.getByRole("button", { name: "Publish" }));

  await waitFor(() => expect(mutation).toHaveBeenCalled());
  expect(mutation).toHaveBeenLastCalledWith({
    expectedImageRevision: 3,
    expectedMediaRevision: 3,
    profileId: "profile-1",
  });
});

it("sends an explicit media null when the existing background is removed", async () => {
  render(<ProfileEditor view="customize" />);

  fireEvent.click(screen.getByRole("tab", { name: "Layout" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove background" }));
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

  await waitFor(() => expect(mutation).toHaveBeenCalled());
  expect(mutation).toHaveBeenLastCalledWith(
    expect.objectContaining({
      expectedMediaRevision: 3,
      draft: expect.objectContaining({ media: null }),
    }),
  );
});

it("disables publish while live media processing is pending", async () => {
  let resolveUpload: (response: Response) => void = () => undefined;
  fetchMock.mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        resolveUpload = resolve;
      }),
  );
  render(<ProfileEditor view="customize" />);

  fireEvent.click(screen.getByRole("tab", { name: "Layout" }));
  fireEvent.change(screen.getByLabelText("Upload background image"), {
    target: { files: [new File(["background"], "background.png", { type: "image/png" })] },
  });

  await waitFor(() => expect(screen.getByRole("button", { name: "Publish" })).toBeDisabled());
  resolveUpload(
    new Response(
      JSON.stringify({
        assetId: "media-pending",
        url: "https://image.test/media-pending",
        previewUrl: "https://image.test/media-pending-preview",
        mediaRevision: 4,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ),
  );
  const altField = await screen.findByLabelText("Background image description");
  fireEvent.change(altField, { target: { value: "Pending backdrop" } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled());
});
