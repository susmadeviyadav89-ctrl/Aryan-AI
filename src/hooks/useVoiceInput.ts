import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

interface UseVoiceInputOptions {
  onFinalTranscript: (text: string) => void;
}

export function useVoiceInput({ onFinalTranscript }: UseVoiceInputOptions) {
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [captureMode, setCaptureMode] = useState<'speech' | 'recorder' | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const onFinalRef = useRef(onFinalTranscript);

  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopMediaStream = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const startTimer = useCallback(() => {
    clearTimer();
    setElapsedSeconds(0);
    timerRef.current = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
  }, [clearTimer]);

  const startRecorderMode = useCallback(async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setVoiceError('Microphone access is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      cancelledRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        clearTimer();
        stopMediaStream();
        setIsListening(false);
        setCaptureMode(null);

        if (cancelledRef.current) {
          audioChunksRef.current = [];
          return;
        }

        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        if (chunks.length === 0) return;

        const recordedType = recorder.mimeType || 'audio/webm';
        const audioBlob = new Blob(chunks, { type: recordedType });
        if (audioBlob.size < 400) {
          setVoiceError('Recording was too short. Please try speaking again.');
          return;
        }

        setIsTranscribing(true);
        setVoiceError(null);
        try {
          const audioBase64 = await blobToBase64(audioBlob);
          const response = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: recordedType.split(';')[0],
            }),
          });
          const data = (await response.json()) as { transcript?: string; error?: string };
          if (!response.ok) {
            throw new Error(data.error || 'Unable to transcribe audio.');
          }
          if (data.transcript && data.transcript.trim()) {
            onFinalRef.current(data.transcript.trim());
          } else {
            setVoiceError('No speech detected. Please try again.');
          }
        } catch (err) {
          setVoiceError(err instanceof Error ? err.message : 'Unable to transcribe audio.');
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start(250);
      setCaptureMode('recorder');
      setIsListening(true);
      setInterimText('');
      setVoiceError(null);
      startTimer();
    } catch (err) {
      stopMediaStream();
      setIsListening(false);
      setCaptureMode(null);
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission denied. Please allow microphone access in your browser.'
          : 'Could not access your microphone.';
      setVoiceError(message);
    }
  }, [clearTimer, startTimer, stopMediaStream]);

  const startVoiceInput = useCallback(async () => {
    if (isListening || isTranscribing) return;
    setVoiceError(null);
    cancelledRef.current = false;

    const SpeechRecognitionCtor = getSpeechRecognitionCtor();
    if (!SpeechRecognitionCtor) {
      await startRecorderMode();
      return;
    }

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = navigator.language || 'en-US';
      recognitionRef.current = recognition;

      let committedChunk = '';

      recognition.onresult = (event) => {
        let finalAdded = '';
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalAdded += text;
          } else {
            interim += text;
          }
        }
        if (finalAdded.trim() && !cancelledRef.current) {
          committedChunk = `${committedChunk} ${finalAdded}`.trim();
          onFinalRef.current(finalAdded.trim());
        }
        setInterimText(interim.trim());
      };

      recognition.onerror = (event) => {
        if (event.error === 'aborted' || cancelledRef.current) {
          return;
        }
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          clearTimer();
          setIsListening(false);
          setCaptureMode(null);
          setInterimText('');
          setVoiceError('Microphone permission denied. Please enable microphone access.');
          return;
        }
        // Seamless fallback to MediaRecorder + Gemini transcription on network/speech service errors
        if (event.error === 'network' || event.error === 'audio-capture') {
          try {
            recognition.abort();
          } catch {
            // ignore
          }
          recognitionRef.current = null;
          clearTimer();
          setIsListening(false);
          setCaptureMode(null);
          setInterimText('');
          void startRecorderMode();
          return;
        }
        setVoiceError('Voice recognition had an interruption. You can tap the mic to try again.');
      };

      recognition.onend = () => {
        clearTimer();
        setIsListening(false);
        setCaptureMode(null);
        setInterimText('');
        recognitionRef.current = null;
      };

      recognition.start();
      setCaptureMode('speech');
      setIsListening(true);
      setInterimText('');
      startTimer();
    } catch {
      await startRecorderMode();
    }
  }, [clearTimer, isListening, isTranscribing, startRecorderMode, startTimer]);

  const stopVoiceInput = useCallback(() => {
    cancelledRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const cancelVoiceInput = useCallback(() => {
    cancelledRef.current = true;
    setInterimText('');
    clearTimer();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setIsListening(false);
      setCaptureMode(null);
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopMediaStream();
      setIsListening(false);
      setCaptureMode(null);
    }
  }, [clearTimer, stopMediaStream]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      clearTimer();
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopMediaStream();
    };
  }, [clearTimer, stopMediaStream]);

  return {
    isListening,
    isTranscribing,
    interimText,
    elapsedSeconds,
    voiceError,
    captureMode,
    clearVoiceError: () => setVoiceError(null),
    startVoiceInput,
    stopVoiceInput,
    cancelVoiceInput,
  };
}
