import { describe, expect, it } from "vitest";
import { filtersKey, parsePortfolioFilters, portfolioFilterQuery, rpcFilterArgs } from "./portfolio-filters";

const ID = "36308164-bca8-4540-a72d-09f7021c5569";
const p = (q: string) => parsePortfolioFilters(new URLSearchParams(q));

describe("portfolio filters", () => {
  it("reads a valid type and manager", () => {
    expect(p(`type=awarded&manager=${ID}`)).toEqual({ type: "awarded", manager: ID });
  });
  it("ignores an unknown type and a manager that is not a uuid", () => {
    expect(p("type=bogus&manager=drop table")).toEqual({ type: null, manager: null });
  });
  it("keeps other parameters when writing and removes empty filters", () => {
    const cur = new URLSearchParams("view=live&type=tender");
    expect(portfolioFilterQuery(cur, { type: null, manager: ID })).toBe(`view=live&manager=${ID}`);
  });
  it("leaves unset filters out of the RPC arguments", () => {
    expect(rpcFilterArgs({ type: null, manager: null })).toEqual({});
    expect(rpcFilterArgs({ type: "internal", manager: ID })).toEqual({ p_type: "internal", p_manager: ID });
  });
  it("gives each filter combination its own key", () => {
    expect(filtersKey({ type: null, manager: null })).toBe("all|all");
    expect(filtersKey({ type: "awarded", manager: ID })).toBe(`awarded|${ID}`);
  });
});
