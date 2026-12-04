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
const ARTICLE_IMAGES_DIR = path.join(process.cwd(), "public", "article-images");
fs.mkdirSync(ARTICLE_IMAGES_DIR, { recursive: true });
app.use("/article-images", express.static(ARTICLE_IMAGES_DIR));
app.get("/article-images/:filename", (req, res) => {
  const safeName = path.basename(req.params.filename || "");
  const idBase = safeName.replace(/\.svg$/i, "");
  const db = loadDatabase();
  const matched = db.articles.find(
    (a) => getSafeImageFilename(a.id) === safeName || a.id === idBase
  );
  const svg = buildDeterministicEditorialSvg(
    matched || {
      id: idBase || "editorial",
      title: "تقرير علمي وتقني",
      summary: "نشرة إعلم التحريرية",
      category: "تكنولوجيا",
    }
  );
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.send(svg);
});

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
  imageUrl?: string;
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

  // Ensure every article has a clear source field and non-seed articles have their own unique human-free image
  const seedMap = new Map(SEED_ARTICLES.map((s) => [s.id, s]));
  const protectedSeedIds = new Set(["art-1796366275831", ...SEED_ARTICLES.map((s) => s.id)]);

  for (let i = 0; i < articles.length; i++) {
    let art = articles[i];
    if (!art.source || art.source.trim() === "") {
      const seedMatch = seedMap.get(art.id);
      if (seedMatch) {
        art = {
          ...art,
          source: seedMatch.source,
          sourceUrl: art.sourceUrl || seedMatch.sourceUrl,
        };
      } else if (art.title.includes("جيمس ويب") || art.content.includes("ناسا")) {
        art = {
          ...art,
          source: "وكالة الفضاء الأمريكية (NASA) والمرصد الأوروبي الجنوبي (ESO)",
          sourceUrl: "https://science.nasa.gov/mission/webb/",
        };
      } else {
        art = {
          ...art,
          source: `أرشيف إعلم العلمي · قسم ${art.category}`,
        };
      }
      articles[i] = art;
      modified = true;
    }

    if (!protectedSeedIds.has(art.id)) {
      const expectedFile = art.imageUrl
        ? path.join(process.cwd(), "public", art.imageUrl.replace(/^\//, ""))
        : "";
      if (!art.imageUrl || !expectedFile || !fs.existsSync(expectedFile)) {
        const assignedUrl = ensureDeterministicArticleSvg(art);
        articles[i] = { ...art, imageUrl: assignedUrl };
        modified = true;
      }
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

let groundingCooldownUntil = 0;
let quotaCooldownUntil = 0;
const QUOTA_COOLDOWN_MS = 15 * 60 * 1000;

function isQuotaOrRateLimitError(err: unknown): boolean {
  const status = (err as any)?.status ?? (err as any)?.statusCode;
  if (status === 429) return true;
  const msg = String((err as any)?.message || err || "");
  return /429|RESOURCE_EXHAUSTED|exceeded your current quota|rate limit/i.test(msg);
}

function summarizeError(err: unknown): string {
  const raw = String((err as any)?.message || err || "Unknown error");
  return raw.length > 220 ? `${raw.slice(0, 220)}...` : raw;
}

class GeminiQuotaError extends Error {
  statusCode = 429;
  constructor(message?: string) {
    super(
      message ||
        "تم تجاوز الحصة المتاحة حالياً لمفتاح Gemini API (429). يرجى الانتظار قليلاً ثم المحاولة مرة أخرى، أو اختيار مفتاح مفعل للفوترة عبر Settings > Secrets."
    );
  }
}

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

  // Step 1: Ground with Google Search when not in cooldown
  let groundedSummary = "";
  let groundedSourceTitle = "";
  let groundedSourceUrl: string | undefined;
  let hitRateLimit = false;

  if (Date.now() >= groundingCooldownUntil) {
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
      if (isQuotaOrRateLimitError(searchErr)) {
        hitRateLimit = true;
        groundingCooldownUntil = Date.now() + QUOTA_COOLDOWN_MS;
        console.log("Google Search grounding quota reached; proceeding with editorial synthesis for 15m.");
      } else {
        console.log("Google Search grounding skipped:", summarizeError(searchErr));
      }
    }
  }

  // Step 2: Compose structured Arabic editorial article with source citation
  const prompt = `أنت صحفي ومحرر علمي رفيع المستوى. اكتب مقالاً إخبارياً وتحليلياً جديداً ومبتكراً باللغة العربية الفصحى الرصينة والمريحة للقراءة.
يجب أن ينتمي المقال بدقة إلى تصنيف: "${targetCategory}".
تجنب تكرار مواضيع هذه العناوين الحديثة: (${recentTitles}).
${groundedSummary ? `اعتمد على هذه المعلومات والأبحاث الموثقة كأساس للتقرير:\n${groundedSummary}\n` : ""}
${groundedSourceTitle ? `المصدر المرجعي الأساسي: ${groundedSourceTitle}\n` : ""}
إذا كان التصنيف "تكنولوجيا زراعية وهيدروبونيك"، ركز على ابتكارات الزراعة المائية، الهيدروبونيك، الأيروبونيك، المزارع العمودية المغلقة، أنظمة الاستشعار الحيوية للمحاليل المغذية، أو الإضاءة الزراعية الذكية.
اكتب محتوى غنياً وموثوق الأسلوب في 3 إلى 4 فقرات مفصولة بسطرين فارغين (\\n\\n)، يتضمن تصريحاً علمياً موثقاً وبيانات كمية دقيقة، مع 3 وسوم مناسبة بدون علامة #، وحدد اسم المصدر العلمي أو المؤسسة الإخبارية بدقة في حقل "source".`;

  const requestConfig = {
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
  };

  let response;
  const candidateModels = hitRateLimit
    ? ["gemini-3.1-flash-lite", "gemini-4-hydrogen"]
    : ["gemini-4-hydrogen", "gemini-3.1-flash-lite"];

  let lastModelErr: unknown = null;
  for (const modelName of candidateModels) {
    try {
      response = await ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: requestConfig,
      });
      lastModelErr = null;
      break;
    } catch (modelErr) {
      lastModelErr = modelErr;
      if (isQuotaOrRateLimitError(modelErr)) {
        hitRateLimit = true;
        continue;
      }
      throw modelErr;
    }
  }

  if (!response) {
    if (isQuotaOrRateLimitError(lastModelErr)) {
      quotaCooldownUntil = Date.now() + QUOTA_COOLDOWN_MS;
      throw new GeminiQuotaError();
    }
    throw lastModelErr instanceof Error
      ? lastModelErr
      : new Error("تعذر توليد المقال الجديد.");
  }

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

  newArticle.imageUrl = await generateUniqueArticleImage(newArticle, ai, hitRateLimit);

  return newArticle;
}

function hashStringSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createSeededRng(seed: number) {
  let state = seed || 123456789;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function sanitizeAndValidateEditorialSvg(raw: string): string | null {
  const match = raw.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let svg = match[0].trim();

  // Security & embedding guard
  if (/<script|on[a-z]+\s*=|<foreignObject|javascript:|<image\b|https?:\/\//i.test(svg)) {
    return null;
  }

  // Strict human-free check across ids, comments, aria-labels, and titles
  if (
    /\b(human|person|people|man|woman|boy|girl|child|face|eye|eyes|hand|hands|finger|fingers|arm|leg|body|head|portrait|silhouette|astronaut|scientist|farmer|doctor|researcher|character|avatar|stickman)\b/i.test(
      svg
    ) ||
    /شخص|بشر|إنسان|وجه|عيون|يدين|جسد|رجل|امرأة/.test(svg)
  ) {
    return null;
  }

  const shapeCount = (svg.match(/<(path|circle|rect|polygon|ellipse|line|polyline)\b/gi) || []).length;
  if (shapeCount < 5) {
    return null;
  }

  // Normalize root attributes for responsive 4:3 / 16:9 editorial containers
  svg = svg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    let cleaned = attrs
      .replace(/\s(width|height|preserveAspectRatio)=["'][^"']*["']/gi, "")
      .trim();
    if (!/xmlns=/.test(cleaned)) {
      cleaned += ' xmlns="http://www.w3.org/2000/svg"';
    }
    if (!/viewBox=/i.test(cleaned)) {
      cleaned += ' viewBox="0 0 800 600"';
    }
    return `<svg ${cleaned} preserveAspectRatio="xMidYMid slice">`;
  });

  return svg;
}

