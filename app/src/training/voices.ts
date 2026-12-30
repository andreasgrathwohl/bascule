// Welche Stimme am iPhone spricht. Die Siri-Stimme gibt Apple anderen Apps nicht frei; steht doch
// eine in der Liste, kommt sie zuerst, sonst die beste geladene deutsche.
export interface Voice { index: number; id: string; name: string }
interface Raw { lang: string; name: string; voiceURI: string }

const rank = (id: string) => (/siri/i.test(id) ? 4 : /premium/i.test(id) ? 3 : /enhanced/i.test(id) ? 2 : /eloquence/i.test(id) ? 0 : 1);
const EXTRA = ['', '', ', erweitert', ', Premium', ', Siri'];

/** Deutsche Stimmen, die beste zuerst. index zählt in der vollen Liste, so will es das Plugin. */
export function german(all: Raw[]): Voice[] {
  return all.flatMap((v, index) => (/^de\b/i.test(v.lang) ? [{ index, id: v.voiceURI, r: rank(v.voiceURI), de: /^de.DE/i.test(v.lang), name: v.name }] : []))
    .sort((a, b) => b.r - a.r || Number(b.de) - Number(a.de) || a.name.localeCompare(b.name))
    .map(({ index, id, r, name }) => ({ index, id, name: /premium|enhanced|erweitert|siri/i.test(name) ? name : name + EXTRA[r] }));
}
/** Die gewählte, solange es sie noch gibt, sonst die beste */
export const choose = (list: Voice[], id: string | null) => list.find((v) => v.id === id) ?? list[0];
/** Mehr als die mitgelieferte Stimme geladen? */
export const good = (list: Voice[]) => !!list[0] && rank(list[0].id) >= 2;
