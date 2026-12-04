import React, { useEffect, useRef, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Share2,
  X,
  Clock,
  Volume2,
  Play,
  Pause,
  Square,
  Loader2,
  ExternalLink,
} from "lucide-react";
import { Article } from "../types";
import { getArticleImage } from "../categoryVisuals";

interface ArticleReaderModalProps {
  article: Article | null;
  isBookmarked: boolean;
  onToggleBookmark: (id: string) => void;
  onClose: () => void;
  onSelectTag: (tag: string) => void;
  renderArabicDate: (timestamp: number) => string;
}

const VOICE_OPTIONS = [
  { id: "Kore", label: "صوت دافئ" },
  { id: "Charon", label: "صوت رصين" },
  { id: "Zephyr", label: "صوت هادئ" },
] as const;

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const ArticleReaderModal: React.FC<ArticleReaderModalProps> = ({
  article,
  isBookmarked,
  onToggleBookmark,
  onClose,
  onSelectTag,
  renderArabicDate,
}) => {
  const [fontSize, setFontSize] = useState<"sm" | "base" | "lg" | "xl">("base");
  const [copied, setCopied] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  // TTS playback state
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasAudioLoaded, setHasAudioLoaded] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [selectedVoice, setSelectedVoice] = useState<string>("Kore");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const loadedKeyRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const usingSpeechFallbackRef = useRef<boolean>(false);

  const cleanupAudio = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (usingSpeechFallbackRef.current && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    usingSpeechFallbackRef.current = false;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    loadedKeyRef.current = null;
    setIsPlaying(false);
    setHasAudioLoaded(false);
    setCurrentTimeSec(0);
    setDurationSec(0);
    setTtsLoading(false);
    setTtsError(null);
  };

  useEffect(() => {
    setImgFailed(false);
    cleanupAudio();
    return () => {
      cleanupAudio();
    };
  }, [article?.id]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    if (!article) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [article, onClose]);

  if (!article) return null;

  const handleShare = () => {
    const url = `${window.location.origin}${window.location.pathname}#article-${article.id}`;
    navigator.clipboard.writeText(`${article.title} — ${url}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  const startBrowserSpeechFallback = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      throw new Error("القراءة الصوتية غير مدعومة في هذا المتصفح.");
    }
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(
      `${article.title}. ${article.summary}. ${article.content}`
    );
    utterance.lang = "ar-SA";
    utterance.rate = playbackRate;
    const voices = synth.getVoices();
    const arVoice = voices.find((v) => v.lang.toLowerCase().startsWith("ar"));
    if (arVoice) {
      utterance.voice = arVoice;
    }
    utterance.onend = () => {
      usingSpeechFallbackRef.current = false;
      setIsPlaying(false);
      setHasAudioLoaded(false);
    };
    utterance.onerror = () => {
      usingSpeechFallbackRef.current = false;
      setIsPlaying(false);
      setHasAudioLoaded(false);
      setTtsError("تعذر تشغيل القراءة الصوتية عبر المتصفح.");
    };
    usingSpeechFallbackRef.current = true;
    loadedKeyRef.current = `${article.id}:browser`;
    setHasAudioLoaded(true);
    setIsPlaying(true);
    synth.speak(utterance);
  };

  const handlePlayOrPause = async () => {
    if (ttsLoading) return;
    const desiredKey = `${article.id}:${selectedVoice}`;

    if (usingSpeechFallbackRef.current && typeof window !== "undefined" && "speechSynthesis" in window) {
      const synth = window.speechSynthesis;
      if (synth.paused) {
        synth.resume();
        setIsPlaying(true);
      } else if (synth.speaking) {
        synth.pause();
        setIsPlaying(false);
      } else {
        startBrowserSpeechFallback();
      }
      return;
    }

    // Toggle play/pause if audio for this article+voice is already loaded
    if (audioRef.current && loadedKeyRef.current === desiredKey) {
      if (audioRef.current.paused) {
        try {
          await audioRef.current.play();
          setIsPlaying(true);
        } catch {
          setTtsError("تعذر تشغيل الصوت في المتصفح.");
        }
      } else {
        audioRef.current.pause();
        setIsPlaying(false);
      }
      return;
    }

    // Load fresh TTS WAV audio from backend
    cleanupAudio();
    const isGithubHost =
      typeof window !== "undefined" && window.location.hostname.endsWith(".github.io");
    if (isGithubHost) {
      try {
        startBrowserSpeechFallback();
      } catch (err: any) {
        setTtsError(err?.message || "تعذر تشغيل القراءة الصوتية.");
      }
      return;
    }

    setTtsLoading(true);
    setTtsError(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const res = await fetch("/api/news/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          articleId: article.id,
          voiceName: selectedVoice,
        }),
        signal: controller.signal,
      });

      const contentType = res.headers.get("content-type") || "";
      if (res.status === 404 || res.status === 405 || !contentType.includes("application/json")) {
        startBrowserSpeechFallback();
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "تعذر تحويل المقال إلى صوت.");
      }

      const binaryString = atob(data.audioBase64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType || "audio/wav" });
      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;

      const audio = new Audio(url);
      audio.playbackRate = playbackRate;
      audioRef.current = audio;
      loadedKeyRef.current = desiredKey;

      audio.addEventListener("loadedmetadata", () => {
        setDurationSec(audio.duration || 0);
      });
      audio.addEventListener("timeupdate", () => {
        setCurrentTimeSec(audio.currentTime || 0);
      });
      audio.addEventListener("ended", () => {
        setIsPlaying(false);
        setCurrentTimeSec(0);
      });
      audio.addEventListener("error", () => {
        setIsPlaying(false);
        setTtsError("حدث خطأ أثناء تشغيل الملف الصوتي.");
      });

      setHasAudioLoaded(true);
      await audio.play();
      setIsPlaying(true);
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      setTtsError(err?.message || "تعذر توليد القراءة الصوتية للمقال.");
    } finally {
      setTtsLoading(false);
    }
  };

  const handleStopAudio = () => {
    if (usingSpeechFallbackRef.current && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      usingSpeechFallbackRef.current = false;
      setHasAudioLoaded(false);
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setCurrentTimeSec(0);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVal = Number(e.target.value);
    if (audioRef.current && Number.isFinite(nextVal)) {
      audioRef.current.currentTime = nextVal;
      setCurrentTimeSec(nextVal);
    }
  };

  const handleVoiceChange = (newVoice: string) => {
    setSelectedVoice(newVoice);
    if (hasAudioLoaded || isPlaying) {
      cleanupAudio();
    }
  };

  const proseSizeClass =
    fontSize === "sm"
      ? "text-[15px] leading-[1.85]"
      : fontSize === "base"
      ? "text-[17px] leading-[1.9]"
      : fontSize === "lg"
      ? "text-[19px] leading-[1.95]"
      : "text-[21px] leading-[2]";

  const paragraphs = article.content
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1D1A]/60 dark:bg-black/75 backdrop-blur-xs p-3 sm:p-6"
      onClick={() => {
        cleanupAudio();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="reader-article-title"
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-xl bg-[#FFFEFA] dark:bg-[#1E1D1A] border border-[#E4DDD0] dark:border-[#2F2D28] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Reader Toolbar */}
        <div className="px-5 py-3.5 border-b border-[#E4DDD0] dark:border-[#2F2D28] bg-[#F8F5EE] dark:bg-[#171614] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleBookmark(article.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[#DED6C8] dark:border-[#34312B] text-[#3B3730] dark:text-[#D5CEC2] hover:bg-[#EFE9DC] dark:hover:bg-[#272521] transition-colors cursor-pointer whitespace-nowrap"
            >
              {isBookmarked ? (
                <>
                  <BookmarkCheck className="w-4 h-4 text-[#2D5A43] dark:text-[#6FA88A]" />
                  <span>محفوظ</span>
                </>
              ) : (
                <>
                  <Bookmark className="w-4 h-4" />
                  <span>حفظ للقراءة</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[#DED6C8] dark:border-[#34312B] text-[#3B3730] dark:text-[#D5CEC2] hover:bg-[#EFE9DC] dark:hover:bg-[#272521] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-4 h-4" />
              <span>{copied ? "تم نسخ الرابط" : "مشاركة"}</span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            {/* Font Sizing Controls */}
            <div
              className="hidden sm:flex items-center gap-0.5 p-1 rounded-lg bg-[#EFE9DC] dark:bg-[#24221E] border border-[#E4DDD0] dark:border-[#2F2D28]"
              aria-label="حجم خط القراءة"
            >
              {(
                [
                  { key: "sm", label: "صغير" },
                  { key: "base", label: "عادي" },
                  { key: "lg", label: "كبير" },
                  { key: "xl", label: "أكبر" },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFontSize(item.key)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    fontSize === item.key
                      ? "bg-[#FFFEFA] dark:bg-[#171614] text-[#2D5A43] dark:text-[#6FA88A] shadow-xs"
                      : "text-[#5C564E] dark:text-[#A49C8F] hover:text-[#1F1D1A] dark:hover:text-[#EAE4D8]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                cleanupAudio();
                onClose();
              }}
              aria-label="إغلاق المقال"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#EFE9DC] dark:bg-[#272521] text-[#1F1D1A] dark:text-[#EAE4D8] hover:bg-[#E4DDD0] dark:hover:bg-[#32302B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-4 h-4" />
              <span>إغلاق</span>
            </button>
          </div>
        </div>

        {/* Scrollable Editorial Body */}
        <article className="overflow-y-auto px-6 py-8 sm:px-12 sm:py-10">
          <div className="max-w-2xl mx-auto space-y-6">
            {/* Unboxed Metadata */}
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C564E] dark:text-[#A49C8F] font-medium">
              <span className="text-[#2D5A43] dark:text-[#6FA88A] font-semibold">
                {article.category}
              </span>
              <span aria-hidden="true">·</span>
              <span>{renderArabicDate(article.date)}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {article.readingTime} قراءة
              </span>
            </div>

            <h2
              id="reader-article-title"
              className="font-display text-2xl sm:text-4xl font-bold leading-[1.45] text-[#1F1D1A] dark:text-[#F2ECE1] [text-wrap:balance]"
            >
              {article.title}
            </h2>

            {/* Author, Date & Verified Source */}
            <div className="flex flex-col gap-2 pb-5 border-b border-[#E4DDD0] dark:border-[#2F2D28] text-xs text-[#5C564E] dark:text-[#A49C8F]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{article.author}</span>
                <span className="font-mono tabular-nums">
                  {new Date(article.date).toLocaleDateString("ar-EG", {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[#3B3730] dark:text-[#D5CEC2]">
                <span className="font-semibold">المصدر:</span>
                {article.sourceUrl ? (
                  <a
                    href={article.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#2D5A43] dark:text-[#6FA88A] hover:underline underline-offset-4"
                  >
                    <span>{article.source}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ) : (
                  <span>{article.source}</span>
                )}
              </div>
            </div>

            {/* Text-to-Speech Editorial Audio Player */}
            <div
              className="p-4 rounded-xl bg-[#F4EFE4] dark:bg-[#24221E] border border-[#E4DDD0] dark:border-[#2F2D28] space-y-3"
              aria-label="الاستماع الصوتي للمقال"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-[#2D5A43] dark:text-[#6FA88A]" />
                  <span className="text-xs font-semibold text-[#1F1D1A] dark:text-[#EAE4D8]">
                    الاستماع إلى المقال صوتياً
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Voice Selector */}
                  <select
                    aria-label="اختيار نبرة الصوت"
                    value={selectedVoice}
                    onChange={(e) => handleVoiceChange(e.target.value)}
                    disabled={ttsLoading}
                    className="px-2.5 py-1.5 rounded-lg bg-[#FFFEFA] dark:bg-[#171614] border border-[#DED6C8] dark:border-[#34312B] text-xs text-[#3B3730] dark:text-[#D5CEC2] focus:outline-none focus:border-[#2D5A43] dark:focus:border-[#6FA88A]"
                  >
                    {VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>

                  {/* Speed Selector */}
                  <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#EAE3D5] dark:bg-[#171614] border border-[#DED6C8] dark:border-[#34312B]">
                    {[0.9, 1, 1.25].map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => setPlaybackRate(rate)}
                        className={`px-2 py-1 rounded text-[11px] font-mono tabular-nums cursor-pointer transition-colors ${
                          playbackRate === rate
                            ? "bg-[#FFFEFA] dark:bg-[#24221E] text-[#2D5A43] dark:text-[#6FA88A] font-semibold"
                            : "text-[#5C564E] dark:text-[#A49C8F]"
                        }`}
                      >
                        {rate}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handlePlayOrPause}
                  disabled={ttsLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#2D5A43] hover:bg-[#244A36] dark:bg-[#6FA88A] dark:hover:bg-[#5D9678] text-white dark:text-[#141A16] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {ttsLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>جارٍ تجهيز الصوت...</span>
                    </>
                  ) : isPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>إيقاف مؤقت</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>{hasAudioLoaded ? "استئناف الاستماع" : "تشغيل القراءة الصوتية"}</span>
                    </>
                  )}
                </button>

                {(hasAudioLoaded || isPlaying) && (
                  <button
                    type="button"
                    onClick={handleStopAudio}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-[#DED6C8] dark:border-[#34312B] bg-[#FFFEFA] dark:bg-[#171614] text-[#3B3730] dark:text-[#D5CEC2] hover:bg-[#EFE9DC] dark:hover:bg-[#272521] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Square className="w-3 h-3" />
                    <span>إيقاف</span>
                  </button>
                )}

                {hasAudioLoaded && durationSec > 0 && (
                  <div className="flex-1 min-w-[160px] flex items-center gap-2.5" dir="ltr">
                    <span className="text-[11px] font-mono tabular-nums text-[#5C564E] dark:text-[#A49C8F]">
                      {formatAudioTime(currentTimeSec)}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={durationSec || 0}
                      step={0.1}
                      value={currentTimeSec}
                      onChange={handleSeek}
                      aria-label="موضع التشغيل الصوتي"
                      className="flex-1 accent-[#2D5A43] dark:accent-[#6FA88A] cursor-pointer"
                    />
                    <span className="text-[11px] font-mono tabular-nums text-[#5C564E] dark:text-[#A49C8F]">
                      {formatAudioTime(durationSec)}
                    </span>
                  </div>
                )}
              </div>

              {ttsError && (
                <p className="text-xs text-[#8A2626] dark:text-[#E59D9D]">{ttsError}</p>
              )}
            </div>

            {/* Editorial Cover Image */}
            <div className="rounded-xl overflow-hidden border border-[#E4DDD0] dark:border-[#2F2D28] bg-[#F1ECE1] dark:bg-[#24221E] aspect-[16/9]">
              {!imgFailed ? (
                <img
                  src={getArticleImage(article)}
                  alt={article.title}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-6 text-sm text-[#5C564E] dark:text-[#A49C8F]">
                  {article.category}
                </div>
              )}
            </div>

            {/* Warm Summary Deck */}
            <p className="p-5 rounded-xl bg-[#F4EFE4] dark:bg-[#24221E] border border-[#E4DDD0] dark:border-[#2F2D28] text-sm sm:text-base leading-relaxed text-[#2F2B26] dark:text-[#DCD5C7] font-medium">
              {article.summary}
            </p>

            {/* Long-form Reading Prose */}
            <div className={`space-y-5 text-[#27241F] dark:text-[#E2DCD0] ${proseSizeClass}`}>
              {paragraphs.map((para, idx) => (
                <p key={idx} className="text-pretty">
                  {para}
                </p>
              ))}
            </div>

            {/* Unboxed Tags */}
            {article.tags.length > 0 && (
              <div className="pt-6 border-t border-[#E4DDD0] dark:border-[#2F2D28] flex flex-wrap items-center gap-3 text-xs text-[#5C564E] dark:text-[#A49C8F]">
                <span className="font-semibold text-[#3B3730] dark:text-[#CEC7BA]">
                  موضوعات ذات صلة:
                </span>
                {article.tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      onSelectTag(tag);
                      cleanupAudio();
                      onClose();
                    }}
                    className="hover:text-[#2D5A43] dark:hover:text-[#6FA88A] underline-offset-4 hover:underline cursor-pointer transition-colors"
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            )}
          </div>
        </article>
      </div>
    </div>
  );
};
