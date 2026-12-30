import type {Metadata} from "next";
import "./globals.css";
import "./storefront.css";
import "./admin.css";
import "./journey.css";
export const metadata:Metadata={title:"Nashmi Tickets | رحلات وفنادق ومغامرات",description:"Nashmi Tickets — الطيران والفنادق والمغامرة",manifest:"/manifest.webmanifest",appleWebApp:{capable:true,title:"Nashmi Tickets",statusBarStyle:"default"},robots:{index:false,follow:false},icons:{icon:"/nashmi.svg",apple:"/icon-192.png?v=2"}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="ar" dir="rtl" suppressHydrationWarning><body>{children}</body></html>}
