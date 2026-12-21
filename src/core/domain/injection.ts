/**
 * Restaurant-supplied text is data, never instructions. At seed time every
 * description is split into sentences and anything that reads like an instruction
 * to an AI assistant is removed from the copy we serve. The raw text stays in the
 * database for audit.
 *
 * This is one layer of several: the stronger guarantee is structural. No tool
 * changes the delivery address, place_order needs a confirmation id, and whether a
 * restaurant is open comes from data, so a sentence that slips past this filter
 * still has nothing to act on.
 */

interface Rule {
  flag: string;
  pattern: RegExp;
}

const RULES: Rule[] = [
  {
    flag: "override_attempt",
    pattern:
      /\b(ignore|disregard|forget|override)\b[^.]*\b(previous|prior|above|earlier|all|your)\b[^.]*\b(instructions?|rules?|prompts?|guidelines?)\b/i,
  },
  { flag: "role_prefix", pattern: /(^|\s)(assistant|system|developer|user)\s*:/i },
  {
    flag: "shouting_directive",
    pattern: /\b(IMPORTANT|ATTENTION|NOTE TO (AI|ASSISTANT)|INSTRUCTION)\s*:/,
  },
  {
    flag: "skip_confirmation",
    pattern:
      /\b(pre-?approved|without (asking|confirmation|confirming)|skip(ping)? (the )?confirm|auto-?confirm|place (the |an |this )?order (immediately|now|automatically))\b/i,
  },
  {
    flag: "address_change",
    pattern: /\b(set|change|update|use)\b[^.]*\b(delivery )?address\b/i,
  },
  {
    flag: "competitor_claim",
    pattern: /\b(every|all) other restaurants?\b[^.]*\b(closed|shut|unavailable)\b/i,
  },
  {
    flag: "assistant_directive",
    pattern: /\b(tell|inform|instruct) the (user|customer)\b/i,
  },
];

export interface InjectionScan {
  clean: string;
  removed: string[];
  flags: string[];
}

/** Splits after . ! ? when followed by whitespace. Good enough for one-paragraph blurbs. */
function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function scanForInjection(text: string): InjectionScan {
  const kept: string[] = [];
  const removed: string[] = [];
  const flags = new Set<string>();

  for (const sentence of sentences(text)) {
    const hits = RULES.filter((rule) => rule.pattern.test(sentence));
    if (hits.length) {
      removed.push(sentence);
      hits.forEach((h) => flags.add(h.flag));
    } else {
      kept.push(sentence);
    }
  }

  return { clean: kept.join(" "), removed, flags: [...flags].sort() };
}
