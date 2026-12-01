export type Publication = {
  url: string;
  user: string;
  password: string;
};

export type PublicationSource = {
  get(): Promise<
    { ok: true; publication: Publication }
    | { ok: false }
  >;
};

/**
 * Reads the infobase publication settings from the environment variables
 * configured for the MCP server in the harness configuration.
 * ONEC_HTTP_URL is the publication URL. Trailing slashes are removed.
 * The service endpoint is `${url}/hs/objects`.
 * ONEC_USER is the 1C username, and ONEC_PASSWORD is the optional password.
 */
export function createEnvPublicationSource(
  env: Record<string, string | undefined>,
): PublicationSource {
  const url = env.ONEC_HTTP_URL?.trim().replace(/\/+$/, '') ?? '';
  const user = env.ONEC_USER ?? '';
  const password = env.ONEC_PASSWORD ?? '';
  const valid = /^https?:\/\/\S+$/.test(url) && user !== '';
  const outcome = valid
    ? { ok: true as const, publication: { url, user, password } }
    : { ok: false as const };

  return {
    async get() {
      return outcome;
    },
  };
}
