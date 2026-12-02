import type { BattleResult } from '../battle/battle';
import { FONT } from '../ui/text';

/** The outcome shown over a finished battle: victory or defeat, and the way on. */
export function BattleOutcome({
  result,
  victory,
  defeat,
  button,
  onDone,
}: {
  result: BattleResult;
  victory: string;
  defeat: string;
  button: string;
  onDone: () => void;
}) {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        display: 'grid',
        placeItems: 'center',
        background: '#0008',
      }}
    >
      <div
        style={{
          fontFamily: FONT,
          color: '#3a2410',
          background: '#e8d6b0',
          border: '3px double #6a4a20',
          padding: 20,
          textAlign: 'center',
          minWidth: 280,
        }}
      >
        <div style={{ fontSize: 26 }}>
          {result.winner === 0 ? 'Victory' : 'Defeat'}
        </div>
        <p>{result.winner === 0 ? victory : defeat}</p>
        <button style={{ fontFamily: FONT, fontSize: 15 }} onClick={onDone}>
          {button}
        </button>
      </div>
    </div>
  );
}
