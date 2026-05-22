/**
 * Sanitizes a string to be safe for use in MongoDB regex queries
 * Escapes special regex characters to prevent regex injection attacks
 */
export function sanitizeRegexInput(input: string): string {
  if (!input || typeof input !== "string") {
    return "";
  }

  // Remove any leading/trailing whitespace
  const trimmed = input.trim();

  // If empty after trimming, return empty string
  if (!trimmed) {
    return "";
  }

  // Escape special regex characters
  // This prevents regex injection and ensures the search term is treated as literal text
  return trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Creates a safe MongoDB regex query for case-insensitive search
 */
export function createSafeRegexQuery(
  searchTerm: string,
  fields: string[],
): any {
  const sanitizedTerm = sanitizeRegexInput(searchTerm);

  if (!sanitizedTerm) {
    return {};
  }

  const regexPattern = new RegExp(sanitizedTerm, "i");

  return {
    $or: fields.map((field) => ({
      [field]: { $regex: regexPattern },
    })),
  };
}
