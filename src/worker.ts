import handler from "vinext/server/fetch-handler";
import {reconcileDueCancellations} from "./server/booking/cancellation";
export default {
 ...handler,
 async fetch(request:Request,env:{ASSETS:{fetch(request:Request):Promise<Response>}},ctx:Parameters<typeof handler.fetch>[2]){
  // Resolve versioned Vite assets against this Worker deployment on every hostname.
  if((request.method==="GET"||request.method==="HEAD")&&new URL(request.url).pathname.startsWith("/_next/static/")){
   return env.ASSETS.fetch(request);
  }
  return handler.fetch(request,env,ctx);
 },
 async scheduled(){await reconcileDueCancellations()},
};
