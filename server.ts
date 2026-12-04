import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import nodemailer from "nodemailer";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

const DB_PATH = path.join(process.cwd(), "news-db.json");
const INTERVAL_HOURS = 4;
const FOUR_HOURS_MS = INTERVAL_HOURS * 60 * 60 * 1000;

const CATEGORIES = [
  "تكنولوجيا",
  "علوم وفضاء",
  "صحة وطب",
  "بيئة ومناخ",
  "ثقافة رقمية",
  "تكنولوجيا زراعية وهيدروبونيك",
] as const;

interface Article {
  id: string;
  title: string;
  category: string;
  summary: string;
  content: string;
  date: number;
  author: string;
  source: string;
  sourceUrl?: string;
  readingTime: string;
  tags: string[];
}

interface NotificationLogEntry {
  id: string;
  timestamp: number;
  recipient: string;
  articleTitle: string;
  status: "sent" | "pending_config" | "error";
  detail: string;
  allowedTestEmail?: string;
}

interface StoredNotificationSettings {
  email: string;
  enabled: boolean;
  lastSentAt: number | null;
  lastStatus: "sent" | "pending_config" | "error" | null;
  lastMessage: string | null;
  logs: NotificationLogEntry[];
}

interface DatabaseSchema {
  articles: Article[];
  lastUpdated: number;
  notificationSettings: StoredNotificationSettings;
}

const HYDROPONICS_STARTER_ARTICLE: Article = {
  id: "seed-hydro-1",
  title: "مزارع الهيدروبونيك العمودية المدعومة بالذكاء الاصطناعي توفر 95% من مياه الري وتضاعف الإنتاج الحضري",
  category: "تكنولوجيا زراعية وهيدروبونيك",
  summary: "منظومة زراعة مائية مغلقة تعتمد على مستشعرات الأيونات والإضاءة الطيفية التكيفية لتحقيق استدامة غذائية عالية الجودة داخل المدن والمناطق الجافة.",
  content: `في تحول نوعي يعيد رسم خريطة الأمن الغذائي في المناطق الجافة وشبه الجافة، كشف تحالف من مراكز الأبحاث الزراعية والهندسية عن جيل متقدم من مزارع الهيدروبونيك العمودية المغلقة التي تُدار بالكامل عبر خوارزميات تعلم آلي متخصصة. تعتمد هذه المنشآت على تدوير المحاليل المغذية بدقة ميكرونية حول جذور النباتات دون تربة، مما يخفض استهلاك المياه بنسبة تصل إلى 95% مقارنة بالزراعة الحقلية التقليدية.

وأوضح المهندس الزراعي الدكتور طارق المنصور، المشرف على تطوير شبكات الاستشعار الحيوية في المشروع، قائلاً: "لا تكتفي الأنظمة الحديثة بضخ المياه والمغذيات وفق جداول ثابتة، بل تقرأ الإشارات الفسيولوجية لكل صف نباتي لحظة بلحظة. عندما ترصد الكاميرات الطيفية أي تغير طفيف في امتصاص الكلوروفيل أو درجة الحموضة، يعدل النظام تركيز النيتروجين والبوتاسيوم وطيف الإضاءة الفوتونية تلقائياً خلال ثوانٍ."

وتشير نتائج التشغيل التجريبي الممتدة على مدار ثمانية أشهر إلى ارتفاع إنتاجية المتر المربع الواحد من الخضروات الورقية والأعشاب الطبية بأكثر من أربعة أضعاف، مع خلو المحاصيل تماماً من المبيدات الكيميائية التقليدية. كما ساهم ربط هذه المزارع بألواح طاقة شمسية عالية الكفاءة في خفض التكلفة التشغيلية بنسبة ملحوظة، ما يفتح الباب أمام تعميم المزارع المائية المدمجة فوق أسطح المباني وفي المجمعات السكنية لتوفير غذاء طازج على مدار العام.`,
  date: Date.now() - 90 * 60 * 1000,
  author: "محرر الزراعة الذكية - ليلى الحسن",
  source: "منظمة الأغذية والزراعة (FAO) · أبحاث الزراعة الحضرية",
  sourceUrl: "https://www.fao.org/",
  readingTime: "4 دقائق",
  tags: ["هيدروبونيك", "زراعة_مائية", "تكنولوجيا_زراعية"],
};

