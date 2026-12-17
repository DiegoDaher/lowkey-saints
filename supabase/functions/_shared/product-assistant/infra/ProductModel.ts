/** Provider-neutral port: another AI provider only needs a new adapter. */
export type ModelImage = { mimeType: string } & (
  | { url: string }
  /** Base64; only for local scripts whose photos have no public URL. */
  | { data: string }
);
export type ModelRequest = {
  instructions: string;
  text: string;
  images: ModelImage[];
  /** JSON Schema the answer must follow. */
  schema: unknown;
};
export type ModelAnswer = {
  data: unknown;
  usage: { input: number; output: number };
};
export type ProductModel = {
  readonly id: string;
  generate(request: ModelRequest): Promise<ModelAnswer>;
};
export type ModelFailure =
  /** Daily or per-minute allowance used up. */
  | "quota"
  | "timeout"
  /** The provider declined to answer. */
  | "blocked"
  /** The answer was cut short or is not the expected JSON. */
  | "invalid"
  /** Key, model or request problem that only the team can fix. */
  | "config"
  | "unavailable";
export class ProductModelError extends Error {
  constructor(
    readonly kind: ModelFailure,
    message: string
  ) {
    super(message);
    this.name = "ProductModelError";
  }
}
