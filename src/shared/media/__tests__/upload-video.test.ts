/**
 * P1 direct-to-Stream PUT: presigned headers only (never Bearer), progress
 * forwarding, a single attempt, and status/abort mapping.
 */

import * as FileSystem from "expo-file-system";

import { ApiError, isApiError } from "../../api";
import { putToUploadUrl, type UploadFile } from "../upload";

jest.mock("expo-file-system", () => {
  const upload = jest.fn(async () => ({
    status: 200,
    body: "",
    headers: {},
  }));
  return {
    UploadType: { BINARY_CONTENT: "BINARY_CONTENT" },
    __upload: upload,
    File: class {
      uri: string;

      upload = upload;

      constructor(uri: string) {
        this.uri = uri;
      }
    },
  };
});

const expoUpload = (
  FileSystem as unknown as { __upload: jest.Mock }
).__upload;

jest.mock("../../storage/secure", () => ({
  getSecureItem: jest.fn(async () => null),
  setSecureItem: jest.fn(async () => {}),
  deleteSecureItem: jest.fn(async () => {}),
}));

async function catchError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected promise to reject");
}

const successUpload: UploadFile = async () => ({
  status: 200,
  body: "",
  headers: {},
});

beforeEach(() => {
  expoUpload.mockClear();
});

describe("putToUploadUrl", () => {
  it("uses expo-file-system File.upload with PUT binary and presigned headers", async () => {
    await putToUploadUrl({
      fileUri: "file:///export.mp4",
      uploadUrl: "https://upload.example/video",
      headers: {
        "Content-Type": "video/mp4",
        Authorization: "Bearer should-not-leak",
      },
      onProgress: jest.fn(),
    });

    expect(expoUpload).toHaveBeenCalledTimes(1);
    const [url, options] = expoUpload.mock.calls[0] as [
      string,
      {
        httpMethod: string;
        uploadType: string;
        headers: Record<string, string>;
        sessionType: string;
        onProgress?: unknown;
      },
    ];
    expect(url).toBe("https://upload.example/video");
    expect(options.httpMethod).toBe("PUT");
    expect(options.uploadType).toBe("BINARY_CONTENT");
    expect(options.sessionType).toBe("foreground");
    expect(options.headers).toEqual({ "Content-Type": "video/mp4" });
    expect(options.onProgress).toEqual(expect.any(Function));
  });

  it("returns the upload result when the PUT succeeds", async () => {
    const result = await putToUploadUrl(
      {
        fileUri: "file:///export.mp4",
        uploadUrl: "https://upload.example/video",
      },
      { uploadFileImpl: successUpload },
    );

    expect(result.status).toBe(200);
  });

  it("forwards presigned headers + progress and strips Authorization", async () => {
    const onProgress = jest.fn();
    const uploadFileImpl = jest.fn(async (input) => {
      input.onProgress?.({ bytesSent: 25, totalBytes: 100 });
      return { status: 200, body: "", headers: {} };
    });

    await putToUploadUrl(
      {
        fileUri: "file:///export.mp4",
        uploadUrl: "https://upload.example/video",
        headers: {
          "Content-Type": "video/mp4",
          Authorization: "Bearer should-not-leak",
        },
        onProgress,
      },
      { uploadFileImpl },
    );

    const [input] = uploadFileImpl.mock.calls[0] as [
      {
        headers: Record<string, string>;
        onProgress?: (progress: { bytesSent: number; totalBytes: number }) => void;
      },
    ];
    expect(input.headers).toEqual({ "Content-Type": "video/mp4" });
    expect(input.headers).not.toHaveProperty("Authorization");
    expect(onProgress).toHaveBeenCalledWith({ bytesSent: 25, totalBytes: 100 });
  });

  it("does not auto-retry a network failure", async () => {
    const uploadFileImpl = jest.fn(async () => {
      throw new Error("down");
    });

    const error = await catchError(
      putToUploadUrl(
        { fileUri: "file:///export.mp4", uploadUrl: "https://upload.example/video" },
        { uploadFileImpl },
      ),
    );

    expect(isApiError(error)).toBe(true);
    if (!isApiError(error)) return;
    expect(error.code).toBe("NETWORK");
    expect(uploadFileImpl).toHaveBeenCalledTimes(1);
  });

  it("surfaces a non-2xx PUT status as ApiError HTTP", async () => {
    const error = await catchError(
      putToUploadUrl(
        { fileUri: "file:///export.mp4", uploadUrl: "https://upload.example/video" },
        {
          uploadFileImpl: async () => ({ status: 403, body: "", headers: {} }),
        },
      ),
    );

    expect(error).toBeInstanceOf(ApiError);
    expect(isApiError(error) ? error.status : null).toBe(403);
    expect(isApiError(error) ? error.code : null).toBe("HTTP");
  });

  it("maps an AbortError to ABORTED", async () => {
    const uploadFileImpl = jest.fn(async () => {
      const abort = new Error("Aborted");
      abort.name = "AbortError";
      throw abort;
    });

    const error = await catchError(
      putToUploadUrl(
        { fileUri: "file:///export.mp4", uploadUrl: "https://upload.example/video" },
        { uploadFileImpl },
      ),
    );

    expect(isApiError(error) ? error.code : null).toBe("ABORTED");
  });
});
