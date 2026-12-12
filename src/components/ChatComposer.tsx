import { useEffect, useRef } from 'react';
import { ArrowUp, Check, Loader2, Mic, Square, X } from 'lucide-react';

interface ChatComposerProps {
  value: string;
  isStreaming: boolean;
  isListening: boolean;
  isTranscribing: boolean;
  interimText: string;
  elapsedSeconds: number;
  captureMode: 'speech' | 'recorder' | null;
  voiceError: string | null;
  onChange: (value: string) => void;
  onSend: () => void;
  onStopStreaming: () => void;
  onStartVoice: () => void;
  onStopVoice: () => void;
  onCancelVoice: () => void;
  onDismissVoiceError: () => void;
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function ChatComposer({
  value,
  isStreaming,
  isListening,
  isTranscribing,
  interimText,
  elapsedSeconds,
  captureMode,
  voiceError,
  onChange,
  onSend,
  onStopStreaming,
  onStartVoice,
  onStopVoice,
  onCancelVoice,
  onDismissVoiceError,
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && value.trim()) {
        onSend();
      }
    }
  };

  const canSend = value.trim().length > 0 && !isStreaming && !isTranscribing;

  return (
    <div className="shrink-0 px-3 sm:px-6 pb-3 sm:pb-5 pt-2 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur-md border-t border-slate-200/70 dark:border-slate-800/70">
      <div className="mx-auto max-w-3xl space-y-2">
        {voiceError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3.5 py-2 text-xs text-red-700 dark:text-red-300"
          >
            <span>{voiceError}</span>
            <button
              type="button"
              onClick={onDismissVoiceError}
              aria-label="Dismiss voice notice"
              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-md hover:bg-red-100 dark:hover:bg-red-900/40"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {(isListening || isTranscribing) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/80 dark:bg-blue-950/30 px-3.5 py-2.5">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {isTranscribing ? (
                <Loader2 className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
              ) : (
                <div className="flex items-center gap-0.5 h-4 shrink-0" aria-hidden="true">
                  <span className="w-0.5 h-3.5 rounded-full bg-blue-600 dark:bg-blue-400 animate-voice-bar" />
                  <span
                    className="w-0.5 h-4 rounded-full bg-blue-600 dark:bg-blue-400 animate-voice-bar"
                    style={{ animationDelay: '0.15s' }}
                  />
                  <span
                    className="w-0.5 h-3 rounded-full bg-blue-600 dark:bg-blue-400 animate-voice-bar"
                    style={{ animationDelay: '0.3s' }}
                  />
                  <span
                    className="w-0.5 h-4 rounded-full bg-blue-600 dark:bg-blue-400 animate-voice-bar"
                    style={{ animationDelay: '0.45s' }}
                  />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                  {isTranscribing
                    ? 'Transcribing your voice...'
                    : interimText
                      ? interimText
                      : captureMode === 'recorder'
                        ? 'Recording voice message...'
                        : 'Listening — speak naturally'}
                </p>
                {!isTranscribing && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatDuration(elapsedSeconds)}
                  </p>
                )}
              </div>
            </div>

            {isListening && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onCancelVoice}
                  className="min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-white/80 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={onStopVoice}
                  className="min-h-[36px] px-3 py-1 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Done</span>
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex items-end gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 shadow-xs focus-within:border-blue-500 dark:focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15 transition-all">
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Message Aryan AI or tap mic to speak..."
            aria-label="Message input"
            disabled={isTranscribing}
            className="flex-1 min-h-[40px] max-h-[160px] resize-none bg-transparent py-2 px-1.5 text-[15px] leading-snug text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none disabled:opacity-60"
          />

          <div className="flex items-center gap-1.5 shrink-0 pb-0.5">
            <button
              type="button"
              onClick={isListening ? onStopVoice : onStartVoice}
              disabled={isStreaming || isTranscribing}
              aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
              title={isListening ? 'Stop voice input' : 'Voice input'}
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-40 disabled:cursor-not-allowed ${
                isListening
                  ? 'bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-400 dark:hover:bg-red-950/70'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {isListening ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-5 h-5" />}
            </button>

            {isStreaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                aria-label="Stop response"
                className="min-h-[44px] px-4 py-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span className="hidden sm:inline">Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSend}
                disabled={!canSend}
                aria-label="Send message"
                className="min-h-[44px] min-w-[44px] sm:px-4 py-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-600 text-white text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <ArrowUp className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Send</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
