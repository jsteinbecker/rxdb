/**
 * Revision of the label parser (package-facts.ts and src/lib/labels/*).
 *
 * Parsed facts are stored in package cache snapshots, and a snapshot is reused
 * while its version matches. Bump this whenever a parser change should reach
 * packages that were already parsed. Every stored snapshot then re-parses on
 * its next read.
 *
 * @module
 */
export const LABEL_PARSER_REVISION = 1;
