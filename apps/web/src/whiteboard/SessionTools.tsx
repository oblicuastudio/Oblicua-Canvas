import { useLingui } from '@lingui/react/macro';
import { Presentation, Timer, Users, Vote } from 'lucide-react';
import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogTrigger,
  Heading,
  Popover,
  ToggleButton,
  ToggleButtonGroup,
} from 'react-aria-components';
import { usePresenceStore } from '../collab/presence';
import {
  addTime,
  endVoting,
  setSpotlight,
  startTimer,
  startVoting,
  stopTimer,
  useSessionTools,
  useTimer,
  useVoting,
} from './session-tools';
import './whiteboard.css';

const MINUTE = 60_000;
const TIMER_PRESETS = [1, 3, 5, 10] as const;
const VOTE_PRESETS = [1, 3, 5, 10] as const;

/**
 * Herramientas de la sesión de la Pizarra (ADR 0068), arriba a la derecha: temporizador,
 * votación y presentar (spotlight). Todo a la vista en un solo panel, sin desplegables.
 */
export function SessionTools() {
  const { t } = useLingui();
  const timer = useTimer();
  const voting = useVoting();
  const spotlight = useSessionTools((state) => state.spotlight);
  const shared = usePresenceStore((state) => state.presence !== undefined);
  const [votes, setVotes] = useState<number>(3);
  // Empezar o terminar la votación cierra el panel: se vota (o se ven los resultados) enseguida.
  const [open, setOpen] = useState(false);
  const running = timer?.endsAt != null && timer.endsAt > Date.now();
  const votingOpen = voting !== null && !voting.voting.ended;

  return (
    <DialogTrigger isOpen={open} onOpenChange={setOpen}>
      <Button className="session-tools__trigger" aria-label={t`Herramientas de la sesión`}>
        <Users size={16} aria-hidden="true" />
      </Button>
      <Popover className="session-tools" placement="bottom end" offset={6}>
        <Dialog className="session-tools__dialog" aria-label={t`Herramientas de la sesión`}>
          <section className="session-tools__section">
            <Heading className="session-tools__title">
              <Timer size={14} aria-hidden="true" />
              {t`Temporizador`}
            </Heading>
            <div className="session-tools__row">
              {TIMER_PRESETS.map((minutes) => (
                <Button
                  key={minutes}
                  className="session-tools__chip"
                  onPress={() => startTimer(minutes * MINUTE)}
                >
                  {t`${minutes} min`}
                </Button>
              ))}
            </div>
            {running ? (
              <div className="session-tools__row">
                <Button className="session-tools__chip" onPress={() => addTime(MINUTE)}>
                  {t`+1 min`}
                </Button>
                <Button className="session-tools__chip" onPress={stopTimer}>
                  {t`Detener`}
                </Button>
              </div>
            ) : null}
          </section>

          <section className="session-tools__section">
            <Heading className="session-tools__title">
              <Vote size={14} aria-hidden="true" />
              {t`Votación`}
            </Heading>
            {votingOpen ? (
              <Button
                className="session-tools__primary"
                onPress={() => {
                  endVoting();
                  setOpen(false);
                }}
              >
                {t`Terminar la votación`}
              </Button>
            ) : (
              <>
                <ToggleButtonGroup
                  aria-label={t`Votos por persona`}
                  className="session-tools__row"
                  selectionMode="single"
                  disallowEmptySelection
                  selectedKeys={[String(votes)]}
                  onSelectionChange={(keys) => {
                    const [next] = keys;
                    if (next) setVotes(Number(next));
                  }}
                >
                  {VOTE_PRESETS.map((count) => (
                    <ToggleButton
                      key={count}
                      id={String(count)}
                      className="session-tools__chip"
                      aria-label={count === 1 ? t`1 voto` : t`${count} votos`}
                    >
                      {count}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
                <span className="session-tools__note">{t`Votos por persona`}</span>
                <Button
                  className="session-tools__primary"
                  onPress={() => {
                    startVoting(votes);
                    setOpen(false);
                  }}
                >
                  {t`Empezar la votación`}
                </Button>
              </>
            )}
          </section>

          <section className="session-tools__section">
            <Heading className="session-tools__title">
              <Presentation size={14} aria-hidden="true" />
              {t`Presentar`}
            </Heading>
            <ToggleButton
              className="session-tools__primary"
              isSelected={spotlight}
              isDisabled={!shared}
              onChange={setSpotlight}
            >
              {spotlight ? t`Dejar de presentar` : t`Que todos me sigan`}
            </ToggleButton>
            {shared ? null : (
              <span className="session-tools__note">{t`Compartí el archivo para presentar.`}</span>
            )}
          </section>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
