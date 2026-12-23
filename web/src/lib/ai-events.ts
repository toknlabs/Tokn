/**
 * What happened in AI, for the "meanwhile" screen of /2026: the model
 * launches and the moments people talked about, set against a person's own
 * year.
 *
 * Hand-kept, because no feed says which launches mattered. Every entry has a
 * date checked against the lab's own release notes or a news report, and that
 * page is its `source`, which the screen links to. Add one only with a source.
 * Notes are a single plain sentence of fact.
 *
 * `models` ties a launch to usage. Each entry is an id prefix in the form
 * `matchModel` compares: lower case, vendor prefix and date suffix gone, dots
 * turned into hyphens. A prefix matches the id itself or the id plus more
 * words (`gpt-5-6` matches `gpt-5-6-sol`), never the id plus another version
 * number (`claude-opus-5` does not match `claude-opus-5-5`).
 */

export type AiEventKind = "model" | "app" | "moment";

export interface AiEvent {
  day: string;
  kind: AiEventKind;
  /** A key of PROVIDERS, or "other". */
  lab: string;
  title: string;
  note: string;
  models?: string[];
  source: string;
}

const ANTHROPIC_NOTES = "https://platform.claude.com/docs/en/release-notes/api";

export const AI_EVENTS: Record<number, AiEvent[]> = {
  2026: [
    {
      day: "2026-01-12",
      kind: "app",
      lab: "anthropic",
      title: "Claude Cowork",
      note: "Anthropic's agent for everyday work beyond code.",
      source:
        "https://www.deeplearning.ai/the-batch/claude-cowork-plugins-trigger-a-saas-stock-selloff-but-partnerships-lead-to-slight-rebound",
    },
    {
      day: "2026-01-27",
      kind: "model",
      lab: "moonshotai",
      title: "Kimi K2.5",
      note: "Moonshot's open-weight model, built to run swarms of agents.",
      models: ["kimi-k2-5"],
      source: "https://siliconangle.com/2026/01/27/moonshot-ai-releases-open-source-kimi-k2-5-model-1t-parameters/",
    },
    {
      day: "2026-01-30",
      kind: "app",
      lab: "other",
      title: "OpenClaw and Moltbook",
      note: "Clawdbot, renamed OpenClaw, passes 100,000 GitHub stars, and its agents get a social network of their own.",
      source: "https://techcrunch.com/2026/01/30/openclaws-ai-assistants-are-now-building-their-own-social-network",
    },
    {
      day: "2026-02-04",
      kind: "moment",
      lab: "other",
      title: "The SaaSpocalypse",
      note: "Software stocks slide after Anthropic adds industry plugins to Cowork.",
      source: "https://www.bloomberg.com/opinion/articles/2026-02-04/wall-street-s-doom-mongering-on-software-is-bizarre",
    },
    {
      day: "2026-02-05",
      kind: "model",
      lab: "anthropic",
      title: "Claude Opus 4.6",
      note: "Adaptive thinking, plus a 1M-token context in beta.",
      models: ["claude-opus-4-6"],
      source: ANTHROPIC_NOTES,
    },
    {
      day: "2026-02-17",
      kind: "model",
      lab: "anthropic",
      title: "Claude Sonnet 4.6",
      note: "Better agentic search on fewer tokens.",
      models: ["claude-sonnet-4-6"],
      source: ANTHROPIC_NOTES,
    },
    {
      day: "2026-02-19",
      kind: "model",
      lab: "google",
      title: "Gemini 3.1 Pro",
      note: "The first point-one release in the Gemini line, pitched on reasoning.",
      models: ["gemini-3-1-pro"],
      source: "https://www.theregister.com/2026/02/19/google_germinates_gemini_31_pro/",
    },
    {
      day: "2026-03-05",
      kind: "model",
      lab: "openai",
      title: "GPT-5.4",
      note: "OpenAI's reply to Gemini 3.1 Pro, two weeks later.",
      models: ["gpt-5-4"],
      source: "https://partnerawesome.github.io/ai-model-tracker/",
    },
    {
      day: "2026-03-13",
      kind: "moment",
      lab: "other",
      title: "Fruit Love Island",
      note: "An AI-made dating show takes over TikTok.",
      source: "https://en.wikipedia.org/wiki/Fruit_Love_Island",
    },
    {
      day: "2026-03-24",
      kind: "moment",
      lab: "openai",
      title: "Sora app shut down",
      note: "OpenAI closes its viral AI video app, citing compute costs.",
      source:
        "https://npr.org/2026/03/25/g-s1-115055/openai-pulls-the-plug-on-sora-the-viral-ai-video-app-that-sparked-deepfake-concerns",
    },
    {
      day: "2026-04-16",
      kind: "model",
      lab: "anthropic",
      title: "Claude Opus 4.7",
      note: "A new tokenizer and sharper image input, at Opus 4.6's price.",
      models: ["claude-opus-4-7"],
      source: ANTHROPIC_NOTES,
    },
    {
      day: "2026-04-23",
      kind: "model",
      lab: "openai",
      title: "GPT-5.5",
      note: "OpenAI's first fully retrained base model since GPT-4.5.",
      models: ["gpt-5-5"],
      source: "https://thenextweb.com/news/openai-gpt-5-5-launch-enterprise",
    },
    {
      day: "2026-04-24",
      kind: "model",
      lab: "deepseek",
      title: "DeepSeek V4",
      note: "Pro and Flash, open under MIT, a year after R1.",
      models: ["deepseek-v4"],
      source: "https://thenextweb.com/news/deepseek-v4-pro-flash-launch-open-source",
    },
    {
      day: "2026-05-19",
      kind: "model",
      lab: "google",
      title: "Gemini 3.5 Flash",
      note: "Unveiled at Google I/O as the Gemini app's new default.",
      models: ["gemini-3-5-flash"],
      source: "https://thenextweb.com/news/google-gemini-3-5-flash-agentic-ai-coding-io-2026",
    },
    {
      day: "2026-05-28",
      kind: "model",
      lab: "anthropic",
      title: "Claude Opus 4.8",
      note: "Anthropic's most capable model yet, with a 1M-token context.",
      models: ["claude-opus-4-8"],
      source: ANTHROPIC_NOTES,
    },
    {
      day: "2026-06-09",
      kind: "model",
      lab: "anthropic",
      title: "Claude Fable 5",
      note: "A new top line, with Mythos 5 for Project Glasswing partners.",
      models: ["claude-fable-5"],
      source: ANTHROPIC_NOTES,
    },
    {
      day: "2026-06-30",
      kind: "model",
      lab: "anthropic",
      title: "Claude Sonnet 5",
      note: "The next Sonnet, at an introductory $2 / $10 per million tokens.",
      models: ["claude-sonnet-5"],
      source: ANTHROPIC_NOTES,
    },
    {
      day: "2026-07-08",
      kind: "model",
      lab: "xai",
      title: "Grok 4.5",
      note: "SpaceXAI's model for coding and agent work.",
      models: ["grok-4-5"],
      source: "https://techcrunch.com/2026/07/08/spacexai-releases-grok-4-5-which-elon-describes-as-an-opus-class-model/",
    },
    {
      day: "2026-07-09",
      kind: "model",
      lab: "openai",
      title: "GPT-5.6 Sol, Terra and Luna",
      note: "Three tiers at once, after a preview reviewed by the US government.",
      models: ["gpt-5-6"],
      source: "https://axios.com/2026/07/09/ai-openai-gpt-release",
    },
    {
      day: "2026-07-24",
      kind: "model",
      lab: "anthropic",
      title: "Claude Opus 5",
      note: "Pitched as a step change over Opus 4.8.",
      models: ["claude-opus-5"],
      source: ANTHROPIC_NOTES,
    },
    {
      day: "2026-08-12",
      kind: "model",
      lab: "xai",
      title: "Grok 4.6",
      note: "Built on Grok 4.5 for long-running agents.",
      models: ["grok-4-6"],
      source: "https://x.ai/news/grok-4-6",
    },
    {
      day: "2026-09-01",
      kind: "model",
      lab: "anthropic",
      title: "Claude Fable 5.1",
      note: "Fable 5's successor, with cache reads cut to $0.25 per million tokens.",
      models: ["claude-fable-5-1"],
      source: ANTHROPIC_NOTES,
    },
    {
      day: "2026-09-03",
      kind: "model",
      lab: "openai",
      title: "GPT-6 Astra",
      note: 'OpenAI greeted it with "Welcome to the AGI era."',
      models: ["gpt-6-astra"],
      source: "https://axios.com/2026/09/03/openai-astra-gpt-6-agi-brockman",
    },
    {
      day: "2026-09-22",
      kind: "model",
      lab: "anthropic",
      title: "Claude Opus 5.5",
      note: "1M tokens of context by default, priced under Opus 5.",
      models: ["claude-opus-5-5"],
      source: ANTHROPIC_NOTES,
    },
    {
      day: "2026-09-28",
      kind: "model",
      lab: "anthropic",
      title: "Claude Sonnet 5.5",
      note: "The next Sonnet, six days after Opus 5.5.",
      models: ["claude-sonnet-5-5"],
      source: ANTHROPIC_NOTES,
    },
    {
      day: "2026-09-29",
      kind: "model",
      lab: "openai",
      title: "GPT-6.1 Sol",
      note: "Launched at DevDay, a week after GPT-6 Sol.",
      models: ["gpt-6-1-sol"],
      source: "https://thenewstack.io/openai-gpt-6-1-sol/",
    },
    {
      day: "2026-10-07",
      kind: "model",
      lab: "anthropic",
      title: "Claude Haiku 5.5",
      note: "A Haiku with a 1M-token context, for fast, high-volume work.",
      models: ["claude-haiku-5-5"],
      source: ANTHROPIC_NOTES,
    },
    {
      day: "2026-10-13",
      kind: "model",
      lab: "google",
      title: "Gemini 4 Argon",
      note: "Google's new flagship, after months of delays.",
      models: ["gemini-4-argon"],
      source:
        "https://money.usnews.com/investing/news/articles/2026-10-13/google-launches-flagship-ai-model-gemini-4-argon-for-developers-businesses",
    },
    {
      day: "2026-11-09",
      kind: "model",
      lab: "anthropic",
      title: "Claude Fable 5.2",
      note: "With Mythos 5.2 for verified organisations.",
      models: ["claude-fable-5-2"],
      source: ANTHROPIC_NOTES,
    },
    {
      day: "2026-11-17",
      kind: "model",
      lab: "openai",
      title: "GPT-6.2 Astra and Sol",
      note: "Eight days after Fable 5.2, with Astra's API price cut by a fifth.",
      models: ["gpt-6-2"],
      source:
        "https://9to5google.com/2026/11/17/openai-releases-gpt-6-2-astra-and-sol-for-complex-projects-a-week-after-claude-5-2/",
    },
    {
      day: "2026-11-19",
      kind: "moment",
      lab: "anthropic",
      title: "Anthropic goes public",
      note: "The largest IPO on record: $81.3B raised at $83 a share.",
      source: "https://www.aljazeera.com/economy/2026/11/19/anthropic-starts-trading-in-the-us-after-blockbuster-ipo",
    },
    {
      day: "2026-12-11",
      kind: "model",
      lab: "openai",
      title: "GPT-6.3 Astra",
      note: "Native audio and video, and a mode that keeps working for up to a day.",
      models: ["gpt-6-3"],
      source: "https://siliconangle.com/2026/12/11/openai-launches-flagship-gpt-6-3-model-with-efficiency-video-processing-improvements/",
    },
    {
      day: "2026-12-15",
      kind: "app",
      lab: "openai",
      title: "Skydive",
      note: "Run your Mac by voice from the ChatGPT app.",
      source: "https://www.aljazeera.com/economy/2026/12/15/openai-launches-ai-interface-for-controlling-computer-by-voice",
    },
  ],
};

