/**
 * Naming helpers — converts WSDL service/operation names to the conventions
 * required by each generator.
 *
 * Requirements: 3.1
 * Integration standards: integration-standards.md § Naming
 */

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Split a PascalCase or camelCase identifier into its component words.
 * "GetCountryInfo" → ["Get", "Country", "Info"]
 * "getCapitalCity" → ["get", "Capital", "City"]
 */
function splitCamelCase(s: string): string[] {
  // Insert a boundary before each uppercase letter that follows a lowercase
  // letter or digit, and before each uppercase letter that is followed by a
  // lowercase letter (handles "XMLParser" → ["XML", "Parser"]).
  return s
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[\s_\-]+/)
    .filter((w) => w.length > 0);
}

/**
 * Sanitise a single word so it contains only lowercase alphanumeric chars.
 * Non-alphanumeric characters are stripped (underscores are handled at the
 * split level, not here, so words passed in never contain underscores).
 */
function sanitiseWord(word: string): string {
  return word.toLowerCase().replace(/[^a-z0-9]/g, "");
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Convert an operation name (PascalCase, camelCase, spaced, underscored, or
 * any mixture) into a valid MCP tool name fragment: lowercase snake_case,
 * matching `^[a-z_][a-z0-9_]*$`.
 *
 * Rules (from integration-standards.md):
 * - snake_case
 * - Only alphanumeric characters and underscores
 * - Must not start with a digit
 * - Must be non-empty (falls back to "_op" for unrepresentable inputs)
 *
 * Examples:
 *   "GetCountryInfo" → "get_country_info"
 *   "Add"            → "add"
 *   "NumberToWords"  → "number_to_words"
 *   "getCapitalCity" → "get_capital_city"
 *
 * @param operationName - Raw operation name from the WSDL.
 */
export function toToolName(operationName: string): string {
  if (!operationName) return "_op";

  const words = splitCamelCase(operationName)
    .map(sanitiseWord)
    .filter((w) => w.length > 0);

  if (words.length === 0) return "_op";

  const joined = words.join("_");

  // If the result starts with a digit, prefix with an underscore.
  if (/^[0-9]/.test(joined)) {
    return `_${joined}`;
  }

  return joined;
}

/**
 * Build the full MCP tool name from a service name and operation name:
 * `<service>_<operation>` in snake_case (integration-standards.md).
 *
 * Collisions across a set of tool names are resolved by appending `_2`,
 * `_3`, … Use `deduplicateToolNames` when building a tool list.
 *
 * @param serviceName   - Service name (wsdl:service/@name).
 * @param operationName - Operation name.
 */
export function toFullToolName(
  serviceName: string,
  operationName: string,
): string {
  const svc = toToolName(serviceName);
  const op = toToolName(operationName);
  return `${svc}_${op}`;
}

/**
 * Given a list of raw (possibly duplicate) tool names, return a parallel list
 * with collisions resolved by appending `_2`, `_3`, … in encounter order.
 * The first occurrence keeps the original name.
 *
 * @param names - Ordered list of raw tool names.
 */
export function deduplicateToolNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    if (count === 0) return name;
    return `${name}_${count + 1}`;
  });
}

/**
 * Convert a service or operation name to kebab-case for OpenAPI paths.
 * "GetCountryInfo" → "get-country-info"
 */
export function toKebabCase(name: string): string {
  if (!name) return "";
  const words = splitCamelCase(name)
    .map(sanitiseWord)
    .filter((w) => w.length > 0);
  return words.join("-");
}

/**
 * Convert a service or operation name to camelCase for OpenAPI operationIds.
 * "GetCountryInfo" → "getCountryInfo"
 */
export function toCamelCase(name: string): string {
  if (!name) return "";
  const words = splitCamelCase(name)
    .map(sanitiseWord)
    .filter((w) => w.length > 0);
  if (words.length === 0) return "";
  return (
    words[0] +
    words
      .slice(1)
      .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : ""))
      .join("")
  );
}
