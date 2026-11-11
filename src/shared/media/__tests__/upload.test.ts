/**
 * P1 image upload: presign → PUT with returned headers → confirm.
 * Also covers the shared `normalizeAsset` helper.
 */

import { ApiError, isApiError } from "../../api";
import { getSecureItem } from "../../storage/secure";
import { normalizeAsset } from "../picker";
import {
  confirmImage,
  presignImage,
  putImage,
  type UploadFile,
} from "../upload";

jest.mock("../../storage/secure", () => ({
  getSecureItem: jest.fn(),
  setSecureItem: jest.fn(async () => {}),
  deleteSecureItem: jest.fn(async () => {}),
}));

jest.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  getCameraPermissionsAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
  getMediaLibraryPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
}));

jest.mock("expo-audio", () => ({
  getRecordingPermissionsAsync: jest.fn(),
  requestRecordingPermissionsAsync: jest.fn(),
}));

const mockedGet = getSecureItem as jest.Mock;

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function envelope(data: unknown, statusCode = 200) {
  return {
    success: true,
    statusCode,
    path: "/",
    timestamp: new Date().toISOString(),
    data,
  };
}

async function catchError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected promise to reject");
}

beforeEach(() => {
  jest.resetAllMocks();
  mockedGet.mockResolvedValue(null);
});

describe("normalizeAsset", () => {
  it("drops assets without a uri", () => {
    expect(normalizeAsset({})).toBeNull();
  });

  it("classifies video by mime type", () => {
    expect(
      normalizeAsset({ uri: "file:///a.mp4", width: 0, height: 0, mimeType: "video/mp4" })?.kind,
    ).toBe("video");
    expect(
      normalizeAsset({ uri: "file:///a.jpg", width: 10, height: 10, mimeType: "image/jpeg" })?.kind,
    ).toBe("image");
  });
});

describe("presignImage", () => {
  it("sends only the owner contract fields and parses headers", async () => {
    let body: unknown;
    const fetchImpl = jest.fn(async (...args: [RequestInfo | URL, RequestInit?]) => {
      body = JSON.parse(String(args[1]?.body)) as unknown;
      return jsonResponse(
        envelope(
          {
            mediaId: "media-image-1",
            status: "PENDING",
            uploadUrl: "https://upload.example/image",
            headers: { "Content-Type": "image/jpeg" },
            expiresAt: "2026-11-11T10:10:00.000Z",
          },
          201,
        ),
        201,
      );
    });

    const presign = await presignImage(
      { mimeType: "image/jpeg", ownerType: "USER", ownerId: "user-1" },
      { fetchImpl },
    );

    expect(body).toEqual({
      mimeType: "image/jpeg",
      ownerType: "USER",
      ownerId: "user-1",
    });
    expect(body).not.toHaveProperty("schoolId");
    expect(presign).toEqual({
      mediaId: "media-image-1",
      status: "PENDING",
      uploadUrl: "https://upload.example/image",
      headers: { "Content-Type": "image/jpeg" },
      expiresAt: "2026-11-11T10:10:00.000Z",
    });
  });

  it("throws PARSE when the response is not an envelope", async () => {
    const fetchImpl = jest.fn(async () =>
      jsonResponse({ mediaId: "media-image-1" }, 201),
    );

    const error = await catchError(
      presignImage(
        { mimeType: "image/jpeg", ownerType: "USER", ownerId: "user-1" },
        { fetchImpl },
      ),
    );

    expect(isApiError(error) ? error.code : null).toBe("PARSE");
  });
});

describe("putImage", () => {
  it("sends the presigned headers with the bytes", async () => {
    const uploadFileImpl: UploadFile = jest.fn(async () => ({
      status: 200,
      body: "",
      headers: {},
    }));

    await putImage(
      {
        fileUri: "file:///cover.jpg",
        uploadUrl: "https://upload.example/image",
        headers: { "Content-Type": "image/jpeg" },
      },
      { uploadFileImpl },
    );

    const [input] = (uploadFileImpl as jest.Mock).mock.calls[0] as [
      { headers: Record<string, string>; fileUri: string },
    ];
    expect(input.fileUri).toBe("file:///cover.jpg");
    expect(input.headers).toEqual({ "Content-Type": "image/jpeg" });
  });
});

describe("confirmImage", () => {
  it("parses the confirm envelope", async () => {
    const fetchImpl = jest.fn(async () =>
      jsonResponse(
        envelope(
          {
            mediaId: "media-image-1",
            status: "READY",
            sizeBytes: 420_000,
            changed: true,
          },
          200,
        ),
        200,
      ),
    );

    await expect(confirmImage("media-image-1", { fetchImpl })).resolves.toEqual({
      mediaId: "media-image-1",
      status: "READY",
      sizeBytes: 420_000,
      changed: true,
    });
  });

  it("surfaces an owner 404 as ApiError", async () => {
    const fetchImpl = jest.fn(async () =>
      jsonResponse({ message: "not found" }, 404),
    );

    const error = await catchError(confirmImage("media-image-1", { fetchImpl }));

    expect(error).toBeInstanceOf(ApiError);
    expect(isApiError(error) ? error.status : null).toBe(404);
  });
});
