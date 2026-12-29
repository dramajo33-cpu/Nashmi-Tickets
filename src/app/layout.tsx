import type {Metadata} from "next";
import "./globals.css";
import "./storefront.css";
import "./admin.css";
export const metadata:Metadata={title:"Nashmi Tickets | من قلب الأردن… إلى العالم",description:"Nashmi Tickets — الطيران والفنادق والمغامرة",manifest:"/manifest.webmanifest",robots:{index:false,follow:false},icons:{icon:"/icon-192.png",apple:"/icon-192.png"}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="ar" dir="rtl" suppressHydrationWarning><body>{children}</body></html>}
