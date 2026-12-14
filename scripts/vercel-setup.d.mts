export type EnvInput = Record<string, string | undefined>;
export interface VercelEnvVar {
  key: string;
  value: string;
  type: "plain" | "sensitive";
  target: string[];
}
export declare function checkInputs(env: EnvInput): string[];
export declare function envVars(env: EnvInput): VercelEnvVar[];
