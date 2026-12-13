import type { Peer } from '@oblicua-canvas/sync';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addTime,
  castVote,
  currentTimer,
  currentVoting,
  endVoting,
  startTimer,
  startVoting,
  stopTimer,
  useSessionTools,
  votingOpen,
} from './session-tools';

const peer = (changes: Partial<Peer>): Peer => ({
  id: 'p1',
  name: 'Ana',
  color: '#7c3aed',
  textColor: '#ffffff',
  page: null,
  cursor: null,
  selection: [],
  view: null,
  reaction: null,
  timer: null,
  voting: null,
  votes: null,
  spotlight: false,
  ...changes,
});

beforeEach(() => {
  useSessionTools.setState({
    timer: null,
    voting: null,
    votes: null,
    spotlight: false,
    dismissed: [],
  });
});

describe('herramientas de la sesión', () => {
  it('el temporizador: empezar, sumar un minuto y detener', () => {
    startTimer(60_000);
    const started = useSessionTools.getState().timer;
    expect(started?.duration).toBe(60_000);
    addTime(60_000);
    const longer = useSessionTools.getState().timer;
    expect(longer?.id).toBe(started?.id);
    expect((longer?.endsAt ?? 0) - (started?.endsAt ?? 0)).toBe(60_000);
    stopTimer();
    expect(useSessionTools.getState().timer?.endsAt).toBeNull();
  });

  it('manda el temporizador más reciente, sea propio o de otra persona', () => {
    const local = {
      ...useSessionTools.getState(),
      timer: { id: 'a', startedAt: 10, endsAt: 100, duration: 90 },
    };
    const other = peer({ timer: { id: 'b', startedAt: 20, endsAt: null, duration: 90 } });
    expect(currentTimer(local, [other])?.id).toBe('b');
    expect(currentTimer(local, [])?.id).toBe('a');
  });

  it('votar: hasta el límite, Alt+clic quita y al terminar se cuentan los de todos', () => {
    startVoting(2);
    expect(votingOpen()).toBe(true);
    expect(castVote('n1')).toBe(true);
    expect(castVote('n1')).toBe(true);
    expect(castVote('n2')).toBe(false);
    expect(castVote('n1', true)).toBe(true);
    const id = useSessionTools.getState().voting?.id as string;
    const other = peer({ votes: { voting: id, targets: ['n1', 'n3'] } });
    const state = currentVoting(useSessionTools.getState(), [other]);
    expect(state?.remaining).toBe(1);
    expect(state?.totals.get('n1')).toBe(2);
    expect(state?.totals.get('n3')).toBe(1);
    endVoting();
    expect(votingOpen()).toBe(false);
    expect(castVote('n2')).toBe(false);
  });
});