function buildDeterministicEditorialSvg(
  article: Pick<Article, "id" | "title" | "summary" | "category">
): string {
  const seed = hashStringSeed(`${article.id}:${article.title}:${article.category}`);
  const rng = createSeededRng(seed);

  const palettes: Record<
    string,
    { bg1: string; bg2: string; primary: string; secondary: string; accent: string; ink: string }
  > = {
    "تكنولوجيا زراعية وهيدروبونيك": {
      bg1: "#EFF3EC",
      bg2: "#DCE6D6",
      primary: "#2D5A43",
      secondary: "#5B8E6D",
      accent: "#C89B54",
      ink: "#1E3A2B",
    },
    "علوم وفضاء": {
      bg1: "#141D29",
      bg2: "#223449",
      primary: "#D9A84E",
      secondary: "#5A8BB0",
      accent: "#F3E5C2",
      ink: "#0E1621",
    },
    "تكنولوجيا": {
      bg1: "#1B1E23",
      bg2: "#2A3038",
      primary: "#C99A49",
      secondary: "#4D8A70",
      accent: "#E8D5B5",
      ink: "#121519",
    },
    "صحة وطب": {
      bg1: "#F4EFE6",
      bg2: "#E4DDD0",
      primary: "#2D5A43",
      secondary: "#A66A43",
      accent: "#5A8B7B",
      ink: "#263830",
    },
    "بيئة ومناخ": {
      bg1: "#EBF0EC",
      bg2: "#CBD8CE",
      primary: "#2B5342",
      secondary: "#6C8E7A",
      accent: "#C98D4F",
      ink: "#1F352B",
    },
    "ثقافة رقمية": {
      bg1: "#F3ECE0",
      bg2: "#E3D6C1",
      primary: "#7D4E2D",
      secondary: "#2D5A43",
      accent: "#C4974D",
      ink: "#2E251D",
    },
  };

  const p = palettes[article.category] || palettes["تكنولوجيا"];
  const gradId = `bg-${seed}`;
  const orbGradId = `orb-${seed}`;
  const cx = Math.round(240 + rng() * 320);
  const cy = Math.round(160 + rng() * 240);

  let motif = "";

  if (article.category === "تكنولوجيا زراعية وهيدروبونيك") {
    const towerCount = 3 + Math.floor(rng() * 3);
    const spacing = Math.round(520 / towerCount);
    const startX = Math.round((800 - (towerCount - 1) * spacing) / 2);
    motif += `<line x1="60" y1="90" x2="740" y2="90" stroke="${p.primary}" stroke-width="3" opacity="0.35"/>`;
    motif += `<line x1="60" y1="530" x2="740" y2="530" stroke="${p.primary}" stroke-width="4" opacity="0.45"/>`;
    for (let t = 0; t < towerCount; t++) {
      const tx = startX + t * spacing;
      motif += `<rect x="${tx - 18}" y="90" width="36" height="440" rx="10" fill="#FFFFFF" fill-opacity="0.82" stroke="${p.primary}" stroke-width="2"/>`;
      motif += `<line x1="${tx}" y1="90" x2="${tx}" y2="530" stroke="${p.accent}" stroke-width="2" stroke-dasharray="6 8" opacity="0.7"/>`;
      const levels = 5 + Math.floor(rng() * 3);
      for (let l = 0; l < levels; l++) {
        const ly = 135 + l * 62 + Math.round((rng() - 0.5) * 10);
        const rx = 24 + Math.round(rng() * 14);
        motif += `<ellipse cx="${tx - 24}" cy="${ly}" rx="${rx}" ry="${Math.round(rx * 0.58)}" transform="rotate(-24 ${tx - 24} ${ly})" fill="${p.primary}" opacity="0.85"/>`;
        motif += `<ellipse cx="${tx + 24}" cy="${ly + 8}" rx="${rx}" ry="${Math.round(rx * 0.58)}" transform="rotate(24 ${tx + 24} ${ly + 8})" fill="${p.secondary}" opacity="0.85"/>`;
      }
    }
  } else if (article.category === "علوم وفضاء") {
    for (let s = 0; s < 36; s++) {
      const sx = Math.round(rng() * 800);
      const sy = Math.round(rng() * 600);
      const sr = (0.8 + rng() * 2.2).toFixed(1);
      motif += `<circle cx="${sx}" cy="${sy}" r="${sr}" fill="${p.accent}" opacity="${(0.35 + rng() * 0.6).toFixed(2)}"/>`;
    }
    const radius = 95 + Math.round(rng() * 45);
    motif += `<ellipse cx="${cx}" cy="${cy}" rx="${radius * 1.9}" ry="${Math.round(radius * 0.55)}" transform="rotate(${Math.round(-25 + rng() * 50)} ${cx} ${cy})" fill="none" stroke="${p.accent}" stroke-width="1.5" stroke-dasharray="8 6" opacity="0.55"/>`;
    motif += `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="url(#${orbGradId})"/>`;
    motif += `<circle cx="${cx}" cy="${cy}" r="${radius + 26}" fill="none" stroke="${p.secondary}" stroke-width="1.2" opacity="0.4"/>`;
    // Uncrewed geometric probe / hex mirror
    const px = cx > 400 ? 180 : 620;
    const py = 190 + Math.round(rng() * 180);
    motif += `<polygon points="${px},${py - 28} ${px + 24},${py - 14} ${px + 24},${py + 14} ${px},${py + 28} ${px - 24},${py + 14} ${px - 24},${py - 14}" fill="${p.primary}" stroke="${p.accent}" stroke-width="2"/>`;
    motif += `<rect x="${px - 85}" y="${py - 8}" width="52" height="16" fill="${p.secondary}" stroke="${p.accent}" stroke-width="1.2"/>`;
    motif += `<rect x="${px + 33}" y="${py - 8}" width="52" height="16" fill="${p.secondary}" stroke="${p.accent}" stroke-width="1.2"/>`;
  } else if (article.category === "تكنولوجيا") {
    for (let g = 80; g <= 720; g += 80) {
      motif += `<line x1="${g}" y1="40" x2="${g}" y2="560" stroke="${p.accent}" stroke-width="0.6" opacity="0.14"/>`;
    }
    const rings = 4 + Math.floor(rng() * 3);
    for (let r = 0; r < rings; r++) {
      const rad = 55 + r * 38;
      motif += `<circle cx="400" cy="300" r="${rad}" fill="none" stroke="${r % 2 === 0 ? p.primary : p.secondary}" stroke-width="${2.5 - r * 0.25}" stroke-dasharray="${r % 2 === 0 ? "18 10" : "none"}" opacity="0.82"/>`;
    }
    for (let k = 0; k < 8; k++) {
      const angle = (k * Math.PI) / 4 + rng() * 0.2;
      const nx = Math.round(400 + Math.cos(angle) * 210);
      const ny = Math.round(300 + Math.sin(angle) * 165);
      motif += `<line x1="400" y1="300" x2="${nx}" y2="${ny}" stroke="${p.primary}" stroke-width="1.5" opacity="0.45"/>`;
      motif += `<rect x="${nx - 10}" y="${ny - 10}" width="20" height="20" rx="4" fill="${p.secondary}" stroke="${p.accent}" stroke-width="1.5"/>`;
    }
    motif += `<circle cx="400" cy="300" r="32" fill="${p.primary}" opacity="0.9"/>`;
  } else if (article.category === "صحة وطب") {
    const steps = 11;
    for (let i = 0; i < steps; i++) {
      const y = 90 + i * 42;
      const offset = Math.sin(i * 0.65 + rng() * 1.5) * 95;
      const x1 = Math.round(400 + offset);
      const x2 = Math.round(400 - offset);
      motif += `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${p.accent}" stroke-width="3" opacity="0.55"/>`;
      motif += `<circle cx="${x1}" cy="${y}" r="11" fill="${p.primary}"/>`;
      motif += `<circle cx="${x2}" cy="${y}" r="11" fill="${p.secondary}"/>`;
    }
    motif += `<rect x="105" y="130" width="90" height="220" rx="14" fill="none" stroke="${p.primary}" stroke-width="2" opacity="0.3"/>`;
    motif += `<rect x="605" y="210" width="90" height="220" rx="14" fill="none" stroke="${p.secondary}" stroke-width="2" opacity="0.3"/>`;
  } else if (article.category === "بيئة ومناخ") {
    const ridge1Y = 310 + Math.round(rng() * 40);
    const ridge2Y = 390 + Math.round(rng() * 40);
    motif += `<circle cx="${160 + Math.round(rng() * 480)}" cy="145" r="56" fill="${p.accent}" opacity="0.8"/>`;
    motif += `<path d="M0,${ridge1Y} Q220,${ridge1Y - 90} 420,${ridge1Y - 20} T800,${ridge1Y - 35} L800,600 L0,600 Z" fill="${p.secondary}" opacity="0.72"/>`;
    motif += `<path d="M0,${ridge2Y} Q260,${ridge2Y - 60} 500,${ridge2Y + 10} T800,${ridge2Y - 40} L800,600 L0,600 Z" fill="${p.primary}" opacity="0.88"/>`;
    // Automated meteorological mast
    const mx = Math.round(240 + rng() * 320);
    motif += `<line x1="${mx}" y1="210" x2="${mx}" y2="470" stroke="${p.ink}" stroke-width="4"/>`;
    motif += `<polygon points="${mx - 36},310 ${mx + 36},290 ${mx + 36},335 ${mx - 36},355" fill="${p.ink}" stroke="${p.accent}" stroke-width="2"/>`;
    motif += `<circle cx="${mx}" cy="205" r="10" fill="${p.accent}"/>`;
  } else {
    // ثقافة رقمية: geometric astrolabe & archival manuscript geometry
    motif += `<rect x="130" y="95" width="540" height="410" rx="16" fill="#FFFEFA" fill-opacity="0.72" stroke="${p.primary}" stroke-width="2"/>`;
    for (let r = 45; r <= 165; r += 40) {
      motif += `<circle cx="400" cy="300" r="${r}" fill="none" stroke="${r % 80 === 5 ? p.primary : p.secondary}" stroke-width="2" opacity="0.75"/>`;
    }
    const spokes = 6 + Math.floor(rng() * 4);
    for (let s = 0; s < spokes; s++) {
      const a = (s * Math.PI * 2) / spokes + rng() * 0.25;
      motif += `<line x1="400" y1="300" x2="${Math.round(400 + Math.cos(a) * 165)}" y2="${Math.round(300 + Math.sin(a) * 165)}" stroke="${p.accent}" stroke-width="1.5" opacity="0.7"/>`;
    }
    motif += `<circle cx="400" cy="300" r="18" fill="${p.accent}"/>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${p.bg1}"/>
      <stop offset="100%" stop-color="${p.bg2}"/>
    </linearGradient>
    <radialGradient id="${orbGradId}" cx="35%" cy="35%" r="65%">
      <stop offset="0%" stop-color="${p.accent}"/>
      <stop offset="65%" stop-color="${p.secondary}"/>
      <stop offset="100%" stop-color="${p.ink}"/>
    </radialGradient>
  </defs>
  <rect width="800" height="600" fill="url(#${gradId})"/>
  <g opacity="0.95">${motif}</g>
</svg>`;
}

function getSafeImageFilename(articleId: string): string {
  return `${articleId.replace(/[^a-zA-Z0-9_-]/g, "_")}.svg`;
}

function ensureDeterministicArticleSvg(
  article: Pick<Article, "id" | "title" | "summary" | "category">
): string {
  fs.mkdirSync(ARTICLE_IMAGES_DIR, { recursive: true });
  const fileName = getSafeImageFilename(article.id);
  const fullPath = path.join(ARTICLE_IMAGES_DIR, fileName);
  const svg = buildDeterministicEditorialSvg(article);
  fs.writeFileSync(fullPath, svg, "utf-8");
  return `/article-images/${fileName}`;
}

async function generateUniqueArticleImage(
  article: Pick<Article, "id" | "title" | "summary" | "category">,
  ai: GoogleGenAI,
  skipAiSvg = false
): Promise<string> {
  fs.mkdirSync(ARTICLE_IMAGES_DIR, { recursive: true });
  const fileName = getSafeImageFilename(article.id);
  const fullPath = path.join(ARTICLE_IMAGES_DIR, fileName);

  if (skipAiSvg || Date.now() < quotaCooldownUntil) {
    return ensureDeterministicArticleSvg(article);
  }

  try {
    const svgPrompt = `Create an original, museum-grade editorial scientific vector illustration in SVG format (viewBox="0 0 800 600") specifically illustrating this Arabic article:
Title: "${article.title}"
Category: "${article.category}"
Summary: "${article.summary}"

Visual & Safety Rules (MANDATORY):
1. ZERO HUMANS: Do NOT include any humans, people, faces, eyes, hands, arms, bodies, silhouettes, astronauts, doctors, farmers, or human-like characters.
2. Depict ONLY physical objects, scientific instruments, architecture, planetary bodies, botanical plants/hydroponics, molecules, or landscapes specific to the article topic.
3. Warm archival editorial palette: background gradients from #F8F5EE/#F1ECE1 or deep cosmos #141D29/#223449, accents in forest sage #2D5A43, warm amber #C89B54, slate blue #5A8BB0, copper #8C5E3C.
4. No <text> elements, no <script>, no external URLs, no <image>. Use rich layered <defs> gradients, <path>, <circle>, <ellipse>, <rect>, <polygon>, and <line> geometry.
5. Output ONLY the raw <svg ...>...</svg> markup with no markdown fences or explanation.`;

    const res = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: svgPrompt,
    });

    const validatedSvg = sanitizeAndValidateEditorialSvg(res.text ?? "");
    if (validatedSvg) {
      fs.writeFileSync(fullPath, validatedSvg, "utf-8");
      return `/article-images/${fileName}`;
    }
  } catch (imgErr) {
    if (isQuotaOrRateLimitError(imgErr)) {
      console.log("Editorial SVG fallback used due to API rate limit.");
    } else {
      console.log("Editorial SVG fallback triggered:", summarizeError(imgErr));
    }
  }

  return ensureDeterministicArticleSvg(article);
}

