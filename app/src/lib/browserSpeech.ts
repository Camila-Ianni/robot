type BrowserRecognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: {
    resultIndex: number;
    results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }>>;
  }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

const getRecognitionCtor = () =>
  window.SpeechRecognition || window.webkitSpeechRecognition;

export const isBrowserSpeechSupported = () => Boolean(getRecognitionCtor());

export const startBrowserSpeechRecognition = ({
  language,
  onResult,
  onError,
  onEnd,
}: {
  language: string;
  onResult: (transcript: string, confidence: number) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}) => {
  const Recognition = getRecognitionCtor();
  if (!Recognition) {
    throw new Error('SpeechRecognition no esta disponible en este navegador.');
  }

  const recognition = new Recognition() as BrowserRecognition;
  recognition.lang = language;
  recognition.interimResults = false;
  recognition.continuous = false;
  recognition.onresult = event => {
    const lastResult = event.results[event.results.length - 1];
    const firstAlternative = lastResult?.[0];
    if (!firstAlternative) return;
    onResult(firstAlternative.transcript, firstAlternative.confidence || 0.8);
  };
  recognition.onerror = event => onError(event.error || 'Error de reconocimiento');
  recognition.onend = onEnd;
  recognition.start();
  return recognition;
};
