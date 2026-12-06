/** A source's answer: its status and its body as an object (`{}` when it was not one). */
export interface Answer {
  readonly status: number;
  readonly body: Record<string, unknown>;
}
