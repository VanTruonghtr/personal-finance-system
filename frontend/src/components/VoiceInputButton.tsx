import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Loader2 } from 'lucide-react';
import axiosClient from '../api/axiosClient';

interface VoiceInputButtonProps {
  onTranscript: (text: string, isFinal: boolean) => void;
  onError?: (msg: string) => void;
  label?: string;
  compact?: boolean;
  className?: string;
}

export default function VoiceInputButton({
  onTranscript,
  onError,
  label,
  compact = false,
  className = '',
}: VoiceInputButtonProps) {
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  const cleanupMedia = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
    chunksRef.current = [];
  };

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort?.();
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
      cleanupMedia();
    };
  }, []);

  const stopRecording = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setListening(false);
  };

  const startFallbackRecorder = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onError?.('Trình duyệt hiện tại chưa hỗ trợ ghi âm giọng nói.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        cleanupMedia();
        if (blob.size < 200) return;
        setTranscribing(true);
        try {
          const form = new FormData();
          form.append('file', blob, 'voice.webm');
          const res = await axiosClient.post('/transactions/voice-transcribe', form, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
          if (res.data?.transcript) {
            onTranscript(String(res.data.transcript), true);
          }
        } catch (err: any) {
          onError?.(err?.response?.data?.message || 'Không nhận diện được giọng nói, vui lòng thử lại.');
        } finally {
          setTranscribing(false);
        }
      };

      recorder.start();
      setListening(true);
      // Auto-stop after 10s so user doesn't leave mic open accidentally
      window.setTimeout(() => {
        if (mediaRecorderRef.current === recorder && recorder.state === 'recording') {
          recorder.stop();
          setListening(false);
        }
      }, 10000);
    } catch {
      cleanupMedia();
      onError?.('Vui lòng cấp quyền Micro cho trình duyệt để nhập bằng giọng nói.');
    }
  };

  const toggleVoice = () => {
    if (transcribing) return;
    if (listening) {
      stopRecording();
      return;
    }

    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRec) {
      startFallbackRecorder();
      return;
    }

    try {
      const rec = new SpeechRec();
      recognitionRef.current = rec;
      rec.lang = 'vi-VN';
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      let latestText = '';

      rec.onstart = () => {
        setListening(true);
      };

      rec.onresult = (event: any) => {
        let combined = '';
        let isFinal = false;
        for (let i = 0; i < event.results.length; i += 1) {
          combined += event.results[i][0].transcript;
          if (event.results[i].isFinal) isFinal = true;
        }
        latestText = combined.trim();
        if (latestText) {
          onTranscript(latestText, isFinal);
        }
      };

      rec.onerror = (event: any) => {
        setListening(false);
        recognitionRef.current = null;
        if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed') {
          onError?.('Vui lòng cho phép quyền truy cập Micro trên trình duyệt.');
        } else if (event?.error && event.error !== 'aborted' && event.error !== 'no-speech') {
          onError?.('Không nghe rõ giọng nói, bạn thử nói lại gần micro hơn nhé.');
        }
      };

      rec.onend = () => {
        setListening(false);
        recognitionRef.current = null;
        if (latestText) {
          onTranscript(latestText, true);
        }
      };

      rec.start();
    } catch {
      recognitionRef.current = null;
      startFallbackRecorder();
    }
  };

  return (
    <button
      type="button"
      onClick={toggleVoice}
      disabled={transcribing}
      aria-pressed={listening}
      aria-label={listening ? 'Dừng nghe giọng nói' : 'Nhập giao dịch bằng giọng nói tiếng Việt'}
      title={listening ? 'Đang nghe... Bấm để dừng' : 'Nói tiếng Việt (VD: "Ăn phở 55k ví MoMo")'}
      className={
        'inline-flex items-center justify-center gap-1.5 rounded-lg border font-medium transition-colors cursor-pointer select-none shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#141413] ' +
        (compact ? 'min-h-[38px] min-w-[38px] px-2.5 py-1.5 text-xs ' : 'min-h-[42px] px-3 py-2 text-xs sm:text-sm ') +
        (listening
          ? 'bg-rose-50 border-[#B9382C]/40 text-[#B9382C]'
          : 'bg-white hover:bg-[#f0efea] border-black/[0.09] text-[#141413]') +
        ' ' +
        className
      }
    >
      {transcribing ? (
        <Loader2 className="w-4 h-4 animate-spin text-[#575753]" />
      ) : listening ? (
        <>
          <span className="w-2 h-2 rounded-full bg-[#B9382C]" aria-hidden="true" />
          <Square className="w-3.5 h-3.5 fill-current" />
        </>
      ) : (
        <Mic className="w-4 h-4 text-[#141413]" />
      )}
      {label && (
        <span className="whitespace-nowrap">
          {transcribing ? 'Đang dịch...' : listening ? 'Đang nghe...' : label}
        </span>
      )}
    </button>
  );
}
