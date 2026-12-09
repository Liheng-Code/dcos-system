import { createClient } from "@/lib/supabase/client";
import { rpcFilterArgs, type PortfolioFilters } from "@/lib/portfolio-filters";

// Company money summary for the All Projects dashboard: portfolio_money RPC (security invoker). Figures are per
// currency and never converted. `allowed` is false when the caller may not view QS claims on any project.
export interface MoneyMonth {
  month: string; // YYYY-MM
  received: number;
  cost: number;
}

export interface MoneyCurrency {
  currency: string;
  projects: number;
  contract_value: number;
  certified: number;
  paid: number;
  cost_booked: number;
  committed: number;
  monthly: MoneyMonth[];
}

export interface PortfolioMoney {
  allowed: boolean;
  projects: number;
  by_currency: MoneyCurrency[];
}

export async function getPortfolioMoney(months = 6, filters: PortfolioFilters = { type: null, manager: null }): Promise<PortfolioMoney> {
  const { data, error } = await createClient().rpc("portfolio_money" as never, { p_months: months, ...rpcFilterArgs(filters) } as never);
  if (error) throw new Error(error.message);
  return data as unknown as PortfolioMoney;
}

export const moneyCompact = (v: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(v);
