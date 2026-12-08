import { useEffect, useRef, useState } from 'react';
import { BookOpen, MessageCircle, Send, X } from 'lucide-react';
import { chatApi } from '../api/endpoints';

// Jumlah giliran terakhir yang dikirim sebagai konteks percakapan; server
// membatasi 20, frontend hanya mengirim seperlunya agar payload ramping.
const HISTORY_TURNS = 10;

const SUGGESTIONS = [
  'E-book apa saja yang tersedia?',
  'Rekomendasi bahan belajar basis data',
  'Apa bedanya E-book, Research Paper, dan Video YouTube?',
];

const toTurn = (message) => ({
  role: message.role === 'assistant' ? 'model' : 'user',
  content: message.text,
});

export default function Chatbot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  const fabRef = useRef(null);
  const inputRef = useRef(null);
  const scrollRef = useRef(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (open) {
      inputRef.current?.focus();
    } else {
      fabRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending, error, open]);

  // Textarea tumbuh mengikuti isi, dengan batas agar panel tidak terdorong.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [input]);

  const callAssistant = async (text, history) => {
    setSending(true);
    setError(null);
    try {
      const data = await chatApi.send(text, history);
      setMessages((prev) => [...prev, { role: 'assistant', text: data.reply }]);
    } catch (err) {
      setError({
        text: err?.response?.data?.message ?? 'Asisten tidak dapat dihubungi. Periksa koneksi lalu coba lagi.',
        retryWith: text,
      });
    } finally {
      setSending(false);
    }
  };

  const send = (rawText) => {
    const text = (rawText ?? input).trim();
    if (!text || sending) return;
    const history = messages.slice(-HISTORY_TURNS).map(toTurn);
    setMessages((prev) => [...prev, { role: 'user', text }]);
    setInput('');
    callAssistant(text, history);
  };

  // Pesan pengguna yang gagal tadi tetap terlihat; coba lagi mengirim ulang
  // tanpa menggandakan gelembungnya di riwayat.
  const retry = () => {
    if (!error?.retryWith || sending) return;
    const history = messages.slice(0, -1).slice(-HISTORY_TURNS).map(toTurn);
    callAssistant(error.retryWith, history);
  };

  const startNewChat = () => {
    setMessages([]);
    setInput('');
    setError(null);
    inputRef.current?.focus();
  };

  const handlePanelKeyDown = (event) => {
    if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  const handleInputKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  };

  if (!open) {
    return (
      <button
        ref={fabRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Buka asisten perpustakaan"
        className="fixed bottom-4 right-4 z-50 flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-[#133227] text-white shadow-lg transition hover:bg-[#0a2018] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#133227] focus-visible:ring-offset-2"
      >
        <MessageCircle className="h-6 w-6" aria-hidden="true" />
      </button>
    );
  }

  return (
    <div
      role="dialog"
      aria-label="Asisten perpustakaan"
      onKeyDown={handlePanelKeyDown}
      className="fixed bottom-20 left-4 right-4 z-50 flex h-[min(32rem,calc(100dvh-6.5rem))] flex-col overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-xl sm:left-auto sm:w-96"
    >
      {/* Header: kotak hijau + ikon buku, mengulang motif logo di header utama */}
      <div className="flex items-center gap-3 border-b border-stone-100 bg-[#f7f5ef] px-4 py-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#133227] text-white">
          <BookOpen className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-sm font-bold text-stone-900">Asisten Laras</p>
          <p className="text-[11px] text-stone-500">Perpustakaan Digital Kampus</p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={startNewChat}
            className="flex h-11 cursor-pointer items-center rounded-lg px-2 text-xs font-semibold text-stone-500 transition hover:bg-stone-200/60 hover:text-stone-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#133227]"
          >
            Obrolan baru
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Tutup obrolan"
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-200/60 hover:text-stone-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#133227]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Riwayat pesan: role log agar pembaca layar mengumumkan balasan baru */}
      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        className="flex-1 space-y-3 overflow-y-auto bg-[#f7f5ef] px-4 py-4"
      >
        {messages.length === 0 && !error && (
          <div className="space-y-4">
            <div>
              <p className="font-serif text-lg text-stone-900">Halo! Ada yang bisa dibantu?</p>
              <p className="mt-1 text-xs leading-relaxed text-stone-600">
                Tanya apa saja tentang koleksi perpustakaan: e-book, research paper,
                video pembelajaran, atau cara memakai aplikasi ini.
              </p>
            </div>
            <div className="space-y-2">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => send(suggestion)}
                  className="flex min-h-[44px] w-full cursor-pointer items-center rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-left text-xs font-medium leading-relaxed text-stone-700 transition hover:border-[#133227] hover:text-[#133227] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#133227]"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message, index) => (
          <div key={index} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                message.role === 'user'
                  ? 'bg-[#133227] text-white'
                  : 'border border-stone-200/80 bg-white text-stone-800'
              }`}
            >
              {message.text}
            </div>
          </div>
        ))}

        {sending && (
          <div className="flex justify-start">
            <div
              role="status"
              aria-label="Asisten sedang menulis"
              className="flex items-center gap-1.5 rounded-2xl border border-stone-200/80 bg-white px-4 py-3"
            >
              {[0, 150, 300].map((delay) => (
                <span
                  key={delay}
                  className="h-1.5 w-1.5 animate-bounce rounded-full bg-stone-400 motion-reduce:animate-none"
                  style={{ animationDelay: `${delay}ms` }}
                />
              ))}
            </div>
          </div>
        )}

        {error && !sending && (
          <div className="flex justify-start">
            <div className="max-w-[85%] rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-relaxed text-red-800">
              <p className="break-words">{error.text}</p>
              <button
                type="button"
                onClick={retry}
                disabled={sending}
                className="mt-1 flex min-h-[44px] cursor-pointer items-center text-xs font-bold underline underline-offset-2 transition hover:text-red-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Coba lagi
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Komposer pesan */}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
        className="space-y-2 border-t border-stone-100 bg-white px-3 py-3"
      >
        <label htmlFor="chat-message-input" className="block text-xs font-bold text-stone-700">
          Pesan
        </label>
        <div className="flex items-end gap-2">
          <textarea
            id="chat-message-input"
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Tulis pertanyaanmu di sini..."
            className="max-h-32 flex-1 resize-none rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-800 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#133227]"
          />
          <button
            type="submit"
            disabled={!input.trim() || sending}
            aria-label="Kirim pesan"
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#133227] text-white transition hover:bg-[#0a2018] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#133227] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-500 disabled:hover:bg-stone-300"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </div>
  );
}
