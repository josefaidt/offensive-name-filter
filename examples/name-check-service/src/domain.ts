import { Config, Option } from "effect"

/**
 * The domain on your Cloudflare account to answer on, such as `example.com`, from `DOMAIN`. Without
 * it, the Workers have no public address.
 */
export const domain = Config.option(Config.NonEmptyString("DOMAIN")).pipe(
  Config.map(Option.getOrNull),
)

/**
 * The hostname that the `Api` Worker answers on.
 */
export function hostOn(name: string): string {
  return `names.${name}`
}

/**
 * The path that checks a name, which the network rate limit covers.
 */
export const CHECK_NAME_PATH = "/check-name" as const
