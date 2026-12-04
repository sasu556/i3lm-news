import React, { useEffect, useState } from "react";
import { Mail, Send, CheckCircle2, AlertCircle, Clock, X } from "lucide-react";
import { NotificationSettings } from "../types";

interface EmailSettingsModalProps {
  isOpen: boolean;
  settings: NotificationSettings | null;
  onClose: () => void;
  onUpdated: (settings: NotificationSettings) => void;
}

export const EmailSettingsModal: React.FC<EmailSettingsModalProps> = ({
  isOpen,
  settings,
  onClose,
  onUpdated,
}) => {
  const [email, setEmail] = useState(settings?.email || "");
  const [enabled, setEnabled] = useState(settings?.enabled || false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "warning" | "error";
    text: string;
    allowedTestEmail?: string;
  } | null>(null);

  useEffect(() => {
    if (settings) {
      setEmail(settings.email || "");
      setEnabled(settings.enabled);
    }
  }, [settings, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const base = import.meta.env.BASE_URL || "/";
      const normalizedBase = base.endsWith("/") ? base : `${base}/`;
      const res = await fetch(`${normalizedBase}api/notifications/settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, enabled }),
      });
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error("خدمة إشعارات البريد تتطلب تشغيل خادم التطبيق الكامل.");
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "تعذر حفظ إعدادات البريد الإلكتروني.");
      }
      onUpdated(data.notificationSettings);
      setFeedback({
        type: data.notificationSettings.providerConfigured ? "success" : "warning",
        text: data.notificationSettings.providerConfigured
          ? "تم حفظ تفضيلات البريد الإلكتروني وتفعيل التنبيهات كل 4 ساعات."
          : "تم حفظ بريدك الإلكتروني. لتفعيل الإرسال الفعلي، أضف RESEND_API_KEY أو إعدادات SMTP في Settings > Secrets.",
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "حدث خطأ أثناء حفظ الإعدادات.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestEmail = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const base = import.meta.env.BASE_URL || "/";
      const normalizedBase = base.endsWith("/") ? base : `${base}/`;
      const res = await fetch(`${normalizedBase}api/notifications/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error("خدمة إشعارات البريد تتطلب تشغيل خادم التطبيق الكامل.");
      }
      const data = await res.json();
      if (data.notificationSettings) {
        onUpdated(data.notificationSettings);
      }
      if (!res.ok && !data.logEntry) {
        throw new Error(data.error || "فشل إرسال الرسالة التجريبية.");
      }
      if (data.logEntry?.status === "sent") {
        setFeedback({
          type: "success",
          text: data.logEntry.detail,
        });
      } else if (data.logEntry?.status === "pending_config") {
        setFeedback({
          type: "warning",
          text: data.logEntry.detail,
          allowedTestEmail: data.logEntry.allowedTestEmail,
        });
      } else {
        setFeedback({
          type: "error",
          text: data.logEntry?.detail || "تعذر إرسال الرسالة التجريبية.",
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "تعذر إرسال الرسالة التجريبية.",
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1D1A]/60 dark:bg-black/75 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="email-settings-title"
    >
      <div
        className="w-full max-w-lg rounded-xl bg-[#FFFEFA] dark:bg-[#1E1D1A] border border-[#E4DDD0] dark:border-[#2F2D28] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E4DDD0] dark:border-[#2F2D28] bg-[#F8F5EE] dark:bg-[#171614] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Mail className="w-5 h-5 text-[#2D5A43] dark:text-[#6FA88A]" />
            <h2
              id="email-settings-title"
              className="font-display text-xl font-bold text-[#1F1D1A] dark:text-[#EAE4D8]"
            >
              إشعارات البريد الإلكتروني
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="p-1.5 rounded-lg text-[#5C564E] dark:text-[#A49C8F] hover:bg-[#EFE9DC] dark:hover:bg-[#272521] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-5">
          <p className="text-sm leading-relaxed text-[#5C564E] dark:text-[#B5AEA2]">
            استقبل ملخصاً باللغة العربية فور نشر أي مقال جديد تلقائياً كل 4 ساعات في الخلفية أو عند التوليد الفوري.
          </p>

          {/* Provider Status */}
          <div className="p-3.5 rounded-lg bg-[#F4EFE4] dark:bg-[#24221E] border border-[#E4DDD0] dark:border-[#2F2D28] text-xs space-y-1">
            <div className="flex items-center justify-between font-semibold text-[#1F1D1A] dark:text-[#EAE4D8]">
              <span>حالة خادم البريد على المنصة</span>
              <span
                className={
                  settings?.providerConfigured
                    ? "text-[#2D5A43] dark:text-[#6FA88A]"
                    : "text-[#8A5A19] dark:text-[#D4A76A]"
                }
              >
                {settings?.providerConfigured
                  ? `مهيأ (${settings.providerName})`
                  : "بانتظار إعداد المفاتيح"}
              </span>
            </div>
            {!settings?.providerConfigured && (
              <p className="text-[#5C564E] dark:text-[#A49C8F] leading-relaxed">
                لإرسال رسائل حقيقية في الخلفية، أضف <span className="font-mono">RESEND_API_KEY</span> أو بيانات <span className="font-mono">SMTP_HOST / SMTP_USER / SMTP_PASS</span> في لوحة <span className="font-semibold">Settings &gt; Secrets</span>.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label
              htmlFor="subscriber-email"
              className="block text-xs font-semibold text-[#3B3730] dark:text-[#D5CEC2]"
            >
              البريد الإلكتروني المستلم
            </label>
            <input
              id="subscriber-email"
              type="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#F8F5EE] dark:bg-[#171614] border border-[#DED6C8] dark:border-[#34312B] text-sm text-[#1F1D1A] dark:text-[#EAE4D8] placeholder-[#8E867B] focus:outline-none focus:border-[#2D5A43] dark:focus:border-[#6FA88A] text-left"
            />
          </div>

          <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-[#E4DDD0] dark:border-[#2F2D28] bg-[#F8F5EE] dark:bg-[#171614] cursor-pointer">
            <div>
              <span className="block text-sm font-semibold text-[#1F1D1A] dark:text-[#EAE4D8]">
                تفعيل الإرسال التلقائي كل 4 ساعات
              </span>
              <span className="block text-xs text-[#5C564E] dark:text-[#A49C8F]">
                إرسال تنبيه تلقائي فور كتابة مقال جديد في الخلفية
              </span>
            </div>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#2D5A43] cursor-pointer"
            />
          </label>

          {feedback && (
            <div
              className={`p-3.5 rounded-lg border text-xs leading-relaxed flex items-start gap-2.5 ${
                feedback.type === "success"
                  ? "bg-[#EAF3EE] dark:bg-[#1D2D24] border-[#C5DEC9] dark:border-[#2E4D3B] text-[#1E4D3B] dark:text-[#9FD1B5]"
                  : feedback.type === "warning"
                  ? "bg-[#FAF2E4] dark:bg-[#2B2419] border-[#E8D5B5] dark:border-[#4A3B23] text-[#7A4E12] dark:text-[#E2BC84]"
                  : "bg-[#FBECEC] dark:bg-[#2E1E1E] border-[#E8C5C5] dark:border-[#4D2E2E] text-[#8A2626] dark:text-[#E59D9D]"
              }`}
            >
              {feedback.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="space-y-2 flex-1">
                <span className="block">{feedback.text}</span>
                {feedback.allowedTestEmail && (
                  <button
                    type="button"
                    onClick={() => setEmail(feedback.allowedTestEmail!)}
                    className="inline-block px-2.5 py-1 rounded bg-[#7A4E12] text-white text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                  >
                    استخدام البريد المصرّح به ({feedback.allowedTestEmail})
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#2D5A43] hover:bg-[#244A36] dark:bg-[#6FA88A] dark:hover:bg-[#5D9678] text-white dark:text-[#141A16] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {saving ? "جارٍ الحفظ..." : "حفظ الإعدادات"}
            </button>

            <button
              type="button"
              disabled={testing || !email.trim()}
              onClick={handleTestEmail}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium border border-[#DED6C8] dark:border-[#34312B] text-[#1F1D1A] dark:text-[#EAE4D8] hover:bg-[#F1ECE1] dark:hover:bg-[#272521] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{testing ? "جارٍ الإرسال..." : "إرسال بريد تجريبي"}</span>
            </button>
          </div>

          {/* Recent Delivery Logs */}
          {settings && settings.logs.length > 0 && (
            <div className="pt-4 border-t border-[#E4DDD0] dark:border-[#2F2D28] space-y-2.5">
              <h3 className="text-xs font-semibold text-[#3B3730] dark:text-[#D5CEC2]">
                سجل الإشعارات الأخير
              </h3>
              <div className="max-h-36 overflow-y-auto space-y-2">
                {settings.logs.slice(0, 5).map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-lg bg-[#F8F5EE] dark:bg-[#171614] border border-[#E4DDD0] dark:border-[#2F2D28] text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#1F1D1A] dark:text-[#EAE4D8] truncate">
                        {log.recipient}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#5C564E] dark:text-[#A49C8F] font-mono tabular-nums shrink-0">
                        <Clock className="w-3 h-3" />
                        {new Date(log.timestamp).toLocaleTimeString("ar-EG", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5C564E] dark:text-[#A49C8F] leading-snug">
                      {log.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
