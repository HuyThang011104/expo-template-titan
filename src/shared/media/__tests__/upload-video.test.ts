/**
 * VC4.1 video upload: metadata fields, 10-minute timeout path, and the
 * deliberate single attempt (a 100 MB file must not auto-resend).
 *
 * `client` is mocked so the test never pulls the auth/session module chain;
 * that module is covered by the shared upload test.
 */

import type { PickedMedia } from "../picker";
import { uploadVideoMedia } from "../upload";

const mockPost = jest.fn();

jest.mock("../../api/client", () => ({
  client: {
    post: (...args: unknown[]) => mockPost(...args),
  },
}));

const asset: PickedMedia = {
  uri: "file:///data/export.mp4",
  width: 1080,
  height: 1920,
  kind: "video",
  mimeType: "video/mp4",
};

const metadata = {
  durationMs: 37_000,
  width: 1080,
  height: 1920,
  mimeType: "video/mp4",
  hasAudio: true,
};

async function catchError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected promise to reject");
}

describe("uploadVideoMedia", () => {
  beforeEach(() => {
    mockPost.mockReset();
  });

  it("posts to the video endpoint and parses the echoed metadata", async () => {
    mockPost.mockResolvedValue({
      mediaId: "med_video_1",
      url: "https://cdn.example/video/1.mp4",
      kind: "video",
      durationMs: 37_000,
      width: 1080,
      height: 1920,
      mimeType: "video/mp4",
      hasAudio: true,
      sizeBytes: 42_000_000,
    });

    const uploaded = await uploadVideoMedia(asset, metadata, {
      fetchImpl: jest.fn(),
    });

    expect(uploaded).toEqual({
      mediaId: "med_video_1",
      url: "https://cdn.example/video/1.mp4",
      kind: "video",
      durationMs: 37_000,
      width: 1080,
      height: 1920,
      mimeType: "video/mp4",
      hasAudio: true,
      sizeBytes: 42_000_000,
    });

    const [path, form, options] = mockPost.mock.calls[0] as [
      string,
      FormData,
      { timeoutMs: number },
    ];
    expect(path).toBe("/uploads?kind=video");
    expect(form).toBeInstanceOf(FormData);
    expect(options.timeoutMs).toBe(600_000);
  });

  it("falls back to request metadata when the server omits fields", async () => {
    mockPost.mockResolvedValue({
      mediaId: "med_video_2",
      url: "https://cdn.example/video/2.mp4",
      kind: "video",
    });

    const uploaded = await uploadVideoMedia(asset, metadata, {
      fetchImpl: jest.fn(),
    });

    expect(uploaded.durationMs).toBe(37_000);
    expect(uploaded.width).toBe(1080);
    expect(uploaded.height).toBe(1920);
    expect(uploaded.mimeType).toBe("video/mp4");
    expect(uploaded.hasAudio).toBe(true);
  });

  it("does not auto-retry network failures", async () => {
    mockPost.mockRejectedValue(new Error("down"));

    const error = await catchError(
      uploadVideoMedia(asset, metadata, { fetchImpl: jest.fn() }),
    );

    expect(error).toBeInstanceOf(Error);
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it("surfaces a PARSE error for an invalid response", async () => {
    mockPost.mockResolvedValue({ ok: true });

    const error = await catchError(
      uploadVideoMedia(asset, metadata, { fetchImpl: jest.fn() }),
    );

    expect(error).toMatchObject({ code: "PARSE" });
  });
});