const SEED_ARTICLES: Article[] = [
  HYDROPONICS_STARTER_ARTICLE,
  {
    id: "seed-1",
    title: "إطلاق أقوى كمبيوتر كمومي في الشرق الأوسط لحل معضلات المناخ",
    category: "تكنولوجيا",
    summary: "الكمبيوتر الكمومي الجديد يتميز بقدرات معالجة فائقة السرعة تسابق الزمن لمحاكاة التغير المناخي بدقة ونمذجة حلول طاقة رائدة بحلول عام 2027.",
    content: `في قفزة تكنولوجية غير مسبوقة تضع المنطقة في ريادة المعرفة العالمية، أعلنت الهيئة العليا للتطبيقات المتقدمة بالتنسيق مع مجالس الأبحاث التكنولوجية عن تشغيل أول كمبيوتر كمومي ذي كفاءة استثنائية تصل إلى 256 كيوبت فائق التوصيل. يهدف هذا المشروع التاريخي إلى إجراء محاكاة بيئية فائقة التعقيد للغلاف الجوي لكوكب الأرض والمستويات الحرارية للمحيطات.

وصرح رئيس الفريق العلمي للمشروع، الدكتور سليم العامري، في حوار حصري قائلاً: "نحن لا نطور مجرد حاسوب تقليدي أسرع، بل نفتح نافذة تفاعلية جديدة على ملامح كوكب الأرض بعد خمسين عاماً من الآن. إن القدرة على معالجة ملايين المتغيرات المعقدة في جزء من الثانية ستتيح لنا ابتكار مواد تنقية هواء جديدة تماماً وتوقع التداعيات البيئية بدقة مطلقة."

وتشير التقارير الأولية إلى أن النظام الجديد سيبدأ فوراً في معالجة سيناريوهات جفاف المياه وتطوير محفزات كيميائية لامتصاص غاز ثاني أكسيد الكربون من الجو وتسييله، ليكون نموذجاً حياً ومستداماً لحماية الثروات الطبيعية. يتوقع الخبراء أن تسهم مخرجات التشغيل في خفض الانبعاثات الحرارية العالمية المحاكاة بمقدار الربع من خلال ابتكار وسائط طاقة فائقة الحفظ والفعالية، محققاً بذلك نصراً علمياً فريداً للبشرية جمعاء.`,
    date: Date.now() - 3 * 60 * 60 * 1000,
    author: "الصحفي الرقمي - ماهر السعيد",
    source: "معهد أبحاث الحوسبة الكمومية والمناخ",
    sourceUrl: "https://quantum.gov/",
    readingTime: "4 دقائق",
    tags: ["أبحاث_كمومية", "الذكاء_الاصطناعي", "المناخ_الرقمي"],
  },
  {
    id: "seed-2",
    title: "مركبة الفضاء 'أوريون' تعثر على مؤشرات ميكروبية في بحار قمر المشتري 'أوروبا'",
    category: "علوم وفضاء",
    summary: "اكتشفت المجسات الطيفية لبعثة الفضاء ملامح أحماض أمينية ومواد عضوية طافية فوق السطح المتجمد مما يعزز فرضية الحياة المجهرية تحت الجليد.",
    content: `في واحدة من أكثر الأيام إثارة في تاريخ استكشاف الفضاء العميق، نجحت المجسات الاستشعارية الملحقة بمركبة الفضاء الاستكشافية "أوريون-9" في رصد بصمات كيميائية دقيقة للمركبات العضوية والأحماض الأمينية على قشرة قمر المشتري الغامض "أوروبا". تأتي هذه البيانات العظيمة لتعيد إحياء النقاشات حول وجود حياة بكتيرية آمنة في المحيط السائل الدافئ الذي يقع تحت كيلومترات من الجليد الصلب.

وقد أوضحت الدكتورة رانيا التونسي، نائبة رئيس الجمعية الفلكية للبحث عن الحياة الخارجية، أن هذه المركبات تم قذفها عبر الينابيع المائية الحارة الثائرة من باطن القمر المتجمد وعلقت في الطبقة الخارجية الطيفية التي حللتها المركبة أثناء اقترابها الأخير على مسافة 150 كيلومتراً فقط. وقالت في تصريح صحفي: "إن وجود النيتروجين والكربون المهيكل يعد الدليل الحاسم على أن هذا المحيط المظلم يمتلك كافة مقومات الطبخ البيولوجي الأساسي."

وتخطط الوكالة الفضائية لإرسال مسبار هبوط مجهز بمثقاب حراري ذكي بحلول العقد القادم، لاختراق الجليد واستكشاف ما يوصف اليوم بـ'جنة الأحياء المجهرية'. هذا الاكتشاف لا يغير فقط طريقتنا وفهمنا للكون، بل يؤسس لعهد جديد من الاستشعار والرحلات البشرية والآلية في عمق المجموعة الشمسية للبحث عن جيران لنا في هذه المجرّة الشاسعة.`,
    date: Date.now() - 8 * 60 * 60 * 1000,
    author: "المراسلة الاستكشافية - رنا اليوسف",
    source: "وكالة الفضاء الأمريكية (NASA) · بعثة أوروبا",
    sourceUrl: "https://europa.nasa.gov/",
    readingTime: "3 دقائق",
    tags: ["الفضاء_العميق", "قمر_أوروبا", "حياة_خارجية"],
  },
  {
    id: "seed-3",
    title: "ثورة طبية مصممة جينياً تنجح في إيقاف جزئي للشيخوخة الخلوية لدى البشر",
    category: "صحة وطب",
    summary: "أثبتت التجارب السريرية الأخيرة أن تفعيل بروتين تيلوميراز محفز يعيد الحيوية للخلايا الهرمة بزيادة 30٪ في المرونة الوظيفية للأنسجة الحيوية.",
    content: `في إنجاز علمي تاريخي ينتصر لصحة الإنسان، أعلن معهد التقنيات الطبية والوراثية المتقدم عن نجاح أول اختبار سريري آمن تماماً لإعادة برمجة الخلايا الهرمة في جسم الإنسان لإبطاء وتأخير علامات التدهور الخلوي المرتبط بالعمر. تستهدف هذه التقنية الطبية العبقرية تجديد الروابط التيلوميرية في الحمض النووي دون المساس بالنمو الطبيعي السليم للخلايا الأخرى.

وقد أظهر المرضى الذين خضعوا للمرحلة العيادية الأولى تحسناً مذهلاً وموثقاً في كفاءة القلب الرئوي، وارتفاعاً ملحوظاً في مرونة الأوعية الدموية وتجدد الكولاجين الطبيعي، مع استعادة حيوية الأنسجة العضلية بنسبة تزيد عن الثلث مقارنة بفتراتهم العلاجية السابقة.

ووصف أستاذ الهندسة الوراثية بمستشفى الغد، البروفيسور عماد الدين، هذا الإنجاز بأنه "اللبنة الأولى في تاريخ الطب التجديدي لتمكين كبار السن من العيش بجسد يتمتع بالحقوق الحيوية لسن الشباب، وتجنب الخرف والوهن الشديد." ويستعد الفريق الطبي لتوسيع دائرة المتطوعين الدوليين لتشمل فئات عمرية أكبر، متوقعاً اعتماد العلاج المبتكر دولياً في غضون السنوات الخمس المقبلة ليكون بمثابة الهدية الكبرى للأجيال القادمة.`,
    date: Date.now() - 14 * 60 * 60 * 1000,
    author: "محرر العلوم الطبية - هاني فارس",
    source: "المعاهد الوطنية للصحة (NIH) · أبحاث الطب التجديدي",
    sourceUrl: "https://www.nih.gov/",
    readingTime: "5 دقائق",
    tags: ["الطب_التجديدي", "تطوير_الجينات", "صحة_الإنسان"],
  },
];