async function checkAndAutoGenerate() {
  if (isGenerating || Date.now() < quotaCooldownUntil) return;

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
        if (err instanceof GeminiQuotaError || isQuotaOrRateLimitError(err)) {
          quotaCooldownUntil = Date.now() + QUOTA_COOLDOWN_MS;
          console.log("Background Scheduler paused for 15 minutes due to Gemini API quota limits.");
        } else {
          console.warn("Background Scheduler generation deferred:", summarizeError(err));
        }
      } finally {
        isGenerating = false;
      }
    }
  } catch (error) {
    console.error("Failed during 4-hour background check:", summarizeError(error));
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
    if (error instanceof GeminiQuotaError || isQuotaOrRateLimitError(error)) {
      quotaCooldownUntil = Date.now() + QUOTA_COOLDOWN_MS;
      return res.status(429).json({
        error: new GeminiQuotaError().message,
      });
    }
    console.warn("Manual article generation failed:", summarizeError(error));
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
    if (isQuotaOrRateLimitError(error)) {
      return res.status(429).json({
        error: new GeminiQuotaError().message,
      });
    }
    console.warn("TTS generation failed:", summarizeError(error));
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
  process.env.DISABLE_HMR = "true";

  const disableHmrClientWsPlugin = {
    name: "disable-hmr-client-ws",
    enforce: "post" as const,
    transform(code: string, id: string) {
      if (id.endsWith("/client/client.mjs") || id.endsWith("\\client\\client.mjs")) {
        const startMarker = "const transport = normalizeModuleRunnerTransport(";
        const endMarker = "let willUnload = false;";
        const startIdx = code.indexOf(startMarker);
        const endIdx = code.indexOf(endMarker, startIdx);
        if (startIdx !== -1 && endIdx !== -1) {
          const noopTransport =
            "const transport = normalizeModuleRunnerTransport({ connect() {}, disconnect() {}, send() {} });\n";
          return {
            code: code.slice(0, startIdx) + noopTransport + code.slice(endIdx),
            map: null,
          };
        }
      }
      return null;
    },
  };

  createViteServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    plugins: [disableHmrClientWsPlugin],
    appType: "spa",
  }).then((vite) => {
    app.use(vite.middlewares);

    const devDistDir = path.join(process.cwd(), "dev-dist");
    if (fs.existsSync(devDistDir)) {
      app.use(express.static(devDistDir));
    }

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
      vite.transformRequest("/dev-sw.js?dev-sw").catch(() => {});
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
