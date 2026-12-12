import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy, Loader2, Mic, Square, Volume2 } from 'lucide-react';
import type { ChatMessage } from '../types/chat';
import { formatTime } from '../utils/storage';
import { BrandMark } from './BrandMark';

interface MessageBubbleProps {
  message: ChatMessage;
  isStreaming?: boolean;
}

export function MessageBubble({ message, isStreaming = false }: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const [audioState, setAudioState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const stopSpeech = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setAudioState('idle');
  };

  const handleSpeak = async () => {
    if (audioState === 'playing') {
      stopSpeech();
      return;
    }
    if (audioState === 'loading' || !message.text.trim()) return;

    setAudioError(null);
    setAudioState('loading');

    try {
      const response = await fetch('/api/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: message.text }),
      });

      if (!response.ok) {
        throw new Error('Speech service unavailable');
      }

      const data = (await response.json()) as { audioBase64?: string; mimeType?: string };
      if (!data.audioBase64) {
        throw new Error('No audio returned');
      }

      const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => {
        setAudioState('idle');
        audioRef.current = null;
      };
      audio.onerror = () => {
        setAudioState('idle');
        audioRef.current = null;
        setAudioError('Unable to play audio.');
      };
      await audio.play();
      setAudioState('playing');
    } catch {
      // Fallback to browser SpeechSynthesis if available
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(
            message.text.replace(/```[\s\S]*?```/g, 'Code omitted.').replace(/[#*_`>~]/g, ''),
          );
          utterance.onend = () => setAudioState('idle');
          utterance.onerror = () => {
            setAudioState('idle');
            setAudioError('Audio playback is unavailable.');
          };
          window.speechSynthesis.speak(utterance);
          setAudioState('playing');
          return;
        } catch {
          // fall through to error
        }
      }
      setAudioState('idle');
      setAudioError('Audio playback is unavailable.');
    }
  };

  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] sm:max-w-[72%] space-y-1.5">
          <div className="rounded-2xl rounded-tr-sm bg-blue-600 text-white px-4 py-3 text-[15px] leading-relaxed shadow-xs">
            <p className="whitespace-pre-wrap break-words">{message.text}</p>
          </div>
          <div className="flex items-center justify-end gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums px-1">
            {message.inputMode === 'voice' && (
              <>
                <span className="inline-flex items-center gap-1">
                  <Mic className="w-3 h-3" aria-hidden="true" />
                  Voice
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{formatTime(message.createdAt)}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3 sm:gap-4">
      <BrandMark sizeClass="w-8 h-8 rounded-lg mt-0.5" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-display font-semibold text-slate-900 dark:text-slate-100 text-sm">
            Aryan AI
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{formatTime(message.createdAt)}</span>
        </div>

        <div
          className={`max-w-[72ch] text-[15px] leading-relaxed break-words ${
            message.isError
              ? 'rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200'
              : 'text-slate-800 dark:text-slate-200'
          }`}
        >
          {message.text ? (
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                p: ({ children }) => <p className="mb-3 last:mb-0">{children}</p>,
                h1: ({ children }) => (
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 mt-4 mb-2 first:mt-0">
                    {children}
                  </h3>
                ),
                h2: ({ children }) => (
                  <h4 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mt-4 mb-1.5 first:mt-0">
                    {children}
                  </h4>
                ),
                h3: ({ children }) => (
                  <h5 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mt-3 mb-1 first:mt-0">
                    {children}
                  </h5>
                ),
                ul: ({ children }) => (
                  <ul className="list-disc pl-5 mb-3 space-y-1 last:mb-0">{children}</ul>
                ),
                ol: ({ children }) => (
                  <ol className="list-decimal pl-5 mb-3 space-y-1 last:mb-0">{children}</ol>
                ),
                li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                a: ({ href, children }) => (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 dark:text-blue-400 underline underline-offset-2 hover:text-blue-700 dark:hover:text-blue-300"
                  >
                    {children}
                  </a>
                ),
                blockquote: ({ children }) => (
                  <blockquote className="my-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/70 px-4 py-2.5 text-slate-700 dark:text-slate-300">
                    {children}
                  </blockquote>
                ),
                code: ({ className, children }) => {
                  const isBlock = Boolean(className && className.includes('language-'));
                  if (!isBlock) {
                    return (
                      <code className="font-mono text-[13px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                        {children}
                      </code>
                    );
                  }
                  return (
                    <code className="block font-mono text-[13px] leading-relaxed overflow-x-auto">
                      {children}
                    </code>
                  );
                },
                pre: ({ children }) => (
                  <pre className="my-3 p-3.5 rounded-xl bg-slate-900 text-slate-100 dark:bg-slate-950 dark:border dark:border-slate-800 overflow-x-auto">
                    {children}
                  </pre>
                ),
                table: ({ children }) => (
                  <div className="my-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-sm text-left border-collapse">{children}</table>
                  </div>
                ),
                th: ({ children }) => (
                  <th className="px-3 py-2 font-medium bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100">
                    {children}
                  </th>
                ),
                td: ({ children }) => (
                  <td className="px-3 py-2 border-b border-slate-100 dark:border-slate-800/80 tabular-nums">
                    {children}
                  </td>
                ),
              }}
            >
              {message.text}
            </ReactMarkdown>
          ) : (
            <span className="text-sm text-slate-500 dark:text-slate-400">Thinking...</span>
          )}
        </div>

        {!isStreaming && message.text && !message.isError && (
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy response"
              className="min-h-[36px] px-2.5 py-1 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSpeak}
              aria-label={audioState === 'playing' ? 'Stop reading aloud' : 'Read response aloud'}
              className="min-h-[36px] px-2.5 py-1 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {audioState === 'loading' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Loading audio</span>
                </>
              ) : audioState === 'playing' ? (
                <>
                  <Square className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 fill-current" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Listen</span>
                </>
              )}
            </button>

            {audioError && (
              <span className="text-xs text-red-600 dark:text-red-400 ml-1">{audioError}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