function getDefaultNotificationSettings(): StoredNotificationSettings {
  const defaultEmail = (process.env.NOTIFICATION_EMAIL || "").trim();
  return {
    email: defaultEmail,
    enabled: Boolean(defaultEmail),
    lastSentAt: null,
    lastStatus: null,
    lastMessage: null,
    logs: [],
  };
}

function getEmailProviderInfo(): { configured: boolean; providerName: string | null } {
  if (process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim() !== "") {
    return { configured: true, providerName: "Resend API" };
  }
  if (
    process.env.SMTP_HOST &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASS &&
    process.env.SMTP_HOST.trim() !== ""
  ) {
    return { configured: true, providerName: "SMTP" };
  }
  return { configured: false, providerName: null };
}

function toClientNotificationSettings(stored: StoredNotificationSettings) {
  const provider = getEmailProviderInfo();
  return {
    ...stored,
    providerConfigured: provider.configured,
    providerName: provider.providerName,
  };
}

function loadDatabase(): DatabaseSchema {
  let parsed: Partial<DatabaseSchema> | null = null;
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, "utf-8");
      parsed = JSON.parse(raw);
    }
  } catch (error) {
    console.error("Error reading database file, resetting...", error);
  }

  if (!parsed || !Array.isArray(parsed.articles)) {
    const initialData: DatabaseSchema = {
      articles: SEED_ARTICLES,
      lastUpdated: Date.now(),
      notificationSettings: getDefaultNotificationSettings(),
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(initialData, null, 2), "utf-8");
    return initialData;
  }

  let modified = false;
  const articles = [...parsed.articles];

  // Ensure the new hydroponics starter article exists if the archive doesn't have any hydroponics article yet
  const hasHydroponics = articles.some(
    (a) => a.category === "تكنولوجيا زراعية وهيدروبونيك" || a.id === HYDROPONICS_STARTER_ARTICLE.id
  );
  if (!hasHydroponics) {
    const sorted = [...articles].sort((a, b) => b.date - a.date);
    const newestDate = sorted[0]?.date || Date.now();
    articles.push({
      ...HYDROPONICS_STARTER_ARTICLE,
      date: Math.min(Date.now() - 60 * 60 * 1000, newestDate - 30 * 60 * 1000),
    });
    modified = true;
  }

  // Ensure every article has a clear source field
  const seedMap = new Map(SEED_ARTICLES.map((s) => [s.id, s]));
  for (let i = 0; i < articles.length; i++) {
    const art = articles[i];
    if (!art.source || art.source.trim() === "") {
      const seedMatch = seedMap.get(art.id);
      if (seedMatch) {
        articles[i] = {
          ...art,
          source: seedMatch.source,
          sourceUrl: art.sourceUrl || seedMatch.sourceUrl,
        };
      } else if (art.title.includes("جيمس ويب") || art.content.includes("ناسا")) {
        articles[i] = {
          ...art,
          source: "وكالة الفضاء الأمريكية (NASA) والمرصد الأوروبي الجنوبي (ESO)",
          sourceUrl: "https://science.nasa.gov/mission/webb/",
        };
      } else {
        articles[i] = {
          ...art,
          source: `أرشيف إعلم العلمي · قسم ${art.category}`,
        };
      }
      modified = true;
    }
  }

  const notificationSettings: StoredNotificationSettings = {
    ...getDefaultNotificationSettings(),
    ...(parsed.notificationSettings || {}),
    logs: Array.isArray(parsed.notificationSettings?.logs)
      ? parsed.notificationSettings!.logs
      : [],
  };

  if (!parsed.notificationSettings) {
    modified = true;
  }

  const db: DatabaseSchema = {
    articles,
    lastUpdated: parsed.lastUpdated || Date.now(),
    notificationSettings,
  };

  if (modified) {
    saveDatabase(db);
  }

  return db;
}

