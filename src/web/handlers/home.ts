import type { Router } from "../router.js";
import { homePage } from "../views/home.js";
import { htmlResponse } from "./auth.js";

export function registerHomeRoutes(router: Router): void {
  router.get("/", "home", (ctx) => htmlResponse(200, homePage(ctx.session)));
}
