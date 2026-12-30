import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  CalendarDays,
  ExternalLink,
  FileText,
  Globe,
  HelpCircle,
  Inbox,
  Loader2,
  MessageSquareText,
  Mic,
  Newspaper,
  Send,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { apiRequest, formatDateTimeSv } from '../api';
import { useAuth } from '../context/AuthContext';

interface ChatSource {
  id: string;
  type: 'document' | 'meeting' | 'recording' | 'news' | 'faq' | 'submission' | 'user' | 'website';
  typeLabel: string;
  title: string;
  subtitle?: string;
  excerpt: string;
  url: string;
  isExternal?: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources: ChatSource[];
  engine: string;
  createdAt: string;
}

interface IndexStats {
  meetings: number;
  documents: number;
  indexedDocs: number;
  news: number;
  faqs: number;
  submissions: number;
  users: number;
  recordings: number;
}

interface HistoryPayload {
  messages: ChatMessage[];
  indexStats: IndexStats;
  aiConfig: { provider: string; label: string };
}

const SUGGESTED_QUESTIONS = [
  'Vilka sitter i styrelsen och vem är vägfogde?',
  'Vad gäller för hastighet och axeltryck på vägen?',
  'Vad finns det för motioner om fartgupp?',
  'Vad står om nybyggnadsavgift i dokumenten?',
  'När är nästa styrelsemöte och vad står på dagordningen?',
  'Vilka inkomna ärenden finns registrerade?',
];

const SOURCE_ICON: Record<ChatSource['type'], React.FC<{ className?: string }>> = {
  document: FileText,
  meeting: CalendarDays,
  recording: Mic,
  news: Newspaper,
  faq: HelpCircle,
  submission: Inbox,
  user: Users,
  website: Globe,
};

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  const formatInline = (line: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={i} className="font-semibold text-slate-900">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('*') && part.endsWith('*')) {
        return (
          <em key={i} className="italic text-slate-600">
            {part.slice(1, -1)}
          </em>
        );
      }
      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-slate-700">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
        if (headingMatch) {
          return (
            <h4 key={idx} className="font-display font-bold text-slate-900 text-sm pt-2 first:pt-0">
              {formatInline(headingMatch[2])}
            </h4>
          );
        }
        const bulletMatch = line.match(/^(\s*)(?:[-•*]|\d+\.)\s+(.+)$/);
        if (bulletMatch) {
          const indent = bulletMatch[1].length >= 2;
          return (
            <div key={idx} className={`flex items-start gap-2 ${indent ? 'pl-5' : 'pl-1'}`}>
              <span
                className={`mt-2 h-1.5 w-1.5 rounded-full shrink-0 ${
                  indent ? 'bg-slate-400' : 'bg-emerald-700'
                }`}
              />
              <div className="min-w-0">{formatInline(bulletMatch[2])}</div>
            </div>
          );
        }
        return <p key={idx}>{formatInline(line)}</p>;
      })}
    </div>
  );
}