function saveDatabase(db: DatabaseSchema) {
  const payload: DatabaseSchema = {
    articles: db.articles,
    lastUpdated: Date.now(),
    notificationSettings: db.notificationSettings,
  };
  fs.writeFileSync(DB_PATH, JSON.stringify(payload, null, 2), "utf-8");
}

function buildArticleEmailHtml(article: Article, isTest = false): string {
  const appUrl = process.env.APP_URL && process.env.APP_URL !== "MY_APP_URL"
    ? process.env.APP_URL
    : "";
  const badgeText = isTest ? "رسالة تجريبية للتحقق من الإشعارات" : "مقال جديد منشور الآن";

  return `
    <div dir="rtl" lang="ar" style="font-family: Tahoma, Arial, sans-serif; background-color: #F8F5EE; color: #1F1D1A; padding: 32px 16px;">
      <div style="max-width: 620px; margin: 0 auto; background-color: #FFFEFA; border: 1px solid #E4DDD0; border-radius: 12px; padding: 28px;">
        <div style="font-size: 12px; color: #2D5A43; font-weight: bold; margin-bottom: 10px;">
          إعلم · ${badgeText}
        </div>
        <h1 style="font-size: 22px; line-height: 1.5; margin: 0 0 12px 0; color: #1F1D1A;">
          ${article.title}
        </h1>
        <div style="font-size: 12px; color: #5C564E; margin-bottom: 18px; padding-bottom: 12px; border-bottom: 1px solid #E4DDD0;">
          ${article.category} · ${article.author} · المصدر: ${article.source} · زمن القراءة: ${article.readingTime}
        </div>
        <p style="font-size: 15px; line-height: 1.8; color: #2F2B26; background-color: #F1ECE1; padding: 14px 16px; border-radius: 8px; margin: 0 0 18px 0;">
          ${article.summary}
        </p>
        <p style="font-size: 14px; line-height: 1.9; color: #3D3832; margin: 0 0 22px 0;">
          ${article.content.split("\n\n")[0] || ""}
        </p>
        ${appUrl ? `
          <a href="${appUrl}" style="display: inline-block; background-color: #2D5A43; color: #FFFFFF; text-decoration: none; padding: 10px 20px; border-radius: 8px; font-size: 14px; font-weight: bold;">
            قراءة المقال كاملاً في المنصة
          </a>
        ` : ""}
        <div style="margin-top: 24px; padding-top: 14px; border-top: 1px solid #E4DDD0; font-size: 11px; color: #787168;">
          يصلك هذا الإشعار تلقائياً كل 4 ساعات عند نشر مقال جديد في نشرة إعلم.
        </div>
      </div>
    </div>
  `;
}

