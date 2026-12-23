import type { Usual } from "@/core/services/memory";
import { mealTime } from "./prompt";

const BY_MEAL: Record<string, string[]> = {
  breakfast: ["A light South Indian breakfast", "Something quick, in 30 minutes"],
  lunch: ["A filling lunch under ₹300", "Something quick, in 30 minutes"],
  "evening snacks": ["Street food under ₹200", "Kuch chatpata khana hai"],
  dinner: ["Biryani for two", "A healthy dinner under ₹350"],
  "late night": ["Dessert under ₹250", "Kuch spicy, jaldi chahiye"],
};

/** Openers for an empty chat: the usual first, then what suits the time of day in India. */
export function suggestionsFor(usuals: Usual[], now: Date): string[] {
  const usual = usuals[0] ? [`My usual ${usuals[0].name} from ${usuals[0].restaurant}`] : [];
  return [...usual, ...BY_MEAL[mealTime(now)]!, "Show me what's well rated nearby"].slice(0, 4);
}
