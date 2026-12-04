import type { Article } from "./types";
import exoplanetWebbImg from "./assets/images/art_exoplanet_webb_1796370587588.jpg";
import quantumCoreImg from "./assets/images/art_quantum_core_1796370587582.jpg";
import europaProbeImg from "./assets/images/art_europa_probe_1796370588869.jpg";
import geneticHelixImg from "./assets/images/art_genetic_helix_1796370588220.jpg";
import hydroponicTowersImg from "./assets/images/art_hydroponic_towers_1796370589410.jpg";
import digitalArchiveImg from "./assets/images/art_digital_archive_1796370590061.jpg";
import environmentImg from "./assets/images/cat_environment_1796366658279.jpg";

export const ARTICLE_SEED_IMAGES: Record<string, string> = {
  "art-1796366275831": exoplanetWebbImg,
  "seed-1": quantumCoreImg,
  "seed-2": europaProbeImg,
  "seed-3": geneticHelixImg,
  "seed-hydro-1": hydroponicTowersImg,
  "seed-env-1": environmentImg,
  "seed-cult-1": digitalArchiveImg,
};

export const CATEGORY_IMAGES: Record<string, string> = {
  "تكنولوجيا زراعية وهيدروبونيك": hydroponicTowersImg,
  "تكنولوجيا": quantumCoreImg,
  "علوم وفضاء": exoplanetWebbImg,
  "صحة وطب": geneticHelixImg,
  "بيئة ومناخ": environmentImg,
  "ثقافة رقمية": digitalArchiveImg,
};

export function getCategoryImage(category: string): string {
  return CATEGORY_IMAGES[category] || quantumCoreImg;
}

export function getArticleImage(article: Pick<Article, "id" | "category" | "imageUrl">): string {
  if (article.imageUrl && article.imageUrl.trim() !== "") {
    if (article.imageUrl.startsWith("/")) {
      const base = import.meta.env.BASE_URL || "/";
      return base.endsWith("/")
        ? `${base}${article.imageUrl.slice(1)}`
        : `${base}/${article.imageUrl.slice(1)}`;
    }
    return article.imageUrl;
  }
  if (ARTICLE_SEED_IMAGES[article.id]) {
    return ARTICLE_SEED_IMAGES[article.id];
  }
  return getCategoryImage(article.category);
}
