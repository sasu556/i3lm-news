import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Clock,
  Bookmark,
  BookmarkCheck,
  Share2,
  Search,
  RefreshCw,
  AlertCircle,
  FileText,
  Mail,
  Sun,
  Moon,
  ChevronLeft,
  Sprout,
  CheckCircle2,
} from "lucide-react";
import { Article, NewsResponse, NotificationSettings } from "./types";
import { getArticleImage } from "./categoryVisuals";
import { STATIC_FALLBACK_ARTICLES } from "./fallbackArticles";
import { ArticleReaderModal } from "./components/ArticleReaderModal";
import { EmailSettingsModal } from "./components/EmailSettingsModal";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { OfflineIndicator } from "./components/OfflineIndicator";

const buildApiUrl = (endpoint: string) => {
  if (isStaticHostingHost()) {
    const base = import.meta.env.BASE_URL || "./";
    const normalizedBase = base.endsWith("/") ? base : `${base}/`;
    return `${normalizedBase}${endpoint.replace(/^\/+/, "")}`;
  }
  return `/${endpoint.replace(/^\/+/, "")}`;
};

const isStaticHostingHost = () => {
  if (typeof window === "undefined") return false;
  return window.location.hostname.endsWith(".github.io");
};

const CATEGORIES = [
  "الكل",
  "تكنولوجيا زراعية وهيدروبونيك",
  "تكنولوجيا",
  "علوم وفضاء",
  "صحة وطب",
  "بيئة ومناخ",
  "ثقافة رقمية",
] as const;

const GENERATION_CATEGORIES = [
  "تلقائي",
  "تكنولوجيا زراعية وهيدروبونيك",
  "تكنولوجيا",
  "علوم وفضاء",
  "صحة وطب",
  "بيئة ومناخ",
  "ثقافة رقمية",
] as const;