/** A model id in the form the `models` prefixes are written in. */
export function matchKey(model: string): string {
  let id = model.trim().toLowerCase();
  id = id.replace(/^(us|eu|apac|global|ca|sa|apne|usgov)\./, "").replace(/^anthropic\./, "");
  id = id.slice(id.lastIndexOf("/") + 1);
  // Bedrock's revision suffix. Only on Claude ids: `deepseek-v4` is a version.
  if (id.startsWith("claude-")) id = id.replace(/-v\d+(?::\d+)?$/, "");
  const at = id.indexOf("@");
  if (at !== -1) id = id.slice(0, at);
  id = id.replace(/\[.*\]$/, "").replace(/-(?:\d{8}|\d{4}-\d{2}-\d{2})$/, "");
  return id.replace(/\./g, "-");
}

/** Whether `model` is one of the models `event` launched. */
export function matchModel(event: AiEvent, model: string): boolean {
  if (!event.models) return false;
  const key = matchKey(model);
  return event.models.some((prefix) => {
    if (key === prefix) return true;
    if (!key.startsWith(`${prefix}-`)) return false;
    // `claude-opus-5-5` is not `claude-opus-5`: a bare number next is another version.
    const next = key.slice(prefix.length + 1).split("-")[0]!;
    return !/^\d+$/.test(next);
  });
}
