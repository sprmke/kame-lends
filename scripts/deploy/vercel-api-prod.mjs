#!/usr/bin/env node
/**
 * Production deploy for GitHub Actions.
 *
 * `vercel pull` / `vercel deploy` call the team endpoint before the project
 * endpoint. A project token can read this project and still get 403 on the
 * team, which the CLI reports as "Could not retrieve Project Settings".
 * Deploy the checked GitHub commit through the project API instead.
 * Git sources avoid the per-file upload quota and preserve immutable source.
 */
import { execFileSync } from "node:child_process";

const token = process.env.VERCEL_TOKEN;
const orgId = process.env.VERCEL_ORG_ID;
const projectId = process.env.VERCEL_PROJECT_ID;

if (!token || !orgId || !projectId) {
  console.error(
    "VERCEL_TOKEN, VERCEL_ORG_ID, and VERCEL_PROJECT_ID are required.",
  );
  process.exit(1);
}

const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
  encoding: "utf8",
}).trim();
const sha = execFileSync("git", ["rev-parse", "HEAD"], {
  cwd: root,
  encoding: "utf8",
}).trim();

function skipIfMainMovedOn() {
  let tip;
  try {
    execFileSync("git", ["fetch", "origin", "main"], {
      cwd: root,
      stdio: "pipe",
    });
    tip = execFileSync("git", ["rev-parse", "FETCH_HEAD"], {
      cwd: root,
      encoding: "utf8",
    }).trim();
  } catch (error) {
    console.warn(
      `Could not read origin/main (${error instanceof Error ? error.message : error}). Deploying this checkout.`,
    );
    return;
  }
  if (tip === sha) return;
  console.log(
    `Skip production promote. origin/main is ${tip.slice(0, 7)}; this job is ${sha.slice(0, 7)}.`,
  );
  process.exit(0);
}
const message = execFileSync("git", ["log", "-1", "--format=%s"], {
  cwd: root,
  encoding: "utf8",
}).trim();
const api = "https://api.vercel.com";

/**
 * @param {string} pathname
 * @param {RequestInit} [options]
 */
async function vercel(pathname, options = {}) {
  const { method = "GET", body, headers } = options;
  const response = await fetch(`${api}${pathname}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...headers,
    },
    body,
  });
  const text = await response.text();
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }
  if (!response.ok) {
    const error = payload?.error;
    const detail =
      (error && `${error.code || ""} ${error.message || ""}`.trim()) ||
      (typeof payload === "string"
        ? payload.slice(0, 400)
        : JSON.stringify(payload));
    throw new Error(
      `${method} ${pathname} failed (${response.status}): ${detail}`,
    );
  }
  return payload;
}

skipIfMainMovedOn();
console.log("→ create production deployment");
const deployment = await vercel(
  `/v13/deployments?teamId=${encodeURIComponent(orgId)}&forceNew=1`,
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "pawn-tracker",
      project: projectId,
      target: "production",
      // Use the immutable SHA as the source ref. Automatic main Git pushes
      // remain skipped by vercel-ignore-git-production-build.sh; this request
      // is issued only by CD after its quality and migration jobs have passed.
      gitSource: { type: "github", repoId: 1078267419, ref: sha, sha },
      meta: {
        githubCommitSha: sha,
        githubCommitRef: sha,
        releaseBranch: "main",
        githubCommitOrg: "sprmke",
        githubCommitRepo: "kame-lends",
        githubCommitMessage: message,
      },
    }),
  },
);

const id = deployment.id || deployment.deploymentId;
if (!id) {
  throw new Error("Deployment response did not include an id.");
}
console.log(`  ${id} ${deployment.url || ""}`.trim());

const deadline = Date.now() + 15 * 60 * 1000;
let ready = deployment;
while (Date.now() < deadline) {
  const state = ready.readyState || ready.status;
  if (state === "READY") break;
  if (state === "ERROR" || state === "CANCELED") {
    throw new Error(
      `Deployment ${id} ${state}: ${ready.errorMessage || ready.error?.message || "no message"}`,
    );
  }
  await new Promise((resolve) => setTimeout(resolve, 5000));
  ready = await vercel(
    `/v13/deployments/${encodeURIComponent(id)}?teamId=${encodeURIComponent(orgId)}`,
  );
  console.log(`  ${ready.readyState || ready.status}`);
}

if ((ready.readyState || ready.status) !== "READY") {
  throw new Error(`Deployment ${id} did not become ready.`);
}

console.log(`✓ Production deploy ready: https://${ready.url}`);