export default function App() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [nextGenTime, setNextGenTime] = useState<number>(Date.now() + 4 * 60 * 60 * 1000);
  const [currentTime, setCurrentTime] = useState<number>(Date.now());
  const [intervalHours, setIntervalHours] = useState<number>(4);
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings | null>(null);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isStaticMode, setIsStaticMode] = useState<boolean>(false);
  const [selectedGenCategory, setSelectedGenCategory] = useState<string>("تلقائي");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [autoPublishedNotice, setAutoPublishedNotice] = useState<Article | null>(null);

  // Filters & search
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<string>("الكل");
  const [showBookmarksOnly, setShowBookmarksOnly] = useState<boolean>(false);

  // Bookmarks & Reader
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("news_bookmarks");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null);
  const [isEmailModalOpen, setIsEmailModalOpen] = useState<boolean>(false);
  const [showResetConfirm, setShowResetConfirm] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Eye-comfort theme: Warm daylight paper default, toggleable to warm low-glare charcoal night mode
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem("news_theme") === "dark";
    } catch {
      return false;
    }
  });

  const knownArticleIdsRef = useRef<Set<string>>(new Set());
  const hasLoadedOnceRef = useRef<boolean>(false);
  const zeroRefreshTriggeredRef = useRef<boolean>(false);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add("dark");
      localStorage.setItem("news_theme", "dark");
    } else {
      root.classList.remove("dark");
      localStorage.setItem("news_theme", "light");
    }
  }, [isDark]);

  useEffect(() => {
    localStorage.setItem("news_bookmarks", JSON.stringify(bookmarkedIds));
  }, [bookmarkedIds]);

  const activateStaticFallback = useCallback((permanentStatic = false) => {
    if (permanentStatic) {
      setIsStaticMode(true);
    }
    setErrorMsg(null);
    knownArticleIdsRef.current = new Set(STATIC_FALLBACK_ARTICLES.map((a) => a.id));
    hasLoadedOnceRef.current = true;
    zeroRefreshTriggeredRef.current = false;
    setArticles((prev) => (prev.length > 0 ? prev : STATIC_FALLBACK_ARTICLES));
    if (permanentStatic) {
      setNotificationSettings(null);
    }
  }, []);

  const fetchNews = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    if (!silent) setErrorMsg(null);

    if (isStaticHostingHost()) {
      activateStaticFallback(true);
      if (!silent) setIsLoading(false);
      return;
    }

    try {
      const res = await fetch(buildApiUrl("api/news"));
      const contentType = res.headers.get("content-type") || "";
      if (res.status === 404 || res.status === 405 || (res.ok && !contentType.includes("application/json"))) {
        activateStaticFallback(true);
        return;
      }
      if (!res.ok || !contentType.includes("application/json")) {
        if (!hasLoadedOnceRef.current) {
          activateStaticFallback(false);
          return;
        }
        throw new Error("تعذر الاتصال بخادم الأخبار.");
      }

      const data: NewsResponse = await res.json();

      if (hasLoadedOnceRef.current) {
        const newlyAdded = data.articles.find(
          (a) => !knownArticleIdsRef.current.has(a.id)
        );
        if (newlyAdded) {
          setAutoPublishedNotice(newlyAdded);
        }
      }

      knownArticleIdsRef.current = new Set(data.articles.map((a) => a.id));
      hasLoadedOnceRef.current = true;
      zeroRefreshTriggeredRef.current = false;
      setIsStaticMode(false);

      setArticles(data.articles);
      setNextGenTime(data.nextGenerationTime);
      setCurrentTime(data.currentTime);
      setIntervalHours(data.intervalHours || 4);
      setNotificationSettings(data.notificationSettings || null);
    } catch (err: any) {
      if (!hasLoadedOnceRef.current) {
        activateStaticFallback(false);
      } else if (!silent) {
        setErrorMsg(err?.message || "حدث خطأ أثناء جلب المقالات.");
      }
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [activateStaticFallback]);

  // Initial load + 1-second local clock + 30-second background silent polling
  useEffect(() => {
    fetchNews(false);

    const clockTimer = setInterval(() => {
      setCurrentTime((prev) => prev + 1000);
    }, 1000);

    const backgroundPoll = setInterval(() => {
      if (!isStaticMode && !isStaticHostingHost()) {
        fetchNews(true);
      }
    }, 30000);

    return () => {
      clearInterval(clockTimer);
      clearInterval(backgroundPoll);
    };
  }, [fetchNews, isStaticMode]);

  // Trigger silent sync automatically when the 4-hour countdown reaches 00:00:00
  useEffect(() => {
    if (isStaticMode) return;
    const remaining = nextGenTime - currentTime;
    if (hasLoadedOnceRef.current && remaining <= 0 && !zeroRefreshTriggeredRef.current && !isGenerating) {
      zeroRefreshTriggeredRef.current = true;
      const timer = setTimeout(() => {
        fetchNews(true);
      }, 2500);
      return () => clearTimeout(timer);
    }
  }, [nextGenTime, currentTime, isGenerating, isStaticMode, fetchNews]);

  const handleForceGenerate = async (categoryOverride?: string) => {
    if (isGenerating || isStaticMode) return;
    setIsGenerating(true);
    setErrorMsg(null);

    try {
      const categoryToUse = categoryOverride ?? selectedGenCategory;
      const res = await fetch(buildApiUrl("api/news/generate"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: categoryToUse }),
      });

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        activateStaticFallback(true);
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "تعذر توليد المقال الجديد.");
      }

      setIsStaticMode(false);
      knownArticleIdsRef.current.add(data.article.id);
      setArticles((prev) => [data.article, ...prev]);
      setNextGenTime(data.nextGenerationTime);
      setCurrentTime(data.currentTime);
      if (data.notificationSettings) {
        setNotificationSettings(data.notificationSettings);
      }
      setSelectedArticle(data.article);
    } catch (err: any) {
      setErrorMsg(err?.message || "حدث خطأ أثناء توليد المقال بالذكاء الاصطناعي.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleResetDB = async () => {
    setShowResetConfirm(false);
    if (isStaticMode) {
      activateStaticFallback();
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch(buildApiUrl("api/news/reset"), { method: "POST" });
      const contentType = res.headers.get("content-type") || "";
      if (res.ok && contentType.includes("application/json")) {
        const data = await res.json();
        knownArticleIdsRef.current = new Set(data.articles.map((a: Article) => a.id));
        setArticles(data.articles);
        setNextGenTime(data.nextGenerationTime);
        setCurrentTime(data.currentTime);
        if (data.notificationSettings) {
          setNotificationSettings(data.notificationSettings);
        }
      }
    } catch {
      setErrorMsg("تعذر إعادة ضبط الأرشيف.");
    } finally {
      setIsLoading(false);
    }
  };

  const toggleBookmark = (id: string, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    setBookmarkedIds((prev) =>
      prev.includes(id) ? prev.filter((bId) => bId !== id) : [...prev, id]
    );
  };

  const triggerShare = (article: Article, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const url = `${window.location.origin}${window.location.pathname}#article-${article.id}`;
    navigator.clipboard.writeText(`${article.title} — ${url}`);
    setCopiedId(article.id);
    setTimeout(() => setCopiedId(null), 2200);
  };

  // Countdown Calculations (4 hours)
  const intervalMs = intervalHours * 60 * 60 * 1000;
  const remainingMs = Math.max(0, nextGenTime - currentTime);
  const hours = Math.floor(remainingMs / (1000 * 60 * 60));
  const minutes = Math.floor((remainingMs % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((remainingMs % (1000 * 60)) / 1000);
  const percentElapsed = Math.min(
    100,
    Math.max(0, ((intervalMs - remainingMs) / intervalMs) * 100)
  );

  // Filter Articles
  const filteredArticles = articles.filter((art) => {
    const matchesCategory =
      selectedCategory === "الكل" || art.category === selectedCategory;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      art.title.toLowerCase().includes(q) ||
      art.summary.toLowerCase().includes(q) ||
      art.content.toLowerCase().includes(q) ||
      art.tags.some((t) => t.toLowerCase().includes(q));
    const matchesBookmark = !showBookmarksOnly || bookmarkedIds.includes(art.id);
    return matchesCategory && matchesSearch && matchesBookmark;
  });

  // Archive Stats
  const totalArticles = articles.length;
  const categoryCounts = articles.reduce((acc, current) => {
    acc[current.category] = (acc[current.category] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const renderArabicDate = (timestamp: number) => {
    const diff = Math.max(0, currentTime - timestamp);
    const mins = Math.floor(diff / 60000);
    const hrs = Math.floor(mins / 60);
    const days = Math.floor(hrs / 24);

    if (mins < 1) return "الآن";
    if (mins < 60) return `منذ ${mins} دقيقة`;
    if (hrs < 24) {
      if (hrs === 1) return "منذ ساعة";
      if (hrs === 2) return "منذ ساعتين";
      if (hrs < 11) return `منذ ${hrs} ساعات`;
      return `منذ ${hrs} ساعة`;
    }
    if (days === 1) return "أمس";
    if (days === 2) return "منذ يومين";
    return `منذ ${days} أيام`;
  };

  const showLeadSplit =
    filteredArticles.length > 0 &&
    selectedCategory === "الكل" &&
    !showBookmarksOnly &&
    searchQuery.trim() === "";

  const leadArticle = showLeadSplit ? filteredArticles[0] : null;
  const gridArticles = showLeadSplit ? filteredArticles.slice(1) : filteredArticles;

  return (
    <div
      dir="rtl"
      className="min-h-screen flex flex-col bg-[#F8F5EE] dark:bg-[#171614] text-[#1F1D1A] dark:text-[#EAE4D8] transition-colors duration-200"
    >
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-[#E4DDD0] dark:border-[#2F2D28] bg-[#F8F5EE]/95 dark:bg-[#171614]/95 backdrop-blur-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              setSelectedCategory("الكل");
              setShowBookmarksOnly(false);
              setSearchQuery("");
            }}
            className="font-display text-2xl font-bold tracking-tight text-[#1F1D1A] dark:text-[#F2ECE1] whitespace-nowrap shrink-0 cursor-pointer"
          >
            إعلم
          </button>

          {/* Zone 2: Concise Single-Line Navigation */}
          <nav
            aria-label="التنقل الرئيسي"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#5C564E] dark:text-[#B5AEA2]"
          >
            <button
              type="button"
              onClick={() => {
                setSelectedCategory("الكل");
                setShowBookmarksOnly(false);
              }}
              className={`hover:text-[#1F1D1A] dark:hover:text-[#F2ECE1] transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                selectedCategory === "الكل" && !showBookmarksOnly
                  ? "text-[#2D5A43] dark:text-[#6FA88A] border-b border-[#2D5A43] dark:border-[#6FA88A]"
                  : ""
              }`}
            >
              الرئيسية
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory("تكنولوجيا زراعية وهيدروبونيك");
                setShowBookmarksOnly(false);
              }}
              className={`hover:text-[#1F1D1A] dark:hover:text-[#F2ECE1] transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                selectedCategory === "تكنولوجيا زراعية وهيدروبونيك" && !showBookmarksOnly
                  ? "text-[#2D5A43] dark:text-[#6FA88A] border-b border-[#2D5A43] dark:border-[#6FA88A]"
                  : ""
              }`}
            >
              الهيدروبونيك
            </button>
            <button
              type="button"
              onClick={() => {
                setShowBookmarksOnly(true);
                setSelectedCategory("الكل");
              }}
              className={`hover:text-[#1F1D1A] dark:hover:text-[#F2ECE1] transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                showBookmarksOnly
                  ? "text-[#2D5A43] dark:text-[#6FA88A] border-b border-[#2D5A43] dark:border-[#6FA88A]"
                  : ""
              }`}
            >
              المحفوظات ({bookmarkedIds.length})
            </button>
            {!isStaticMode && (
              <button
                type="button"
                onClick={() => setIsEmailModalOpen(true)}
                className="hover:text-[#1F1D1A] dark:hover:text-[#F2ECE1] transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5"
              >
                إشعارات البريد
              </button>
            )}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            {!isStaticMode ? (
              <button
                type="button"
                onClick={() => handleForceGenerate()}
                disabled={isGenerating || isLoading}
                className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-[#2D5A43] hover:bg-[#244A36] dark:bg-[#6FA88A] dark:hover:bg-[#5D9678] text-white dark:text-[#141A16] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              >
                {isGenerating && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>{isGenerating ? "جارٍ التحرير..." : "توليد مقال الآن"}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setShowBookmarksOnly((prev) => !prev);
                  setSelectedCategory("الكل");
                }}
                className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-[#2D5A43] hover:bg-[#244A36] dark:bg-[#6FA88A] dark:hover:bg-[#5D9678] text-white dark:text-[#141A16] transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>{showBookmarksOnly ? "عرض كل المقالات" : `المحفوظات (${bookmarkedIds.length})`}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Editorial Intro & Eye-Comfort Utility Toolbar */}
        <section className="space-y-5 pb-6 border-b border-[#E4DDD0] dark:border-[#2F2D28]">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1F1D1A] dark:text-[#F2ECE1] [text-wrap:balance]">
                النشرة العلمية وتقارير الزراعة الذكية
              </h1>
              <p className="text-sm text-[#5C564E] dark:text-[#B5AEA2] leading-relaxed">
                {isStaticMode
                  ? "نسخة قراءة أرشيفية سريعة بتصميم ورقي هادئ ومريح للعين، مع دعم القراءة الصوتية وحفظ المقالات وتثبيت التطبيق."
                  : `مقالات وتحليلات علمية وتقنية تُكتب وتُنشر تلقائياً كل ${intervalHours} ساعات في الخلفية بتصميم ورقي هادئ ومريح للقراءة.`}
              </p>
            </div>

            {/* Workspace Toolbar Controls (Eye-Comfort Mode + Email Alerts Shortcut) */}
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsDark((prev) => !prev)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#F1ECE1] dark:bg-[#24221E] border border-[#E4DDD0] dark:border-[#2F2D28] text-[#1F1D1A] dark:text-[#EAE4D8] hover:bg-[#E8E1D3] dark:hover:bg-[#2D2B26] transition-colors cursor-pointer whitespace-nowrap"
              >
                {isDark ? (
                  <>
                    <Sun className="w-4 h-4 text-[#D4A76A]" />
                    <span>الوضع الورقي الدافئ</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4 text-[#2D5A43]" />
                    <span>الوضع الليلي الهادي</span>
                  </>
                )}
              </button>

              {!isStaticMode && (
                <button
                  type="button"
                  onClick={() => setIsEmailModalOpen(true)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#F1ECE1] dark:bg-[#24221E] border border-[#E4DDD0] dark:border-[#2F2D28] text-[#1F1D1A] dark:text-[#EAE4D8] hover:bg-[#E8E1D3] dark:hover:bg-[#2D2B26] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Mail className="w-4 h-4 text-[#2D5A43] dark:text-[#6FA88A]" />
                  <span>
                    {notificationSettings?.enabled && notificationSettings?.email
                      ? "البريد مفعّل"
                      : "تنبيهات البريد"}
                  </span>
                </button>
              )}

              <PWAInstallButton />
            </div>
          </div>

          {/* Search & Category Filter Row */}
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#787168] dark:text-[#9A9285]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث في العناوين أو الكلمات المفتاحية..."
                className="w-full pl-4 pr-10 py-2.5 rounded-lg bg-[#FFFEFA] dark:bg-[#201F1C] border border-[#DED6C8] dark:border-[#34312B] text-sm text-[#1F1D1A] dark:text-[#EAE4D8] placeholder-[#8E867B] focus:outline-none focus:border-[#2D5A43] dark:focus:border-[#6FA88A]"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
              {CATEGORIES.map((cat) => {
                const isActive = selectedCategory === cat && !showBookmarksOnly;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat);
                      setShowBookmarksOnly(false);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isActive
                        ? "bg-[#2D5A43] dark:bg-[#6FA88A] text-white dark:text-[#141A16]"
                        : "bg-[#F1ECE1] dark:bg-[#201F1C] text-[#5C564E] dark:text-[#B5AEA2] hover:text-[#1F1D1A] dark:hover:text-[#EAE4D8] border border-[#E4DDD0] dark:border-[#2F2D28]"
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setShowBookmarksOnly((prev) => !prev);
                  setSelectedCategory("الكل");
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  showBookmarksOnly
                    ? "bg-[#2D5A43] dark:bg-[#6FA88A] text-white dark:text-[#141A16]"
                    : "bg-[#F1ECE1] dark:bg-[#201F1C] text-[#5C564E] dark:text-[#B5AEA2] hover:text-[#1F1D1A] dark:hover:text-[#EAE4D8] border border-[#E4DDD0] dark:border-[#2F2D28]"
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>المحفوظات ({bookmarkedIds.length})</span>
              </button>
            </div>
          </div>
        </section>

        {/* Live Background Auto-Publish Notice */}
        {autoPublishedNotice && (
          <div className="p-4 rounded-xl bg-[#EAF3EE] dark:bg-[#1D2D24] border border-[#C5DEC9] dark:border-[#2E4D3B] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-[#1E4D3B] dark:text-[#BCE3CD]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                تم نشر مقال جديد تلقائياً في الخلفية: <strong>{autoPublishedNotice.title}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedArticle(autoPublishedNotice);
                  setAutoPublishedNotice(null);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#2D5A43] text-white hover:bg-[#244A36] cursor-pointer whitespace-nowrap"
              >
                قراءة الآن
              </button>
              <button
                type="button"
                onClick={() => setAutoPublishedNotice(null)}
                className="px-2.5 py-1.5 rounded-lg text-xs text-[#2D5A43] dark:text-[#9FD1B5] hover:underline cursor-pointer"
              >
                تجاهل
              </button>
            </div>
          </div>
        )}

        {/* Main 12-Column Editorial Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Primary Reading Column (8 cols) */}
          <section className="lg:col-span-8 space-y-6">
            {errorMsg && articles.length > 0 && (
              <div className="p-4 rounded-xl bg-[#FAF2E4] dark:bg-[#2B2419] border border-[#E8D5B5] dark:border-[#4A3B23] flex items-center justify-between gap-3 text-xs text-[#7A4E12] dark:text-[#E2BC84]">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="px-2.5 py-1 rounded-md hover:underline cursor-pointer shrink-0"
                >
                  إغلاق
                </button>
              </div>
            )}

            {isLoading ? (
              <div className="p-16 rounded-xl bg-[#FFFEFA] dark:bg-[#201F1C] border border-[#E4DDD0] dark:border-[#2F2D28] text-center space-y-3">
                <RefreshCw className="w-6 h-6 text-[#2D5A43] dark:text-[#6FA88A] animate-spin mx-auto" />
                <p className="text-sm text-[#5C564E] dark:text-[#B5AEA2]">
                  جارٍ تحميل الأرشيف التحريري وتحديث جدول النشر...
                </p>
              </div>
            ) : errorMsg && articles.length === 0 ? (
              <div className="p-8 rounded-xl bg-[#FBECEC] dark:bg-[#2B1F1F] border border-[#E8C5C5] dark:border-[#4D2E2E] text-center space-y-3">
                <AlertCircle className="w-7 h-7 text-[#8A2626] dark:text-[#E59D9D] mx-auto" />
                <h2 className="font-display text-lg font-bold text-[#6E1E1E] dark:text-[#F0B5B5]">
                  تعذر إتمام العملية
                </h2>
                <p className="text-sm text-[#5C564E] dark:text-[#D5C9C9] max-w-md mx-auto">
                  {errorMsg}
                </p>
                <button
                  type="button"
                  onClick={() => fetchNews(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#FFFEFA] dark:bg-[#171614] border border-[#DED6C8] dark:border-[#34312B] cursor-pointer"
                >
                  إعادة المحاولة
                </button>
              </div>
            ) : filteredArticles.length === 0 ? (
              <div className="p-16 rounded-xl bg-[#FFFEFA] dark:bg-[#201F1C] border border-[#E4DDD0] dark:border-[#2F2D28] text-center space-y-2">
                <FileText className="w-8 h-8 text-[#8E867B] mx-auto" />
                <h2 className="font-display text-xl font-bold text-[#1F1D1A] dark:text-[#EAE4D8]">
                  لا توجد مقالات مطابقة
                </h2>
                <p className="text-sm text-[#5C564E] dark:text-[#B5AEA2] max-w-sm mx-auto">
                  {showBookmarksOnly
                    ? "لم تقم بحفظ أي مقالات بعد. استخدم أيقونة الحفظ على أي مقال لإضافته هنا."
                    : "جرّب اختيار تصنيف آخر أو تعديل عبارة البحث."}
                </p>
              </div>
            ) : (
              <>
                {/* Tier 1: Lead Story Feature */}
                {leadArticle && (
                  <article
                    onClick={() => setSelectedArticle(leadArticle)}
                    className="rounded-xl overflow-hidden bg-[#FFFEFA] dark:bg-[#201F1C] border border-[#E4DDD0] dark:border-[#2F2D28] grid grid-cols-1 md:grid-cols-12 items-stretch cursor-pointer group hover:border-[#C9BFA9] dark:hover:border-[#464239] transition-colors"
                  >
                    <div className="md:col-span-5 bg-[#F1ECE1] dark:bg-[#262420] min-h-[220px]">
                      {!failedImages[leadArticle.id] ? (
                        <img
                          src={getArticleImage(leadArticle)}
                          alt={leadArticle.title}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [leadArticle.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center p-6 text-sm text-[#5C564E] dark:text-[#A49C8F]">
                          {leadArticle.category}
                        </div>
                      )}
                    </div>

                    <div className="md:col-span-7 p-6 flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C564E] dark:text-[#A49C8F]">
                          <span className="font-semibold text-[#2D5A43] dark:text-[#6FA88A]">
                            {leadArticle.category}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{renderArabicDate(leadArticle.date)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{leadArticle.readingTime} قراءة</span>
                        </div>

                        <h2 className="font-display text-2xl sm:text-3xl font-bold leading-[1.45] text-[#1F1D1A] dark:text-[#F2ECE1] group-hover:text-[#2D5A43] dark:group-hover:text-[#6FA88A] transition-colors [text-wrap:balance]">
                          {leadArticle.title}
                        </h2>

                        <p className="text-sm leading-relaxed text-[#4F4A42] dark:text-[#C5BEB1] line-clamp-3">
                          {leadArticle.summary}
                        </p>
                      </div>

                      <div className="pt-4 border-t border-[#ECE6DA] dark:border-[#2C2A25] flex flex-wrap items-center justify-between gap-3 text-xs text-[#5C564E] dark:text-[#A49C8F]">
                        <div className="min-w-0 space-y-0.5">
                          <span className="block truncate">{leadArticle.author}</span>
                          <span className="block truncate text-[11px] text-[#3B3730] dark:text-[#CEC7BA]">
                            المصدر: {leadArticle.source}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => toggleBookmark(leadArticle.id, e)}
                            aria-label="حفظ المقال"
                            className="p-1.5 rounded-md hover:bg-[#F1ECE1] dark:hover:bg-[#2B2924] transition-colors cursor-pointer"
                          >
                            {bookmarkedIds.includes(leadArticle.id) ? (
                              <BookmarkCheck className="w-4 h-4 text-[#2D5A43] dark:text-[#6FA88A]" />
                            ) : (
                              <Bookmark className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => triggerShare(leadArticle, e)}
                            className="px-2 py-1 rounded-md hover:bg-[#F1ECE1] dark:hover:bg-[#2B2924] transition-colors cursor-pointer inline-flex items-center gap-1"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>{copiedId === leadArticle.id ? "نُسخ" : "مشاركة"}</span>
                          </button>
                          <span className="font-semibold text-[#2D5A43] dark:text-[#6FA88A] inline-flex items-center gap-0.5">
                            اقرأ المقال
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </div>
                    </div>
                  </article>
                )}

                {/* Tier 2: Secondary Features Grid */}
                {gridArticles.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {gridArticles.map((art) => {
                      const isBookmarked = bookmarkedIds.includes(art.id);
                      return (
                        <article
                          key={art.id}
                          onClick={() => setSelectedArticle(art)}
                          className="rounded-xl overflow-hidden bg-[#FFFEFA] dark:bg-[#201F1C] border border-[#E4DDD0] dark:border-[#2F2D28] flex flex-col cursor-pointer group hover:border-[#C9BFA9] dark:hover:border-[#464239] transition-colors"
                        >
                          <div className="aspect-[4/3] bg-[#F1ECE1] dark:bg-[#262420] overflow-hidden border-b border-[#E4DDD0] dark:border-[#2F2D28]">
                            {!failedImages[art.id] ? (
                              <img
                                src={getArticleImage(art)}
                                alt={art.title}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFailedImages((prev) => ({ ...prev, [art.id]: true }))
                                }
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center p-6 text-xs text-[#5C564E] dark:text-[#A49C8F]">
                                {art.category}
                              </div>
                            )}
                          </div>

                          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                            <div className="space-y-2.5">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C564E] dark:text-[#A49C8F]">
                                <span className="font-semibold text-[#2D5A43] dark:text-[#6FA88A]">
                                  {art.category}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{renderArabicDate(art.date)}</span>
                                <span aria-hidden="true">·</span>
                                <span>{art.readingTime}</span>
                              </div>

                              <h3 className="font-display text-xl font-bold leading-[1.45] text-[#1F1D1A] dark:text-[#F2ECE1] group-hover:text-[#2D5A43] dark:group-hover:text-[#6FA88A] transition-colors [text-wrap:balance]">
                                {art.title}
                              </h3>

                              <p className="text-sm leading-relaxed text-[#5C564E] dark:text-[#B5AEA2] line-clamp-3">
                                {art.summary}
                              </p>
                            </div>

                            <div className="pt-3.5 border-t border-[#ECE6DA] dark:border-[#2C2A25] flex items-center justify-between gap-2 text-xs text-[#5C564E] dark:text-[#A49C8F]">
                              <div className="min-w-0 space-y-0.5">
                                <span className="block truncate">{art.author}</span>
                                <span className="block truncate text-[11px] text-[#3B3730] dark:text-[#CEC7BA]">
                                  المصدر: {art.source}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={(e) => toggleBookmark(art.id, e)}
                                  aria-label="حفظ المقال"
                                  className="p-1.5 rounded-md hover:bg-[#F1ECE1] dark:hover:bg-[#2B2924] transition-colors cursor-pointer"
                                >
                                  {isBookmarked ? (
                                    <BookmarkCheck className="w-4 h-4 text-[#2D5A43] dark:text-[#6FA88A]" />
                                  ) : (
                                    <Bookmark className="w-4 h-4" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => triggerShare(art, e)}
                                  className="px-2 py-1 rounded-md hover:bg-[#F1ECE1] dark:hover:bg-[#2B2924] transition-colors cursor-pointer inline-flex items-center gap-1"
                                >
                                  <Share2 className="w-3.5 h-3.5" />
                                  <span>{copiedId === art.id ? "نُسخ" : "مشاركة"}</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </section>

          {/* Right Editorial Utility Sidebar (4 cols) */}
          <aside className="lg:col-span-4 space-y-6">
            {!isStaticMode ? (
              <>
                {/* 1. 4-Hour Automated Background Scheduler Card */}
                <div className="p-6 rounded-xl bg-[#FFFEFA] dark:bg-[#201F1C] border border-[#E4DDD0] dark:border-[#2F2D28] space-y-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[#2D5A43] dark:text-[#6FA88A]" />
                      <h2 className="font-display text-xl font-bold text-[#1F1D1A] dark:text-[#F2ECE1]">
                        النشر التلقائي كل {intervalHours} ساعات
                      </h2>
                    </div>
                    <span className="text-xs font-medium text-[#5C564E] dark:text-[#A49C8F]">
                      يعمل في الخلفية
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-[#5C564E] dark:text-[#B5AEA2]">
                    يولّد الخادم مقالاً جديداً تلقائياً كل {intervalHours} ساعات، وتُحدّث هذه القائمة فور توفره دون إعادة تحميل الصفحة.
                  </p>

                  {/* Tabular Countdown */}
                  <div className="p-4 rounded-lg bg-[#F4EFE4] dark:bg-[#171614] border border-[#E4DDD0] dark:border-[#2F2D28] space-y-3">
                    <span className="block text-center text-xs text-[#5C564E] dark:text-[#A49C8F] font-medium">
                      الوقت المتبقي للمقال التلقائي القادم
                    </span>

                    <div
                      dir="ltr"
                      className="flex items-center justify-center gap-2 text-2xl font-mono tabular-nums font-semibold text-[#1F1D1A] dark:text-[#EAE4D8]"
                    >
                      <div className="px-3 py-1.5 rounded-md bg-[#FFFEFA] dark:bg-[#201F1C] border border-[#E4DDD0] dark:border-[#2F2D28] text-center">
                        <span>{String(hours).padStart(2, "0")}</span>
                        <span className="block text-[10px] font-sans text-[#5C564E] dark:text-[#A49C8F]">
                          ساعة
                        </span>
                      </div>
                      <span className="text-[#8E867B]">:</span>
                      <div className="px-3 py-1.5 rounded-md bg-[#FFFEFA] dark:bg-[#201F1C] border border-[#E4DDD0] dark:border-[#2F2D28] text-center">
                        <span>{String(minutes).padStart(2, "0")}</span>
                        <span className="block text-[10px] font-sans text-[#5C564E] dark:text-[#A49C8F]">
                          دقيقة
                        </span>
                      </div>
                      <span className="text-[#8E867B]">:</span>
                      <div className="px-3 py-1.5 rounded-md bg-[#FFFEFA] dark:bg-[#201F1C] border border-[#E4DDD0] dark:border-[#2F2D28] text-center">
                        <span>{String(seconds).padStart(2, "0")}</span>
                        <span className="block text-[10px] font-sans text-[#5C564E] dark:text-[#A49C8F]">
                          ثانية
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-[#5C564E] dark:text-[#A49C8F] font-mono tabular-nums">
                        <span>اكتمال الدورة {Math.round(percentElapsed)}%</span>
                        <span>{intervalHours}h</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[#E4DDD0] dark:bg-[#2F2D28] overflow-hidden">
                        <div
                          className="h-full bg-[#2D5A43] dark:bg-[#6FA88A] transition-all duration-1000"
                          style={{ width: `${percentElapsed}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Instant Generation Category Picker */}
                  <div className="space-y-2.5 pt-2 border-t border-[#ECE6DA] dark:border-[#2C2A25]">
                    <label
                      htmlFor="gen-category-select"
                      className="block text-xs font-semibold text-[#3B3730] dark:text-[#D5CEC2]"
                    >
                      توليد فوري لمجال محدد
                    </label>
                    <div className="flex items-center gap-2">
                      <select
                        id="gen-category-select"
                        value={selectedGenCategory}
                        onChange={(e) => setSelectedGenCategory(e.target.value)}
                        className="flex-1 px-3 py-2 rounded-lg bg-[#F8F5EE] dark:bg-[#171614] border border-[#DED6C8] dark:border-[#34312B] text-xs text-[#1F1D1A] dark:text-[#EAE4D8] focus:outline-none focus:border-[#2D5A43] dark:focus:border-[#6FA88A]"
                      >
                        {GENERATION_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat === "تلقائي" ? "اختيار متنوع تلقائي" : cat}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleForceGenerate()}
                        disabled={isGenerating}
                        className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#2D5A43] hover:bg-[#244A36] dark:bg-[#6FA88A] dark:hover:bg-[#5D9678] text-white dark:text-[#141A16] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        توليد
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleForceGenerate("تكنولوجيا زراعية وهيدروبونيك")}
                      disabled={isGenerating}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#F1ECE1] dark:bg-[#24221E] border border-[#E4DDD0] dark:border-[#2F2D28] text-[#2D5A43] dark:text-[#6FA88A] hover:bg-[#E8E1D3] dark:hover:bg-[#2D2B26] transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <Sprout className="w-3.5 h-3.5" />
                      <span>توليد مقال هيدروبونيك الآن</span>
                    </button>
                  </div>
                </div>

                {/* 2. Email Notifications Summary Card */}
                <div className="p-6 rounded-xl bg-[#FFFEFA] dark:bg-[#201F1C] border border-[#E4DDD0] dark:border-[#2F2D28] space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Mail className="w-4 h-4 text-[#2D5A43] dark:text-[#6FA88A]" />
                      <h2 className="font-display text-xl font-bold text-[#1F1D1A] dark:text-[#F2ECE1]">
                        إشعارات البريد الإلكتروني
                      </h2>
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-[#5C564E] dark:text-[#B5AEA2]">
                    {notificationSettings?.enabled && notificationSettings?.email
                      ? `الإشعارات التلقائية مفعّلة للبريد: ${notificationSettings.email}`
                      : "سجّل بريدك الإلكتروني لتصلك رسالة فور نشر كل مقال جديد كل 4 ساعات."}
                  </p>

                  {notificationSettings?.lastMessage && (
                    <p className="text-[11px] leading-relaxed p-2.5 rounded-lg bg-[#F4EFE4] dark:bg-[#171614] border border-[#E4DDD0] dark:border-[#2F2D28] text-[#5C564E] dark:text-[#B5AEA2]">
                      {notificationSettings.lastMessage}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => setIsEmailModalOpen(true)}
                    className="w-full px-4 py-2 rounded-lg text-xs font-semibold border border-[#DED6C8] dark:border-[#34312B] text-[#1F1D1A] dark:text-[#EAE4D8] hover:bg-[#F1ECE1] dark:hover:bg-[#272521] transition-colors cursor-pointer"
                  >
                    إدارة البريد والإشعارات
                  </button>
                </div>
              </>
            ) : (
              <div className="p-6 rounded-xl bg-[#FFFEFA] dark:bg-[#201F1C] border border-[#E4DDD0] dark:border-[#2F2D28] space-y-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#2D5A43] dark:text-[#6FA88A]" />
                  <h2 className="font-display text-xl font-bold text-[#1F1D1A] dark:text-[#F2ECE1]">
                    إصدار القراءة الثابت
                  </h2>
                </div>
                <p className="text-xs leading-relaxed text-[#5C564E] dark:text-[#B5AEA2]">
                  يُعرض هذا الإصدار على استضافة ملفات ثابتة (مثل GitHub Pages)، لذلك تتوفر جميع المقالات المرجعية والقراءة الصوتية وحفظ المقالات والبحث، بينما يتطلب التوليد التلقائي كل 4 ساعات وإرسال البريد تشغيل الخادم الكامل (<span className="font-mono">npm start</span>).
                </p>
              </div>
            )}

            {/* 3. Archive Distribution Card */}
            <div className="p-6 rounded-xl bg-[#FFFEFA] dark:bg-[#201F1C] border border-[#E4DDD0] dark:border-[#2F2D28] space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#ECE6DA] dark:border-[#2C2A25]">
                <h2 className="font-display text-xl font-bold text-[#1F1D1A] dark:text-[#F2ECE1]">
                  توزيع الأرشيف
                </h2>
                <span className="text-xs font-mono tabular-nums text-[#5C564E] dark:text-[#A49C8F]">
                  {totalArticles} مقالات
                </span>
              </div>

              <div className="space-y-3">
                {Object.entries(categoryCounts).map(([cat, count]) => {
                  const countNum = Number(count);
                  const ratio = totalArticles > 0 ? (countNum / totalArticles) * 100 : 0;
                  return (
                    <div key={cat} className="space-y-1">
                      <div className="flex justify-between text-xs text-[#3B3730] dark:text-[#D5CEC2]">
                        <span>{cat}</span>
                        <span className="font-mono tabular-nums text-[#5C564E] dark:text-[#A49C8F]">
                          {countNum}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[#ECE6DA] dark:bg-[#2F2D28] overflow-hidden">
                        <div
                          className="h-full bg-[#2D5A43]/80 dark:bg-[#6FA88A]/80"
                          style={{ width: `${ratio}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-[#ECE6DA] dark:border-[#2C2A25] flex items-center justify-between text-xs">
                {!showResetConfirm ? (
                  <button
                    type="button"
                    onClick={() => setShowResetConfirm(true)}
                    className="text-[#5C564E] dark:text-[#A49C8F] hover:text-[#1F1D1A] dark:hover:text-[#EAE4D8] underline-offset-4 hover:underline cursor-pointer"
                  >
                    إعادة ضبط الأرشيف التأسيسي
                  </button>
                ) : (
                  <div className="flex items-center gap-2 w-full justify-between">
                    <span className="text-[#8A2626] dark:text-[#E59D9D]">تأكيد الضبط؟</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleResetDB}
                        className="px-2.5 py-1 rounded bg-[#8A2626] text-white text-xs cursor-pointer"
                      >
                        نعم
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowResetConfirm(false)}
                        className="px-2.5 py-1 rounded bg-[#EFE9DC] dark:bg-[#2B2924] text-xs cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-[#E4DDD0] dark:border-[#2F2D28] bg-[#F4EFE4] dark:bg-[#141311] py-8 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#5C564E] dark:text-[#A49C8F]">
          <span>إعلم · نشرة علمية وتقنية بتصميم مريح للقراءة</span>
          <span>النشر التلقائي كل {intervalHours} ساعات · © 2026</span>
        </div>
      </footer>

      {/* Modals */}
      <ArticleReaderModal
        article={selectedArticle}
        isBookmarked={selectedArticle ? bookmarkedIds.includes(selectedArticle.id) : false}
        onToggleBookmark={(id) => toggleBookmark(id)}
        onClose={() => setSelectedArticle(null)}
        onSelectTag={(tag) => setSearchQuery(tag)}
        renderArabicDate={renderArabicDate}
      />

      <EmailSettingsModal
        isOpen={isEmailModalOpen}
        settings={notificationSettings}
        onClose={() => setIsEmailModalOpen(false)}
        onUpdated={(updated) => setNotificationSettings(updated)}
      />

      <OfflineIndicator />
    </div>
  );
}
