// Ambient TypeScript declarations for Supabase Deno Edge Functions (IDE & tsc support only).
// Runtime execution in Supabase Edge Functions uses Deno's native std and esm.sh resolution.

declare namespace Deno {
  export const env: {
    get(key: string): string | undefined;
    set(key: string, value: string): void;
    delete(key: string): void;
    toObject(): Record<string, string>;
  };

  export function serve(
    handler: (req: Request) => Response | Promise<Response>
  ): { finished: Promise<void> };
  export function serve(
    options: { port?: number; hostname?: string; signal?: AbortSignal },
    handler: (req: Request) => Response | Promise<Response>
  ): { finished: Promise<void> };
}

declare module "https://deno.land/std@0.168.0/http/server.ts" {
  export function serve(
    handler: (req: Request) => Response | Promise<Response>,
    options?: {
      port?: number;
      hostname?: string;
      signal?: AbortSignal;
      onError?: (error: unknown) => Response | Promise<Response>;
    }
  ): Promise<void>;
}

declare module "https://esm.sh/@supabase/supabase-js@2.49.1" {
  export * from "@supabase/supabase-js";
}