async function sendEmailNotification(
  db: DatabaseSchema,
  article: Article,
  options: { isTest?: boolean } = {}
): Promise<NotificationLogEntry> {
  const settings = db.notificationSettings;
  const recipient = settings.email.trim();
  const now = Date.now();

  if (!recipient) {
    const entry: NotificationLogEntry = {
      id: `log-${now}`,
      timestamp: now,
      recipient: "غير محدد",
      articleTitle: article.title,
      status: "pending_config",
      detail: "لم يتم تسجيل بريد إلكتروني مستلم في إعدادات الإشعارات.",
    };
    return entry;
  }

  const subject = options.isTest
    ? `[تجربة] تفعيل إشعارات إعلم — ${article.category}`
    : `مقال جديد (${article.category}): ${article.title}`;
  const html = buildArticleEmailHtml(article, Boolean(options.isTest));
  const text = `${article.title}\n\n${article.category} · ${article.author}\nالمصدر: ${article.source}${article.sourceUrl ? ` (${article.sourceUrl})` : ""}\n\n${article.summary}\n\n${article.content}`;

  const provider = getEmailProviderInfo();
  if (!provider.configured) {
    const entry: NotificationLogEntry = {
      id: `log-${now}`,
      timestamp: now,
      recipient,
      articleTitle: article.title,
      status: "pending_config",
      detail: "البريد محفوظ، لكن خادم الإرسال غير مهيأ. أضف RESEND_API_KEY أو إعدادات SMTP في Settings > Secrets.",
    };
    settings.lastSentAt = now;
    settings.lastStatus = "pending_config";
    settings.lastMessage = entry.detail;
    settings.logs = [entry, ...settings.logs].slice(0, 15);
    saveDatabase(db);
    return entry;
  }

  const hasResend = Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim() !== "");
  const hasSmtp = Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      process.env.SMTP_HOST.trim() !== ""
  );

  const sendViaSmtp = async () => {
    const port = Number(process.env.SMTP_PORT || 587);
    const secure = process.env.SMTP_SECURE === "true" || port === 465;
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });

    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: recipient,
      subject,
      text,
      html,
    });
  };

  let usedProvider = provider.providerName;

  const buildSandboxEntry = (errMessage: string): NotificationLogEntry | null => {
    const isSandboxRestriction =
      errMessage.includes("testing emails") || errMessage.includes("verify a domain");
    if (!isSandboxRestriction) return null;

    const allowedMatch = errMessage.match(/own email address \(([^)]+)\)/i);
    const allowedTestEmail = allowedMatch?.[1];
    console.warn(
      `Resend sandbox restriction for recipient "${recipient}". Allowed test recipient: ${allowedTestEmail || "account owner"}`
    );

    const detail = allowedTestEmail
      ? `قيود الوضع التجريبي في Resend: يتيح المرسل الافتراضي (onboarding@resend.dev) الإرسال حالياً فقط إلى (${allowedTestEmail}). للإرسال إلى أي بريد آخر، وثّق نطاقك في resend.com/domains وأضفه في SMTP_FROM، أو استخدم مزود SMTP بنطاق موثق.`
      : "قيود الوضع التجريبي في Resend: للإرسال إلى أي بريد إلكتروني، يرجى توثيق نطاق مرسل في resend.com/domains وتعيينه في SMTP_FROM.";

    const entry: NotificationLogEntry = {
      id: `log-${now}`,
      timestamp: now,
      recipient,
      articleTitle: article.title,
      status: "pending_config",
      detail,
      ...(allowedTestEmail ? { allowedTestEmail } : {}),
    };
    settings.lastSentAt = now;
    settings.lastStatus = "pending_config";
    settings.lastMessage = detail;
    settings.logs = [entry, ...settings.logs].slice(0, 15);
    saveDatabase(db);
    return entry;
  };

  try {
    if (hasResend) {
      const fromAddress = process.env.SMTP_FROM || "Ealam <onboarding@resend.dev>";
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [recipient],
          subject,
          html,
          text,
        }),
      });

      if (!res.ok) {
        const errBody = await res.text();
        let parsedErr: { message?: string; statusCode?: number } | null = null;
        try {
          parsedErr = JSON.parse(errBody);
        } catch {
          parsedErr = null;
        }

        const errMessage = parsedErr?.message || errBody;
        const isResendSandboxRestriction =
          res.status === 403 &&
          (errMessage.includes("testing emails") || errMessage.includes("verify a domain"));

        if (isResendSandboxRestriction && hasSmtp) {
          await sendViaSmtp();
          usedProvider = "SMTP";
        } else {
          const sandboxEntry = buildSandboxEntry(errMessage);
          if (sandboxEntry) return sandboxEntry;
          throw new Error(errMessage || `Resend API error (${res.status})`);
        }
      } else {
        usedProvider = "Resend API";
      }
    } else {
      await sendViaSmtp();
      usedProvider = "SMTP";
    }

    const entry: NotificationLogEntry = {
      id: `log-${now}`,
      timestamp: now,
      recipient,
      articleTitle: article.title,
      status: "sent",
      detail: `تم إرسال الإشعار بنجاح عبر ${usedProvider}.`,
    };
    settings.lastSentAt = now;
    settings.lastStatus = "sent";
    settings.lastMessage = entry.detail;
    settings.logs = [entry, ...settings.logs].slice(0, 15);
    saveDatabase(db);
    return entry;
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    const sandboxEntry = buildSandboxEntry(errMsg);
    if (sandboxEntry) return sandboxEntry;

    console.warn("Email delivery warning:", errMsg);
    const entry: NotificationLogEntry = {
      id: `log-${now}`,
      timestamp: now,
      recipient,
      articleTitle: article.title,
      status: "error",
      detail: errMsg || "تعذر إرسال البريد الإلكتروني عبر المزود المهيأ.",
    };
    settings.lastSentAt = now;
    settings.lastStatus = "error";
    settings.lastMessage = entry.detail;
    settings.logs = [entry, ...settings.logs].slice(0, 15);
    saveDatabase(db);
    return entry;
  }
}

let isGenerating = false;

function pickBalancedCategory(existingArticles: Article[]): string {
  const counts: Record<string, number> = {};
  for (const cat of CATEGORIES) {
    counts[cat] = 0;
  }
  for (const art of existingArticles) {
    if (counts[art.category] !== undefined) {
      counts[art.category] += 1;
    }
  }
  // Prefer categories with fewest articles; break ties prioritizing hydroponics or rotating randomly
  let minCount = Infinity;
  let candidates: string[] = [];
  for (const cat of CATEGORIES) {
    if (counts[cat] < minCount) {
      minCount = counts[cat];
      candidates = [cat];
    } else if (counts[cat] === minCount) {
      candidates.push(cat);
    }
  }
  return candidates[Math.floor(Math.random() * candidates.length)] || "تكنولوجيا زراعية وهيدروبونيك";
}

