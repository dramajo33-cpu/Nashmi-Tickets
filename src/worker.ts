import handler from "vinext/server/fetch-handler";
import {reconcileDueCancellations} from "./server/booking/cancellation";
export default {
 ...handler,
 async scheduled(){await reconcileDueCancellations()},
};
