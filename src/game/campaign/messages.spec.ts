import { afterEach, describe, expect, it } from 'vitest';

import { cdGameData, hasCdGameData } from '~/test/game-data';
import { setLanguage } from '../i18n';
import { EVENTS, type EventWorld } from './events';
import { battleMessage, eventMessage } from './messages';
import { newGame } from './state';

describe('eventMessage', () => {
  afterEach(() => setLanguage('en'));

  it('spells a message as the English game does, in the lines of the scroll', () => {
    expect(
      eventMessage('storehouseFire', { county: 'Sibiu', count: 7 })
    ).toEqual({
      title: 'Disaster!',
      lines: [
        'The storehouses of Sibiu',
        'have been ravaged by fire.',
        "We've lost 7 sacks of our",
        'grain!',
      ],
    });
  });

  it('follows the chosen language', async () => {
    await setLanguage('nl');
    expect(
      eventMessage('storehouseFire', { county: 'Sibiu', count: 7 })
    ).toEqual({
      title: 'Een ramp!',
      lines: [
        'De pakhuizen van Sibiu',
        'zijn verwoest door het',
        'vuur. We hebben 7 zakken',
        'van ons graan verloren!',
      ],
    });
  });
});

describe.runIf(hasCdGameData())('weekly event texts', () => {
  it('name the county as the event texts spell it', () => {
    const gd = cdGameData()!;
    const game = newGame(gd);
    const world: EventWorld = {
      gd,
      counties: game.counties,
      res: { ...game.res },
      rand: () => 0,
    };
    const tirgo = gd.counties.findIndex((c) => c.map === 'tirgo');
    // the storehouse fire is the first event and always produces a message
    const m = EVENTS[0].run(world, tirgo);
    expect(m?.lines[0]).toBe('The storehouses of Tirgoviste');
  });
});

describe('battleMessage', () => {
  const b = {
    county: 0,
    from: 1,
    attackers: {},
    defenders: {},
    defender: 'sultan' as const,
  };
  it('prepares us when we attack and warns us when we are attacked', () => {
    const gd = { counties: [{ map: 'Fagaras' }] } as never;
    expect(battleMessage(gd, { ...b, attacker: 'player' }).title).toBe(
      'Prepare for battle!'
    );
    expect(battleMessage(gd, { ...b, attacker: 'sultan' }).title).toBe(
      "We're under attack!"
    );
  });
});
