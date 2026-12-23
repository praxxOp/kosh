import { CoinsIcon, ScaleIcon, ScanSearchIcon, WalletIcon, type LucideIcon } from "lucide-react";

/** Ready-made prompts for the agent, shared by the Agent, Overview and Pipeline pages. */

export const INVEST_PROMPT = "Invest 10% of my cash across the pipeline's suggested allocation.";

/** The main jobs, shown as cards on the agent's first screen. */
export const STARTERS: { id: "scan" | "invest" | "portfolio" | "rules"; title: string; blurb: string; prompt: string; icon: LucideIcon; tone: string }[] = [
  {
    id: "scan",
    title: "Scan the market",
    blurb: "Run the pipeline and rank what looks best",
    prompt: "Run the pipeline and tell me which instruments look best right now, and why.",
    icon: ScanSearchIcon,
    tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400"
  },
  {
    id: "invest",
    title: "Invest a tranche",
    blurb: "Put 10% of cash into the suggested split",
    prompt: INVEST_PROMPT,
    icon: CoinsIcon,
    tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
  },
  {
    id: "portfolio",
    title: "Portfolio check",
    blurb: "What you hold and how each position is doing",
    prompt: "What do I hold right now, and how is each position doing?",
    icon: WalletIcon,
    tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400"
  },
  {
    id: "rules",
    title: "Explain my rules",
    blurb: "What the agent may and may not trade",
    prompt: "Summarise my trading rules: what can you buy, how much, and what is off limits?",
    icon: ScaleIcon,
    tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400"
  }
];

/** One-line examples on the agent's first screen. */
export const EXAMPLES = ["Buy $2,000 of SGOV", "Put $5,000 into Bitcoin", "Would a $25,000 TQQQ order pass my rules?"];
