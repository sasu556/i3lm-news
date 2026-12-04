import React, { useEffect, useState } from "react";
import { Download, Monitor, Smartphone, Share, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowGuide(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [showGuide]);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#F1ECE1] dark:bg-[#24221E] border border-[#E4DDD0] dark:border-[#2F2D28] text-[#1F1D1A] dark:text-[#EAE4D8] hover:bg-[#E8E1D3] dark:hover:bg-[#2D2B26] transition-colors cursor-pointer whitespace-nowrap"
      >
        <Download className="w-4 h-4 text-[#2D5A43] dark:text-[#6FA88A]" />
        <span>تثبيت التطبيق</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1D1A]/60 dark:bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setShowGuide(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div
            className="w-full max-w-md rounded-xl bg-[#FFFEFA] dark:bg-[#1E1D1A] border border-[#E4DDD0] dark:border-[#2F2D28] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#E4DDD0] dark:border-[#2F2D28] bg-[#F8F5EE] dark:bg-[#171614] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 text-[#2D5A43] dark:text-[#6FA88A]" />
                <h2
                  id="pwa-guide-title"
                  className="font-display text-xl font-bold text-[#1F1D1A] dark:text-[#EAE4D8]"
                >
                  تثبيت تطبيق «إعلم»
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="إغلاق نافذة التثبيت"
                className="p-1.5 rounded-lg text-[#5C564E] dark:text-[#A49C8F] hover:bg-[#EFE9DC] dark:hover:bg-[#272521] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm text-[#3B3730] dark:text-[#D5CEC2]">
              {isIOS ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 font-semibold text-[#1F1D1A] dark:text-[#EAE4D8]">
                    <Smartphone className="w-4 h-4 text-[#2D5A43] dark:text-[#6FA88A]" />
                    <span>على الآيفون والآيباد (Safari)</span>
                  </div>
                  <ol className="space-y-2 text-xs leading-relaxed text-[#5C564E] dark:text-[#B5AEA2] list-decimal list-inside">
                    <li>
                      اضغط على أيقونة <strong>المشاركة</strong>{" "}
                      <Share className="inline w-3.5 h-3.5 mx-0.5 text-[#2D5A43] dark:text-[#6FA88A]" />{" "}
                      في شريط متصفح Safari.
                    </li>
                    <li>
                      مرّر للأسفل واختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
                    </li>
                    <li>اضغط <strong>إضافة (Add)</strong> ليظهر التطبيق على شاشتك الرئيسية.</li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-lg bg-[#F4EFE4] dark:bg-[#24221E] border border-[#E4DDD0] dark:border-[#2F2D28] space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#1F1D1A] dark:text-[#EAE4D8]">
                      <Monitor className="w-4 h-4 text-[#2D5A43] dark:text-[#6FA88A]" />
                      <span>على الكمبيوتر (Chrome / Edge)</span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#5C564E] dark:text-[#B5AEA2]">
                      افتح التطبيق في نافذة متصفح مستقلة، ثم اضغط على أيقونة التثبيت في شريط العنوان أو من قائمة المتصفح اختر <strong>تثبيت إعلم (Install App)</strong> ليُضاف مباشرة إلى سطح المكتب.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-lg bg-[#F4EFE4] dark:bg-[#24221E] border border-[#E4DDD0] dark:border-[#2F2D28] space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#1F1D1A] dark:text-[#EAE4D8]">
                      <Smartphone className="w-4 h-4 text-[#2D5A43] dark:text-[#6FA88A]" />
                      <span>على الهواتف (Android / iOS)</span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#5C564E] dark:text-[#B5AEA2]">
                      في متصفح Chrome على أندرويد اختر <strong>الإضافة إلى الشاشة الرئيسية</strong>، وفي Safari على آيفون اضغط <strong>مشاركة ← إضافة إلى الشاشة الرئيسية</strong>.
                    </p>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full py-2 rounded-lg text-xs font-semibold bg-[#2D5A43] hover:bg-[#244A36] dark:bg-[#6FA88A] dark:hover:bg-[#5D9678] text-white dark:text-[#141A16] transition-colors cursor-pointer"
              >
                حسناً
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
