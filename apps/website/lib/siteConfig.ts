/** Central marketing + app URLs — override via env in production */
import { publicAppUrl, publicEmail, publicHttpsUrl } from './publicContact';

const appUrl = publicAppUrl(process.env.NEXT_PUBLIC_APP_URL, process.env.NODE_ENV === 'production');

const dineAppUrl = appUrl;

export const siteConfig = {
  company: "HospitalityOS",
  legalName: process.env.NEXT_PUBLIC_LEGAL_NAME || "SURVE COMPANY",
  supportEmail: publicEmail(process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "survecompany@gmail.com"),
  phone: "",
  location: "Shivaji Nagar, Pune, Maharashtra, India",
  appUrl,
  dineAppUrl,
  /** Set NEXT_PUBLIC_CALCOM_URL to embed scheduling */
  calcomUrl: publicHttpsUrl(process.env.NEXT_PUBLIC_CALCOM_URL),
  telegramUrl: publicHttpsUrl(process.env.NEXT_PUBLIC_TELEGRAM_URL),
} as const;

export const messBrand = {
  id: "mess" as const,
  name: "MessMaster",
  suffix: "Pro",
  tagline: "The operating system for mess, hostel kitchens & canteens",
  appLogin: `${appUrl}/login`,
  appRegister: `${appUrl}/register`,
  primary: "#E65100",
  primaryLight: "#FF6D00",
};

export const dineBrand = {
  id: "dine" as const,
  name: "DineMaster",
  suffix: "Pro",
  tagline: "Restaurant POS, kitchen display & table operations in one platform",
  appLogin: `${appUrl}/login`,
  appRegister: `${appUrl}/register?product=restaurant`,
  primary: "#7C3AED",
  primaryLight: "#A78BFA",
};
