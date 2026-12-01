import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "HospitalityOS — MessMaster Pilot and Product Previews",
    template: "%s | HospitalityOS",
  },
  description:
    "Explore fixed-period mess memberships, attendance and manual collections. DineMaster restaurant and StayServe room-service previews are separate products.",
  keywords: [
    "mess management software",
    "canteen management system",
    "hospitality operating system",
    "restaurant POS",
    "food service management",
    "inventory tracking",
    "subscription billing",
    "kitchen display system",
  ],
  openGraph: {
    title: "HospitalityOS — MessMaster, DineMaster and StayServe",
    description:
      "MessMaster fixed-period pilot, with restaurant and room-service product previews.",
    type: "website",
    locale: "en_IN",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