export const ChatPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [stats, setStats] = useState<IndexStats | null>(null);
  const [aiConfig, setAiConfig] = useState<{ provider: string; label: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<HistoryPayload>('/api/chat/history')
      .then((res) => {
        setMessages(res.messages);
        setStats(res.indexStats);
        setAiConfig(res.aiConfig);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Kunde inte ladda chatten.');
      })
      .finally(() => setLoading(false));
  }, [user?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const sendQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || sending) return;
    setError(null);
    setSending(true);
    setQuestion('');

    const optimisticUser: ChatMessage = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: trimmed,
      sources: [],
      engine: 'user',
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await apiRequest<{
        userMessage: ChatMessage;
        assistantMessage: ChatMessage;
        indexStats: IndexStats;
      }>('/api/chat/ask', {
        method: 'POST',
        body: JSON.stringify({ question: trimmed }),
      });
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUser.id),
        res.userMessage,
        res.assistantMessage,
      ]);
      setStats(res.indexStats);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      setQuestion(trimmed);
      setError(err instanceof Error ? err.message : 'Kunde inte skicka frågan.');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendQuestion(question);
  };

  const handleClearHistory = async () => {
    if (!window.confirm('Vill du rensa din chatthistorik?')) return;
    await apiRequest('/api/chat/history', { method: 'DELETE' });
    setMessages([]);
  };

  return (
    <div className="flex flex-col h-[calc(100vh-5.5rem)] lg:h-[calc(100vh-4rem)] max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/80 shrink-0">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-800">
              <Sparkles className="h-3.5 w-3.5" />
              Intern kunskapsassistent
            </span>
            {aiConfig && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-[11px] font-semibold text-emerald-900">
                {aiConfig.label}
              </span>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-0.5">
            Fråga Digitalt Styrelserum
          </h1>
          {stats && (
            <p className="text-xs text-slate-500 mt-1">
              Söker automatiskt (utifrån din behörighet) i{' '}
              <strong>{stats.documents} dokument</strong> (inkl. PDF-innehåll),{' '}
              <strong>{stats.news} nyheter</strong>, <strong>{stats.faqs} FAQ</strong>
              {stats.meetings > 0 ? `, ${stats.meetings} möten & protokoll` : ''}
              {stats.users > 0 ? `, ${stats.users} användare` : ''}
              {stats.submissions > 0 ? ` samt ${stats.submissions} inkomna ärenden` : ''}.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {aiConfig?.provider === 'local' && hasPermission('org:manage') && (
            <Link
              to="/app/settings"
              className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              title="Lägg in OpenAI-, Gemini- eller Groq-nyckel i inställningar för full AI-sammanfattning"
            >
              Koppla AI-nyckel
            </Link>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearHistory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-red-50 hover:text-red-700 border border-slate-200 bg-white cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Rensa chatt
            </button>
          )}
        </div>
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto py-5 space-y-5 pr-1">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Laddar intern chatt...</div>
        ) : messages.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-8 shadow-xs space-y-6 my-2">
            <div className="flex items-start gap-4">
              <div className="h-11 w-11 rounded-2xl bg-[#0D2C2B] text-emerald-300 flex items-center justify-center shrink-0">
                <MessageSquareText className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display font-bold text-lg text-slate-900">
                  Fråga vad som helst om {user?.orgName}
                </h2>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  Jag letar igenom föreningens stadgar, uppladdade PDF-dokument, styrelsemöten,
                  dagordningar, protokoll, ljudtranskriberingar, nyheter, FAQ, inkomna ärenden och
                  styrelseförteckning — och visar exakta källor till svaren.
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Exempelfrågor — klicka för att testa
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendQuestion(q)}
                    className="text-left px-4 py-3 rounded-2xl bg-slate-50/90 hover:bg-emerald-50/80 border border-slate-200/80 hover:border-emerald-300 text-xs sm:text-sm font-medium text-slate-700 hover:text-emerald-950 transition-colors cursor-pointer flex items-center gap-2.5"
                  >
                    <BookOpen className="h-4 w-4 text-emerald-700 shrink-0" />
                    <span>{q}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'user' ? (
                <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-br-md bg-[#0D2C2B] text-white px-4 py-3 shadow-xs">
                  <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                  <div className="text-[10px] text-emerald-200/70 mt-1.5 text-right">
                    {formatDateTimeSv(msg.createdAt)}
                  </div>
                </div>
              ) : (
                <div className="max-w-[95%] sm:max-w-[88%] rounded-2xl rounded-bl-md bg-white border border-slate-200/90 px-5 py-4 shadow-xs space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                      <Sparkles className="h-3.5 w-3.5" />
                      Digitalt Styrelserum Assistent
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {formatDateTimeSv(msg.createdAt)}
                    </span>
                  </div>

                  {renderFormattedText(msg.content)}

                  {msg.sources && msg.sources.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Källor ({msg.sources.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {msg.sources.map((src, sIdx) => {
                          const Icon = SOURCE_ICON[src.type] || FileText;
                          const inner = (
                            <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 hover:bg-emerald-50/70 border border-slate-200/80 hover:border-emerald-300 transition-colors h-full">
                              <div className="h-7 w-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-emerald-800 shrink-0 mt-0.5">
                                <Icon className="h-3.5 w-3.5" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[10px] font-bold uppercase text-emerald-800 truncate">
                                    {src.typeLabel}
                                  </span>
                                  {src.isExternal && (
                                    <ExternalLink className="h-2.5 w-2.5 text-slate-400 shrink-0" />
                                  )}
                                </div>
                                <div className="text-xs font-semibold text-slate-900 truncate">
                                  {src.title}
                                </div>
                                {src.subtitle && (
                                  <div className="text-[11px] text-slate-500 truncate">
                                    {src.subtitle}
                                  </div>
                                )}
                              </div>
                            </div>
                          );

                          return src.isExternal ? (
                            <a
                              key={`${src.id}-${sIdx}`}
                              href={src.url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {inner}
                            </a>
                          ) : (
                            <Link key={`${src.id}-${sIdx}`} to={src.url}>
                              {inner}
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}

        {sending && (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-bl-md bg-white border border-slate-200/90 px-5 py-3.5 shadow-xs inline-flex items-center gap-2.5 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
              Söker igenom dokument, protokoll, nyheter och styrelseinfo…
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input bar */}
      <form
        onSubmit={handleSubmit}
        className="pt-3 border-t border-slate-200/80 shrink-0"
      >
        <div className="flex items-center gap-2 bg-white rounded-2xl border border-slate-300 focus-within:border-[#0D2C2B] focus-within:ring-2 focus-within:ring-[#0D2C2B]/20 p-2 shadow-xs">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={sending}
            placeholder="Ställ en fråga om allt som är sparat i ert Digitala Styrelserum..."
            className="flex-1 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
          />
          <button
            type="submit"
            disabled={sending || !question.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] disabled:opacity-40 cursor-pointer shrink-0 transition-colors"
          >
            <Send className="h-3.5 w-3.5" />
            Skicka
          </button>
        </div>
      </form>
    </div>
  );
};
