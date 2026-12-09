import { useLingui } from '@lingui/react/macro';
import type { Peer } from '@oblicua-canvas/sync';
import { Button } from '@oblicua-canvas/ui';
import { type CSSProperties, useState } from 'react';
import {
  Button as AriaButton,
  Dialog,
  DialogTrigger,
  Heading,
  Input,
  Label,
  Popover,
  TextField,
} from 'react-aria-components';
import { useSession } from '../document';
import { setLocalName, startFollowing, stopFollowing, usePresenceStore } from './presence';

/** Cuántas personas se muestran antes de agrupar el resto en "+N". */
const MAX_VISIBLE = 5;

const initial = (name: string) => [...name.trim()][0]?.toUpperCase() ?? '?';

/**
 * Quién está en el documento (H20, como en Figma): un avatar por persona en la barra superior.
 * Un clic en el de otra persona la sigue (y otro clic deja de seguirla); el propio permite
 * cambiar el nombre con el que te ven.
 */
export function Avatars() {
  const { t } = useLingui();
  const session = useSession();
  const active = usePresenceStore((state) => state.presence !== undefined);
  const peers = usePresenceStore((state) => state.peers);
  const name = usePresenceStore((state) => state.name);
  const color = usePresenceStore((state) => state.color);
  const textColor = usePresenceStore((state) => state.textColor);
  const following = usePresenceStore((state) => state.following);
  if (!active || !session) return null;

  const visible = peers.slice(0, MAX_VISIBLE);
  const rest = peers.length - visible.length;
  const toggle = (peer: Peer) => {
    if (following === peer.id) stopFollowing();
    else startFollowing(peer.id, session);
  };

  return (
    <ul className="avatars" aria-label={t`Personas en el documento`}>
      {visible.map((peer) => (
        <li key={peer.id}>
          <AriaButton
            className="avatar"
            style={{ '--peer-color': peer.color, '--peer-text': peer.textColor } as CSSProperties}
            aria-label={
              following === peer.id ? t`Dejar de seguir a ${peer.name}` : t`Seguir a ${peer.name}`
            }
            aria-pressed={following === peer.id}
            data-following={following === peer.id ? '' : undefined}
            onPress={() => toggle(peer)}
          >
            <span aria-hidden="true">{initial(peer.name)}</span>
          </AriaButton>
        </li>
      ))}
      {rest > 0 ? (
        <li className="avatar avatar--more" title={t`${rest} personas más`}>
          +{rest}
        </li>
      ) : null}
      <li>
        <OwnAvatar name={name} color={color} textColor={textColor} />
      </li>
    </ul>
  );
}

function OwnAvatar({
  name,
  color,
  textColor,
}: {
  name: string;
  color: string | undefined;
  textColor: string | undefined;
}) {
  const { t } = useLingui();
  const [draft, setDraft] = useState(name);
  return (
    <DialogTrigger onOpenChange={(open) => open && setDraft(name)}>
      <AriaButton
        className="avatar avatar--self"
        style={{ '--peer-color': color, '--peer-text': textColor } as CSSProperties}
        aria-label={t`Tu nombre: ${name}`}
      >
        <span aria-hidden="true">{initial(name)}</span>
      </AriaButton>
      <Popover className="avatar__popover" placement="bottom end">
        <Dialog className="avatar__dialog">
          {({ close }) => (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                setLocalName(draft);
                close();
              }}
            >
              <Heading slot="title" className="avatar__title">
                {t`Cómo te ven los demás`}
              </Heading>
              <TextField value={draft} onChange={setDraft} maxLength={64} autoFocus>
                <Label className="avatar__label">{t`Tu nombre`}</Label>
                <Input className="share__link-input" />
              </TextField>
              <Button variant="primary" type="submit" isDisabled={draft.trim() === ''}>
                {t`Guardar`}
              </Button>
            </form>
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
