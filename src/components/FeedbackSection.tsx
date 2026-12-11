import React, { useState, useEffect } from 'react';
import {
  MessageSquareHeart,
  Send,
  Mail,
  MessageCircle,
  CheckCircle2,
  Sparkles,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { SPONSOR_CONTACT } from '../data/featuredSponsors';
import { formatWhatsAppNumber, playChirp, openExternalUrl } from '../utils/callHandler';

type FeedbackTopic = 'duda' | 'sugerencia' | 'farmacia' | 'otro';

interface FeedbackSectionProps {
  adminPhone?: string;
  defaultUserName?: string;
}

const TOPICS: Array<{ id: FeedbackTopic; label: string }> = [
  { id: 'duda', label: 'Duda de uso' },
  { id: 'sugerencia', label: 'Sugerencia' },
  { id: 'farmacia', label: 'Turnos / Datos' },
  { id: 'otro', label: 'Otro' }
];

export const FeedbackSection: React.FC<FeedbackSectionProps> = ({
  adminPhone,
  defaultUserName = ''
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [topic, setTopic] = useState<FeedbackTopic>('sugerencia');
  const [name, setName] = useState<string>(defaultUserName);

  useEffect(() => {
    if (defaultUserName && !name.trim()) {
      setName(defaultUserName);
    }
  }, [defaultUserName, name]);
  const [contact, setContact] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [sentInfo, setSentInfo] = useState<{
    channel: 'directo' | 'whatsapp' | 'mail';
    senderName: string;
  } | null>(null);

  const selectedTopicLabel = TOPICS.find((t) => t.id === topic)?.label || 'Consulta';
  const targetWhatsapp = formatWhatsAppNumber(adminPhone || SPONSOR_CONTACT.whatsapp);
  const targetEmail = SPONSOR_CONTACT.email || 'contacto@vortexid.com.ar';

  const buildFormattedBody = () => {
    const sender = name.trim() || 'Vecino de Punta Alta';
    const replyLine = contact.trim() ? `\nContacto para responder: ${contact.trim()}` : '';
    return `[${selectedTopicLabel}] De: ${sender}${replyLine}\n\nMensaje:\n${message.trim()}`;
  };

  const handleDirectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim().length < 5) {
      setErrorMsg('Contanos brevemente tu duda o sugerencia (al menos 5 caracteres).');
      return;
    }

    setErrorMsg('');
    setSubmitting(true);
    playChirp('click');

    try {
      const resp = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: selectedTopicLabel,
          name: name.trim(),
          contact: contact.trim(),
          message: message.trim()
        })
      });

      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('application/json')) {
        throw new Error(
          'El buzón directo requiere servidor activo. Tocá "Enviar por WhatsApp" o "Enviar por Mail" aquí abajo para enviarlo al instante.'
        );
      }
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || 'No se pudo enviar el mensaje en este momento.');
      }

      playChirp('success');
      setSentInfo({ channel: 'directo', senderName: name.trim() });
      setMessage('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No pudimos conectar con el servidor. Probá enviarlo por WhatsApp o Mail.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleWhatsAppSend = () => {
    if (message.trim().length < 3) {
      setErrorMsg('Escribí tu mensaje antes de abrir WhatsApp.');
      return;
    }
    setErrorMsg('');
    playChirp('success');
    const text = `Hola equipo Vortex ID Punta Alta,\n${buildFormattedBody()}`;
    const url = `https://wa.me/${targetWhatsapp}?text=${encodeURIComponent(text)}`;
    openExternalUrl(url);
    setSentInfo({ channel: 'whatsapp', senderName: name.trim() });
  };

  const handleMailSend = () => {
    if (message.trim().length < 3) {
      setErrorMsg('Escribí tu mensaje antes de abrir tu correo.');
      return;
    }
    setErrorMsg('');
    playChirp('success');
    const subject = `Vortex ID Punta Alta · ${selectedTopicLabel}`;
    const body = buildFormattedBody();
    window.location.href = `mailto:${targetEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setSentInfo({ channel: 'mail', senderName: name.trim() });
  };

  return (
    <section
      id="consultas-sugerencias"
      aria-label="Dudas, consultas y sugerencias"
      className="my-5 rounded-3xl bg-gradient-to-b from-white via-sky-50/40 to-slate-50 dark:from-[#081534] dark:via-[#07122c] dark:to-[#050d21] border border-sky-300/80 dark:border-[#1e4594] p-4 sm:p-5 shadow-md dark:shadow-xl transition-colors"
    >
      {/* Centered Module Top Header */}
      <div className="flex flex-col items-center text-center gap-2 pb-3 border-b border-slate-200 dark:border-[#162d59]">
        <div className="w-10 h-10 rounded-2xl bg-sky-100 dark:bg-cyan-500/20 border border-sky-300 dark:border-cyan-400/60 text-sky-700 dark:text-cyan-300 flex items-center justify-center shadow-xs">
          <MessageSquareHeart className="w-5 h-5" />
        </div>
        <div className="space-y-0.5 max-w-xl">
          <h2 className="text-lg sm:text-xl font-black font-heading uppercase tracking-wide text-slate-900 dark:text-white text-balance">
            Dudas y Sugerencias
          </h2>
          <p className="text-xs text-slate-600 dark:text-[#9db6dd]">
            ¿Tenés una consulta, mejora o cambio de turno para avisar? Escribinos directo acá, por WhatsApp o Mail.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            playChirp('click');
            setIsExpanded((v) => !v);
          }}
          aria-expanded={isExpanded}
          className="min-h-[40px] py-2 px-4 rounded-xl bg-sky-100 hover:bg-sky-200/80 dark:bg-[#0d2454] dark:hover:bg-[#133273] border border-sky-300 dark:border-cyan-400/50 text-sky-900 dark:text-cyan-200 text-xs font-black inline-flex items-center justify-center gap-1.5 transition active:scale-95"
        >
          <span>{isExpanded ? 'Ocultar formulario' : 'Escribir consulta o sugerencia'}</span>
          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {isExpanded && (
        <div className="pt-4 max-w-2xl mx-auto animate-fade-in">
          {sentInfo ? (
            <div className="p-5 rounded-2xl bg-emerald-50 dark:bg-[#06241a] border-2 border-emerald-400 dark:border-emerald-500/70 text-center space-y-2.5 shadow-md">
              <div className="w-11 h-11 rounded-full bg-emerald-500 text-white flex items-center justify-center mx-auto shadow">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-lg sm:text-xl font-black font-heading text-emerald-950 dark:text-emerald-200">
                ¡Gracias por comunicarte con nosotros{sentInfo.senderName ? `, ${sentInfo.senderName}` : ''}!
              </h3>
              <p className="text-xs sm:text-sm text-emerald-900 dark:text-emerald-100/90 leading-relaxed max-w-md mx-auto">
                {sentInfo.channel === 'directo'
                  ? 'Recibimos tu mensaje en nuestro buzón de atención ciudadana. Lo vamos a revisar a la brevedad para seguir mejorando esta herramienta para Punta Alta.'
                  : sentInfo.channel === 'whatsapp'
                    ? 'Abrimos WhatsApp con tu consulta lista para enviar. ¡Muchas gracias por ayudarnos a mejorar!'
                    : 'Preparamos tu correo con el mensaje listo para enviar. ¡Valoramos muchísimo tu aporte para la comunidad!'}
              </p>
              <div className="pt-1 flex items-center justify-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    playChirp('click');
                    setSentInfo(null);
                  }}
                  className="min-h-[38px] py-1.5 px-4 rounded-xl bg-white dark:bg-black/40 border border-emerald-400 text-emerald-800 dark:text-emerald-200 font-bold text-xs hover:bg-emerald-100 dark:hover:bg-emerald-950 transition"
                >
                  Enviar otro mensaje
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleDirectSubmit} className="space-y-3">
              {/* Topic Pills (Interactive segmented selector) */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-[#9db6dd] text-center">
                  Motivo del mensaje
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {TOPICS.map((item) => {
                    const active = topic === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          playChirp('click');
                          setTopic(item.id);
                        }}
                        className={`min-h-[38px] py-1.5 px-2.5 rounded-xl text-xs font-bold border transition ${
                          active
                            ? 'bg-[#1e5bff] border-blue-500 text-white shadow-sm'
                            : 'bg-white dark:bg-[#060d20] border-slate-200 dark:border-[#1e3f8f] text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-[#0d2252]'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Tu nombre (opcional)"
                  className="min-h-[42px] w-full py-2 px-3 rounded-xl bg-white dark:bg-[#060d20] border border-slate-300 dark:border-[#1e4594] text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                />
                <input
                  type="text"
                  maxLength={100}
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="WhatsApp o Mail para responderte (opcional)"
                  className="min-h-[42px] w-full py-2 px-3 rounded-xl bg-white dark:bg-[#060d20] border border-slate-300 dark:border-[#1e4594] text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                />
              </div>

              <textarea
                rows={3}
                maxLength={1000}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Contanos tu duda, idea o sugerencia para mejorar el portal..."
                className="w-full py-2.5 px-3 rounded-xl bg-white dark:bg-[#060d20] border border-slate-300 dark:border-[#1e4594] text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400 resize-y"
              />

              {errorMsg && (
                <p className="text-xs font-semibold text-red-700 dark:text-red-400 text-center">
                  {errorMsg}
                </p>
              )}

              {/* Fast Multi-Channel Actions: Direct In-App + WhatsApp + Email */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] py-2.5 px-5 rounded-xl bg-gradient-to-r from-blue-600 to-[#1e5bff] hover:brightness-110 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md active:scale-95 transition disabled:opacity-60"
                >
                  {submitting ? (
                    <Sparkles className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <Send className="w-4 h-4 shrink-0" />
                  )}
                  <span>{submitting ? 'Enviando mensaje…' : 'Enviar directo ahora'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleWhatsAppSend}
                  className="min-h-[44px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>Por WhatsApp</span>
                </button>

                <button
                  type="button"
                  onClick={handleMailSend}
                  className="min-h-[44px] py-2.5 px-4 rounded-xl bg-white dark:bg-[#0a1c42] hover:bg-slate-100 dark:hover:bg-[#122d66] border border-slate-300 dark:border-[#24478a] text-slate-800 dark:text-cyan-200 font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition"
                >
                  <Mail className="w-4 h-4 shrink-0" />
                  <span>Por Mail</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
};