// Dedicated v1beta client for Gemini 3.8 Text-to-Speech (speechMetadata & speechConfig)
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ttsCache = new Map<string, string>();
const ALLOWED_TTS_VOICES = ["Kore", "Puck", "Charon", "Fenrir", "Zephyr"] as const;

async function generateNewArticle(preferredCategory?: string): Promise<Article> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error("لم يتم تكوين مفتاح API الخاص بـ Gemini بشكل صحيح. يرجى إضافته في إعدادات التطبيق (Settings > Secrets).");
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

  const db = loadDatabase();
  const targetCategory =
    preferredCategory && (CATEGORIES as readonly string[]).includes(preferredCategory)
      ? preferredCategory
      : pickBalancedCategory(db.articles);

  const recentTitles = db.articles.slice(0, 6).map((a) => a.title).join(" | ");

  // Step 1: Ground with Google Search to retrieve real recent scientific/tech news & verified sources
  let groundedSummary = "";
  let groundedSourceTitle = "";
  let groundedSourceUrl: string | undefined;

  try {
    const researchPrompt = `ابحث عن خبر علمي أو تقني حديث ومهم يندرج تحت تصنيف "${targetCategory}".
تجنب هذه المواضيع المنشورة سابقاً: (${recentTitles}).
لخص الحقائق الأساسية والأرقام واسم الجهة أو الدراسة العلمية المنشورة فيها بدقة.`;

    const searchRes = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: researchPrompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    groundedSummary = (searchRes.text ?? "").trim();
    const chunks = searchRes.candidates?.[0]?.groundingMetadata?.groundingChunks;
    if (Array.isArray(chunks)) {
      const firstWeb = chunks.find((c: any) => c?.web?.uri && c?.web?.title)?.web;
      if (firstWeb) {
        groundedSourceTitle = firstWeb.title || "";
        groundedSourceUrl = firstWeb.uri || undefined;
      }
    }
  } catch (searchErr) {
    console.warn("Google Search grounding unavailable, proceeding with editorial synthesis:", searchErr);
  }

  // Step 2: Compose structured Arabic editorial article with source citation
  const prompt = `أنت صحفي ومحرر علمي رفيع المستوى. اكتب مقالاً إخبارياً وتحليلياً جديداً ومبتكراً باللغة العربية الفصحى الرصينة والمريحة للقراءة.
يجب أن ينتمي المقال بدقة إلى تصنيف: "${targetCategory}".
تجنب تكرار مواضيع هذه العناوين الحديثة: (${recentTitles}).
${groundedSummary ? `اعتمد على هذه المعلومات والأبحاث الموثقة كأساس للتقرير:\n${groundedSummary}\n` : ""}
${groundedSourceTitle ? `المصدر المرجعي الأساسي: ${groundedSourceTitle}\n` : ""}
إذا كان التصنيف "تكنولوجيا زراعية وهيدروبونيك"، ركز على ابتكارات الزراعة المائية، الهيدروبونيك، الأيروبونيك، المزارع العمودية المغلقة، أنظمة الاستشعار الحيوية للمحاليل المغذية، أو الإضاءة الزراعية الذكية.
اكتب محتوى غنياً وموثوق الأسلوب في 3 إلى 4 فقرات مفصولة بسطرين فارغين (\\n\\n)، يتضمن تصريحاً علمياً موثقاً وبيانات كمية دقيقة، مع 3 وسوم مناسبة بدون علامة #، وحدد اسم المصدر العلمي أو المؤسسة الإخبارية بدقة في حقل "source".`;

  const response = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: prompt,
    config: {
      systemInstruction:
        "أرجع كائن JSON صالحاً باللغة العربية الفصحى المتقنة فقط دون أي نص إضافي خارج JSON.",
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: "عنوان صحفي جذاب ورصين باللغة العربية.",
          },
          category: {
            type: Type.STRING,
            enum: [...CATEGORIES],
            description: "تصنيف المقال الدقيق من القائمة المعتمدة.",
          },
          summary: {
            type: Type.STRING,
            description: "ملخص موجز في جملتين يبرز جوهر الخبر.",
          },
          content: {
            type: Type.STRING,
            description: "نص المقال الكامل في 3 إلى 4 فقرات مفصولة بـ \\n\\n.",
          },
          source: {
            type: Type.STRING,
            description: "اسم المصدر الرئيسي للخبر أو الجهة العلمية/المؤسسة الناشرة.",
          },
          tags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "ثلاث كلمات مفتاحية باللغة العربية.",
          },
        },
        required: ["title", "category", "summary", "content", "source", "tags"],
      },
    },
  });

  const rawText = (response.text ?? "{}").trim();
  const parsed = JSON.parse(rawText);

  const contentText = parsed.content || "لم يتم توفير المحتوى بشكل كامل.";
  const readingTimeVal = Math.max(3, Math.ceil(contentText.split(/\s+/).length / 140));
  const authors = [
    "مراسل التحرير العلمي - آسر وجدي",
    "محررة الابتكار - سنابل العتيبي",
    "مراسل التقنية - يزيد كنعان",
    "محرر الاستدامة - نبيل الفهد",
    "محررة الزراعة الذكية - ليلى الحسن",
  ];

  const finalSource =
    (typeof parsed.source === "string" && parsed.source.trim()) ||
    groundedSourceTitle ||
    `التحرير العلمي · ${targetCategory}`;

  const newArticle: Article = {
    id: `art-${Date.now()}`,
    title: parsed.title || "تقرير علمي وتقني جديد",
    category: (CATEGORIES as readonly string[]).includes(parsed.category)
      ? parsed.category
      : targetCategory,
    summary: parsed.summary || "ملخص تحليلي لأحدث المستجدات العلمية والتقنية.",
    content: contentText,
    date: Date.now(),
    author: authors[Math.floor(Math.random() * authors.length)],
    source: finalSource,
    ...(groundedSourceUrl ? { sourceUrl: groundedSourceUrl } : {}),
    readingTime: `${readingTimeVal} دقائق`,
    tags: Array.isArray(parsed.tags) && parsed.tags.length > 0
      ? parsed.tags.slice(0, 3)
      : ["أخبار_علمية", "ابتكار", "مستقبل"],
  };

  return newArticle;
}

