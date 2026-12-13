import { useLingui } from '@lingui/react/macro';
import type { RemotePermission, RemoteStatus } from '@oblicua-canvas/sync';
import { Button, Select } from '@oblicua-canvas/ui';
import { Bot, Check, Copy, Link2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { currentDocument } from '../document';
import { SYNC_URL, trackRemote, useCollabStore } from './collab';
import { roomLinkUrl } from './link';

type Expiry = 'never' | 'day' | 'week' | 'month';

const EXPIRY_SECONDS: Record<Expiry, number | undefined> = {
  never: undefined,
  day: 86_400,
  week: 7 * 86_400,
  month: 30 * 86_400,
};

/** Texto del estado de la conexión, compartido con la barra de estado. */
export function useStatusText(): (status: RemoteStatus | undefined) => string {
  const { t } = useLingui();
  return (status) => {
    switch (status) {
      case 'connected':
        return t`Conectado`;
      case 'connecting':
        return t`Conectando…`;
      case 'disconnected':
        return t`Sin conexión: los cambios se envían al volver`;
      case 'denied':
        return t`El enlace no es válido o ya venció`;
      default:
        return '';
    }
  };
}

/**
 * Diálogo Compartir (H19, como el de Figma): la primera vez sube el documento a una sala del
 * servidor de sync; después crea enlaces para ver o para editar, con vencimiento opcional.
 */
export function ShareDialog() {
  const { t } = useLingui();
  const open = useCollabStore((state) => state.shareOpen);
  const setOpen = useCollabStore((state) => state.setShareOpen);
  const remote = useCollabStore((state) => state.remote);
  const status = useCollabStore((state) => state.status);
  const readOnly = useCollabStore((state) => state.readOnly);
  const statusText = useStatusText();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [permission, setPermission] = useState<RemotePermission>('read');
  const [expiry, setExpiry] = useState<Expiry>('never');
  const [link, setLink] = useState<string>();
  const [copied, setCopied] = useState(false);
  const linkInput = useRef<HTMLInputElement>(null);
  /** La dirección MCP para un agente (ADR 0071) y si se copió el comando de Claude Code. */
  const [agent, setAgent] = useState<{ url: string; permission: RemotePermission }>();
  const [commandCopied, setCommandCopied] = useState(false);

  // Cada vez que se abre, empieza limpio.
  useEffect(() => {
    if (!open) return;
    setError(undefined);
    setLink(undefined);
    setCopied(false);
    setAgent(undefined);
    setCommandCopied(false);
  }, [open]);

  const describe = (caught: unknown): string => {
    const status = (caught as { status?: number }).status;
    if (status === 0) return t`No se pudo conectar con el servidor de colaboración.`;
    if (status === 401 || status === 403) return t`Este enlace no permite compartir el documento.`;
    return t`No se pudo crear el enlace. Inténtalo de nuevo.`;
  };

  const share = async () => {
    const document = currentDocument();
    if (!document?.connect) return;
    setBusy(true);
    setError(undefined);
    try {
      const { createRoom } = await import('@oblicua-canvas/sync');
      const room = await createRoom(SYNC_URL);
      trackRemote(document.connect(room), document.session);
    } catch (caught) {
      setError(describe(caught));
    } finally {
      setBusy(false);
    }
  };

  const show = async (url: string) => {
    setLink(url);
    setCopied(false);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Sin permiso para el portapapeles: el enlace queda a la vista y seleccionado.
      requestAnimationFrame(() => linkInput.current?.select());
    }
  };

  /** Un token nuevo con el permiso y el vencimiento elegidos. */
  const newToken = async (): Promise<string | undefined> => {
    if (!remote) return undefined;
    const { createShareToken } = await import('@oblicua-canvas/sync');
    const expiresInSeconds = EXPIRY_SECONDS[expiry];
    return createShareToken(remote, {
      permission,
      ...(expiresInSeconds ? { expiresInSeconds } : {}),
    });
  };

  /**
   * Conectar un agente (MCP, ADR 0071): la dirección del MCP lleva un token como el de un
   * enlace, con el mismo permiso. Quien solo ve comparte su propio permiso.
   */
  const connectAgent = async () => {
    if (!remote) return;
    setBusy(true);
    setError(undefined);
    setCommandCopied(false);
    try {
      const token = readOnly ? remote.token : await newToken();
      if (!token) return;
      const { apiUrl } = await import('@oblicua-canvas/sync');
      const url = `${apiUrl(SYNC_URL)}/mcp/${token}`;
      setAgent({ url, permission: readOnly ? 'read' : permission });
      setLink(undefined);
      await navigator.clipboard.writeText(url).catch(() => undefined);
    } catch (caught) {
      setError(describe(caught));
    } finally {
      setBusy(false);
    }
  };

  const copyCommand = async (command: string) => {
    try {
      await navigator.clipboard.writeText(command);
      setCommandCopied(true);
    } catch {
      setCommandCopied(false);
    }
  };

  const createLink = async () => {
    if (!remote) return;
    setBusy(true);
    setError(undefined);
    try {
      const token = await newToken();
      if (!token) return;
      setAgent(undefined);
      await show(roomLinkUrl({ roomId: remote.roomId, token }, window.location));
    } catch (caught) {
      setError(describe(caught));
    } finally {
      setBusy(false);
    }
  };

  const copyOwnLink = () => {
    if (!remote) return;
    void show(roomLinkUrl({ roomId: remote.roomId, token: remote.token }, window.location));
  };

  return (
    <ModalOverlay isOpen={open} onOpenChange={setOpen} isDismissable className="shortcuts__overlay">
      <Modal className="share__modal">
        <Dialog className="share">
          {({ close }) => (
            <>
              <header className="shortcuts__header">
                <Heading slot="title" className="shortcuts__title">
                  {t`Compartir`}
                </Heading>
                <Button variant="ghost" onPress={close} aria-label={t`Cerrar`}>
                  <X aria-hidden="true" />
                </Button>
              </header>

              {!remote ? (
                <div className="share__section">
                  <p className="share__text">
                    {t`Comparte este documento con un enlace para verlo o editarlo con otras personas en tiempo real. Una copia queda en el servidor de colaboración.`}
                  </p>
                  <Button variant="primary" onPress={share} isDisabled={busy}>
                    <Link2 size={14} aria-hidden="true" />
                    {busy ? t`Compartiendo…` : t`Compartir con un enlace`}
                  </Button>
                </div>
              ) : readOnly ? (
                <div className="share__section">
                  <p className="share__text">
                    {t`Tienes permiso para ver este documento. Puedes compartir el mismo enlace de solo lectura.`}
                  </p>
                  <Button variant="primary" onPress={copyOwnLink}>
                    <Copy size={14} aria-hidden="true" />
                    {t`Copiar enlace`}
                  </Button>
                </div>
              ) : (
                <div className="share__section">
                  <div className="share__options">
                    <Select
                      label={t`Quien tenga el enlace`}
                      options={[
                        { id: 'read', label: t`Puede ver` },
                        { id: 'write', label: t`Puede editar` },
                      ]}
                      value={permission}
                      onChange={(next) => {
                        setPermission(next);
                        setLink(undefined);
                        setAgent(undefined);
                      }}
                    />
                    <Select
                      label={t`Vencimiento`}
                      options={[
                        { id: 'never', label: t`Nunca` },
                        { id: 'day', label: t`En 1 día` },
                        { id: 'week', label: t`En 7 días` },
                        { id: 'month', label: t`En 30 días` },
                      ]}
                      value={expiry}
                      onChange={(next) => {
                        setExpiry(next);
                        setLink(undefined);
                        setAgent(undefined);
                      }}
                    />
                  </div>
                  <Button variant="primary" onPress={createLink} isDisabled={busy}>
                    <Copy size={14} aria-hidden="true" />
                    {t`Copiar enlace`}
                  </Button>
                </div>
              )}

              {link ? (
                <div className="share__link">
                  <label className="share__link-label" htmlFor="share-link">
                    {t`Enlace`}
                  </label>
                  <input
                    id="share-link"
                    ref={linkInput}
                    className="share__link-input"
                    readOnly
                    value={link}
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  {copied ? (
                    <span className="share__copied" role="status">
                      <Check size={14} aria-hidden="true" />
                      {t`Copiado`}
                    </span>
                  ) : null}
                </div>
              ) : null}

              {remote ? (
                <div className="share__section share__agent">
                  <p className="share__text">
                    {readOnly
                      ? t`Agentes de IA: conecta Claude u otro agente por MCP para que lea este archivo.`
                      : t`Agentes de IA: conecta Claude u otro agente por MCP para que lea o edite este archivo, con el permiso y el vencimiento elegidos arriba.`}
                  </p>
                  <Button onPress={connectAgent} isDisabled={busy}>
                    <Bot size={14} aria-hidden="true" />
                    {t`Conectar un agente (MCP)`}
                  </Button>
                  {agent ? (
                    <div className="share__link share__agent-details">
                      <label className="share__link-label" htmlFor="share-mcp">
                        {agent.permission === 'write'
                          ? t`Dirección MCP (puede editar): pégala como conector en Claude`
                          : t`Dirección MCP (puede ver): pégala como conector en Claude`}
                      </label>
                      <input
                        id="share-mcp"
                        className="share__link-input"
                        readOnly
                        value={agent.url}
                        onFocus={(event) => event.currentTarget.select()}
                      />
                      <span />
                      <span className="share__link-label">{t`O en Claude Code:`}</span>
                      <code className="share__command">
                        claude mcp add --transport http oblicua-canvas {agent.url}
                      </code>
                      <Button
                        variant="ghost"
                        aria-label={t`Copiar el comando`}
                        onPress={() =>
                          copyCommand(`claude mcp add --transport http oblicua-canvas ${agent.url}`)
                        }
                      >
                        {commandCopied ? (
                          <Check size={14} aria-hidden="true" />
                        ) : (
                          <Copy size={14} aria-hidden="true" />
                        )}
                      </Button>
                      <p className="share__hint">
                        {t`Quien tenga esta dirección tiene el mismo permiso que con el enlace: no la publiques.`}
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {error ? (
                <p className="share__error" role="alert">
                  {error}
                </p>
              ) : null}

              {remote ? (
                <p className="share__status" data-status={status}>
                  {statusText(status)}
                </p>
              ) : null}
            </>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
