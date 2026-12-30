import { expect, test } from 'vitest';
import { choose, german, good } from '../src/training/voices.ts';

const v = (voiceURI: string, name: string, lang = 'de-DE') => ({ voiceURI, name, lang });
const all = [v('com.apple.voice.compact.en-US.Samantha', 'Samantha', 'en-US'), v('com.apple.eloquence.de-DE.Eddy', 'Eddy'), v('com.apple.voice.compact.de-DE.Anna', 'Anna'), v('com.apple.voice.premium.de-DE.Petra', 'Petra (Premium)'), v('com.apple.voice.enhanced.de-DE.Anna', 'Anna')];

test('die beste deutsche Stimme zuerst, mit ihrem Platz in der vollen Liste', () => {
  expect(german(all).map((x) => [x.index, x.name])).toEqual([[3, 'Petra (Premium)'], [4, 'Anna, erweitert'], [2, 'Anna'], [1, 'Eddy']]);
  expect(german([...all, v('com.apple.ttsbundle.siri_Helena_de-DE_compact', 'Helena')])[0]).toMatchObject({ index: 5, name: 'Helena, Siri' });
});
test('die Wahl gilt, solange es die Stimme gibt', () => {
  const list = german(all);
  expect(choose(list, 'com.apple.voice.compact.de-DE.Anna').index).toBe(2);
  expect(choose(list, 'gelöscht').index).toBe(3);
  expect(choose([], null)).toBeUndefined();
  expect([good(list), good(german(all.slice(0, 3)))]).toEqual([true, false]);
});
