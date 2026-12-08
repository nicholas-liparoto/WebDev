// Lets scripts run the app's own data layer from Node: the app imports the browser build of
// Parse (`import Parse from "parse"`), which can't keep a session in Node, so resolve it to
// the Node build instead. Used via `node --import ./scripts/lib/parse-node-hook.mjs ...`.
import { register } from "node:module";

if (!import.meta.url.includes("?hook")) {
    register(`${import.meta.url}?hook`, import.meta.url);
}

export async function resolve(specifier, context, next) {
    return next(specifier === "parse" ? "parse/node" : specifier, context);
}
