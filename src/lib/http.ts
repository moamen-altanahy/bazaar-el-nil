// The request and response the app hands around, in one place outside api/ so the compiled output
// of api/ stays exactly the deployed routes and nothing else.
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface ApiRequest extends IncomingMessage {
  query?: Record<string, string>;
  body?: unknown;
}
export interface ApiResponse extends ServerResponse {
  __rid?: string;
}
