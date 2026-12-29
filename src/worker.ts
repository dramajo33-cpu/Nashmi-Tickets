import handler from "vinext/server/fetch-handler";
import {reconcileDueBookings} from "./server/booking/service";
import {reconcileDueCancellations} from "./server/booking/cancellation";
export default {
 ...handler,
 async fetch(request:Request,env:{ASSETS:{fetch(request:Request):Promise<Response>}},ctx:Parameters<typeof handler.fetch>[2]){
  // Resolve versioned Vite assets against this Worker deployment on every hostname.
  const url=new URL(request.url);
  if((request.method==="GET"||request.method==="HEAD")&&(url.pathname.startsWith("/_next/static/")||url.pathname.startsWith("/nt-assets/_next/static/"))){
   if(url.pathname.startsWith("/_next/static/"))url.pathname="/nt-assets"+url.pathname;
   return env.ASSETS.fetch(new Request(url,request));
  }
  return handler.fetch(request,env,ctx);
 },
 async scheduled(){await Promise.all([reconcileDueCancellations(),reconcileDueBookings()])},
};
