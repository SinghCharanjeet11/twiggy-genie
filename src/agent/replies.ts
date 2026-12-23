/**
 * Reading short replies without a model. "Is this a yes?" has a right answer, and a
 * wrong one spends the user's money, so it is decided here and tested, not prompted.
 */

export type Reply = "yes" | "no" | "other";

/** Lowercase, punctuation and emoji out, letters of any script kept ("हाँ" stays "हाँ"). */
export function words(text: string): string[] {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[’']/g, "")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
}

const set = (list: string) => new Set(list.split(/\s+/));

/** Any one of these makes the reply a yes, provided every other word is known filler. */
const YES = set(
  `yes yess yep yup yeah yea ya ok okay okk sure confirm confirmed place correct absolutely definitely proceed
   haan han haa haanji hanji ji bilkul pakka kardo krdo kardijiye mangwado mangado bhejdo
   हाँ हां हा जी बिल्कुल पक्का कन्फर्म`,
);
const YES_PHRASES = [
  "go ahead",
  "do it",
  "go for it",
  "looks good",
  "sounds good",
  "order it",
  "order this",
  "order now",
  "theek hai",
  "thik hai",
  "kar do",
  "kar dijiye",
  "kr do",
  "mangwa do",
  "manga do",
  "bhej do",
  "laga do",
  "ठीक है",
  "कर दो",
  "मंगवा दो",
];
const YES_FILLER = set(
  `please pls plz the my this that it order for me now thanks thank you yaar bhai sir and so all everything
   go ahead do looks sounds good great perfect fine theek thik hai kar kr dijiye mangwa manga bhej laga chalo
   ऑर्डर ठीक है कर दो मंगवा प्लीज़ प्लीज`,
);

const NO = set(
  `no nope nah nahi nahin nhi mat cancel stop wait ruko dont never leave
   नहीं नही मत रुको रुकिए`,
);
const NO_FILLER = set(
  `it that this order the please pls not now yet place do thanks thank you ji yaar bhai karo hold on abhi
   अभी करो ऑर्डर जी`,
);

/**
 * A yes must be made only of words we know. "yes, and add a coke" has words we don't,
 * so it is not a confirmation of what is on screen. Numbers are never filler:
 * "yes, 2 of them" changes the order.
 */
export function readReply(text: string): Reply {
  if (text.includes("?")) return "other";
  const tokens = words(text);
  if (!tokens.length || tokens.length > 10) return "other";

  if (/^not (?:now|yet)\b/.test(tokens.join(" ")) || tokens.some((t) => NO.has(t))) {
    return tokens.every((t) => NO.has(t) || NO_FILLER.has(t)) ? "no" : "other";
  }
  const joined = ` ${tokens.join(" ")} `;
  const affirms =
    tokens.some((t) => YES.has(t)) || YES_PHRASES.some((p) => joined.includes(` ${p} `));
  return affirms && tokens.every((t) => YES.has(t) || YES_FILLER.has(t)) ? "yes" : "other";
}

const COUNT = "(?:\\d{1,2}|one|two|three|four|five|six|ten|ek|do|teen|char|paanch|double)";
const QUANTITY_EDITS = [
  new RegExp(`^(?:please )?(?:make|change|do|set) (?:it|that|this|them) (?:to |into )?${COUNT}$`),
  new RegExp(
    `^(?:add |ek |one |two )?(?:one |two |ek |do )?(?:more|aur)(?: of (?:it|that|those))?$`,
  ),
  new RegExp(`^(?:isko |ise |isse |usko )?${COUNT} (?:kar do|kardo|kr do|krdo|please)$`),
  /^(?:please )?double (?:it|that)$/,
];

/** "make it two", "ek aur", "double it": meaningless unless there is something to change. */
export function isBareQuantityEdit(text: string): boolean {
  const joined = words(text).join(" ");
  return QUANTITY_EDITS.some((re) => re.test(joined));
}

/** Cancelling is irreversible, so the user has to have said it in this message. */
export function mentionsCancel(text: string): boolean {
  return /\b(cancel|cancell?ed|cancellation|radd)\b|रद्द|कैंसिल/i.test(text);
}

const HINDI_WORDS = set(
  `hai hain ho hoon hu haan nahi nahin kya kyu kyun kaise kab kahan kitna kitne kitni kuch koi aur ya
   mujhe mereko mera meri mere hum humko hume tum aap apna main mai yeh ye woh wo isko usko
   chahiye khana khane khaana bhook bhai yaar karo kardo karna karke dikhao batao bhejo mangwao lao dedo
   ke ka ki ko se mein par andar wala wali sirf bina jaldi accha achha theek thik abhi zyada kam teekha meetha`,
);

export type Language = "english" | "hinglish" | "hindi";

/** Small models drift into Hinglish because the food names look Indian, so we tell them which it is. */
export function languageOf(text: string): Language {
  if (/[\u0900-\u097F]/.test(text)) return "hindi";
  const tokens = words(text);
  const hindi = tokens.filter((t) => HINDI_WORDS.has(t)).length;
  return hindi >= 2 || (hindi === 1 && tokens.length <= 4) ? "hinglish" : "english";
}
