import type { Instrumentation } from "next";
import { brand } from "./app/marketplace";

export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  console.error(`${brand.name} request failed`, {
    digest: error && typeof error === "object" && "digest" in error ? error.digest : undefined,
    method: request.method,
    route: context.routePath,
    routeType: context.routeType,
  });
};
