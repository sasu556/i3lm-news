import hydroponicsImg from "./assets/images/cat_hydroponics_1796366656666.jpg";
import technologyImg from "./assets/images/cat_technology_1796366656708.jpg";
import spaceImg from "./assets/images/cat_space_1796366657404.jpg";
import healthImg from "./assets/images/cat_health_1796366657361.jpg";
import environmentImg from "./assets/images/cat_environment_1796366658279.jpg";
import digitalCultureImg from "./assets/images/cat_digital_culture_1796366658256.jpg";

export const CATEGORY_IMAGES: Record<string, string> = {
  "تكنولوجيا زراعية وهيدروبونيك": hydroponicsImg,
  "تكنولوجيا": technologyImg,
  "علوم وفضاء": spaceImg,
  "صحة وطب": healthImg,
  "بيئة ومناخ": environmentImg,
  "ثقافة رقمية": digitalCultureImg,
};

export function getCategoryImage(category: string): string {
  return CATEGORY_IMAGES[category] || technologyImg;
}
