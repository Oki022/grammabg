// The requests of the live server, built by the server's own code. There is no copy here that could drift.
// Node reads the TypeScript file directly, which needs Node 22.18 or newer.
import { paragraphsRequest, textRequest } from "../../supabase/functions/fix-text/prompts.ts";

const messages = ({ system, content }) => [{ role: "system", content: system }, { role: "user", content }];

/** The text tab. */
export const text = ({ vars }) => messages(textRequest(vars.input));
/** Word and PDF files. */
export const documents = ({ vars }) => messages(paragraphsRequest([vars.input]));
