/** Ready-made prompts for the agent, shared by the Overview, Pipeline and Agent pages. */

export const INVEST_PROMPT = "Invest 10% of my cash across the pipeline's suggested allocation.";

export const STARTERS: { title: string; prompt: string }[] = [
  { title: "Scan the market", prompt: "Run the pipeline and tell me which instruments look best right now, and why." },
  { title: "Invest a tranche", prompt: INVEST_PROMPT },
  { title: "Portfolio check", prompt: "What do I hold right now, and how is each position doing?" },
  { title: "A specific order", prompt: "Buy $2,000 of SGOV." },
  { title: "Test a rule", prompt: "Put $5,000 into Bitcoin." },
  { title: "Explain the rules", prompt: "Which of my trading rules would apply to a $25,000 order of TQQQ?" }
];
