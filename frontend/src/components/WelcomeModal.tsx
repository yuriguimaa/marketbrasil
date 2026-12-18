import { useEffect, useRef, useState } from 'react';
import { BullLogo, Icon } from './Icon';

/** Igual à duração da saída em styles.css (.welcome.closing). */
const EXIT_MS = 180;

interface Props {
  name: string;
  /** Chamado uma vez, assim que a pessoa escolhe qualquer opção (botões, X ou Esc). */
  onSeen: () => void;
  /** Chamados depois da animação de saída. */
  onConnect: () => void;
  onClose: () => void;
}

/**
 * Boas-vindas depois do cadastro. Usa <dialog> nativo: o navegador prende o foco, trata o Esc e
 * bloqueia o que está atrás. Clicar no fundo não fecha, para a pessoa não perder a mensagem sem querer.
 */
export function WelcomeModal({ name, onSeen, onConnect, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const leaving = useRef(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d || d.open) return;
    d.showModal();
    primary.current?.focus({ preventScroll: true });
  }, []);

  const leave = (then: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    onSeen();
    setClosing(true);
    window.setTimeout(() => { ref.current?.close(); then(); }, EXIT_MS);
  };

  return (
    <dialog ref={ref} className={'welcome' + (closing ? ' closing' : '')} aria-labelledby="welcome-title" aria-describedby="welcome-text"
      onCancel={(e) => { e.preventDefault(); leave(onClose); }} onClose={() => leave(onClose)}>
      <button type="button" className="icon-btn welcome-x" onClick={() => leave(onClose)} aria-label="Fechar"><Icon name="x" /></button>
      <span className="welcome-mark"><BullLogo size={26} /></span>
      <h2 id="welcome-title">Seja bem-vindo, {name}!</h2>
      <p id="welcome-text">Fizemos este site especialmente para você. Esperamos que você goste e aproveite ao máximo.</p>
      <div className="welcome-b3">
        <span className="welcome-ico"><Icon name="link" size={17} /></span>
        <div>
          <span className="tag br">B3</span>
          <p><b>Conecte sua conta da B3 para liberar uma experiência personalizada.</b> Assim que você vincular sua carteira, nosso feed de notícias e informações será filtrado automaticamente apenas para as suas ações, FIIs e ativos que você realmente possui.</p>
        </div>
      </div>
      <div className="welcome-actions">
        <button ref={primary} type="button" className="btn primary" onClick={() => leave(onConnect)}>Conectar minha conta B3</button>
        <button type="button" className="btn ghost" onClick={() => leave(onClose)}>Explorar o site primeiro</button>
      </div>
    </dialog>
  );
}
