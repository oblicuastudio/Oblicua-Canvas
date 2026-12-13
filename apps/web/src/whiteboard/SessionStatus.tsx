import { useLingui } from '@lingui/react/macro';
import type { Session } from '@oblicua-canvas/core';
import { Presentation, Timer, Vote } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from 'react-aria-components';
import { stopFollowing, usePresenceStore } from '../collab/presence';
import { useDocumentVersion } from '../document';
import { chime } from './chime';
import {
  addTime,
  dismissResults,
  endVoting,
  setSpotlight,
  stopTimer,
  useSessionTools,
  useTimer,
  useVoting,
} from './session-tools';
import { placeVoteResults, votedLabel } from './vote-results';
import './whiteboard.css';

const MINUTE = 60_000;
/** Cuánto queda a la vista "¡Tiempo!" después de terminar. */
const DONE_FOR = 6000;

function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** El temporizador: cuenta hacia atrás y avisa con un sonido al terminar. */
function TimerPill() {
  const { t } = useLingui();
  const timer = useTimer();
  const [now, setNow] = useState(() => Date.now());
  const rung = useRef<string | undefined>(undefined);
  const endsAt = timer?.endsAt ?? null;
  useEffect(() => {
    if (endsAt === null) return;
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, [endsAt]);
  const left = endsAt === null ? 0 : endsAt - now;
  const done = endsAt !== null && left <= 0;
  useEffect(() => {
    if (!done || !timer || rung.current === `${timer.id}:${endsAt}`) return;
    rung.current = `${timer.id}:${endsAt}`;
    chime();
  }, [done, timer, endsAt]);
  if (!timer || endsAt === null || left < -DONE_FOR) return null;
  return (
    <div className="session-pill" data-done={done ? '' : undefined} role="timer">
      <Timer size={15} aria-hidden="true" />
      <span className="session-pill__clock">{done ? t`¡Tiempo!` : clock(left)}</span>
      {done ? null : (
        <>
          <Button className="session-pill__action" onPress={() => addTime(MINUTE)}>
            {t`+1 min`}
          </Button>
          <Button className="session-pill__action" onPress={stopTimer}>
            {t`Detener`}
          </Button>
        </>
      )}
    </div>
  );
}

/** La votación: cuántos votos quedan y, al terminar, los resultados. */
function VotingPill({ session }: { session: Session }) {
  const { t } = useLingui();
  const voting = useVoting();
  useDocumentVersion(session);
  if (!voting || voting.dismissed) return null;
  if (!voting.voting.ended) {
    return (
      <div className="session-pill" data-testid="votacion">
        <Vote size={15} aria-hidden="true" />
        <span>
          {voting.remaining === 0
            ? t`Ya usaste tus votos`
            : voting.remaining === 1
              ? t`Te queda 1 voto`
              : t`Te quedan ${voting.remaining} votos`}
        </span>
        <span className="session-pill__hint">{t`Clic en una nota o forma · Alt+clic quita`}</span>
        <Button className="session-pill__action" onPress={endVoting}>
          {t`Terminar`}
        </Button>
      </div>
    );
  }
  const doc = session.doc;
  const ranking = [...voting.totals.entries()]
    .filter(([id]) => doc.has(id))
    .sort((a, b) => b[1] - a[1]);
  return (
    <div className="session-results" data-testid="resultados">
      <div className="session-results__head">
        <Vote size={15} aria-hidden="true" />
        <strong>{t`Resultados de la votación`}</strong>
      </div>
      {ranking.length === 0 ? (
        <p className="session-results__empty">{t`Nadie votó.`}</p>
      ) : (
        <ol className="session-results__list">
          {ranking.slice(0, 5).map(([id, count]) => (
            <li key={id}>
              <span className="session-results__count">{count}</span>
              <span className="session-results__label">{votedLabel(doc, id)}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="session-results__actions">
        {ranking.length > 0 && !session.readOnly ? (
          <Button
            className="session-pill__action session-pill__action--primary"
            onPress={() => {
              if (session.gestureActive) return;
              session.execute(placeVoteResults, { totals: ranking });
              dismissResults();
            }}
          >
            {t`Poner en la pizarra`}
          </Button>
        ) : null}
        <Button className="session-pill__action" onPress={dismissResults}>
          {t`Cerrar`}
        </Button>
      </div>
    </div>
  );
}

/** Presentar: quién presenta y cómo dejar de hacerlo (o de seguirlo). */
function SpotlightPill() {
  const { t } = useLingui();
  const mine = useSessionTools((state) => state.spotlight);
  const peers = usePresenceStore((state) => state.peers);
  const following = usePresenceStore((state) => state.following);
  const presenter = peers.find((peer) => peer.spotlight);
  if (mine) {
    return (
      <div className="session-pill">
        <Presentation size={15} aria-hidden="true" />
        <span>{t`Estás presentando: todos te siguen`}</span>
        <Button className="session-pill__action" onPress={() => setSpotlight(false)}>
          {t`Dejar de presentar`}
        </Button>
      </div>
    );
  }
  if (presenter && following === presenter.id) {
    return (
      <div className="session-pill">
        <Presentation size={15} aria-hidden="true" />
        <span>{t`${presenter.name} está presentando`}</span>
        <Button className="session-pill__action" onPress={stopFollowing}>
          {t`Dejar de seguir`}
        </Button>
      </div>
    );
  }
  return null;
}

/** Los avisos de la sesión, abajo al centro del lienzo (ADR 0068). */
export function SessionStatus({ session }: { session: Session }) {
  return (
    <div className="session-status" data-canvas-ui="">
      <SpotlightPill />
      <TimerPill />
      <VotingPill session={session} />
    </div>
  );
}