async function checkAndAutoGenerate() {
  if (isGenerating) return;

  try {
    const db = loadDatabase();
    if (db.articles.length === 0) {
      db.articles = SEED_ARTICLES;
      saveDatabase(db);
      return;
    }

    const sorted = [...db.articles].sort((a, b) => b.date - a.date);
    const newest = sorted[0];
    const now = Date.now();

    if (now - newest.date >= FOUR_HOURS_MS) {
      console.log("Background Scheduler: 4 hours elapsed since last article. Generating new article...");
      isGenerating = true;
      try {
        const newArt = await generateNewArticle();
        const latestDb = loadDatabase();
        latestDb.articles.unshift(newArt);
        saveDatabase(latestDb);
        console.log(`Background Scheduler: Published "${newArt.title}" [${newArt.category}]`);

        if (latestDb.notificationSettings.enabled && latestDb.notificationSettings.email) {
          await sendEmailNotification(latestDb, newArt);
        }
      } catch (err) {
        console.error("Background Scheduler generation failed:", err);
      } finally {
        isGenerating = false;
      }
    }
  } catch (error) {
    console.error("Failed during 4-hour background check:", error);
  }
}

// Background scheduler: check shortly after startup and every 60 seconds in the background
setTimeout(checkAndAutoGenerate, 5000);
setInterval(checkAndAutoGenerate, 60 * 1000);

app.get("/api/news", async (req, res) => {
  await checkAndAutoGenerate();

  const db = loadDatabase();
  const sortedArticles = [...db.articles].sort((a, b) => b.date - a.date);
  const latestArticle = sortedArticles[0];
  const nextGenerationTime = latestArticle
    ? latestArticle.date + FOUR_HOURS_MS
    : Date.now() + FOUR_HOURS_MS;

  res.json({
    articles: sortedArticles,
    nextGenerationTime,
    currentTime: Date.now(),
    intervalHours: INTERVAL_HOURS,
    notificationSettings: toClientNotificationSettings(db.notificationSettings),
  });
});

app.post("/api/news/generate", async (req, res) => {
  if (isGenerating) {
    return res.status(429).json({
      error: "هناك عملية توليد قيد التنفيذ بالفعل، يرجى الانتظار بضع ثوانٍ.",
    });
  }

  isGenerating = true;
  try {
    const requestedCategory =
      typeof req.body?.category === "string" && req.body.category !== "تلقائي"
        ? req.body.category
        : undefined;

    const newArt = await generateNewArticle(requestedCategory);
    const db = loadDatabase();
    db.articles.unshift(newArt);
    saveDatabase(db);

    let emailLog: NotificationLogEntry | null = null;
    if (db.notificationSettings.enabled && db.notificationSettings.email) {
      emailLog = await sendEmailNotification(db, newArt);
    }

    const nextGenerationTime = newArt.date + FOUR_HOURS_MS;

    res.json({
      success: true,
      article: newArt,
      nextGenerationTime,
      currentTime: Date.now(),
      emailStatus: emailLog,
      notificationSettings: toClientNotificationSettings(db.notificationSettings),
    });
  } catch (error: any) {
    console.error("Manual article generation failed:", error);
    res.status(500).json({
      error:
        error?.message ||
        "فشل توليد المقال بالذكاء الاصطناعي. يرجى التحقق من مفتاح GEMINI_API_KEY في Settings > Secrets.",
    });
  } finally {
    isGenerating = false;
  }
});

