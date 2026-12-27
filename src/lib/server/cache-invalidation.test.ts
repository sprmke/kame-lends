import { afterEach, describe, expect, it, vi } from "vitest";
import {
  invalidateLoanData,
  invalidateInvestorData,
  invalidateWitnessData,
} from "./cache-invalidation";
import { bumpCacheEpoch } from "./cache-epoch";
import {
  memoryCacheClear,
  memoryCacheGet,
  memoryCacheSet,
} from "./memory-cache";

vi.mock("./cache-epoch", () => ({
  bumpCacheEpoch: vi.fn().mockResolvedValue(undefined),
}));

describe("cache-invalidation", () => {
  afterEach(() => {
    memoryCacheClear();
    vi.mocked(bumpCacheEpoch).mockClear();
  });

  it("clears loans and dashboard when loans change", () => {
    memoryCacheSet("loans:u1", ["a"]);
    memoryCacheSet("dashboard:u1", { n: 1 });
    memoryCacheSet("investors:u1:simple", ["i"]);
    invalidateLoanData();
    expect(memoryCacheGet("loans:u1")).toBeUndefined();
    expect(memoryCacheGet("dashboard:u1")).toBeUndefined();
    expect(memoryCacheGet("investors:u1:simple")).toEqual(["i"]);
    expect(bumpCacheEpoch).toHaveBeenCalledExactlyOnceWith("loans");
  });

  it("clears related lists when investors change", () => {
    memoryCacheSet("investors:u1:full", ["i"]);
    memoryCacheSet("loans:u1", ["a"]);
    memoryCacheSet("debts:u1:all", ["d"]);
    invalidateInvestorData();
    expect(memoryCacheGet("investors:u1:full")).toBeUndefined();
    expect(memoryCacheGet("loans:u1")).toBeUndefined();
    expect(memoryCacheGet("debts:u1:all")).toBeUndefined();
    expect(bumpCacheEpoch).toHaveBeenCalledWith("loans");
    expect(bumpCacheEpoch).toHaveBeenCalledWith("investors");
  });

  it("clears loan lists when witnesses change", () => {
    memoryCacheSet("witnesses:u1:list", ["w"]);
    memoryCacheSet("loans:u1", ["a"]);
    memoryCacheSet("dashboard:u1", { n: 1 });
    invalidateWitnessData();
    expect(memoryCacheGet("witnesses:u1:list")).toBeUndefined();
    expect(memoryCacheGet("loans:u1")).toBeUndefined();
    expect(memoryCacheGet("dashboard:u1")).toBeUndefined();
    expect(bumpCacheEpoch).toHaveBeenCalledWith("loans");
    expect(bumpCacheEpoch).toHaveBeenCalledWith("witnesses");
  });
});
