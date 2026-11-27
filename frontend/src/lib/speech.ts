/**
 * On-device speech for intake and the audible passbook.
 * Uses the browser's Web Speech APIs so the MVP needs no server-side speech
 * vendor. Where a Kannada voice is not installed the UI says so instead of
 * silently speaking English.
 */

export function speechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function recognitionSupported() {
  const w = window as any;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

let activeUtterance: SpeechSynthesisUtterance | null = null;

export function stopSpeaking() {
  if (speechSupported()) window.speechSynthesis.cancel();
  activeUtterance = null;
}

export function hasVoiceFor(lang: string) {
  if (!speechSupported()) return false;
  const prefix = lang.slice(0, 2).toLowerCase();
  return window.speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith(prefix));
}

export function speak(
  text: string,
  lang: string = 'en-IN',
  handlers: { onStart?: () => void; onEnd?: () => void; onError?: (e: string) => void } = {},
) {
  if (!speechSupported()) {
    handlers.onError?.('This browser does not support speech playback.');
    return;
  }
  stopSpeaking();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang;
  utter.rate = 0.92;
  utter.pitch = 1;
  const voices = window.speechSynthesis.getVoices();
  const prefix = lang.slice(0, 2).toLowerCase();
  const match =
    voices.find((v) => v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
  if (match) utter.voice = match;
  utter.onstart = () => handlers.onStart?.();
  utter.onend = () => handlers.onEnd?.();
  utter.onerror = (e) => {
    handlers.onError?.(e.error || 'Speech playback failed');
    handlers.onEnd?.();
  };
  activeUtterance = utter;
  window.speechSynthesis.speak(utter);
}

export type Recognition = {
  start: () => void;
  stop: () => void;
};

export function createRecognition(
  lang: string,
  onResult: (transcript: string, isFinal: boolean) => void,
  onError: (message: string) => void,
  onEnd: () => void,
): Recognition | null {
  const w = window as any;
  const Impl = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Impl) return null;
  const rec = new Impl();
  rec.lang = lang;
  rec.interimResults = true;
  rec.continuous = true;
  rec.onresult = (event: any) => {
    let transcript = '';
    let isFinal = false;
    for (let i = event.resultIndex; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
      if (event.results[i].isFinal) isFinal = true;
    }
    onResult(transcript, isFinal);
  };
  rec.onerror = (e: any) => {
    const map: Record<string, string> = {
      'not-allowed': 'Microphone permission was blocked. Type the order instead.',
      'no-speech': 'No speech detected. Try again or type the order.',
      network: 'Speech recognition needs a network connection in this browser.',
      'service-not-allowed': 'Speech recognition is not available here.',
    };
    onError(map[e.error] || `Speech recognition error: ${e.error}`);
  };
  rec.onend = () => onEnd();
  return {
    start: () => {
      try {
        rec.start();
      } catch {
        /* already started */
      }
    },
    stop: () => {
      try {
        rec.stop();
      } catch {
        /* no-op */
      }
    },
  };
}
