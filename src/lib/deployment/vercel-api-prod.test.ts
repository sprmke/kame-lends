import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { execFileSync } from "node:child_process";

vi.mock("node:child_process", () => ({ execFileSync: vi.fn() }));
const sha = "a".repeat(40);
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VERCEL_TOKEN", "test-token");
  vi.stubEnv("VERCEL_ORG_ID", "test-team");
  vi.stubEnv("VERCEL_PROJECT_ID", "test-project");
  vi.mocked(execFileSync).mockImplementation((_command, args) => {
    const command = (args as string[]).join(" ");
    if (command === "rev-parse --show-toplevel") return process.cwd();
    if (command === "log -1 --format=%s") return "Approved brand release";
    if (command === "fetch origin main") return "";
    if (command === "ls-files -z") return Buffer.from("package.json\0");
    return sha;
  });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    // Reproduce the exhausted upload quota; deployment creation is still available.
    if (String(input).includes("/v2/files")) {
      return new Response(
        JSON.stringify({
          error: { code: "rate_limited", message: "Upload quota exhausted" },
        }),
        { status: 429 },
      );
    }
    return new Response(
      JSON.stringify({
        id: "test-deployment",
        readyState: "READY",
        url: "test.example.com",
      }),
      { status: 200 },
    );
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("deploys the exact checked commit without using the exhausted file-upload API", async () => {
  await import("../../../scripts/deploy/vercel-api-prod.mjs");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, request] = fetchMock.mock.calls[0];
  expect(String(url)).toContain("/v13/deployments?");
  const body = JSON.parse(String(request?.body));
  expect(body.target).toBe("production");
  expect(body.project).toBe("test-project");
  expect(body.gitSource).toEqual({
    type: "github",
    repoId: 1078267419,
    ref: sha,
    sha,
  });
  expect(body.meta.githubCommitRef).toBe(sha);
  expect(body.files).toBeUndefined();
});

test("keeps deployment API failures visible", async () => {
  fetchMock.mockResolvedValue(
    new Response(
      JSON.stringify({
        error: { code: "forbidden", message: "Project access denied" },
      }),
      { status: 403 },
    ),
  );
  await expect(
    import("../../../scripts/deploy/vercel-api-prod.mjs"),
  ).rejects.toThrow("failed (403)");
});

test("does not create a deployment when main has advanced past the checked commit", async () => {
  vi.mocked(execFileSync).mockImplementation((_command, args) => {
    const command = (args as string[]).join(" ");
    if (command === "rev-parse --show-toplevel") return process.cwd();
    if (command === "rev-parse FETCH_HEAD") return "b".repeat(40);
    if (command === "ls-files -z") return Buffer.from("package.json\0");
    return sha;
  });
  vi.spyOn(process, "exit").mockImplementation(() => {
    throw new Error("Skipped stale checkout");
  });
  await expect(
    import("../../../scripts/deploy/vercel-api-prod.mjs"),
  ).rejects.toThrow("Skipped stale checkout");
  expect(fetchMock).not.toHaveBeenCalled();
});