app.post("/api/news/tts", async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return res.status(500).json({
      error: "مفتاح GEMINI_API_KEY غير مهيأ في إعدادات التطبيق (Settings > Secrets).",
    });
  }

  const articleId = typeof req.body?.articleId === "string" ? req.body.articleId.trim() : "";
  const requestedVoice = typeof req.body?.voiceName === "string" ? req.body.voiceName.trim() : "Kore";
  const voiceName = (ALLOWED_TTS_VOICES as readonly string[]).includes(requestedVoice)
    ? requestedVoice
    : "Kore";

  let textToSpeak = typeof req.body?.text === "string" ? req.body.text.trim() : "";

  if (articleId) {
    const cacheKey = `${articleId}:${voiceName}`;
    const cached = ttsCache.get(cacheKey);
    if (cached) {
      return res.json({ audioBase64: cached, mimeType: "audio/wav", cached: true });
    }

    const db = loadDatabase();
    const found = db.articles.find((a) => a.id === articleId);
    if (found) {
      textToSpeak = `${found.title}.\n\n${found.summary}\n\n${found.content}`;
    }
  }

  if (!textToSpeak) {
    return res.status(400).json({ error: "لا يوجد نص صالح لتحويله إلى صوت." });
  }

  try {
    const response = await ttsAi.models.generateContent({
      model: "gemini-3.8-flash-lite-tts",
      contents: [
        {
          role: "user",
          parts: [
            {
              text: textToSpeak,
              speechMetadata: {
                style: "Calm, articulate Arabic editorial news narrator with clear pronunciation",
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new Error("لم يتم استلام بيانات صوتية من نموذج التحويل.");
    }

    if (articleId) {
      const cacheKey = `${articleId}:${voiceName}`;
      if (ttsCache.size >= 20) {
        const firstKey = ttsCache.keys().next().value;
        if (firstKey) ttsCache.delete(firstKey);
      }
      ttsCache.set(cacheKey, base64Audio);
    }

    res.json({ audioBase64: base64Audio, mimeType: "audio/wav", cached: false });
  } catch (error: any) {
    console.error("TTS generation failed:", error);
    res.status(500).json({
      error: error?.message || "تعذر تحويل المقال إلى صوت في الوقت الحالي.",
    });
  }
});

app.post("/api/notifications/settings", (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
  const enabled = Boolean(req.body?.enabled);

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({
      error: "صيغة البريد الإلكتروني غير صحيحة. يرجى إدخال بريد إلكتروني صالح.",
    });
  }

  if (enabled && !email) {
    return res.status(400).json({
      error: "يرجى إدخال عنوان بريد إلكتروني قبل تفعيل الإشعارات التلقائية.",
    });
  }

  const db = loadDatabase();
  db.notificationSettings.email = email;
  db.notificationSettings.enabled = enabled;
  saveDatabase(db);

  res.json({
    success: true,
    notificationSettings: toClientNotificationSettings(db.notificationSettings),
  });
});

app.post("/api/notifications/test", async (req, res) => {
  const db = loadDatabase();
  const bodyEmail = typeof req.body?.email === "string" ? req.body.email.trim() : "";
  if (bodyEmail) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bodyEmail)) {
      return res.status(400).json({
        error: "صيغة البريد الإلكتروني غير صحيحة.",
      });
    }
    db.notificationSettings.email = bodyEmail;
    saveDatabase(db);
  }

  if (!db.notificationSettings.email) {
    return res.status(400).json({
      error: "يرجى إدخال البريد الإلكتروني المستلم أولاً.",
    });
  }

  const latestArticle = [...db.articles].sort((a, b) => b.date - a.date)[0] || HYDROPONICS_STARTER_ARTICLE;
  const logEntry = await sendEmailNotification(db, latestArticle, { isTest: true });

  res.json({
    success: logEntry.status === "sent",
    logEntry,
    notificationSettings: toClientNotificationSettings(db.notificationSettings),
  });
});

app.post("/api/news/reset", (req, res) => {
  const db = loadDatabase();
  db.articles = SEED_ARTICLES.map((art, index) => ({
    ...art,
    date: Date.now() - (index + 1) * 60 * 60 * 1000,
  }));
  saveDatabase(db);

  res.json({
    success: true,
    articles: db.articles,
    nextGenerationTime: db.articles[0].date + FOUR_HOURS_MS,
    currentTime: Date.now(),
    intervalHours: INTERVAL_HOURS,
    notificationSettings: toClientNotificationSettings(db.notificationSettings),
  });
});

if (process.env.NODE_ENV !== "production") {
  createViteServer({
    server: { middlewareMode: true },
    appType: "spa",
  }).then((vite) => {
    app.use(vite.middlewares);

    app.get("*", (req, res, next) => {
      const htmlPath = path.join(process.cwd(), "index.html");
      fs.readFile(htmlPath, "utf-8", (err, html) => {
        if (err) return next(err);
        vite
          .transformIndexHtml(req.url, html)
          .then((transformed) => {
            res.send(transformed);
          })
          .catch(next);
      });
    });

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Developer fullstack server running at http://localhost:${PORT}`);
    });
  });
} else {
  const distPath = path.join(process.cwd(), "dist");
  app.use(express.static(distPath));
  app.get("*", (req, res) => {
    res.sendFile(path.join(distPath, "index.html"));
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Production fullstack server running on port ${PORT}`);
  });
}
